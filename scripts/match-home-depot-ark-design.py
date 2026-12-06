#!/usr/bin/env python3
"""Record ARK Design door variants and verified per-model installation dimensions."""

import argparse
from collections import Counter, defaultdict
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


BRAND = "ARK DESIGN"
SITE = "https://arkdesignhome.com"
PREFIX = "ark-design-"
NUMBER = r"\d{2,3}(?:-(?:0625|125|1875|25|3125|375|4375|5|5625|625|6875|75|8125|875|9375))?"
SIZE = re.compile(rf"(?<!\d)({NUMBER})(?:-?in)?(?:-w)?-x-?({NUMBER})(?:-?in)?(?:-h)?(?=-|$)")
MAKER_SIZE = re.compile(r'(\d{2,3}(?:\.\d+)?)\s*(?:"|in)?\s*[x×]\s*(\d{2,3}(?:\.\d+)?)', re.I)
MODEL_PREFIX = re.compile(
    r"(?:pr|fr|frp|sb|sd|ds|dn|dnsc|bds?c?|bd[12]|dbd|dfm|fm|bf|bfd|"
    r"pdf|pksc|pk|fd\d{3}|rmd\d{3}[a-z0-9]*|smxz\d+[a-z]*|fhpnsetb)"
)
COLLECTIONS = {
    "Pocket door": "pocket-door",
    "Folding barn door kit": "bifold-barn-door",
    "Barn door": "barn-door",
    "Sliding barn door kit": "barn-door",
    "Barn door slab": "barn-door",
    "Closet bypass sliding door": "closet-sliding-door",
    "Sliding door": "closet-sliding-door",
    "Accordion door": "accordion-door",
    "Bifold closet door": "bifold-door",
    "Prehung interior": "slab-door",
    "Interior door with jamb kit": "slab-door",
    "French interior door": "french-door",
    "Door slab": "slab-door",
    "Patio door": "patio-doors",
    "Exterior door": "all-exterior-doors",
    "Security door": "security-doors",
    "Screen door": "screen-doors",
}
MAKER_TYPES = {
    "Barn Door": {"Sliding barn door kit", "Barn door slab", "Barn door"},
    "Bifold Barn Door": {"Folding barn door kit"},
    "Accordion Door": {"Accordion door"},
    "Bifold Door": {"Bifold closet door"},
    "Sliding Closet Door": {"Closet bypass sliding door", "Sliding door"},
    "Pocket Door": {"Pocket door"},
    "Double Bypass Pocket Door": {"Pocket door"},
    "Prehung Door": {"Prehung interior", "Interior door with jamb kit", "Door slab"},
    "Prehung French Door": {"Prehung interior", "Interior door with jamb kit", "French interior door"},
    "Patio Door": {"Patio door"},
    "Screen Door": {"Screen door"},
    "Security Door": {"Security door"},
}


def inches(value):
    return f"{Decimal(value).normalize():f} in."


def listed_core(title):
    kinds = {"solid-core": "Solid core", "hollow-core": "Hollow core"}
    matching = [label for term, label in kinds.items() if has_slug_term(title, (term,))]
    return matching[0] if len(matching) == 1 else None


