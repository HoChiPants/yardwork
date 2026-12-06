#!/usr/bin/env python3
"""Match the Rugs USA SKU form to exact Home Depot nuLOOM rug variants."""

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
from home_depot_shopify_capture import captured_pages, option_values
from home_depot_rug_matching import (
    AXIS, BOUNDED_SHAPES, color_words, compatible_color, compatible_dimensions,
    imperial_axis, ink, published_size, title_size,
)


COLLECTION = "https://www.rugsusa.com/collections/area-rugs/products.json"
PROVIDER = "Rugs USA published nuLOOM variant"
MODEL = re.compile(r"[A-Z0-9]+-[A-Z0-9]+")
TITLE_DIAMETER = re.compile(r"(?:^|-)(\d+)-ft(?:-(\d+)-in)?(?=-|$)")
ROUND_OR_SQUARE = {"round", "square"}


def store_size(size, shape):
    parsed = published_size(size)
    if parsed:
        width, length, labeled_shape = parsed
        if not labeled_shape or not shape or labeled_shape == shape:
            return width, length, labeled_shape or shape
    if shape in ROUND_OR_SQUARE and re.fullmatch(AXIS, size.strip()):
        axis = imperial_axis(size.strip())
        if axis:
            return axis, axis, shape


def corroborating_size(title, retailer_shapes):
    # Whole-foot titles can describe a nominal size, such as a 5 × 8 ft listing for a 60 × 89 in. rug.
    pair = title_size(title, nominal_tolerance=8)
    if pair:
        return pair
    if not retailer_shapes & ROUND_OR_SQUARE or "-x-" in title:
        return
    single = list(TITLE_DIAMETER.finditer(title))
    if len(single) == 1:
        feet, inches = single[0].groups()
        axis = (12 * int(feet) + int(inches or 0), 0 if inches else 8)
        return axis, axis


def source_variants(capture, stats):
    pages = []
    models = defaultdict(list)
    for products, page in captured_pages(capture, COLLECTION):
        pages.append(page)
        stats["capturedProducts"] += len(products)
        for product in products:
            stats["capturedVariants"] += len(product["variants"])
            if product["vendor"] != "Rugs USA" or product["product_type"] != "Rug":
                continue
            design, separator, color = product["title"].rpartition(" | ")
            if not separator or not color or has_slug_term(slug_words(design), ["rug-pad", "sample", "set-of"]):
                continue
            shape = next((shape for shape in BOUNDED_SHAPES if product["handle"].endswith(f"-{shape}")), "")
            for variant in product["variants"]:
                sku = (variant["sku"] or "").strip().upper()
                model = sku.removeprefix("200")
                if sku == model or not MODEL.fullmatch(model):
                    continue
                size = option_values(product, variant).get("size") or ""
                geometry = store_size(size, shape)
                if not geometry:
                    stats["variantsWithoutPublishedSize"] += 1
                    continue
                url = f"https://www.rugsusa.com/products/{product['handle']}?variant={variant['id']}"
                models[model].append((*geometry, color, size, sku, url, page["observedAt"]))
    unique = {}
    for model, variants in models.items():
        identities = {(width, length, shape, frozenset(color_words(color)))
                      for width, length, shape, color, *_ in variants}
        if len(identities) != 1:
            stats["conflictingSourceModels"] += 1
            continue
        unique[model] = min(variants, key=lambda variant: variant[-2])
    stats["uniqueSourceModels"] = len(unique)
    return unique, pages


def match(database, capture, manifest):
    stats = Counter()
    models, pages = source_variants(capture, stats)
    samples = defaultdict(list)
    payload = manifest.with_suffix(".products.jsonl.gz")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, \
            gzip.open(payload, "wt", encoding="utf-8") as out:
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        for number, original, existing in sitemap_matches(db, ["nuloom-"]):
            slug = slug_words(original)
            if (not slug.startswith("nuloom-") or not has_slug_term(slug, ["rug"])
                    or has_slug_term(slug, ["rug-pad", "sample", "set-of", "rug-set"])):
                continue
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                stats["alreadyHasSpecifications"] += 1
                continue
            name, style, size_code = original.rsplit("-", 2)
            model = f"{style}-{size_code}".upper()
            if model not in models:
                stats["withoutExactModel"] += 1
                continue
            if (slug_words(prior.get("brand") or "nuLOOM") != "nuloom"
                    or slug_words(prior.get("model") or model) != model.lower()):
                stats["priorIdentityConflict"] += 1
                continue
            width, length, source_shape, color, size_option, sku, source_url, observed = models[model]
            title = slug_words(name)
            shapes = {shape for shape in BOUNDED_SHAPES if has_slug_term(title, [shape])}
            if len(shapes) > 1 or source_shape in BOUNDED_SHAPES and shapes - {source_shape}:
                stats["shapeDisagreement"] += 1
                continue
            shape = source_shape or next(iter(shapes), "")
            sizes = corroborating_size(title, shapes)
            if (not sizes or not compatible_dimensions(sizes, width, length)
                    or shape in ROUND_OR_SQUARE and width != length):
                stats["titleSizeDisagreementOrAbsent"] += 1
                continue
            if not compatible_color(title, color):
                stats["titleColorDisagreementOrAbsent"] += 1
                continue
            groups = {
                "Dimensions": {"Product Width (in.)": ink(width), "Product Length (in.)": ink(length)},
                "Details": {"Flooring Product Type": "Area Rug", "Color/Finish": color},
                "Rugs USA variant": {"Published variant size": size_option, "Source SKU": sku},
            }
            if shape:
                groups["Details"]["Shape"] = shape.title()
            nominal_title = sorted(axis[0] for axis in sizes) != sorted((width, length))
            if nominal_title:
                groups["Rugs USA variant"]["Retailer title dimensions"] = " × ".join(ink(Decimal(axis[0])) for axis in sizes)
            specs = [{"group": group, "name": name, "value": value}
                     for group, fields in groups.items() for name, value in fields.items()]
            listing_url = f"https://www.homedepot.com/p/{original}/{number}"
            sources = [{"url": listing_url, "provider": "Home Depot sitemap variant identity", "observedAt": now},
                       {"url": source_url, "provider": PROVIDER, "observedAt": observed}]
            record = {"name": name.replace("-", " "), "url": listing_url, "brand": "nuLOOM",
                      "department": "Flooring", **prior, "internetNumber": str(number), "model": model,
                      "specifications": specs, "sources": (sources + prior.get("sources", []))[:20]}
            out.write(json.dumps(record, ensure_ascii=False) + "\n")
            stats["matched"] += 1
            stats["specificationFields"] += len(specs)
            stats["nominalTitles"] += nominal_title
            category = shape or ("nominal" if nominal_title else "exact")
            if len(samples[category]) < 8:
                samples[category].append({"internetNumber": str(number), "model": model, "sourceSku": sku,
                                          "size": [ink(width), ink(length)], "variantUrl": source_url})
    if not stats["matched"]:
        raise ValueError("No uncovered Home Depot nuLOOM products matched the Rugs USA catalog")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    result = {"collection": COLLECTION, "reachedLastPage": pages[-1]["products"] < 125,
              "counts": stats, "pages": pages, "samples": samples, "manifest": manifest.name}
    manifest.with_suffix(".match-receipt.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return {"counts": stats, "pages": len(pages), "samples": {key: rows[:2] for key, rows in samples.items()}}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("capture", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.capture, args.manifest), indent=2))
