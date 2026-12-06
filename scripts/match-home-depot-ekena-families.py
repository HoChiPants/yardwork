#!/usr/bin/env python3
"""Recover Ekena family specifications and corroborated retailer variant dimensions."""

import argparse
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
from fractions import Fraction
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


EKENA = "https://www.ekenamillwork.com/"
CDN = "https://cdn.ekenamillwork.com/"
PROVIDER = "Ekena Millwork family specifications"
CATALOG = CDN + "catalogs/CAT-EKENA-MILLWORK-VOLIX/pdf/CAT-EKENA-MILLWORK-VOLIX.pdf"
BEAM_GUIDE = CDN + "pdf/installation/INSTALL_BMU.pdf"
AMERICRAFT_GUIDE = CDN + "pdf/installation/INSTALL_Shutters-Wood.pdf"
FAUX_SHUTTER_GUIDE = CDN + "pdf/installation/faux-wood-shutters-install.pdf"
ENDURACORE = EKENA + "Ekena-Millwork-Shutters-ECC101RP"
TRUEFIT = EKENA + "Ekena-Millwork-Shutters-TFP101FP"
LIFETIME = EKENA + "Ekena-Millwork-Shutters-LP2C12X06100BL"
BEAM_PROFILES = {
    "2": ("Faux wood L-beam", "Two-sided L-shaped cover", "Ekena-Millwork-Beams-BMHH2C0040X080X096BG"),
    "3": ("Faux wood U-beam", "Three-sided U-shaped cover", "Ekena-Millwork-Beams-BMHH3C0060X060X096ZD"),
}
TEXTURES = {"HH": "hand-hewn", "KP": "knotty-pine", "PC": "pecky-cypress", "RW": "riverwood",
            "RC": "rough-cedar", "RS": "rough-sawn", "SD": "sandblasted"}
