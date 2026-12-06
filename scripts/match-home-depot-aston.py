#!/usr/bin/env python3
"""Match Aston shower and tub variants to the Home Depot sitemap."""

import argparse
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
from decimal import Decimal
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


BRAND = "Aston"
COLLECTION = "https://www.astonbath.com/products/"
MODEL = re.compile(
    r"-(((?:sdr|sen|tdr)\d{3})(?:fruw|wfez|ez|f)?-(?:(?:uc|tr|trl|trr)-)?"
    r"(ch|ss|mb|bg|orb|nbr)-(\d{2,7})(?:-10)?(?:-[lrm])?)$"
)
LEGACY_MODEL = re.compile(r"-((sen\d{3})f?-(\d{2})-(ch|ss|mb|bg|orb|nbr)-10)$")
FAMILIES = {
    "sdr960": ("Belmore GS", "belmore-gs-shower-doors-sdr960-belmore-gs"),
    "sdr965": ("Belmore", "belmore-shower-doors-sdr965-belmore"),
    "sdr978": ("Langham", "langham-shower-doors-sdr978-langham"),
    "sdr984": ("Coraline", "coraline-shower-doors-sdr984-coraline"),
    "sdr985": ("Nautis", "nautis-shower-doors-sdr985-nautis"),
    "sdr990": ("Nautis GS", "nautis-gs-shower-doors-sdr990-nautis-gs"),
    "sdr996": ("Elyse", None),
    "sdr997": ("Kinkade", "kinkade-shower-doors-sdr997-kinkade"),
    "sen962": ("Bromley GS", "bromley-gs-shower-enclosures-sen962-bromley-gs"),
    "sen967": ("Bromley", "bromley-shower-enclosures-sen967-bromley"),
    "sen979": ("Langham", None),
    "sen984": ("Coraline", "coraline-shower-enclosures-sen984-coraline"),
    "sen987": ("Avalux", "avalux-shower-enclosures-sen987-avalux"),
    "sen992": ("Avalux GS", "avalux-gs-shower-enclosures-sen992-avalux-gs"),
    "sen961": ("Merrick GS", None),
    "sen966": ("Merrick", None),
    "sen986": ("Neoscape", None),
    "sen988": ("Aquadica", None),
    "sen989": ("Vanora", None),
    "sen991": ("Neoscape GS", None),
    "sen993": ("Aquadica GS", None),
    "sdr950": ("Madox", None),
    "sdr976": ("Moselle", None),
    "sen976": ("Moselle", None),
    "tdr976": ("Moselle", None),
    "sdr977": ("Rivage", None),
    "sdr981": ("ZenArch", None),
    "tdr960": ("Belmore GS", None),
    "tdr965": ("Belmore", None),
    "tdr978": ("Langham", None),
    "tdr984": ("Coraline", None),
}
FINISHES = {
    "bg": "Brushed gold", "ch": "Polished chrome", "mb": "Matte black",
    "nbr": "New bronze", "orb": "Oil-rubbed bronze", "ss": "Stainless steel",
}
MEASURE = r"\d{2}(?:-(?:0625|125|1875|25|3125|375|4375|5|5625|625|6875|75|8125|875|9375))?"
UNIT = r"(?:-?in)?"
SIZE = re.compile(
    rf"(?:^|-)({MEASURE}){UNIT}(?:-(?:to-)?({MEASURE}){UNIT})?(?:-w)?"
    rf"-x-?({MEASURE}){UNIT}(?:-d)?(?:(?:-x-?|-(?={MEASURE}-?in))({MEASURE}){UNIT})?"
    r"(?:-h)?(?=-|$)"
)
SHOWER_TYPE = {"sdr": "Alcove shower door", "sen": "Shower enclosure", "tdr": "Bathtub door"}
SIZE_MODELS_WITH_VERIFIED_NOMINAL_DEPTH = {"sen962", "sen967", "sen987", "sen992"}


def number(text):
    return Decimal(text.replace("-", "."))


def inches(value):
    return f"{Decimal(value).normalize():f} in."


def listed_action(title):
    if has_slug_term(title, ["double-bypass"]):
        return "Double bypass sliding"
    for term in ("sliding", "hinged", "pivot", "fixed"):
        if has_slug_term(title, [term]):
            return term.capitalize()


def listed_glass(title):
    if has_slug_term(title, ["ultra-bright-frosted-glass", "ultra-bright-frosted"]):
        return "Ultra-bright frosted glass"
    if has_slug_term(title, ["frosted-glass", "frosted"]):
        return "Frosted glass"
    if has_slug_term(title, ["clear-glass", "with-clear"]):
        return "Clear glass"


def model_width(code, height):
    # Kinkade half-inch SKUs insert a 5 before the two-digit height code.
    return Decimal(code[:2]) + (Decimal("0.5") if len(code) == 5 and code[2:] == f"5{height:g}" else 0)


