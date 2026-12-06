#!/usr/bin/env python3
"""Import door variant facts and separately reviewed rough opening dimensions."""

import argparse
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


PROVIDER = "Home Depot door specifications"
STEVES = "Steves & Sons"
KROSSWOOD = "Krosswood Doors"
REGENCY = "https://www.stevesdoors.com/exterior_doors/regency_direct_glazed_textured_fiberglass_doors/"
STEVES_INSTALL = "https://images.homedepot-static.com/catalog/pdfImages/3b/3be9171d-2891-4667-a69b-cc4ed9f76975.pdf"
KROSSWOOD_INSTALL = "https://www.krosswood.com/pages/getting-started"
SQUARE_305 = "https://www.krosswood.com/products/rustic-knotty-alder-wood-square-v-groove-interior-door"
DOOR_SIZE = re.compile(r"(\d{2})-in(?:-w)?-x-(\d{2})-in(?:-h)?-")
STEVES_MODEL = re.compile(r"-(sip\d{10})$")
KROSSWOOD_MODEL = re.compile(r"-((phid|phed)-(ka|sh)-([a-z0-9]+)-(\d{2,3})-(68|70|80)-(138|134)-(lh|rh|la|ra|aa)(?:-[a-z0-9]+)*)$")
LEGACY_305 = re.compile(r"-(kw-305-(\d{2})(68|80)-(rh|lh))$")
SIDELITE = re.compile(r"(?:^|-)(?:[a-z]*\d+in-?|[a-z]*\d+-in-)?(?:sidelites?|sls?)(?:-|$)")
HANDING = {"lh": "Left", "rh": "Right", "la": "Left active", "ra": "Right active", "aa": "Both active"}
# The exact retailer specifications table supplies each pair. Width conflicts are listed separately.
OPENINGS = {
    "321138469": ("PHID.KA.002.30.68.134.RH.RM", 38, 82),
    "326592926": ("PHID.KA.121V.30.68.138.RH.CL", 38, 82),
    "322478596": ("PHID.KA.121.28.80.138.LH.CL", 34, 98),
    "322571852": ("PHID.KA.305.30.68.138.LH.RM", 38, 82),
    "206605424": ("KW-305-2080-RH", 26, 98),
    "341046546": ("PHID.KA.305V.40.80.138.RA.PRM", 50, 98),
    "341107645": ("PHID.KA.305V.48.80.138.RA.PRM", 58, 98),
    "321171974": ("PHID.KA.002.30.80.134.RH.CL", 38, 98),
    "334681233": ("SIP0000024800", 51.5, 82),
    "334343826": ("SIP0000023835", 69, 81.25),
    "341497601": ("SIP0000037156", 65, 97.25),
    "334341344": ("SIP0000023281", 53.5, 82),
    "334616249": ("SIP0000024609", 38, 81.25),
}
FRAME_SIZES = {
    "334681233": (51, 81.5), "334343826": (68.5, 80.75), "341497601": (64.5, 96.75),
    "334341344": (53, 81.5), "334616249": (37.5, 80.75),
}
WIDTH_CONFLICTS = {
    "322776105": ("PHID.KA.305.40.80.138.RA.PR", 50, 50.375, 98),
    "308441888": ("PHID.SH.125.50.68.138-RA", 62, 62.375, 82),
}
RECTANGULAR_OPENINGS = {"322571852", "206605424", "341046546", "341107645"}


def inches(value):
    return f"{value:g} in."


def encoded_inches(code):
    feet, remainder = int(code[0]), int(code[1:])
    return feet * 12 + remainder if remainder < 12 else 0


def labeled_hands(title):
    return {hand for hand in ("left", "right") if re.search(rf"-{hand}-hand(?:ed)?-(?!half-sidelite|sidelite)", title)}


def swing(title):
    for direction, codes in {"Inswing": ["inswing", "lhis", "rhis"], "Outswing": ["outswing", "lhos", "rhos"]}.items():
        if has_slug_term(title, codes):
            yield direction