def door_type(title):
    has = lambda *terms: has_slug_term(title, terms)
    if has("commercial-door"):
        return "Commercial door"
    if has("security-door"):
        return "Security door"
    if has("screen-door"):
        return "Screen door"
    if has("patio-door"):
        return "Patio door"
    if has("front-door", "exterior-door", "entry-door"):
        return "Exterior door"
    if has("pocket-door"):
        return "Pocket door"
    if has("accordion-door", "accordion-doors"):
        return "Accordion door"
    if has("barn-door", "barndoor"):
        if has("bi-fold", "bifold"):
            return "Folding barn door kit"
        if has("with-hardware", "with-door-hardware", "w-hardware", "with-installation-hardware"):
            return "Sliding barn door kit"
        return "Barn door slab" if has("slab", "slabs") else "Barn door"
    if has("cafe-door", "saloon-door"):
        return "Swinging cafe door"
    if has("bookcase-door"):
        return "Bookcase door"
    if has("bi-fold", "bifold"):
        return "Bifold closet door"
    if has("pre-hung", "prehung"):
        return "Prehung interior"
    if has("with-jamb", "with-frame-set", "with-quick-jamb", "with-quick-assemble-jamb", "kitwith-jamb",
           "w-separate-jamb", "with-separate-jamb", "with-pine-jamb", "with-primed-jamb", "with-split-jamb"):
        return "Interior door with jamb kit"
    if has("french-door", "french-doors"):
        return "French interior door"
    if has("closet-sliding-door", "sliding-closet-door", "bypass-sliding-door"):
        return "Closet bypass sliding door"
    if has("sliding-door"):
        return "Sliding door"
    if has("door-slab", "door-slabs"):
        return "Door slab"
    if has("interior-door", "interior-single-door", "interior-double-door"):
        return "Interior door"
    if has("single-hung-vinyl-window", "double-hung-vinyl-window", "sliding-vinyl-window", "fixed-vinyl-window"):
        return "Window"


def parse_title(slug):
    key = slug_words(slug)
    if not key.startswith(PREFIX):
        return None
    title = key[len(PREFIX):]
    sizes = size_set(title)
    if len(sizes) != 1 or not (installation := door_type(title)):
        return None
    width, height = next(iter(sizes))
    smallest_height = 18 if installation in {"Swinging cafe door", "Window"} else 46
    if not (12 <= width <= 240 and smallest_height <= height <= 144):
        return None
    details = {"Door installation": installation}
    materials = [label for term, label in (
        ("mdf", "MDF"), ("pine", "Pine"), ("steel", "Steel"), ("aluminum", "Aluminum"),
        ("pvc", "PVC"), ("vinyl", "Vinyl"), ("fiberglass", "Fiberglass"),
    ) if has_slug_term(title, (term,))]
    if not materials and has_slug_term(title, ("wood",)):
        materials.append("Wood")
    if materials:
        details["Listed materials"] = " / ".join(materials)
    if (core := listed_core(title)):
        details["Listed core"] = core
    for terms, label, value in (
        (("frosted-glass",), "Listed glazing", "Frosted glass"),
        (("frosted-acrylic-glass", "frosted-acrylic-panel"), "Listed glazing", "Frosted acrylic"),
        (("clear-glass",), "Listed glazing", "Clear glass"),
        (("mirrored-glass", "mirror-door"), "Listed glazing", "Mirror"),
        (("tempered",), "Listed glass treatment", "Tempered"),
        (("universal-hand", "universal-handed", "reversible"), "Listed handing", "Universal or reversible"),
        (("left-hand", "left-handed"), "Listed handing", "Left"),
        (("right-hand", "right-handed"), "Listed handing", "Right"),
        (("without-soft-close", "no-soft-close"), "Listed close mechanism", "Without soft close"),
        (("soft-close",), "Listed close mechanism", "Soft close"),
        (("without-hardware", "no-hardware", "no-hardware-kit-included"), "Listed hardware", "Sold separately"),
        (("with-hardware", "with-door-hardware", "w-hardware", "with-installation-hardware"), "Listed hardware", "Included"),
        (("primed",), "Listed surface", "Primed"),
        (("unfinished",), "Listed surface", "Unfinished"),
        (("painted", "prefinished"), "Listed surface", "Prefinished"),
    ):
        if label not in details and has_slug_term(title, terms):
            details[label] = value
    if has_slug_term(title, ("black-finished", "black-primed", "white-finished", "white-primed")):
        details["Listed color"] = "Black" if has_slug_term(title, ("black-finished", "black-primed")) else "White"
    lite = re.search(r"(?<!\d)(?<!\d-)(\d{1,2})-lites?(?=-|$)", title)
    if has_slug_term(title, ("1-2-lite", "half-lite")):
        details["Listed lite layout"] = "Half lite"
    elif lite:
        details["Listed lite count"] = lite[1]
    return {"Details": details, "Dimensions": {"Listed nominal width": inches(width),
                                                "Listed nominal height": inches(height)}}


