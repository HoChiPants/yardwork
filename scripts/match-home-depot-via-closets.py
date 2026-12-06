#!/usr/bin/env python3
"""Save model-specific VIA Closets dimensions and components from Home Depot listings."""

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


BRAND = "VIA Closets"
INSTALLATION = "https://viaclosets.com/brand/installation-videos"
SYSTEM = re.compile(
    r"^via-closets-(\d+(?:-\d+)?)-in-w-(tranquil-white|natural-oak|grey-oak)-"
    r"(.+)-wood-closet-system-(via-\d{4}-\d{1,5}x)$"
)
ACCESSORY = re.compile(r"^via-closets-(.+)-(trc-[ap]-[a-z0-9]+(?:-[a-z0-9]+){1,5})$")
DIMENSION = re.compile(r"(?:^|-)(\d{1,2}(?:-\d{1,2})?)-in-([whdl])(?=-|$)")
LEADING_MEASUREMENT = re.compile(r"^(?:premium-|classic-)?(\d{1,2}(?:-\d{1,2})?)-?in-")
AXIS_LABELS = {"w": "width", "h": "height", "d": "depth", "l": "length"}
COMPONENTS = {
    "Closet rods": r"(?:clothing-)?rods?",
    "Shelves": r"shelf|shelves",
    "Shoe shelves": r"shoe-shel(?:f|ves)",
    "Reveal drawers": r"reveal-drawers?",
    "Shaker drawers": r"shaker-drawers?",
    "Slab drawers": r"slab-drawers?",
}
FINISHES = {"tranquil-white": "Tranquil White", "natural-oak": "Natural Oak", "grey-oak": "Grey Oak"}
MOUNTS = {"wall-mount": "Wall mount", "floor-mount": "Floor mount", "freestanding": "Freestanding"}
ACCESSORIES = (
    ("hanging-closet-rod", "Closet rod"),
    ("sliding-basket", "Sliding basket"),
    ("hamper", "Hamper"),
    ("mirror", "Closet mirror"),
    ("shoe-fence-rail", "Shoe fence rail"),
    ("pants-rack", "Pants rack"),
    ("tie-rack", "Tie rack"),
    ("belt-rack", "Belt rack"),
    ("ironing-board", "Ironing board"),
    ("shoe-rack", "Shoe rack"),
    ("power-driver", "LED power driver"),
)


def inches(value):
    return f"{Decimal(value.replace('-', '.')).normalize():f} in."


def system_fields(match):
    size, finish, title, key = match.groups()
    width = Decimal(size.replace("-", "."))
    if not 18 <= width <= 240:
        return None
    mounts = [label for term, label in MOUNTS.items() if has_slug_term(title, [term])]
    if len(mounts) != 1:
        return None
    if has_slug_term(title, ["l-shape", "u-shape", "corner"]):
        layout = "L-shaped" if has_slug_term(title, ["l-shape"]) else "Corner or U-shaped"
    elif has_slug_term(title, ["tower-unit"]):
        layout = "Tower unit"
    elif has_slug_term(title, ["reach-in"]):
        layout = "Straight reach-in"
    else:
        layout = None
    details = {"Product type": "Wood closet system", "Listed finish": FINISHES[finish], "Listed mount": mounts[0]}
    if layout:
        details["Listed layout"] = layout
    doors = [style for style in ("Glass", "Slab", "Shaker") if has_slug_term(title, [f"{style.lower()}-doors", f"{style.lower()}-door"])]
    if doors:
        details["Listed door style"] = ", ".join(doors)
    elif has_slug_term(title, ["with-door", "w-door", "with-doors", "w-doors"]):
        details["Listed door"] = "Included"
    components = {}
    for label, pattern in COMPONENTS.items():
        amounts = re.findall(rf"(?:^|-)(\d{{1,2}})-(?:{pattern})(?=-|$)", title)
        if len(amounts) == 1 and 0 < int(amounts[0]) <= 40:
            components[label] = int(amounts[0])
    fields = {"Details": details, "Listed dimensions": {"Listed system width": inches(size)}}
    if components:
        fields["Listed components"] = {name: str(value) for name, value in components.items()}
    if layout in {"Tower unit", "Straight reach-in"}:
        fields["Closet wall comparison"] = {"Listed straight wall span": inches(size)}
    return key.upper(), fields