BEAM_MODEL = re.compile(r"BM([A-Z]{2})([23])C(\d{4})X(\d{3})X(\d{3})([A-Z]{2})")
SHUTTER_MODEL = re.compile(r"(ECC|TFP)\d{3}[A-Z0-9]+?(\d{2})X(\d{3})([A-Z][A-Z0-9]{1,2})")
TRUEFIT_STYLE_MODEL = re.compile(r"(TFP\d{3}[A-Z]{2,3})(\d{2})X(\d{3})[A-Z][A-Z0-9]{1,2}")
# These style pages identify PVC and fixed mounting. HF's retail title must also identify the pair.
TRUEFIT_FIXED_STYLES = {
    "TFP001DG": ("Diagonal slat", ("diagonal-slat",)),
    "TFP001HB": ("Herringbone", ("herringbone",)),
    "TFP001HF": ("Framed horizontal slat", ("horizontal-slat", "framed")),
    "TFP102FH": ("Two equal farmhouse panels with Z-bar", ("farmhouse", "z-bar")),
    "TFP001CV": ("Chevron", ("chevron",)),
    "TFP101FC": ("Farmhouse and flat panel combination", ("farmhouse", "flat-panel")),
    "TFP001HZ": ("Horizontal slat", ("horizontal-slat",)),
    "TFP001FH": ("Single X-board farmhouse", ("single-x-board", "farmhouse")),
    "TFP107FH": ("Center X-board farmhouse", ("center", "farmhouse")),
    "TFP001AC": ("Center circle Arts and Crafts", ("center-circle",)),
}
LIFETIME_MODEL = re.compile(r"(?:L[LPJS]\dC\d{2}X\d{5}[A-Z0-9]{2}|(?:BE)?[LPJS]\d{8,14})")
LIFETIME_SIZE_CODE = re.compile(r"L[LPJS]\dC(\d{2})X(\d{3})00[A-Z0-9]{2}")
LEGACY_TRUEFIT_MODEL = re.compile(r"15\d{5}")
# A whole number or an explicit mixed fraction can be recovered from a URL slug.
LENGTH = r"(\d{1,3}(?:-\d{1,2}-\d{1,2})?)-(in|ft)"
PAIR_DIMENSIONS = re.compile(rf"(?<!\d)(?:^|-){LENGTH}(?:-(w|h))?-x-{LENGTH}(?:-(w|h))?(?=-|$)")
BEAM_DIMENSIONS = re.compile(rf"(?<!\d)(?:^|-){LENGTH}(?:-(w|h))?-x-{LENGTH}(?:-(w|h))?-x-{LENGTH}(?:-l)?(?=-|$)")
FRACTIONAL = r"(\d{1,3}(?:-\d{1,2}-\d{1,2}|-\d{1,3})?)"
SHUTTER_INCHES = re.compile(rf"(?<!\d)(?:^|-){FRACTIONAL}-in(?:-(w|h))?-x-{FRACTIONAL}-in(?:-(w|h))?(?=-|$)")
CEDAR_INCHES = re.compile(rf"^ekena-millwork-{FRACTIONAL}-x-{FRACTIONAL}-timbercraft-")
MANGO_MODEL = re.compile(r"(?:ARW10[12](BB|BE|BF|SB)[345]|RW101(FP|LV|RP))(\d{2})X(\d{2,3})[A-Z]{2}H")
WOOD_MODEL = re.compile(r"RW([LRB])(\d{2})X(\d{3})[A-Z]{2}([PM])")
CEDAR_MODEL = re.compile(r"RB([FJS])06[ZS](\d{2})X(\d{3})RWR")
URETHANE_SHUTTER_MODEL = re.compile(r"SHU(BJ[ENSLQZ]|BS[SZ]|FP[LQ]?|LV[LQ]?)(\d{2})X(\d{2,3})(HH|KP|PC|RW|RC|RS|SD|SM)PR")
STYLE = {
    "BB": (("joined", "batten"), "Joined board and batten"),
    "BE": (("elliptical-top", "batten"), "Joined board and batten"),
    "BF": (("framed", "batten"), "Framed board and batten"),
    "SB": (("spaced", "batten"), "Spaced board and batten"),
    "FP": (("flat-panel",), "Flat panel"),
    "LV": (("louver", "louvered"), "Louvered"),
    "RP": (("raised-panel",), "Raised panel"),
    "B": (("batten",), "Board and batten"),
}
WOOD_SERIES = {"L": "LV", "R": "RP", "B": "B"}
CEDAR_SERIES = {
    "F": ("BF", "RUSTIC-SHUTTER-FRAMED-BNB"),
    "J": ("BB", "RUSTIC-SHUTTER-JOINED-BNB"),
    "S": ("SB", "RBS06Z17X031RWR"),
}
ARCHED_SHUTTER = ("quarter-arch", "quarter-round", "elliptical-top", "arch-top", "arched-top")
DECORATIVE_DIMENSION = r"(\d{1,3}(?:-\d{1,2}-\d{1,2}|-\d{1,3})?)-in(?:-([whdlp]))?"
DECORATIVE_DIMENSIONS = re.compile(rf"(?<!\d)-{DECORATIVE_DIMENSION}-x-{DECORATIVE_DIMENSION}-x-{DECORATIVE_DIMENSION}(?=-|$)")
GABLE_PITCH = re.compile(r"(?<!\d)-(\d{1,2})-12-(?:pitch|architectural-grade)(?=-|$)")
GABLE_MODEL = re.compile(r"GPP(036|048|060|072)X(\d{3})X100[A-Z]{3}")
RAFTER_MODEL = re.compile(r"(RFTP|RFTS|RFTUR)(\d{2})X(\d{2})X(\d{2})([A-Z]{3})(RCPR)?")
RAFTER_FAMILIES = {
    "RFTP": ("TrueCraft PVC", "Expanded cellular PVC", ("pvc",), EKENA + "pvc-rafter-tails"),
    "RFTS": ("Signature Urethane", "Polyurethane", ("urethane", "polyurethane"), EKENA + "signature-urethane-rafter-tails"),
    "RFTUR": ("Timberthane", "Polyurethane", ("timberthane",), CDN + "pdf/warranty/WARRANTY-Signature.Timberthane.EnduraThane.pdf#page=2"),
}
RAFTER_STYLE = {"ALP": "Alpine", "ASH": "Asheboro", "MED": "Mediterranean", "CAR": "Carmel", "CRE": "Clemmons",
                "DEL": "Del Monte", "GRN": "Greensboro", "NEW": "Newport", "DUR": "Durham", "PEC": "Pescadero",
                "RID": "Ridgewood", "YOR": "Yorktown", "NEB": "New Brighton", "MON": "Monterey",
                "HUN": "Huntington", "BUR": "Burlington", "BLK": "Block", "CON": "Concord", "GAR": "Garner"}
