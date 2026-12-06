#!/usr/bin/env python3
"""Match dimensions from published Addison size codes to retailer variants."""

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


PROVIDER = "Home Depot Addison Rugs size-code cross-reference"
COLLECTIONS = {"ACN": "Chantille", "AMF": "Mayfield", "ADS": "Dream Shag", "ASB": "Sherpa Throw"}
FAMILY_TERM = {"ACN": "chantille", "AMF": "mayfield", "ADS": "dream-shag", "ASB": "sherpa-throw-blanket"}
SIZE_CODES = {
    "20X30": (20, 30, "Rectangle", {(24, 36)}),
    "30X46": (30, 46, "Rectangle", {(36, 48)}),
    "2X8": (27, 90, "Runner", {(24, 84), (24, 96)}),
    "3X5": (36, 60, "Rectangle", set()),
    "5X8": (60, 90, "Rectangle", {(60, 84), (60, 96)}),
    "8X10": (96, 120, "Rectangle", set()),
    "9X12": (108, 144, "Rectangle", set()),
    "10X14": (120, 168, "Rectangle", set()),
    "8RO": (96, 96, "Round", set()),
    "50X70": (50, 70, "Rectangle", set()),
}
# Each listing's specification table reports the width and length for the corresponding suffix.
REFERENCES = {
    "ACN": {
        "20X30": "345680908", "30X46": "345668259", "2X8": "345693372", "3X5": "345693339", "5X8": "345693330",
        "8X10": "338489825", "9X12": "345693361", "10X14": "345693388", "8RO": "345693374",
    },
    "AMF": {
        "20X30": "345792044", "30X46": "345792030", "2X8": "345792021", "3X5": "345792046", "5X8": "345754062",
        "8X10": "345792027", "9X12": "345792040", "10X14": "345792032", "8RO": "345792017",
    },
    "ADS": {
        "20X30": "345750593", "30X46": "345750577", "2X8": "345750601", "3X5": "345750584", "5X8": "345750608",
        "8X10": "345750594", "9X12": "345750606", "10X14": "345750590", "8RO": "345750586",
    },
    "ASB": {"50X70": "338224500"},
}
MODEL = re.compile(r"-((ACN|AMF|ADS|ASB)[0-9]+)([A-Z]{1,3})([0-9]+(?:X[0-9]+|RO))$", re.I)
MEASUREMENT = r"(?:(\d+)-ft(?:-(\d+)-in)?|(\d+)-in)"
TITLE_SIZE = re.compile(rf"(?<![0-9]-)(?:^|-){MEASUREMENT}-x-{MEASUREMENT}(?=-|$)")


def listed_dimensions(title):
    def inches(feet, extra, standalone):
        return 12 * int(feet or 0) + int(extra or standalone or 0)
    return {
        (inches(*size.groups()[:3]), inches(*size.groups()[3:]))
        for size in TITLE_SIZE.finditer(title)
    }


def facts_for(title, design, family, code):
    if not has_slug_term(title, [FAMILY_TERM[family]]) or not has_slug_term(title, [design.lower()]):
        return None
    if not has_slug_term(title, ["machine-washable"]) or has_slug_term(title, ["sample", "rug-pad", "set-of"]):
        return None
    if code not in REFERENCES[family]:
        return None
    width, length, shape, nominal_titles = SIZE_CODES[code]
    dimensions = listed_dimensions(title)
    if len(dimensions) != 1 or not dimensions.issubset({(width, length), *nominal_titles}):
        return None
    if family != "ASB" and (
            not has_slug_term(title, ["rug"])
            or (shape == "Runner") != has_slug_term(title, ["runner"])
            or (shape != "Round" and has_slug_term(title, ["round-rug", "round-area-rug"]))):
        return None

    specifications = {
        "Dimensions": {"Product Width (in.)": f"{width} in.", "Product Length (in.)": f"{length} in."},
        "Details": {"Collection": COLLECTIONS[family], "Material": "Polyester (100%)", "Care": "Machine washable"},
    }
    if family == "ASB":
        specifications["Details"].update({"Product type": "Throw Blanket", "Backing": "Sherpa"})
    else:
        specifications["Details"].update({"Flooring Product Type": "Area Rug", "Shape": shape, "Construction": "Machine-made"})
    if family == "ACN":
        specifications["Dimensions"].update({"Pile Height (in.)": "0.19 in.", "Product Thickness (in.)": "0.19 in."})
        specifications["Details"]["Indoor / Outdoor"] = "Indoor and outdoor"
    return specifications, dimensions != {(width, length)}


def match(database, manifest):
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    statistics = Counter()
    collections = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        for number, original, existing in sitemap_matches(db, ["addison-rugs-"]):
            slug = slug_words(original)
            model_match = MODEL.search(slug)
            if not slug.startswith("addison-rugs-") or not model_match:
                continue
            design, family, color, code = (part.upper() for part in model_match.groups())
            parsed = facts_for(slug[:model_match.start()], design, family, code)
            if not parsed:
                statistics["unverifiedTitleOrCode"] += 1
                continue
            fields, used_nominal_title = parsed
            prior = json.loads(existing) if existing else {}
            model = design + color + code
            if prior.get("specifications"):
                statistics["alreadyHasSpecifications"] += 1
                continue
            if (slug_words(prior.get("brand") or "Addison Rugs") != "addison-rugs"
                    or slug_words(prior.get("model") or model) != model.lower()):
                statistics["priorIdentityConflict"] += 1
                continue
            url = f"https://www.homedepot.com/p/{original}/{number}"
            example = REFERENCES[family][code]
            sources = [{"url": url, "provider": "Home Depot variant identity", "observedAt": now},
                       {"url": f"https://www.homedepot.com/p/{example}", "provider": PROVIDER, "observedAt": now}]
            specs = [{"group": group, "name": name, "value": value}
                     for group, values in fields.items() for name, value in values.items()]
            record = {
                "name": MODEL.sub("", original).replace("-", " "), "url": url, "brand": "Addison Rugs",
                "department": "Home Decor" if family == "ASB" else "Flooring",
                **prior, "internetNumber": str(number), "model": model, "specifications": specs,
                "sources": (sources + prior.get("sources", []))[:20],
            }
            out.write(json.dumps(record) + "\n")
            statistics["matched"] += 1
            statistics["specificationFields"] += len(specs)
            statistics["nominalTitles"] += used_nominal_title
            collections[COLLECTIONS[family]] += 1
    if not statistics["matched"]:
        raise ValueError("No uncovered Addison products matched published size codes.")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": statistics, "collections": collections, "manifest": str(manifest)}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.manifest), indent=2))