def accessory_fields(match):
    title, key = match.groups()
    kind = next((label for term, label in ACCESSORIES if has_slug_term(title, [term])), None)
    if not kind:
        return None
    details = {"Product type": kind}
    finish = next((label for label in ("Matte black", "Satin aluminum", "Satin metal", "Chrome")
                   if has_slug_term(title, [slug_words(label)])), None)
    if finish:
        details["Listed finish"] = finish
    if kind == "Closet rod" and has_slug_term(title, ["led"]):
        details["Listed lighting"] = "LED"
        if has_slug_term(title, ["pir-motion-sensor"]):
            details["Listed control"] = "PIR motion sensor"
        elif has_slug_term(title, ["remote-controlled"]):
            details["Listed control"] = "Remote"
        if has_slug_term(title, ["power-supply-included"]):
            details["Listed power supply"] = "Included"
        elif has_slug_term(title, ["power-supply-sold-separately"]):
            details["Listed power supply"] = "Sold separately"
    sizes = {}
    for size, axis in DIMENSION.findall(title):
        label = f"Listed {AXIS_LABELS[axis]}"
        if label in sizes:
            return None
        sizes[label] = inches(size)
    if not sizes and (leading := LEADING_MEASUREMENT.match(title)):
        sizes["Listed rod length" if kind == "Closet rod" else "Listed size"] = inches(leading[1])
    if kind == "LED power driver":
        power = re.search(r"-(18|96)-watt-", title)
        if not power or not key.endswith(f"-{power[1]}w"):
            return None
        details["Listed power"] = f"{power[1]} W"
    elif not sizes:
        return None
    return key.upper(), {"Details": details, "Listed dimensions": sizes}


def reviewed_rows(path):
    rows = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        row = json.loads(line)
        if row["internetNumber"] in rows:
            raise ValueError(f"Duplicate exact review for {row['internetNumber']}")
        rows[row["internetNumber"]] = row
    return rows


def attach_review(review, model, fields):
    if review["model"] != model:
        raise ValueError(f"Reviewed VIA model differs from {model}")
    table = review["fields"]
    title_width = fields["Listed dimensions"].get("Listed system width") or fields["Listed dimensions"].get("Listed width")
    if title_width and table["Product width"] != title_width:
        fields.pop("Closet wall comparison", None)
        table = {**table, "Dimension review": "Product width differs from the listing title"}
    if "depthReview" in review:
        table = {**table, "Depth review": review["depthReview"]}
    fields["Retailer specification table"] = table


def match_catalog(database, manifest, review_file):
    reviews = reviewed_rows(review_file)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    counts, types, rejected, used_reviews = Counter(), Counter(), Counter(), set()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        for number, original, existing in sitemap_matches(db, ("via-closets-",)):
            slug = slug_words(original)
            if not slug.startswith("via-closets-"):
                continue
            counts["brandListings"] += 1
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            if system := SYSTEM.fullmatch(slug):
                row = system_fields(system)
            elif accessory := ACCESSORY.fullmatch(slug):
                row = accessory_fields(accessory)
            else:
                row = None
            if not row:
                rejected["unresolvedListing"] += 1
                continue
            model, fields = row
            if (slug_words(prior.get("brand") or BRAND) != "via-closets"
                    or slug_words(prior.get("model") or model) != slug_words(model)):
                rejected["priorIdentityConflict"] += 1
                continue
            number = str(number)
            url = f"https://www.homedepot.com/p/{original}/{number}"
            sources = [{"url": url, "provider": "Home Depot exact listing", "observedAt": now}]
            documents = list(prior.get("documents", []))
            additions = []
            if system:
                additions.append({"name": "VIA Closets installation videos", "url": INSTALLATION})
            if review := reviews.get(number):
                attach_review(review, model, fields)
                used_reviews.add(number)
                additions.extend(review.get("documents", []))
            for document in additions:
                if not any(item["url"] == document["url"] for item in documents):
                    documents.append(document)
            specs = [{"group": group, "name": name, "value": value}
                     for group, pairs in fields.items() for name, value in pairs.items()]
            product = {
                "name": original[:-(len(model) + 1)].replace("-", " "), "url": url,
                "department": "Storage & Organization", **prior, "internetNumber": number, "brand": BRAND,
                "model": prior.get("model") or model, "specifications": specs,
                "sources": (sources + prior.get("sources", []))[:20],
            }
            if documents:
                product["documents"] = documents[:50]
            out.write(json.dumps(product, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["specificationFields"] += len(specs)
            counts["wallWidthComparisons"] += "Closet wall comparison" in fields
            types[fields["Details"]["Product type"]] += 1

    if not counts["matched"]:
        raise ValueError("No uncovered VIA Closets listings matched")
    with payload.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "VIA Closets listing dimensions and components",
                                    "deliveredAt": now, "files": [{"kind": "products", "path": payload.name,
                                                                   "sha256": digest}]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "types": types, "unmatched": rejected, "exactReviews": sorted(used_reviews)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--reviewed", type=Path, default=Path(__file__).with_name("home-depot-reviewed-via-closets.jsonl"))
    args = parser.parse_args()
    print(json.dumps(match_catalog(args.database, args.manifest, args.reviewed), indent=2))