def steves_variant(title):
    if not has_slug_term(title, ["fiberglass"]):
        return None
    details = {"Material": "Fiberglass", "Series": "Regency"}
    if has_slug_term(title, ["door-slab"]):
        details["Door installation"] = "Slab"
    elif has_slug_term(title, ["prehung-front-door", "prehung-frontdoor"]):
        details["Door installation"] = "Prehung exterior"
    else:
        return None
    hands = labeled_hands(title)
    hands |= {hand for hand, code in (("left", "lh"), ("right", "rh"))
              if has_slug_term(title, [code, code + "is", code + "os"])}
    swings = list(swing(title))
    if len(hands) > 1 or len(swings) > 1:
        return None
    if hands:
        details["Handing"] = next(iter(hands)).capitalize()
    elif has_slug_term(title, ["universal-handing"]):
        details["Handing"] = "Universal"
    if swings:
        details["Swing"] = swings[0]
    jamb = re.search(r"-([46])(?:-(9-16))?(?:-in)?-jamb(?:-|$)", title)
    return details, {"Listed jamb depth": inches(int(jamb[1]) + (9 / 16 if jamb[2] else 0))} if jamb else {}


def krosswood_variant(title, match, width, height):
    if match.re == LEGACY_305:
        if not has_slug_term(title, ["knotty-alder"]) or not has_slug_term(title, ["prehung"]):
            return None
        if (width, height) != tuple(encoded_inches(n) for n in match.groups()[1:3]):
            return None
        return {"Material": "Knotty alder", "Door installation": "Prehung interior", "Handing": HANDING[match[4]]}, {}
    _, installation, material, _, model_width, model_height, thickness, hand = match.groups()
    exterior = installation == "phed"
    if not has_slug_term(title, ["prehung"]) or not has_slug_term(title, ["door"]):
        return None
    if exterior != has_slug_term(title, ["front-door", "exterior-door"]):
        return None
    if not has_slug_term(title, ["alder"] if material == "ka" else ["mdf"]):
        return None
    sidelites = exterior and bool(SIDELITE.search(title))
    encoded_width = encoded_inches(model_width)
    if height != encoded_inches(model_height) or (width <= encoded_width if sidelites else width != encoded_width):
        return None
    hands, swings = labeled_hands(title), list(swing(title))
    if len(swings) > 1 or (hands and hand != "aa" and hands != {HANDING[hand].split()[0].lower()}):
        return None
    details = {
        "Material": "Knotty alder" if material == "ka" else "MDF",
        "Door installation": "Prehung exterior" if exterior else "Prehung interior",
        "Handing": HANDING[hand],
    }
    if sidelites:
        details["Door configuration"] = "Door with sidelites"
    elif has_slug_term(title, ["double"]):
        details["Door configuration"] = "Double door"
    elif has_slug_term(title, ["single"]):
        details["Door configuration"] = "Single door"
    if swings:
        details["Swing"] = swings[0]
    return details, {"Nominal leaf thickness": inches(1.375 if thickness == "138" else 1.75)}


def variant(original):
    slug = slug_words(original)
    if slug.startswith("steves-sons-regency-"):
        brand, prefix, model = STEVES, "steves-sons-regency-", STEVES_MODEL.search(slug)
    elif slug.startswith("krosswood-doors-"):
        brand, prefix, model = KROSSWOOD, "krosswood-doors-", KROSSWOOD_MODEL.search(slug) or LEGACY_305.search(slug)
    else:
        return None
    size = DOOR_SIZE.match(slug[len(prefix):])
    if not size or not model:
        return None
    width, height = map(int, size.groups())
    if not (12 <= width <= 96 and 72 <= height <= 96):
        return None
    title = slug[:model.start()]
    result = steves_variant(title) if brand == STEVES else krosswood_variant(title, model, width, height)
    if not result:
        return None
    details, dimensions = result
    dimensions.update({"Listed nominal width": inches(width), "Listed nominal height": inches(height)})
    return brand, model[1], {"Details": details, "Dimensions": dimensions}


