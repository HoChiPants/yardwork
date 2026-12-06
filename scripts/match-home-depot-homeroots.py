#!/usr/bin/env python3
"""Match HomeRoots models and retain listed and manufacturer measurements separately."""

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
from urllib.parse import urlsplit
from xml.etree import ElementTree

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words
from home_depot_rug_matching import compatible_dimensions, ink, title_size


BRAND = "HomeRoots"
ORIGIN = "https://www.homeroots.co"
DIRECTORY_PROVIDER = "HomeRoots exact model directory"
MODEL = re.compile(r"-((?:2000)?(\d{6}))$")
PRODUCT_PATH = re.compile(r"/inventory/(\d{6})/[a-z0-9-]{1,300}")
MULTIPLE = r"(?:[2-9]|[1-9]\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)"
SET = re.compile(rf"(?:^|-)(?:set-of-{MULTIPLE}|{MULTIPLE}-(?:piece|pack)|(?:bedroom|dining|living-room|furniture|sheet|quilt|bedding|patio)-set)(?:-|$)")
AREA_RUG = "Area rug"
FURNITURE = "Furniture"
WALL = "Wall decor"
FAMILIES = {
    AREA_RUG: ("area-rug", "runner-rug", "accent-rug", "scatter-rug", "round-rug"),
    "Rug pad": ("rug-pad",),
    "Mat": ("door-mat", "doormat", "floor-mat", "bath-mat"),
    FURNITURE: (
        "nightstand", "bedside-table", "end-table", "side-table", "coffee-table", "dining-table", "console-table",
        "sofa-table", "kitchen-table", "accent-table", "writing-desk", "computer-desk", "office-desk", "desks",
        "bookcase", "book-shelf", "bookshelf", "sideboard", "armoire", "storage-cabinet", "accent-cabinet",
        "file-cabinet", "display-cabinet", "bar-cabinet", "cabinet", "dresser", "chest-of-drawers", "ottoman",
        "loveseat", "sofa", "sectional", "accent-chair", "dining-chair", "bar-stool", "counter-stool",
        "platform-bed", "panel-bed", "storage-bed", "daybed", "tv-stand", "storage-bench", "entryway-bench",
    ),
    WALL: ("wall-art", "wall-decor", "architectural-decor", "graphic-print", "art-print",
           "picture-frame", "photo-frame", "wall-mirror", "vanity-mirror", "wall-clock"),
    "Lighting": ("table-lamp", "floor-lamp", "chandelier", "pendant-light", "wall-sconce", "ceiling-light"),
    "Bedding": ("sheet-set", "comforter", "bedding", "duvet", "quilt", "blanket", "bedspread", "pillowcase"),
    "Pillow or cushion": ("throw-pillow", "cushion", "decorative-pillow", "pillow-cover"),
    "Planter": ("planter", "plant-pot"),
    "Tabletop decor": ("vase", "figurine", "sculpture", "bowl", "hurricane", "serving-tray",
                      "candle-holder", "basket", "decorative-bottle", "tabletop"),
    "Seasonal decor": ("christmas-tree", "tree-collar", "christmas", "holiday"),
    "Curtain": ("curtain", "drape", "valance"),
}
MATERIALS = (
    "Engineered wood", "Manufactured wood", "Solid wood", "Stainless steel", "Wrought iron",
    "Polypropylene", "Polyester", "Viscose", "Wool", "Jute", "Cotton", "Linen", "Cowhide",
    "Sheepskin", "Leather", "Acrylic", "Vinyl", "Rubber", "Resin", "Ceramic", "Marble", "Glass",
    "Bamboo", "Rattan", "Aluminum", "Wood", "Steel",
)
COLORS = ("Black", "White", "Ivory", "Beige", "Tan", "Gray", "Brown", "Gold", "Silver",
          "Blue", "Navy", "Teal", "Green", "Pink", "Purple", "Red", "Orange", "Yellow")