def size_set(text):
    return {tuple(Decimal(value.replace("-", ".")) for value in size) for size in SIZE.findall(text)}


def manufacturer_index(directory, capture_file):
    capture = json.loads(capture_file.read_text(encoding="utf-8"))
    products, index = set(), defaultdict(list)
    for entry in capture["pages"]:
        raw = (directory / entry["file"]).read_bytes()
        if hashlib.sha256(raw).hexdigest() != entry["sha256"]:
            raise ValueError(f"ARK Design capture checksum differs for {entry['file']}.")
        rows = json.loads(gzip.decompress(raw))["products"]
        if len(rows) != entry["products"]:
            raise ValueError(f"ARK Design capture row count differs for {entry['file']}.")
        for row in rows:
            if row["id"] in products:
                raise ValueError(f"ARK Design capture repeats product {row['id']}.")
            products.add(row["id"])
            if row["product_type"] not in MAKER_TYPES:
                continue
            for variant in row["variants"]:
                if sku := slug_words(variant.get("sku") or ""):
                    if re.search(r"\d", sku):
                        index[sku].append((row, variant))
    if len(products) != capture["products"]:
        raise ValueError("ARK Design capture total differs from its manifest.")
    return {sku: values[0] for sku, values in index.items() if len(values) == 1}, capture["observedAt"]


def find_maker_match(slug, fields, lookup):
    installation = fields["Details"]["Door installation"]
    for position in re.finditer("-", slug):
        sku = slug[position.end():]
        if sku not in lookup:
            continue
        product, variant = lookup[sku]
        variant_size = MAKER_SIZE.search(variant["title"])
        if not variant_size or installation not in MAKER_TYPES[product["product_type"]]:
            continue
        width, height = map(inches, variant_size.groups())
        if (width, height) == (fields["Dimensions"]["Listed nominal width"], fields["Dimensions"]["Listed nominal height"]):
            return product, variant


def find_model_token(slug):
    parts = slug.split("-")
    for length in range(min(5, len(parts)), 1, -1):
        candidates = parts[-length:]
        if MODEL_PREFIX.fullmatch(candidates[0]) and any(re.search(r"\d", term) for term in candidates):
            if all(re.fullmatch(r"[a-z0-9]{1,12}", term) for term in candidates):
                if not {"with", "door", "frame", "hardware", "panel", "glass"} & set(candidates[1:]):
                    return "-".join(candidates)


def attach_exact(fields, reviewed):
    installation = reviewed["installation"]
    details = fields["Details"]
    details["Door installation"] = installation
    width, height, *thickness = reviewed["leaf"]
    axis = "Listed door assembly" if reviewed.get("assemblyWidth") else "Door slab"
    fields["Dimensions"].update({f"{axis} width": inches(width), f"{axis} height": inches(height)})
    if thickness:
        fields["Dimensions"]["Door slab thickness"] = inches(thickness[0])
    opening_width, opening_height = map(inches, reviewed["opening"])
    if installation == "Prehung interior":
        fields["Verified retailer dimensions"] = {
            "Rough opening width": opening_width,
            "Rough opening height": opening_height,
            "Rough opening shape": "Rectangular",
        }
    elif installation == "Pocket door":
        depth = inches(reviewed["wallDepth"])
        if conflict := reviewed.get("highlightWidth"):
            fields["Retailer specifications"] = {"Rough opening width": opening_width, "Rough opening height": opening_height}
            fields["Retailer highlights"] = {"Rough opening width": inches(conflict), "Minimum wall thickness": depth}
        else:
            fields["Verified pocket door frame"] = {
                "Pocket configuration": reviewed["pocketConfiguration"],
                "Rough opening width": opening_width, "Rough opening height": opening_height,
                "Minimum wall thickness": depth,
            }
    elif installation == "Single sliding barn door kit":
        fields["Retailer specifications"] = {"Listed opening width": opening_width, "Listed opening height": opening_height}