GABLE_GUIDE = CDN + "pdf/installation/GPP.pdf#page=1"


def measure(value, unit):
    numbers = [int(part) for part in value.split("-")]
    if len(numbers) == 3:
        whole, top, bottom = numbers
        if not 0 < top < bottom or bottom not in {2, 4, 8, 16, 32}:
            return None
        result = whole + Fraction(top, bottom)
    else:
        result = Fraction(numbers[0])
    return result * (12 if unit == "ft" else 1)


def inch_text(value):
    return f"{float(value):.5f}".rstrip("0").rstrip(".") + " in."


def decorative_dimensions(title, order):
    triples = list(DECORATIVE_DIMENSIONS.finditer(title))
    if len(triples) != 1:
        return
    fields = {}
    for index, (raw, axis) in enumerate(zip(triples[0].groups()[::2], triples[0].groups()[1::2])):
        axis = "p" if axis in {"d", "l"} else (axis or order[index])
        value = Fraction(raw.replace("-", ".")) if raw.count("-") == 1 else measure(raw, "in")
        if axis in fields or value is None or value <= 0:
            return
        fields[axis] = value
    if set(fields) == {"w", "h", "p"}:
        return fields["w"], fields["h"], fields["p"]


def decorative_millwork_facts(title, model):
    if gable := GABLE_MODEL.fullmatch(model):
        pitches = GABLE_PITCH.findall(title)
        if len(pitches) != 1 or not all(has_slug_term(title, [term]) for term in ("gable-pediment", "pvc", "pitch")):
            return
        rise = int(pitches[0])
        width = int(gable[1])
        height = Fraction(width * rise, 24)
        if not 4 <= rise <= 14 or int(height + Fraction(1, 2)) != int(gable[2]):
            return
        expected = (width, height, 1)
        if expected not in (decorative_dimensions(title, "whp"), decorative_dimensions(title, "pwh")):
            return
        facts = {"Material": "Expanded cellular PVC", "Use": "Decorative gable trim"}
        sizes = {"Listed width": inch_text(width), "Listed height": inch_text(height),
                 "Listed projection": "1 in.", "Listed roof pitch": f"{rise}/12"}
        return ("Gable pediment", EKENA + "Ekena-Millwork-Exterior-Millwork-" + model,
                facts, sizes, (("Ekena gable pediment installation guide", GABLE_GUIDE),))
    rafter = RAFTER_MODEL.fullmatch(model)
    if not rafter or not has_slug_term(title, ["rafter-tail", "outlooker"]):
        return
    family, width, height, length, style_code, finish = rafter.groups()
    style = RAFTER_STYLE.get(style_code)
    line, material, terms, guide = RAFTER_FAMILIES[family]
    if (not style or not has_slug_term(title, [slug_words(style)]) or not has_slug_term(title, terms)
            or bool(finish) != (family == "RFTUR")):
        return
    dimensions = tuple(map(int, (width, height, length)))
    if decorative_dimensions(title, "whp") != dimensions:
        return
    facts = {"Product line": line, "Material": material, "Style": style, "Use": "Decorative only"}
    sizes = dict(zip(("Listed width", "Listed height", "Listed length"), map(inch_text, dimensions)))
    return ("Rafter tail", EKENA + "Ekena-Millwork-Brackets-Corbels-" + model,
            facts, sizes, (("Ekena product family reference", guide),))


def shutter_dimensions(title, model_width, model_height, tolerance, allow_bare=False):
    dimension = SHUTTER_INCHES.search(title)
    if dimension:
        first, first_axis, second, second_axis = dimension.groups()
        if first_axis and first_axis == second_axis:
            return ()
        if first_axis == "h" or second_axis == "w":
            first, second = second, first
    elif allow_bare and (cedar := CEDAR_INCHES.search(title)):
        first, second = cedar.groups()
    else:
        return ()

    def parse(value):
        if value.count("-") == 1:
            return Fraction(value.replace("-", "."))
        return measure(value, "in")

    width, height = parse(first), parse(second)
    if width is None or height is None or not (0 < width < height) or abs(width - int(model_width)) > tolerance or height != int(model_height):
        return ()
    return width, height