TITLE_FOOT_LABEL = re.compile(r"(?:^|-)(\d{1,2})-x-(\d{1,2})(?=-|$)")
TITLE_SHARED_RUG_FT = re.compile(r"(?:^|-)(\d{1,2})-x-(\d{1,2})-ft(?=-|$)")
TITLE_ROUND_RUG = re.compile(r"(?:^|-)(\d{1,2})-ft-round(?:-|$)")
TITLE_DIMENSION = re.compile(r"(?:^|-)(\d{1,3}(?:-\d{1,2})?)-(in|ft)(?:-([hwdl]))?(?=-|$)")
AXIS_NAMES = {"h": "height", "w": "width", "d": "depth", "l": "length"}


def category(title):
    for label in ("Rug pad", "Lighting"):
        if has_slug_term(title, FAMILIES[label]):
            return label
    return next((label for label, terms in FAMILIES.items() if has_slug_term(title, terms)), None)


def sitemap_products(folder):
    manifest = json.loads((folder / "sitemap-capture.json").read_text(encoding="utf-8"))
    products = {}
    duplicates = set()
    for page in manifest["pages"]:
        if not re.fullmatch(r"https://www\.homeroots\.co/sitemap_product\d+\.xml", page["url"]):
            raise ValueError(f"Unexpected directory URL {page['url']}")
        payload = (folder / page["file"]).read_bytes()
        if hashlib.sha256(payload).hexdigest() != page["sha256"]:
            raise ValueError(f"Invalid sitemap checksum for {page['file']}")
        xml = ElementTree.fromstring(gzip.decompress(payload))
        urls = [t.text for t in xml.iter() if t.tag.endswith("}loc")]
        if len(urls) != page["urls"]:
            raise ValueError(f"Unexpected sitemap row count for {page['file']}")
        for url in urls:
            parsed = urlsplit(url)
            match = PRODUCT_PATH.fullmatch(parsed.path)
            if parsed.scheme != "https" or parsed.netloc != "www.homeroots.co" or not match:
                continue
            ocid = match[1]
            entry = (url, parsed.path.rsplit("/", 1)[1])
            if ocid in products and products[ocid] != entry:
                duplicates.add(ocid)
            products[ocid] = entry
    for ocid in duplicates:
        products.pop(ocid)
    return products, manifest["observedAt"]


def captures(path):
    results = {}
    with path.open(encoding="utf-8") as receipt:
        for line in receipt:
            row = json.loads(line)
            if row["status"] != "observed":
                continue
            expected = urlsplit(row["url"])
            model = PRODUCT_PATH.fullmatch(expected.path)
            if not model or model[1] != row["model"] or expected.netloc != "www.homeroots.co" or expected.scheme != "https":
                raise ValueError(f"Invalid model capture {row['model']}")
            results[row["model"]] = row
    return results


def color_terms(title):
    title = title.replace("grey", "gray")
    return [name for name in COLORS if has_slug_term(title, [slug_words(name)])]


def material_terms(title):
    phrases = title
    values = []
    for name in MATERIALS:
        key = slug_words(name)
        if has_slug_term(phrases, [key]):
            values.append(name)
            phrases = ("-" + phrases + "-").replace(f"-{key}-", "-").strip("-")
    return values


def rug_nominal(title):
    sizes = title_size(title)
    if sizes:
        return sizes
    shared = TITLE_SHARED_RUG_FT.findall(title)
    if len(shared) == 1:
        return tuple((int(side) * 12, 6) for side in shared[0])
    if found := TITLE_ROUND_RUG.search(title):
        axis = (int(found[1]) * 12, 6)
        return axis, axis