def attach_exact_opening(number, model_key, fields):
    reviewed = OPENINGS.get(number)
    conflict = WIDTH_CONFLICTS.get(number)
    if reviewed and slug_words(reviewed[0]) == model_key:
        model, width, height = reviewed
        dimensions = {"Rough opening width": inches(width), "Rough opening height": inches(height)}
        if number in FRAME_SIZES:
            frame_width, frame_height = FRAME_SIZES[number]
            dimensions.update({"Outside frame width": inches(frame_width), "Outside frame height": inches(frame_height)})
        if number in RECTANGULAR_OPENINGS:
            dimensions["Rough opening shape"] = "Rectangular"
        fields["Verified retailer dimensions"] = dimensions
        return model, "verifiedOpenings"
    if conflict and slug_words(conflict[0]) == model_key:
        model, table_width, highlights_width, height = conflict
        fields["Retailer specifications"] = {"Rough opening width": inches(table_width), "Rough opening height": inches(height)}
        fields["Retailer highlights"] = {"Rough opening width": inches(highlights_width), "Rough opening height": inches(height)}
        return model, "openingConflicts"
    return None, None


def match_catalog(database, manifest):
    payload = manifest.with_suffix(".products.jsonl.gz")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    stats, classes = Counter(), Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        for number, slug, existing in sitemap_matches(db, ("steves-sons-regency-", "krosswood-doors-")):
            item = variant(slug)
            if not item:
                stats["unmatchedVariants"] += 1
                continue
            brand, model_key, fields = item
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                stats["alreadyHasSpecifications"] += 1
                continue
            if slug_words(prior.get("brand") or brand) != slug_words(brand) or slug_words(prior.get("model") or model_key) != model_key:
                stats["priorIdentityConflict"] += 1
                continue
            exact_model, review = attach_exact_opening(str(number), model_key, fields)
            if review:
                stats[review] += 1
            model = prior.get("model") or exact_model
            if brand == STEVES or model_key.startswith("kw-305-"):
                model = model or model_key.upper()
            if not model:
                fields["Details"]["Model identifier in listing URL"] = model_key.upper()
            url = f"https://www.homedepot.com/p/{slug}/{number}"
            sources = [(url, "Home Depot exact door listing")]
            installation = fields["Details"]["Door installation"]
            if brand == STEVES:
                sources.append((REGENCY, "Steves & Sons Regency door family"))
                if installation == "Prehung exterior":
                    sources.append((STEVES_INSTALL, "Steves & Sons exterior door installation instructions"))
            else:
                sources.append((KROSSWOOD_INSTALL, "Krosswood installation resources"))
                if str(number) in RECTANGULAR_OPENINGS:
                    sources.append((SQUARE_305, "Krosswood square-top door family"))
            specs = [{"group": group, "name": label, "value": value}
                     for group, entries in fields.items() for label, value in entries.items()]
            product = {
                "name": slug[:-(len(model_key) + 1)].replace("-", " "), "url": url, "brand": brand,
                "department": "Doors & Windows", **prior, "internetNumber": str(number),
                **({"model": model} if model else {}),
                "sources": ([{"url": link, "provider": label, "observedAt": now} for link, label in sources]
                            + prior.get("sources", []))[:20], "specifications": specs,
            }
            out.write(json.dumps(product) + "\n")
            stats["matched"] += 1
            stats["fields"] += len(specs)
            classes[f"{brand} · {installation}"] += 1

    if not stats["matched"]:
        raise ValueError("No uncovered door listings matched the supported models.")
    with payload.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": stats, "types": classes, "manifest": str(manifest)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    print(json.dumps(match_catalog(args.database, args.manifest), indent=2))