def agrees_with_style(title, style):
    terms, _ = STYLE[style]
    if style == "LV":
        return has_slug_term(title, terms)
    return all(has_slug_term(title, [term]) for term in terms)


def reviewed_shutter_facts(title, model):
    if not has_slug_term(title, ["shutter", "shutters"]) or has_slug_term(title, ["sample", "hardware-kit", "hinge-kit", "panel-only"]):
        return None

    if mango := MANGO_MODEL.fullmatch(model):
        board_style, panel_style, width, height = mango.groups()
        if not all(has_slug_term(title, [key]) for key in ["americraft", "exterior", "real-wood"]):
            return None
        style = board_style or panel_style
        line, material, reference = "AmeriCraft mango wood shutters", "Mango wood", "ARW" + style
        guide = ("Ekena AmeriCraft installation guide", AMERICRAFT_GUIDE)
        tolerance, allow_bare = Fraction(1, 2), False
        arched = style == "BE"
    elif wood := WOOD_MODEL.fullmatch(model):
        pattern, width, height, species = wood.groups()
        term, material, id = {
            "P": ("pine", "Pine", "205455298"),
            "M": ("sapele-mahogany", "Sapele mahogany", "206330541"),
        }[species]
        if not all(has_slug_term(title, [key]) for key in [term, "exterior", "real-wood", "pair"]):
            return None
        line, style, reference = f"{material} exterior shutters", WOOD_SERIES[pattern], None
        guide = (f"Home Depot {material.lower()} model example", f"https://www.homedepot.com/p/{id}")
        tolerance, allow_bare, arched = Fraction(0), False, False
    elif cedar := CEDAR_MODEL.fullmatch(model):
        pattern, width, height = cedar.groups()
        if not all(has_slug_term(title, [key]) for key in ["timbercraft", "rough-sawn", "cedar", "pair"]):
            return None
        style, reference = CEDAR_SERIES[pattern]
        line, material = "TimberCraft cedar shutters", "Rough-sawn Western red cedar"
        guide, tolerance, allow_bare, arched = None, Fraction(7, 8), True, False
    elif faux := URETHANE_SHUTTER_MODEL.fullmatch(model):
        pattern, width, height, texture = faux.groups()
        texture_name = TEXTURES.get(texture, "smooth")
        if not has_slug_term(title, ["polyurethane"]) or not has_slug_term(title, [texture_name]):
            return None
        style = {"BJ": "BB", "BS": "SB"}.get(pattern[:2], pattern[:2])
        line, material, reference = "Timberthane faux wood shutters", "Polyurethane", "SHU" + pattern
        guide = ("Ekena faux wood shutter installation guide", FAUX_SHUTTER_GUIDE)
        tolerance, allow_bare = Fraction(1, 2), False
        arched = pattern.endswith(("L", "Q"))
    else:
        return None

    if not agrees_with_style(title, style) or arched != has_slug_term(title, ARCHED_SHUTTER):
        return None
    sizes = {"Purchase unit": "Pair of shutters"}
    if measured := shutter_dimensions(title, width, height, tolerance, allow_bare):
        if arched:
            sizes.update({"Listed shutter width": inch_text(measured[0]), "Listed arched shutter height": inch_text(measured[1])})
        else:
            sizes.update({"Listed shutter width": inch_text(measured[0]), "Listed shutter height": inch_text(measured[1])})
    facts = {"Material": material, "Application": "Exterior", "Panel style": STYLE[style][1]}
    if material == "Polyurethane":
        facts["Texture"] = texture_name.replace("-", " ").title()
    if arched:
        facts["Panel shape"] = "Arched top"
    source = EKENA + "Ekena-Millwork-Shutters-" + reference if reference else guide[1]
    return line, source, facts, sizes, (guide,) if guide and reference else ()