def identify(original):
    slug = slug_words(original)
    if not slug.startswith("aston-"):
        return None, "nonAston"
    model = MODEL.search(slug)
    legacy = LEGACY_MODEL.search(slug) if not model else None
    if model:
        key, family_code, finish, size_code = model.groups()
    elif legacy:
        key, family_code, size_code, finish = legacy.groups()
        model = legacy
    else:
        return None, "unrecognizedModel"
    if family_code not in FAMILIES:
        return None, "unrecognizedModel"
    title = slug[:model.start()]
    if not has_slug_term(title, ["shower", "tub", "bathtub"]):
        return None, "nonDoorModel"
    series, manufacturer = FAMILIES[family_code]
    avalos_alias = family_code in {"sen987", "sen992"} and has_slug_term(title, ["avalos"])
    if not has_slug_term(title, [slug_words(series.split()[0]), slug_words(series).replace("-", "")]):
        # Some retailer titles start with size and use no collection name.
        other_names = {slug_words(name.split()[0]) for name, _ in FAMILIES.values()} - {slug_words(series.split()[0])}
        if not avalos_alias and has_slug_term(title, other_names | {"kamaya", "avalos"}):
            return None, "familyConflict"
    dimensions = SIZE.findall(title)
    if len(dimensions) != 1:
        return None, "unresolvedDimensions"
    first, high, second, third = dimensions[0]
    width = number(high or first)
    minimum = number(first) if high else None
    height = number(third or second)
    depth = number(second) if third else None
    nominal = model_width(size_code, height)
    if not (18 <= width <= 90 and 55 <= height <= 85 and abs(width - nominal) <= 1):
        return None, "dimensionConflict"
    if minimum is not None and not (18 <= minimum < width and width - minimum <= 6):
        return None, "rangeConflict"
    if depth is not None and not (22 <= depth <= 65):
        return None, "depthConflict"
    if depth is not None and family_code in SIZE_MODELS_WITH_VERIFIED_NOMINAL_DEPTH and abs(depth - Decimal(size_code[-2:])) > 1:
        return None, "modelDepthConflict"

    # Look up the manufacturer collection matching the product generation.
    xl = has_slug_term(title, ["xl", f"{slug_words(series)}xl"]) or height in (70, 80)
    if xl:
        manufacturer = {
            "sdr965": "belmore-xl-shower-doors-sdr965-belmore-xl",
            "sdr978": "langham-xl-shower-doors-sdr978-langham-xl",
            "sdr984": "coraline-xl-shower-doors-sdr984-coraline-xl",
            "sdr996": "elyse-xl-shower-doors-sdr996-elyse-xl",
            "sdr997": "kinkade-xl-shower-doors-sdr997-kinkade-xl",
            "sen979": "langham-xl-shower-enclosures-sen979-langham-xl",
            "sen984": "coraline-xl-shower-enclosures-sen984-coraline-xl",
        }.get(family_code)
    if has_slug_term(title, ["pure"]):
        manufacturer = "coraline-pure-shower-doors-sdr984-coraline-pure" if family_code == "sdr984" else None
    series = series + (" XL" if xl else "") + (" Pure" if has_slug_term(title, ["pure"]) else "")
    specs = {"Listed height": inches(height)}
    if minimum is None:
        specs["Listed width"] = inches(width)
    else:
        specs.update({"Listed minimum width": inches(minimum), "Listed maximum width": inches(width)})
    if depth is not None:
        specs["Listed depth"] = inches(depth)
    details = {"Series": series, "Installation type": SHOWER_TYPE[family_code[:3]], "Hardware finish": FINISHES[finish]}
    options = {
        "Retailer series name": "Avalos GS" if avalos_alias and has_slug_term(title, ["avalos-gs"]) else
            "Avalos" if avalos_alias else None,
        "Listed door action": listed_action(title),
        "Listed glass": listed_glass(title),
        "Listed glass treatment": "StarCast" if has_slug_term(title, ["starcast", "star-cast"]) else None,
        "Listed frame": "Frameless" if has_slug_term(title, ["frameless"]) else None,
        "Listed shape": "Neo-angle" if has_slug_term(title, ["neo-angle"]) else
            "Corner" if has_slug_term(title, ["corner"]) else None,
        "Listed shelves": "Integrated glass shelving" if has_slug_term(title, ["shelves", "shelving"]) else None,
    }
    details.update({name: value for name, value in options.items() if value})
    if key.endswith(("-r", "-l")) and key.split("-")[1] not in {"tr", "trl", "trr"}:
        hand = key[-1]
        if has_slug_term(title, ["right" if hand == "r" else "left"]):
            details["Listed opening hand"] = "Right" if hand == "r" else "Left"
    fields = {"Details": details, "Dimensions": specs}
    if (family_code == "sdr997" and minimum is not None and width - minimum == Decimal("0.5")
            and (width + minimum) / 2 == nominal and height in (72, 80)
            and details.get("Listed door action") == "Hinged"):
        attach_opening(fields, minimum, width)
    if (family_code in {"sdr960", "sdr965"} and minimum == nominal - Decimal("0.75")
            and width == nominal + Decimal("0.25") and height in (72, 80)
            and details.get("Listed door action") in {"Hinged", "Pivot"}):
        attach_opening(fields, minimum, width)
    return (key, manufacturer, fields), None


