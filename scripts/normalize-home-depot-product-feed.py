#!/usr/bin/env python3
"""Convert a Bright Data Home Depot product export to Yardwork product JSONL."""

import argparse
import csv
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit


def as_text(row, key):
    value = row.get(key)
    return str(value).strip() if value is not None else ""


def list_field(row, key):
    value = row.get(key)
    if isinstance(value, str):
        value = json.loads(value) if value.strip() and value.strip() != r"\N" else None
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError(f"{key} must be a list")
    return value


def valid_url(value):
    parsed = urlsplit(value)
    return parsed.scheme == "https" and parsed.hostname and not (parsed.username or parsed.password)


def iso_utc(value):
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("a timestamp needs its time zone")
    return stamp.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def normalize(row, source_url, observed_at=None, published_at=None):
    url, identifier = as_text(row, "url"), as_text(row, "product_id")
    parsed = urlsplit(url)
    match = re.fullmatch(r"/p/(?:[^/]+/)?([1-9]\d{8})/?", parsed.path)
    if (not valid_url(url) or parsed.hostname not in ("homedepot.com", "www.homedepot.com")
            or parsed.port is not None or not match or match[1] != identifier):
        raise ValueError(f"product_id {identifier!r} must match the Home Depot product URL")
    if as_text(row, "country_code").upper() not in ("", "US"):
        raise ValueError("only the Home Depot U.S. store is supported")

    source_time = as_text(row, "timestamp") or observed_at
    source = {
        "provider": "Bright Data Home Depot export",
        "url": source_url,
        "observedAt": iso_utc(source_time or published_at) if source_time or published_at else None,
    }
    if not source["observedAt"]:
        raise ValueError("specify a source capture date or a publication date")
    if not source_time:
        source["timeBasis"] = "published"

    specs = []
    for key, group in (("dimensions", "Dimensions"), ("details", "Details")):
        for fact in list_field(row, key):
            name, value = as_text(fact, "name"), as_text(fact, "value")
            if name and value:
                specs.append((group, name, value))
    for key, group, name in (("weight", "Dimensions", "Listed weight"), ("warranty", "Warranty", "Listed warranty")):
        if (value := as_text(row, key)):
            specs.append((group, name, value))
    for index, feature in enumerate(list_field(row, "features"), 1):
        if isinstance(feature, str) and feature.strip():
            specs.append(("Features", f"Feature {index}", feature.strip()))

    documents = {}
    for document in list_field(row, "related_documents"):
        name, link = as_text(document, "name"), as_text(document, "url")
        if name and valid_url(link):
            documents.setdefault(link, {"name": name, "url": link})

    category = [as_text(entry, "name") for entry in list_field(row, "category_tree")]
    category = [name for name in category if name and name.lower() != "home"]
    name = as_text(row, "product_name")
    if not name:
        raise ValueError("product_name is required")
    product = {
        "internetNumber": identifier,
        "name": name,
        "url": parsed._replace(query="", fragment="").geturl(),
        "specifications": [
            {"group": group, "name": name, "value": value}
            for group, name, value in dict.fromkeys(specs)
        ],
        "sources": [source],
    }
    for field, key in (("model", "model_number"), ("brand", "manufacturer")):
        if (value := as_text(row, key)):
            product[field] = value
    if category:
        product.update(department=category[0], categoryPath=category)
    if (sku := as_text(row, "sku")) and re.fullmatch(r"[0-9]{1,16}", sku):
        product["storeSku"] = sku
    for key in ("upc", "upcgtin13"):
        if (upc := as_text(row, key)) and re.fullmatch(r"[0-9]{8,14}", upc):
            product["upc"] = upc
            break
    if documents:
        product["documents"] = list(documents.values())
    return product


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="CSV or JSONL, optionally gzip compressed")
    parser.add_argument("--source-url", required=True, help="Stable HTTPS evidence URL without credentials")
    dates = parser.add_mutually_exclusive_group()
    dates.add_argument("--observed-at", help="Capture time when the export lacks per-row timestamps")
    dates.add_argument("--published-at", help="Date the source file was published when capture time is unknown")
    args = parser.parse_args()
    if not valid_url(args.source_url):
        parser.error("--source-url must use HTTPS without credentials")
    source_name = args.input.stem if args.input.suffix == ".gz" else args.input.name
    open_feed = gzip.open if args.input.suffix == ".gz" else open
    with open_feed(args.input, "rt", encoding="utf-8-sig", newline="") as feed:
        if source_name.endswith(".csv"):
            rows = csv.DictReader(feed)
        elif source_name.endswith((".jsonl", ".ndjson")):
            rows = (json.loads(line) for line in feed if line.strip())
        else:
            parser.error("input must be CSV, JSONL, or NDJSON, optionally gzip compressed")
        for index, row in enumerate(rows, 1):
            try:
                product = normalize(row, args.source_url, args.observed_at, args.published_at)
            except (ValueError, TypeError, AttributeError) as error:
                raise SystemExit(f"{args.input}, product row {index}: {error}") from error
            print(json.dumps(product, ensure_ascii=False, separators=(",", ":")), file=sys.stdout)


if __name__ == "__main__":
    main()
