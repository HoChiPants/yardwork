#!/usr/bin/env python3
"""Match exact Wyndham variants and their published dimensions to Home Depot products."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
from fractions import Fraction
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3
from urllib.parse import urlsplit

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words

BRAND = "Wyndham Collection"
BASE = "https://www.wyndhamcollection.com/products/"
SIZE_PART = r'(\d+(?:[.\d]+|[- ]\d+/\d+)?)\s*["″]\s*([WDHL])'
VENDOR_MEASUREMENT = re.compile(SIZE_PART, re.I)
RETAILER_MEASUREMENT = re.compile(r"(?<![a-z0-9])(\d+(?:-\d+(?:-\d+)?)?)-in-([wdh])(?=-|$)")
VANITY_ASSEMBLED = "Vanity with Countertop Dimensions"
VANITY_CABINET = "Cabinet Dimensions"
OPTION_FIELDS = {
    "Cabinet & Hardware Color": "Cabinet and hardware finish",
    "Countertop Color/Material": "Countertop finish and material",
    "Mirror": "Mirror selection",
    "Finish": "Finish",
    "Color": "Color",
    "Hardware Color": "Hardware finish",
}


def read_payload(path):
    return json.loads(gzip.decompress(path.read_bytes()))


def published_variants(catalog):
    models = defaultdict(list)
    for path in sorted(catalog.glob("page-*.json.gz")):
        entry = read_payload(path)
        for product in entry["entries"]:
            handle = product["handle"]
            if product["vendor"] != BRAND or not re.fullmatch("[a-z0-9-]+", handle):
                continue
            options = {option["position"]: OPTION_FIELDS.get(option["name"]) for option in product["options"]
                       if isinstance(option.get("position"), int)}
            for variant in product["variants"]:
                code = (variant.get("sku") or "").strip().upper()
                if re.fullmatch(r"[A-Z0-9]{8,30}", code):
                    selected = {label: variant.get(f"option{pos}") for pos, label in options.items()
                                if label and isinstance(variant.get(f"option{pos}"), str)
                                and variant[f"option{pos}"] != "Default Title"}
                    models[code].append((handle, str(variant["id"]), product["title"], selected, entry["observedAt"]))
    if not models:
        raise ValueError("No usable Wyndham product variants in the manufacturer catalog")
    return models


def inch_text(value):
    return f"{float(value):.5f}".rstrip("0").rstrip(".") + " in."


def vendor_measurement(raw):
    parts = re.split(r"[- ]", raw)
    return sum(map(Fraction, parts), Fraction())


def published_dimensions(value):
    parts = re.split(r"\s*[x×]\s*", value, flags=re.I)
    if len(parts) != 3:
        return {}
    matched = [VENDOR_MEASUREMENT.fullmatch(part) for part in parts]
    if not all(matched):
        return {}
    try:
        dimensions = {part[2].upper(): vendor_measurement(part[1]) for part in matched}
    except (ValueError, ZeroDivisionError):
        return {}
    return dimensions if len(dimensions) == 3 and all(0 < value <= 200 for value in dimensions.values()) else {}


def labeled_retailer_size(title):
    dimensions = {}
    # Only look at the portion before the product category to exclude accessory and mirror dimensions.
    before_category = re.split(r"-(?:bath|bathroom)-vanity(?:-|$)", title, maxsplit=1)[0]
    for raw, axis in RETAILER_MEASUREMENT.findall(before_category):
        parts = raw.split("-")
        if len(parts) == 3:
            whole, numerator, denominator = map(int, parts)
            if not 0 < numerator < denominator or denominator not in {2, 4, 8, 16, 32}:
                continue
            value = whole + Fraction(numerator, denominator)
        else:
            value = Fraction(raw.replace("-", "."))
        axis = axis.upper()
        if axis in dimensions and value != dimensions[axis]:
            return {}
        dimensions[axis] = value
    return dimensions


def referenced_documents(resources):
    result = {}
    for labels, links in (("specTitles", "specLinks"), ("guideTitles", "guideLinks")):
        for label, url in zip(resources.get(labels) or [], resources.get(links) or []):
            if not isinstance(label, str) or not isinstance(url, str) or not label.strip():
                continue
            parsed = urlsplit(url)
            if parsed.scheme == "https" and parsed.netloc in {"images.salsify.com", "www.wyndhamcollection.com"}:
                result[url] = label.strip()
    return [{"name": f"Wyndham {label}", "url": url} for url, label in result.items()]


def technical_fields(product_title, retailer_title, vendor):
    groups = {}
    source_sizes = {}
    for index in range(1, 9):
        label = vendor.get(f"pd_dimension_title{index}")
        value = vendor.get(f"pd_dimension_value{index}")
        if not isinstance(label, str) or not isinstance(value, str) or not (label.strip() and value.strip()):
            continue
        if value.strip().lower() in {"n/a", "not applicable"}:
            continue
        label, value = label.strip(), value.strip()
        if label in source_sizes and source_sizes[label] != value:
            return {}, "manufacturer-conflict"
        source_sizes[label] = value

    if source_sizes:
        groups["Manufacturer dimensional specifications"] = source_sizes
    if not has_slug_term(slug_words(product_title), ["bathroom-vanity"]):
        return groups, "dimensions" if groups else "no-dimensions"
    cabinet_only = has_slug_term(slug_words(product_title), ["bathroom-vanity-cabinet"])
    with_countertop = has_slug_term(slug_words(product_title), ["vanity-with-countertop"])
    if cabinet_only == with_countertop:
        return groups, "dimensions" if groups else "no-dimensions"
    if cabinet_only:
        source_sizes.pop("Countertop Dimensions", None)
    groups["Vanity configuration"] = {"Type": "Cabinet only" if cabinet_only else "Vanity with countertop"}
    label = VANITY_CABINET if cabinet_only else VANITY_ASSEMBLED
    published = published_dimensions(source_sizes.get(label, ""))
    if set(published) != {"W", "D", "H"}:
        return groups, "no-clearance-dimensions"
    retail = labeled_retailer_size(retailer_title)
    names = {"W": "Width", "D": "Depth", "H": "Height"}
    if any(abs(published[axis] - value) > Fraction(1, 8) for axis, value in retail.items()):
        groups["Retailer title dimensions"] = {names[axis]: inch_text(value) for axis, value in retail.items()}
        return groups, "retailer-dimension-conflict"
    groups["Vanity clearance"] = {names[axis]: inch_text(published[axis]) for axis in ("W", "D", "H")}
    return groups, "clearance"


def product_reference(variant, snapshot, number, slug, model, prior):
    _, variant_id, title, options, _ = variant
    url = f"https://www.homedepot.com/p/{slug}/{number}"
    now = snapshot["observedAt"]
    manufacturer_url = snapshot["source"] + "?variant=" + variant_id
    groups, status = technical_fields(title, slug_words(slug), snapshot["variants"].get(variant_id, {}))
    if not groups.get("Manufacturer dimensional specifications"):
        return None, status
    if options:
        groups["Manufacturer variant options"] = options
    setup = slug_words(title)
    if configuration := groups.get("Vanity configuration"):
        if has_slug_term(setup, ["single-sink"]):
            configuration["Sink configuration"] = "Single sink"
        elif has_slug_term(setup, ["double-sink"]):
            configuration["Sink configuration"] = "Double sink"
        if has_slug_term(setup, ["single-hole-faucet-setup"]):
            configuration["Faucet holes per sink"] = "1"
        elif has_slug_term(setup, ["3-hole-faucet-setup"]):
            configuration["Faucet holes per sink"] = "3"
    official_documents = referenced_documents(snapshot["resources"].get(variant_id, {}))
    documents = {document["url"]: document for document in prior.get("documents", [])}
    documents.update({document["url"]: document for document in official_documents})
    fields = [{"group": group, "name": label, "value": value} for group, rows in groups.items()
              for label, value in rows.items() if len(label) <= 110 and 0 < len(value) <= 150]
    sources = [{"provider": "Wyndham exact variant specifications", "url": manufacturer_url, "observedAt": now},
               {"provider": "Home Depot Wyndham model listing", "url": url, "observedAt": now}]
    sources.extend(source for source in prior.get("sources", []) if source["url"] not in {url, manufacturer_url})
    result = {"name": slug.rsplit("-", 1)[0].replace("-", " "), "department": "Bath",
              **prior, "internetNumber": str(number), "url": url, "brand": BRAND, "model": model,
              "specifications": fields, "sources": sources[:20], "documents": list(documents.values())[-20:]}
    return result, status


def match(database, catalog, captured, manifest):
    models = published_variants(catalog)
    snapshots = {path.name.removesuffix(".json.gz"): read_payload(path) for path in sorted(captured.glob("*.json.gz"))}
    if not snapshots:
        raise ValueError("No saved manufacturer dimensions available")
    for handle, data in snapshots.items():
        if data["source"] != BASE + handle:
            raise ValueError(f"Manufacturer snapshot does not match {handle}")
    counts = Counter(models=len(models), capturedProductPages=len(snapshots))
    examples = {}
    payload = manifest.with_suffix(".products.jsonl.gz")
    with closing(sqlite3.connect(f"{database.resolve().as_uri()}?mode=rw", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        seen = set()
        for number, slug, stored in sitemap_matches(db, ["wyndham-collection-"]):
            title = slug_words(slug)
            if not title.startswith("wyndham-collection-") or number in seen:
                continue
            seen.add(number)
            prior = json.loads(stored) if stored else {}
            if prior.get("specifications"):
                continue
            model = title.rsplit("-", 1)[-1].upper()
            if model not in models:
                counts["noManufacturerModelMatch"] += 1
                continue
            if (slug_words(prior.get("brand") or BRAND) != slug_words(BRAND)
                    or (prior.get("model") or model).upper() != model):
                counts["priorIdentityConflict"] += 1
                continue
            possible = [(variant, snapshots[variant[0]]) for variant in models[model]
                        if variant[0] in snapshots and variant[1] in snapshots[variant[0]]["variants"]]
            confirmed = [(variant, snapshot) for variant, snapshot in possible
                         if str(number) in snapshot["retailerNumbers"].get(variant[1], [])]
            if len(confirmed) == 1:
                variant, snapshot = confirmed[0]
                method = "confirmedRetailerLink"
            elif len(possible) == len(models[model]) == 1 and not possible[0][1]["retailerNumbers"].get(possible[0][0][1]):
                variant, snapshot = possible[0]
                method = "uniqueFullModel"
            else:
                counts["retailerLinkDiffersOrAmbiguous" if possible else "noCapturedVariantTable"] += 1
                continue
            result, status = product_reference(variant, snapshot, number, slug, model, prior)
            counts[status] += 1
            if not result:
                continue
            out.write(json.dumps(result) + "\n")
            counts["records"] += 1
            counts["fields"] += len(result["specifications"])
            counts["withDocuments"] += bool(result["documents"])
            counts[method] += 1
            kind = next((row["value"] for row in result["specifications"]
                         if row["group"] == "Vanity configuration" and row["name"] == "Type"), "Other bath product")
            counts[kind] += 1
            examples.setdefault(status, {}).setdefault(kind, {"internetNumber": number, "model": model})
    if not counts["records"]:
        raise ValueError("No Wyndham variants could be matched to uncovered listings")
    checksum = hashlib.sha256(payload.read_bytes()).hexdigest()
    manifest.write_text(json.dumps({"provider": "Wyndham manufacturer variant specifications",
                                   "deliveredAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                                   "files": [{"kind": "products", "path": payload.name, "sha256": checksum}]},
                                  indent=2) + "\n", encoding="utf-8")
    receipt = {"counts": counts, "examples": examples}
    manifest.with_suffix(".match-receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(receipt))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("collection", type=Path)
    cli.add_argument("technical_capture", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    match(args.database, args.collection, args.technical_capture, args.manifest)