def title_fields(title, group):
    details = {}
    fields = {"Details": details}
    if group:
        details["Product type"] = group
    terms = color_terms(title)
    if terms:
        details["Listed color terms"] = ", ".join(terms)
    terms = material_terms(title)
    if terms:
        details["Listed material terms"] = ", ".join(terms)
    if group == AREA_RUG:
        details["Flooring Product Type"] = "Area Rug"
        for shape in ("Round", "Square", "Oval", "Rectangle", "Runner"):
            if has_slug_term(title, [shape.lower()]):
                details["Listed shape"] = shape
                break
        if nominal := rug_nominal(title):
            axes = tuple(Decimal(axis[0]) for axis in nominal)
            fields["Retailer listed dimensions"] = {
                "Listed rug width": ink(min(axes)), "Listed rug length": ink(max(axes)),
            }
        elif found := TITLE_FOOT_LABEL.search(title):
            fields["Retailer listed dimensions"] = {"Listed size label": f"{found[1]} × {found[2]}"}
    else:
        dimensions = {}
        measures = list(TITLE_DIMENSION.finditer(title))
        contiguous = 2 <= len(measures) <= 3 and all(
            title[first.end():second.start()] == "-x" for first, second in zip(measures, measures[1:])
        )
        if len(measures) == 1 or contiguous or len(measures) <= 3 and all(match[3] for match in measures):
            for index, match in enumerate(measures, 1):
                raw, unit, axis = match.groups()
                value = Decimal(raw.replace("-", ".")) * (12 if unit == "ft" else 1)
                if 0 < value <= 480:
                    label = f"Listed dimension {index}" if contiguous else "Listed size"
                    dimensions[f"Listed {AXIS_NAMES[axis]}" if axis else label] = ink(value)
        if dimensions:
            fields["Retailer listed dimensions"] = dimensions
    return fields


def verified_dimensions(entry, current_category, title, fields):
    source_title = slug_words(entry["title"])
    source_category = category(source_title)
    raw = entry.get("dimensions")
    if (not raw or source_category != current_category or not current_category or
            (SET.search(title) or SET.search(source_title))):
        return False, "unusable"
    height, width, depth = map(Decimal, raw)
    if not all(0 < value <= 480 for value in (height, width, depth)):
        return False, "outlying"
    labelled = fields.get("Retailer listed dimensions", {})
    if current_category == AREA_RUG:
        nominal = rug_nominal(title)
        if not (height >= 9 and width >= 9 and depth <= 3):
            return False, "outlying"
        if nominal and not compatible_dimensions(nominal, height, width):
            fields["Manufacturer description"] = {
                "Reported rug dimensions": " × ".join(map(ink, (height, width))),
                "Reported rug thickness": ink(depth),
            }
            return False, "size disagreement"
        fields["Dimensions"] = {
            "Product Width (in.)": ink(width),
            "Product Length (in.)": ink(height),
            "Product thickness (in.)": ink(depth),
        }
        return True, "rug"
    if current_category in {FURNITURE, WALL}:
        sizes = {"width": width, "height": height, "depth": depth}
        conflict = any(labelled.get(f"Listed {axis}") and abs(Decimal(labelled[f"Listed {axis}"][:-4]) - value) > 1
                       for axis, value in sizes.items())
        group = ("Furniture dimensions" if current_category == FURNITURE else "Wall decor dimensions") if not conflict else "Manufacturer description"
        fields[group] = {f"Published product {axis}": ink(value) for axis, value in sizes.items()}
        return not conflict, "size disagreement" if conflict else current_category.lower()
    fields["Manufacturer description"] = {"Reported dimensions (H × W × D)": " × ".join(map(ink, (height, width, depth)))}
    return True, "other"