def attach_opening(fields, minimum, maximum, threshold=None):
    labels = {
        "Width check": "Hinged width range" if threshold is None else "Sliding width and flat threshold",
        "Minimum opening width": inches(minimum),
        "Maximum opening width": inches(maximum),
    }
    if threshold is not None:
        labels["Published minimum flat threshold width"] = inches(threshold)
    fields["Finished opening"] = labels


def reviewed_products(path):
    result = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        row = json.loads(line)
        number = row["internetNumber"]
        if number in result:
            raise ValueError(f"Duplicate Aston review for {number}.")
        result[number] = row
    return result


def match_catalog(database, manifest, review_file):
    reviews = reviewed_products(review_file)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    counts, series_counts, reasons = Counter(), Counter(), Counter()
    matched_reviews = set()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        for internet_number, slug, existing in sitemap_matches(db, ("aston-",)):
            if not slug_words(slug).startswith("aston-"):
                continue
            counts["brandListings"] += 1
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            identification, reason = identify(slug)
            if not identification:
                reasons[reason] += 1
                continue
            key, family_source, fields = identification
            if slug_words(prior.get("brand") or BRAND) != "aston" or slug_words(prior.get("model") or key) != key:
                reasons["priorIdentityConflict"] += 1
                continue
            internet_number = str(internet_number)
            url = f"https://www.homedepot.com/p/{slug}/{internet_number}"
            sources = [{"url": url, "provider": "Home Depot exact listing", "observedAt": now}]
            documents = list(prior.get("documents", []))
            model = prior.get("model")
            if family_source:
                sources.append({"url": COLLECTION + family_source, "provider": "Aston collection specifications", "observedAt": now})
            if review := reviews.get(internet_number):
                model = review["model"]
                if slug_words(model) != key:
                    raise ValueError(f"Reviewed Aston model does not match the retailer listing {internet_number}.")
                matched_reviews.add(internet_number)
                if review["fields"]:
                    fields["Reviewed specifications"] = review["fields"]
                if opening := review.get("opening"):
                    expected = dict(zip(("Listed minimum width", "Listed maximum width"), map(inches, opening)))
                    if any(fields["Dimensions"].get(label) != value for label, value in expected.items()):
                        raise ValueError(f"Reviewed opening differs from the Aston listing title for {internet_number}.")
                    attach_opening(fields, *opening, threshold=review.get("threshold"))
                if conflict := review.get("retailerConflict"):
                    fields.pop("Finished opening", None)
                    fields["Retailer highlights"] = {"Conflicting stated opening range": conflict}
                    counts["openingConflicts"] += 1
                if manufacturer_link := review.get("manufacturer"):
                    provider = "Aston exact model specifications" if slug_words(model) in slug_words(manufacturer_link) else "Aston collection specifications"
                    sources.append({"url": manufacturer_link, "provider": provider, "observedAt": now})
                for name, key_name in (("Aston installation manual", "guide"), ("Aston dimensional drawing", "drawing")):
                    if link := review.get(key_name):
                        if not any(document["url"] == link for document in documents):
                            documents.append({"name": name, "url": link})
            if not model:
                fields["Details"]["Model identifier in listing URL"] = key.upper()
            specifications = [{"group": group, "name": name, "value": value}
                              for group, entries in fields.items() for name, value in entries.items()]
            product = {
                "name": slug[:-(len(key) + 1)].replace("-", " "), "url": url, "brand": BRAND,
                "department": "Bath", **prior, "internetNumber": internet_number,
                **({"model": model} if model else {}),
                "sources": (sources + prior.get("sources", []))[:20], "specifications": specifications,
            }
            if documents:
                product["documents"] = documents[:50]
            out.write(json.dumps(product) + "\n")
            counts["matched"] += 1
            counts["specificationFields"] += len(specifications)
            counts["withCollectionEvidence"] += family_source is not None
            counts["openingChecks"] += "Finished opening" in fields
            series_counts[fields["Details"]["Series"]] += 1

    if not counts["matched"]:
        raise ValueError("No uncovered Aston listings matched.")
    with payload.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "Aston shower and bathtub specifications", "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "series": series_counts, "reasons": reasons,
            "exactReviews": sorted(matched_reviews), "manifest": str(manifest)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--reviewed", type=Path, default=Path(__file__).with_name("home-depot-reviewed-aston.jsonl"))
    args = parser.parse_args()
    print(json.dumps(match_catalog(args.database, args.manifest, args.reviewed), indent=2))
