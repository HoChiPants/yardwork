#!/usr/bin/env python3
"""Join captured Safavieh Home rug variants to exact Home Depot models."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
from decimal import Decimal
import gzip
import hashlib
from html import unescape
import json
from pathlib import Path
import re
import sqlite3
from urllib.parse import urlencode, urlsplit

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words
from home_depot_shopify_capture import captured_pages, option_values
from home_depot_rug_matching import (
    AXIS, BOUNDED_SHAPES, MODEL, color_words, compatible_color, compatible_dimensions,
    imperial_axis, ink, published_size, title_size,
)


COLLECTION = "https://www.safaviehhome.com/collections/safavieh-rugs/products.json"
CANADIAN_COLLECTION = "https://safavieh.ca/collections/rugs/products.json"
PROVIDER = "Safavieh Home published rug variant"
CANADIAN_PROVIDER = "Safavieh Canada published rug variant"
DIRECT_SHOP = "https://shop.safavieh.com"
DIRECT_PROVIDER = "Safavieh U.S. published rug variant"
RUG_PADS_OR_SETS = ["rug-pad", "rug-pads", "mat-set", "rug-set", "set-of", "sample"]
RUG_TYPES = {"rug", "rugs", "area rugs", "outdoor rugs", "outdoor", ""}
TECHNICAL_LABELS = {
    "material": "Material",
    "construction": "Construction",
    "backing": "Backing",
    "pile height": "Published pile height",
    "size height": "Published size height",
}


def labeled_fields(description):
    fields = defaultdict(set)
    blocks = re.split(r"<br\s*/?>|</(?:li|p|div|tr)>", description or "", flags=re.I)
    for block in blocks:
        line = " ".join(unescape(re.sub(r"<[^>]+>", " ", block)).split())
        label, separator, value = line.partition(":")
        if separator and 0 < len(value.strip()) <= 120:
            fields[label.lower()].add(value.strip())
    return {label: next(iter(values)) for label, values in fields.items() if len(values) == 1}


def technical_fields(labels, dimensions, color, only_variant):
    sizes = [labels.get("size width"), labels.get("size length")]
    if any(sizes) or not only_variant:
        if not all(value and re.fullmatch(AXIS, value) for value in sizes):
            return {}
        if tuple(imperial_axis(value) for value in sizes) != dimensions:
            return {}
    labeled_color = labels.get("color")
    if (labeled_color and color_words(labeled_color) != color_words(color)
            or not labeled_color and not only_variant):
        return {}
    return {name: labels[label] for label, name in TECHNICAL_LABELS.items() if label in labels}


def captured_variants(capture, counts, collection=COLLECTION):
    variants = defaultdict(list)
    pages = []
    host = urlsplit(collection).netloc
    for products, page in captured_pages(capture, collection):
        pages.append(page)
        counts["capturedProducts"] += len(products)
        for product in products:
            counts["capturedVariants"] += len(product["variants"])
            if (product["vendor"] != "Safavieh" or product["product_type"].lower() not in RUG_TYPES
                    or has_slug_term(slug_words(product["title"]), RUG_PADS_OR_SETS)):
                continue
            labels = labeled_fields(product["body_html"])
            for variant in product["variants"]:
                model = (variant["sku"] or "").strip().upper()
                if not MODEL.fullmatch(model):
                    continue
                options = option_values(product, variant)
                size = options.get("size") or ""
                dimensions = published_size(size)
                color = options.get("color") or ""
                if not dimensions or not color:
                    counts["variantsWithoutParsedSizeOrColor"] += 1
                    continue
                width, length, shape = dimensions
                shape_option = options.get("shape", "").lower()
                if shape_option:
                    if shape and shape != shape_option:
                        continue
                    shape = shape_option
                detail = technical_fields(labels, (width, length), color, len(product["variants"]) == 1)
                url = f"https://{host}/products/{product['handle']}?variant={variant['id']}"
                variants[model].append((width, length, shape, color, size, detail, url, page["observedAt"]))
    # Decline duplicate merchant models where the published size, shape or color conflicts.
    unique = {}
    for model, matches in variants.items():
        facts = {(w, l, shape, slug_words(color)) for w, l, shape, color, *_ in matches}
        if len(facts) != 1:
            counts["conflictingSourceModels"] += 1
            continue
        selected = min(matches, key=lambda variant: variant[-2])
        if len(matches) > 1:
            shared = {label: value for label, value in selected[5].items()
                      if all(variant[5].get(label) == value for variant in matches)}
            selected = (*selected[:5], shared, *selected[6:])
        unique[model] = selected
    counts["uniqueSourceModels"] = len(unique)
    return unique, pages


def direct_variants(receipts, counts):
    variants = defaultdict(list)
    pages = []
    seen = set()
    for line in receipts.read_text(encoding="utf-8").splitlines():
        page = json.loads(line)
        if page["status"] != "observed":
            continue
        url = urlsplit(page["url"])
        if (url.scheme != "https" or url.netloc != "shop.safavieh.com" or url.query
                or not url.path.startswith("/rugs/area-rugs/") or page["url"] in seen):
            raise ValueError(f"Unexpected or duplicate Safavieh product page {page['url']}")
        seen.add(page["url"])
        pages.append({"url": page["url"], "responseSha256": page["responseSha256"], "observedAt": page["observedAt"],
                      "variants": len(page["variants"])})
        counts["capturedProducts"] += 1
        counts["capturedVariants"] += len(page["variants"])
        extra = {f"Collection {label.lower()}" if label != "Collection" else "Collection": str(value)
                 for label, value in page["collectionFields"].items() if value}
        for model, row in page["variants"].items():
            if not MODEL.fullmatch(model):
                continue
            size = re.sub(r"\s+Oversized$", "", row["size"], flags=re.I)
            parsed = published_size(size)
            if not parsed:
                counts["variantsWithoutParsedSizeOrColor"] += 1
                continue
            width, length, described_shape = parsed
            shape = row["shape"].strip().lower()
            if described_shape and described_shape != "accent" and described_shape != shape:
                counts["variantShapeDisagreements"] += 1
                continue
            if shape in {"round", "square"} and width != length:
                counts["variantShapeDisagreements"] += 1
                continue
            selector = urlencode({"color": row["colorCode"], "size": model.rsplit("-", 1)[-1].lower(),
                                  "variant_sku": model})
            variants[model].append((width, length, shape, row["color"], row["size"], extra,
                                    f"{page['url']}?{selector}", page["observedAt"]))
    unique = {}
    for model, options in variants.items():
        signatures = {(w, l, shape, frozenset(color_words(color))) for w, l, shape, color, *_ in options}
        if len(signatures) == 1:
            unique[model] = min(options, key=lambda row: row[-2])
        else:
            counts["conflictingSourceModels"] += 1
    counts["uniqueSourceModels"] = len(unique)
    return unique, pages


def direct_title_size(title, shape):
    if sizes := title_size(title):
        return sizes
    shared_unit = re.findall(r"(?:^|-)(\d{1,2})-x-(\d{1,2})-ft(?=-|$)", title)
    if len(shared_unit) == 1:
        return tuple((int(side) * 12, 6) for side in shared_unit[0])
    if shape == "round":
        diameter = re.findall(r"(?:^|-)(\d{1,2})-ft-round(?=-|$)", title)
        if len(diameter) == 1:
            return ((int(diameter[0]) * 12, 6),) * 2


def match(database, capture, manifest, reference_capture=None, direct=False):
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    counts = Counter()
    if direct:
        collection, provider = DIRECT_SHOP, DIRECT_PROVIDER
        variants, pages = direct_variants(capture, counts)
    else:
        collection = CANADIAN_COLLECTION if reference_capture else COLLECTION
        provider = CANADIAN_PROVIDER if reference_capture else PROVIDER
        variants, pages = captured_variants(capture, counts, collection)
    disagreements = []
    if reference_capture:
        reference, _ = captured_variants(reference_capture, Counter())
        for model in sorted(variants.keys() & reference.keys()):
            canada = variants[model]
            previous = reference[model]
            if canada[:2] != previous[:2]:
                disagreements.append({"model": model, "canadianSize": canada[4], "canadianSource": canada[-2],
                                      "usSize": previous[4], "usSource": previous[-2]})
                del variants[model]
        counts["conflictingUSMarketDimensions"] = len(disagreements)
    payload = manifest.with_suffix(".products.jsonl.gz")
    samples = defaultdict(list)
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, \
            gzip.open(payload, "wt", encoding="utf-8") as out:
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        for number, original, existing in sitemap_matches(db, ["safavieh-"]):
            slug = slug_words(original)
            if (not slug.startswith("safavieh-") or not has_slug_term(slug, ["rug"])
                    or has_slug_term(slug, RUG_PADS_OR_SETS)):
                continue
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            parts = slug.upper().split("-")
            candidates = [("-".join(parts[-length:]), length) for length in range(2, 6)
                          if "-".join(parts[-length:]) in variants]
            if len(candidates) != 1:
                counts["withoutUniqueExactModel"] += 1
                continue
            model, model_words = candidates[0]
            title = "-".join(slug.split("-")[:-model_words])
            width, length, source_shape, color, raw_size, extra, url, observed = variants[model]
            if (slug_words(prior.get("brand") or "Safavieh") != "safavieh"
                    or slug_words(prior.get("model") or model) != model.lower()):
                counts["priorIdentityConflict"] += 1
                continue
            sizes = direct_title_size(title, source_shape) if direct else title_size(title)
            if not sizes or not compatible_dimensions(sizes, width, length):
                counts["titleDimensionsConflictOrAbsent"] += 1
                continue
            retailer_shapes = {shape for shape in BOUNDED_SHAPES if has_slug_term(title, [shape])}
            if (source_shape in BOUNDED_SHAPES and retailer_shapes - {source_shape}
                    or source_shape == "rectangle" and retailer_shapes & {"round", "square", "oval"}
                    or len(retailer_shapes) > 1
                    or retailer_shapes & {"round", "square"} and width != length):
                counts["titleShapeConflict"] += 1
                continue
            if not compatible_color(title, color):
                counts["titleColorConflictOrAbsent"] += 1
                continue
            # Keep source dimensions in their published width-by-length order.
            listed_url = f"https://www.homedepot.com/p/{original}/{number}"
            fields = {
                "Dimensions": {"Product Width (in.)": ink(width), "Product Length (in.)": ink(length)},
                "Details": {"Flooring Product Type": "Area Rug", "Color/Finish": color, **extra},
                "Safavieh variant": {"Published variant size": raw_size},
            }
            shape = source_shape or next(iter(retailer_shapes), "")
            if shape and shape != "accent":
                fields["Details"]["Shape"] = shape.title()
            nominal_title = sorted(axis[0] for axis in sizes) != sorted((width, length))
            if nominal_title:
                fields["Safavieh variant"]["Retailer title dimensions"] = " × ".join(ink(Decimal(axis[0])) for axis in sizes)
            specs = [{"group": group, "name": name, "value": value}
                     for group, pairs in fields.items() for name, value in pairs.items()]
            sources = [{"url": listed_url, "provider": "Home Depot sitemap variant identity", "observedAt": now},
                       {"url": url, "provider": provider, "observedAt": observed}]
            record = {
                "name": "-".join(original.split("-")[:-model_words]).replace("-", " "),
                "url": listed_url, "brand": "Safavieh", "department": "Flooring", **prior,
                "internetNumber": str(number), "model": model, "specifications": specs,
                "sources": (sources + prior.get("sources", []))[:20],
            }
            out.write(json.dumps(record, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["specificationFields"] += len(specs)
            counts["nominalTitles"] += nominal_title
            counts["listingsWithAdditionalTechnicalFields"] += bool(extra)
            for category, applies in [
                    ("exact", not nominal_title), ("nominal", nominal_title),
                    ("round", shape == "round"), ("extra", bool(extra))]:
                if applies and len(samples[category]) < 8:
                    samples[category].append({"internetNumber": str(number), "model": model, "variantUrl": url,
                                              "size": [ink(width), ink(length)], "shape": shape})
    if not counts["matched"]:
        raise ValueError("No uncovered Home Depot rug listings matched the captured Safavieh variants")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": provider, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    receipt = {"collection": collection, "counts": counts, "pages": pages, "samples": samples,
               "manifest": manifest.name}
    if not direct:
        receipt["reachedLastPage"] = pages[-1]["products"] < 125
    if reference_capture:
        receipt["crossMarketDimensionDisagreements"] = disagreements
    manifest.with_suffix(".match-receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "pages": len(pages), "samples": {key: rows[:2] for key, rows in samples.items()}}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("capture", type=Path)
    cli.add_argument("manifest", type=Path)
    source = cli.add_mutually_exclusive_group()
    source.add_argument("--compare-us-capture", type=Path, help="Match a Canadian capture and reject US dimension conflicts")
    source.add_argument("--direct-us", action="store_true", help="Use a captured U.S. Safavieh product-page receipt")
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.capture, args.manifest, args.compare_us_capture, args.direct_us), indent=2))