def match_catalog(database, source_dir, captured, manifest):
    products, directory_date = sitemap_products(source_dir)
    reviews = captures(captured)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    counts, types, comparisons = Counter(), Counter(), Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        db.execute("PRAGMA query_only=ON")
        for internet_number, slug, previous in sitemap_matches(db, ("homeroots-",)):
            title_slug = slug_words(slug)
            if not title_slug.startswith("homeroots-"):
                continue
            prior = json.loads(previous) if previous else {}
            previous_specs = prior.get("specifications")
            previous_sources = prior.get("sources", [])
            directory_only = previous_specs and len(previous_sources) == 2 and previous_sources[1]["provider"] == DIRECTORY_PROVIDER
            if previous_specs and not directory_only:
                counts["alreadyHasSpecifications"] += 1
                continue
            counts["brandCandidates"] += 1
            match = MODEL.search(title_slug)
            if not match:
                counts["unrecognizedModel"] += 1
                continue
            model, ocid = match.groups()
            title = title_slug[:match.start()]
            row = reviews.get(ocid)
            if directory_only and not row:
                counts["awaitingExactProductPage"] += 1
                continue
            source = products.get(ocid)
            if not source and not row:
                counts["noSupplierIdentity"] += 1
                continue
            if (slug_words(prior.get("brand") or BRAND) != "homeroots"
                    or slug_words(prior.get("model") or model) != model):
                counts["priorIdentityConflict"] += 1
                continue
            current_category = category(title)
            manufacturer_type = category(source[1]) if source else category(slug_words(row["title"]))
            if current_category and manufacturer_type and current_category != manufacturer_type:
                counts["categoryConflict"] += 1
                continue
            fields = title_fields(title, current_category)
            if not any(fields.values()) and not current_category:
                counts["noUsableListedSpecifications"] += 1
                continue
            url = f"https://www.homedepot.com/p/{slug}/{internet_number}"
            observation = {"url": url, "provider": "Home Depot exact listing", "observedAt": now}
            supplier = {"url": row["url"] if row else source[0], "provider": "HomeRoots exact product" if row else
                        DIRECTORY_PROVIDER, "observedAt": row["observedAt"] if row else directory_date}
            if row:
                counts["withExactProductPage"] += 1
                verified, use = verified_dimensions(row, current_category, title, fields)
                if verified:
                    comparisons[use] += 1
                elif use == "size disagreement":
                    counts["dimensionDisagreements"] += 1
            if current_category == AREA_RUG and SET.search(title):
                fields["Details"].pop("Flooring Product Type", None)
            specifications = [{"group": group, "name": name, "value": value}
                              for group, values in fields.items() for name, value in values.items()]
            if not specifications:
                continue
            departments = {AREA_RUG: "Flooring", "Rug pad": "Flooring", "Mat": "Flooring", "Lighting": "Lighting"}
            out.write(json.dumps({
                "name": slug[:-(len(model) + 1)].replace("-", " "), "url": url,
                "department": departments.get(current_category, "Home Decor"), **prior, "brand": BRAND,
                "internetNumber": str(internet_number), "model": prior.get("model") or model,
                "specifications": specifications, "sources": ([observation, supplier] + prior.get("sources", []))[:20],
            }, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["enrichedPreviouslyMatched"] += bool(directory_only)
            counts["specificationFields"] += len(specifications)
            types[current_category or "Other"] += 1
            if (current_category == AREA_RUG and fields.get("Retailer listed dimensions", {}).get("Listed rug width")
                    and not fields.get("Dimensions") and not fields.get("Manufacturer description") and not SET.search(title)):
                counts["nominalRugComparisons"] += 1
    if not counts["matched"]:
        raise ValueError("No uncovered HomeRoots listings matched.")
    with payload.open("rb") as data:
        digest = hashlib.file_digest(data, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "HomeRoots catalog dimensions",
        "deliveredAt": now, "files": [{"kind": "products", "path": payload.name, "sha256": digest}]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "types": types, "directoryProducts": len(products), "observedModels": len(reviews),
            "manufacturerDimensionGroups": comparisons}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("source_dir", type=Path)
    cli.add_argument("captured", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    print(json.dumps(match_catalog(args.database, args.source_dir, args.captured, args.manifest), indent=2))