def beam_facts(title, model):
    code = BEAM_MODEL.fullmatch(model)
    if not code or code[1] not in TEXTURES:
        return None
    sided = code[2]
    labeled_l = has_slug_term(title, ["2-sided", "l-beam"])
    labeled_u = has_slug_term(title, ["3-sided", "u-beam"])
    if ((labeled_l and sided != "2") or (labeled_u and sided != "3")
            or not (labeled_l or labeled_u or has_slug_term(title, ["endurathane", "timberthane"]))):
        return None
    texture = TEXTURES[code[1]]
    if not has_slug_term(title, [texture]) or not has_slug_term(title, ["faux-wood"]):
        return None
    if has_slug_term(title, ["heritage", "sample", "mantel", "kit", "hardware", "4-sided", "end-cap"]):
        return None
    dimensions = BEAM_DIMENSIONS.search(title)
    if not dimensions:
        return None
    first, second, length = [measure(dimensions[i], dimensions[i + 1]) for i in (1, 4, 7)]
    width, height = Fraction(int(code[3]), 10), Fraction(int(code[4]), 10)
    if ({first, second} != {width, height} or length != int(code[5]) or min(width, height, length) <= 0):
        return None
    if any(axis and value != (width if axis == "w" else height) for axis, value in [(dimensions[3], first), (dimensions[6], second)]):
        return None
    family, profile, reference = BEAM_PROFILES[sided]
    facts = {"Material": "High-density polyurethane", "Profile": profile,
             "Use": "Non-structural decoration", "Texture": texture.replace("-", " ").title()}
    sizes = {"Nominal outside width": inch_text(width), "Nominal outside height": inch_text(height),
             "Nominal length": inch_text(length)}
    return family, EKENA + reference, facts, sizes, (
        ("Ekena beam installation guide", BEAM_GUIDE), ("Ekena Millwork catalog", CATALOG + "#page=24"),
    )


def shutter_facts(title, model):
    if not has_slug_term(title, ["shutters", "shutter"]) or not has_slug_term(title, ["pair"]):
        return None
    if has_slug_term(title, ["sample", "hardware-kit", "hinge-kit"]):
        return None
    code = SHUTTER_MODEL.fullmatch(model)
    family = code[1] if code else ""
    if family == "ECC" and has_slug_term(title, ["enduracore", "endura-core"]) and has_slug_term(title, ["composite"]):
        line, source, material = "EnduraCore shutters", ENDURACORE, "High-density composite"
    elif ((family == "TFP" or LEGACY_TRUEFIT_MODEL.fullmatch(model))
          and has_slug_term(title, ["true-fit", "truefit"]) and has_slug_term(title, ["pvc"])):
        line, source, material = "TrueFit PVC shutters", TRUEFIT, "Expanded cellular PVC"
    elif LIFETIME_MODEL.fullmatch(model) and has_slug_term(title, ["vinyl"]) and has_slug_term(title, ["lifetime", "tailormade", "tailor-made"]):
        line, source, material = "Lifetime and TailorMade vinyl shutters", LIFETIME, "Vinyl"
    else:
        return None
    facts = {"Material": material, "Application": "Exterior"}
    sizes = {"Purchase unit": "Pair of shutters"}
    dimensions = PAIR_DIMENSIONS.search(title)
    if dimensions:
        a, b = measure(dimensions[1], dimensions[2]), measure(dimensions[4], dimensions[5])
        # Require either explicit width/height labels or an agreeing width/height model code.
        # TrueFit uses a whole-inch width code on some quarter-inch listings.
        if dimensions[3] == "h" or dimensions[6] == "w":
            a, b = b, a
        labeled = {dimensions[3], dimensions[6]} == {"w", "h"}
        lifetime = LIFETIME_SIZE_CODE.fullmatch(model)
        model_agrees = (
            code and a is not None and b == int(code[3]) and abs(a - int(code[2])) <= (Fraction(1, 4) if family == "TFP" else 0)
        ) or (lifetime and (a, b) == (int(lifetime[1]), int(lifetime[2])))
        if a and b and (labeled or model_agrees):
            sizes.update({"Listed shutter width": inch_text(a), "Listed shutter height": inch_text(b)})
    return line, source, facts, sizes, ()