def match_catalog(database, capture_file, reviewed_path, manifest):
    source, captured_at = manufacturer_index(capture_file.parent, capture_file)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    reviewed = {}
    for item in map(json.loads, reviewed_path.read_text(encoding="utf-8").splitlines()):
        number = item["internetNumber"]
        if number in reviewed:
            raise ValueError(f"Duplicate exact review for {number}.")
        reviewed[number] = item
    payload = manifest.with_suffix(".products.jsonl.gz")
    counts, classes, exact = Counter(), Counter(), []
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        for number, slug, existing in sitemap_matches(db, (PREFIX,)):
            slug_key = slug_words(slug)
            if not slug_key.startswith(PREFIX):
                continue
            counts["brandListings"] += 1
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            if slug_words(prior.get("brand") or BRAND) != slug_words(BRAND):
                counts["brandConflict"] += 1
                continue
            if not (fields := parse_title(slug)):
                counts["unresolvedListing"] += 1
                continue
            number = str(number)
            url = f"https://www.homedepot.com/p/{slug}/{number}"
            sources = [{"url": url, "provider": "Home Depot exact door listing", "observedAt": now}]
            details = fields["Details"]
            if collection := COLLECTIONS.get(details["Door installation"]):
                sources.append({"url": f"{SITE}/collections/{collection}", "provider": "ARK Design product collection", "observedAt": now})
            documents = list(prior.get("documents", []))
            model = prior.get("model")
            trailing_model = find_model_token(slug_key)
            if maker := find_maker_match(slug_key, fields, source):
                page, variant = maker
                maker_model = variant["sku"]
                if not model or slug_words(model) == slug_words(maker_model):
                    model = maker_model
                    trailing_model = slug_words(maker_model)
                    counts["manufacturerMatches"] += 1
                    sources.append({
                        "url": f"{SITE}/products/{page['handle']}?variant={variant['id']}",
                        "provider": "ARK Design exact model", "observedAt": captured_at.replace("+00:00", "Z"),
                    })
                    if core := listed_core(slug_words(page["title"])):
                        details["Manufacturer listed core"] = core
                        counts["coreConflicts"] += "Listed core" in details and core != details["Listed core"]
            if review := reviewed.get(number):
                model_key = slug_words(review["model"])
                if not slug_key.endswith("-" + model_key) or model and slug_words(model) != model_key:
                    raise ValueError(f"Reviewed model differs from the ARK Design listing {number}.")
                model, trailing_model = review["model"], model_key
                attach_exact(fields, review)
                counts["roughOpeningConflicts"] += "highlightWidth" in review
                exact.append(number)
                if guide := review.get("guide"):
                    if not any(document["url"] == guide for document in documents):
                        documents.append({"url": guide, "name": "ARK Design installation instructions"})
            if trailing_model and not model:
                details["Model suffix in listing URL"] = trailing_model.upper()
            specifications = [{"group": group, "name": name, "value": value}
                              for group, entries in fields.items() for name, value in entries.items()]
            product = {
                "name": (slug[:-(len(trailing_model) + 1)] if model and trailing_model else slug).replace("-", " "),
                "url": url, "brand": BRAND, "department": "Doors & Windows", **prior,
                "internetNumber": number, **({"model": model} if model else {}),
                "sources": (sources + prior.get("sources", []))[:20], "specifications": specifications,
            }
            if documents:
                product["documents"] = documents[:50]
            out.write(json.dumps(product) + "\n")
            counts["matched"] += 1
            counts["fields"] += len(specifications)
            counts["pocketFrameChecks"] += "Verified pocket door frame" in fields
            counts["prehungOpeningChecks"] += "Verified retailer dimensions" in fields
            classes[details["Door installation"]] += 1
    if not counts["matched"]:
        raise ValueError("No uncovered ARK Design doors matched.")
    with payload.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "ARK Design door specifications", "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "installations": classes, "exactReviews": sorted(exact), "manifest": str(manifest)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("capture", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--reviewed", type=Path, default=Path(__file__).with_name("home-depot-reviewed-ark-design.jsonl"))
    args = parser.parse_args()
    print(json.dumps(match_catalog(args.database, args.capture, args.reviewed, args.manifest), indent=2))
