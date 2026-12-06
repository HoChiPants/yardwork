#!/usr/bin/env python3
"""Enrich Home Depot's exact Moen listings from the manufacturer's SKU workbooks."""

import argparse
import datetime as dt
import json
import re
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from openpyxl import load_workbook

from home_depot_catalog_match import gtin, has_slug_term, sitemap_matches

PROVIDER = "Moen Product Information"
EXPORT_ROOT = "https://assets.moen.com/moencom/documents/product-information/"
SPECS = (
    ("Finish", "Finish"), ("Product Collection", "Collection"), ("PMI Description", "Product class"),
    ("Quality Part Type", "Part type"), ("Handles", "Handles"), ("Flow Rate", "Flow rate"),
)
DOCUMENTS = (
    ("Spec PDF URL", "Manufacturer specification"),
    ("Instruction Sheet URL", "Installation instructions"),
    ("Parts PDF URL", "Illustrated parts"),
    ("CAD-3Pt-Spec URL", "Three-part specification"),
    ("CAD-DXF URL", "Manufacturer CAD drawing (DXF)"),
    ("CAD-OBJ URL", "Manufacturer model (OBJ)"),
    ("CAD-IGS URL", "Manufacturer model (IGES)"),
    ("CAD-RFA URL", "Manufacturer model (Revit)"),
)
IGNORED = {"", "-1", "n/a", "not applicable", "none", "null", "#n/a"}


def field(value):
    value = str(value).strip() if value is not None else ""
    return "" if value.casefold() in IGNORED else value


def moen_document(value):
    url = urlsplit(field(value))
    host = url.hostname or ""
    if (url.scheme not in {"http", "https"} or url.username or url.password or not url.path
            or not (host == "moen.com" or host.endswith(".moen.com") or host == "moen.widen.net")):
        return ""
    return urlunsplit(("https", host, url.path.replace(" ", "%20"), url.query, ""))


def read_workbooks(paths):
    records = defaultdict(list)
    for path in paths:
        workbook = load_workbook(path, read_only=True, data_only=True)
        try:
            rows = iter(workbook["All SKUs"].values)
            generated = next(rows)[1]
            next(rows)
            columns = next(rows)
            required = {"SKU", "UPC Code", "Full Description", "Price Type", *(key for key, _ in SPECS),
                        *(key for key, _ in DOCUMENTS)}
            if required.difference(columns):
                raise ValueError(f"Unexpected columns in {path.name}")
            for entry in rows:
                row = dict(zip(columns, entry))
                sku = field(row["SKU"])
                description = field(row["Full Description"])
                if (not re.fullmatch(r"[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*", sku) or not description
                        or len(sku.replace("-", "")) < (5 if sku.isdecimal() else 4)
                        or not re.search(r"[0-9]", sku)):
                    continue
                specs = {name: field(row[key]) for key, name in SPECS if field(row[key])}
                documents = {name: url for key, name in DOCUMENTS if (url := moen_document(row[key]))}
                records[sku.lower()].append({"sku": sku, "upc": gtin(row["UPC Code"]), "specs": specs,
                    "documents": documents, "kind": field(row["Price Type"]), "description": description,
                    "date": generated.date().isoformat() if isinstance(generated, dt.datetime) else None,
                    "file": path.name})
        finally:
            workbook.close()
    return records


def unique_models(records):
    models = {}
    for sku, rows in records.items():
        codes = {entry["upc"].lstrip("0") for entry in rows if entry["upc"]}
        if len(codes) > 1 or len({entry["kind"] for entry in rows if entry["kind"]}) > 1:
            continue
        candidate = max(rows, key=lambda row: (row["date"] or "", len(row["specs"]) + len(row["documents"])))
        if any(row["date"] == candidate["date"] and (
            any(candidate["specs"].get(key, value) != value for key, value in row["specs"].items()) or
            any(candidate["documents"].get(key, url) != url for key, url in row["documents"].items())
        ) for row in rows):
            continue
        if candidate["specs"] or candidate["documents"]:
            models[sku] = candidate
    return models


def match_listings(db, models):
    matches = defaultdict(list)
    for number, slug, existing in sitemap_matches(db, ["moen-"]):
        lower = slug.lower()
        if not lower.startswith("moen-") or not re.fullmatch(r"[A-Za-z0-9-]+", slug):
            continue
        for dash in re.finditer("-", lower):
            model = lower[dash.end():]
            row = models.get(model)
            if not row:
                continue
            title = lower[5:dash.start()]
            if not title or has_slug_term(title, ("pack-of", "multi-pack", "bundle", "compatible-with")):
                continue
            if not re.search(r"[a-z]", title):
                continue
            matches[model].append((number, slug, existing))
    number_matches = Counter(number for choices in matches.values() for number, _, _ in choices)
    for model, choices in matches.items():
        if len(choices) == 1 and number_matches[choices[0][0]] == 1:
            yield models[model], choices[0]


def product_record(record, listing, observed_at):
    number, slug, previous = listing
    product = json.loads(previous) if previous else {}
    known_model, known_upc = product.get("model"), product.get("upc")
    if (known_model and known_model.casefold() != record["sku"].casefold()) or (
        known_upc and record["upc"] and known_upc.lstrip("0") != record["upc"].lstrip("0")
    ):
        return None
    group = [{"group": PROVIDER, "name": "Manufacturer catalog type", "value": record["kind"]}] if record["kind"] else []
    group += [{"group": PROVIDER, "name": name, "value": value} for name, value in record["specs"].items()]
    documents = product.get("documents", [])
    links = {doc["url"]: doc for doc in documents}
    for name, url in record["documents"].items():
        links.setdefault(url, {"name": name, "url": url})
    source = {"provider": PROVIDER, "url": EXPORT_ROOT + record["file"], "observedAt": observed_at}
    sources = [item for item in product.get("sources", []) if item["provider"] != PROVIDER]
    product = {
        "internetNumber": str(number), "name": slug.replace("-", " "), "url": f"https://www.homedepot.com/p/{slug}/{number}",
        "brand": "Moen", "department": "Plumbing", **product, "model": known_model or record["sku"],
        "specifications": [item for item in product.get("specifications", []) if item["group"] != PROVIDER] + group,
        "sources": [*sources, source], "documents": list(links.values()),
    }
    if record["upc"] and not known_upc:
        product["upc"] = record["upc"]
    return product


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("workbooks", nargs="+", type=Path)
    parser.add_argument("--observed-at", required=True, help="Time the workbooks were downloaded, in UTC ISO format")
    args = parser.parse_args()
    observed = dt.datetime.fromisoformat(args.observed_at.replace("Z", "+00:00"))
    if observed.utcoffset() != dt.timedelta(0):
        parser.error("--observed-at must include a UTC timezone")
    observed_at = observed.isoformat().replace("+00:00", "Z")

    models = unique_models(read_workbooks(args.workbooks))
    with sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        matches = list(match_listings(db, models))
    counts = Counter()
    with args.output.open("w", encoding="utf-8") as output:
        for record, listing in sorted(matches, key=lambda pair: pair[1][0]):
            product = product_record(record, listing, observed_at)
            if not product:
                continue
            output.write(json.dumps(product, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["existing" if listing[2] else "new"] += 1
            counts["withDocuments"] += bool(record["documents"])
    print(json.dumps(counts))


if __name__ == "__main__":
    main()