def truefit_shutter_facts(title, model):
    code = TRUEFIT_STYLE_MODEL.fullmatch(model)
    if not code or code[1] not in TRUEFIT_FIXED_STYLES or not has_slug_term(title, ["shutters", "shutter"]):
        return None
    if has_slug_term(title, ["sample", "single-shutter", "1-pack", "hardware-kit", "hinge-kit", "vinyl", "polyurethane"]):
        return None
    if code[1] == "TFP001HF" and not has_slug_term(title, ["pair"]):
        return None
    style, terms = TRUEFIT_FIXED_STYLES[code[1]]
    if not all(has_slug_term(title, [term]) for term in terms):
        return None
    dimensions = shutter_dimensions(title, code[2], code[3], Fraction(1, 4))
    if not dimensions:
        return None
    width, height = dimensions
    sizes = {"Purchase unit": "Pair of shutters", "Listed shutter width": inch_text(width),
             "Listed shutter height": inch_text(height)}
    facts = {"Material": "Expanded cellular PVC", "Application": "Exterior", "Style": style,
             "Mounting": "Fixed, decorative"}
    if model == "TFP001CV18X033ST":
        sizes["Retailer material label"] = "Vinyl"
    return "TrueFit PVC fixed-mount shutters", EKENA + "Ekena-Millwork-Shutters-" + code[1], facts, sizes, ()


def match(database, manifest, beams_only=False, reviewed_shutters_only=False, truefit_only=False,
          decorative_millwork_only=False):
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    counts = Counter()
    groups = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        db.execute("PRAGMA query_only = ON")
        for number, original, existing in sitemap_matches(db, ["ekena-millwork-"]):
            if not original.lower().startswith("ekena-millwork-"):
                continue
            title, model = original.rsplit("-", 1)
            title = slug_words(title)
            model = model.upper()
            if decorative_millwork_only:
                matched = decorative_millwork_facts(title, model)
            elif truefit_only:
                matched = truefit_shutter_facts(title, model)
            elif reviewed_shutters_only:
                matched = reviewed_shutter_facts(title, model)
            else:
                matched = beam_facts(title, model)
                if not matched and not beams_only:
                    matched = shutter_facts(title, model) or reviewed_shutter_facts(title, model)
            if not matched:
                continue
            group, url, manufacturer, retail, additional = matched
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecs"] += 1
                continue
            if slug_words(prior.get("brand") or "Ekena Millwork") not in {"ekena", "ekena-millwork"} or (prior.get("model") or model).upper() != model:
                counts["retailRecordConflict"] += 1
                continue
            listing = f"https://www.homedepot.com/p/{number}"
            sources = [{"provider": PROVIDER, "url": url, "observedAt": now},
                       {"provider": "Home Depot product sitemap", "url": listing, "observedAt": now}]
            sources.extend({"provider": label, "url": source, "observedAt": now} for label, source in additional)
            specifications = [{"group": "Manufacturer family", "name": name, "value": value}
                              for name, value in manufacturer.items()]
            if decorative_millwork_only:
                specifications.append({"group": "Details", "name": "Millwork profile", "value": group})
            sizing_group = "Millwork clearance" if decorative_millwork_only else "Retailer variant"
            specifications.extend({"group": sizing_group, "name": name, "value": value} for name, value in retail.items())
            product = {"name": original.rsplit("-", 1)[0].replace("-", " "), "url": listing, "brand": "Ekena Millwork",
                       "department": "Moulding & Millwork", **prior, "internetNumber": str(number), "model": model,
                       "sources": (sources + prior.get("sources", []))[:20],
                       "specifications": specifications}
            out.write(json.dumps(product, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["specificationFields"] += len(product["specifications"])
            if reviewed_shutters_only or truefit_only:
                counts["rectangularWithDimensions"] += "Listed shutter height" in retail
                counts["archedWithDimensions"] += "Listed arched shutter height" in retail
            groups[group] += 1
    if not counts["matched"]:
        raise ValueError("No uncovered listings satisfy the documented family and variant checks.")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "families": groups, "manifest": str(manifest)}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("manifest", type=Path)
    filters = cli.add_mutually_exclusive_group()
    filters.add_argument("--beams-only", action="store_true", help="Match uncovered decorative L- and U-beams")
    filters.add_argument("--reviewed-shutters-only", action="store_true", help="Match reviewed real wood and faux wood shutters")
    filters.add_argument("--truefit-only", action="store_true", help="Match verified TrueFit PVC fixed-mount styles")
    filters.add_argument("--decorative-millwork-only", action="store_true", help="Match decorative gable pediments and rafter tails")
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.manifest, args.beams_only, args.reviewed_shutters_only,
                           args.truefit_only, args.decorative_millwork_only), indent=2))
