#!/usr/bin/env python3
"""Match the public Klein Tools product feed to exact Home Depot listings."""

import argparse
import csv
import datetime as dt
import io
import json
import re
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from zipfile import ZipFile

from home_depot_catalog_match import gtin, has_slug_term, sitemap_matches, slug_words

PROVIDER = "Klein Tools Product Feed"
SOURCE = "https://www.kleintools.com/feeds/distributor"
PRODUCT_MEMBER = "KleinTools/Distributor.txt"
DIMENSION_MEMBER = "KleinTools/product-dimensions.txt"
DIMENSION_GROUP = "Klein Tools item and standard pack"
DOCUMENT_TYPES = (("Brochure", "Manufacturer brochure or specification"),
                  ("Instructions", "Manufacturer instructions"), ("MSDS", "Safety data sheet"))
DIMENSIONS = (
    "Standard Pack Size", "Standard Pack Height (in)", "Standard Pack Width (in)",
    "Standard Pack Depth (in)", "Standard Pack Weight (lbs)", "Item Height (in)",
    "Item Width (in)", "Item Depth (in)", "Item Weight (lbs)",
)
PRODUCT_COLUMNS = {"Product Number", "Catalog Number", "Obsolete", "Title", "UPC",
                   "Category 1", "Category 2", "Category 3", "Category 4",
                   *(f"{key} {i}" for key, _ in DOCUMENT_TYPES for i in range(1, 4))}
NON_SINGLE_LISTING = re.compile(r"(?:^|-)(?:0[2-9]|[2-9]|[1-9]\d+)-(?:pack|packs)(?:-|$)")


def document_url(raw):
    url = urlsplit(raw.strip())
    if (url.scheme not in {"http", "https"} or url.netloc not in
            {"www.kleintools.com", "data.kleintools.com", "www.kleintools.eu"} or not url.path.lower().endswith(".pdf")):
        return ""
    return urlunsplit(("https", url.netloc, url.path.replace(" ", "%20"), url.query, ""))


def read_dimensions(archive):
    results = defaultdict(list)
    with io.TextIOWrapper(archive.open(DIMENSION_MEMBER), encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source, delimiter="|", quoting=csv.QUOTE_NONE)
        if not {"Product Number", "Catalog Number", *DIMENSIONS}.issubset(reader.fieldnames or []):
            raise ValueError("The Klein Tools dimension sheet format changed")
        for row in reader:
            if None in row or any(row[key] is None for key in DIMENSIONS):
                continue
            key = (row["Product Number"].strip(), row["Catalog Number"].strip())
            facts = {name: row[name].strip() for name in DIMENSIONS
                     if re.fullmatch(r"\d+(?:\.\d+)?", row[name].strip()) and float(row[name]) > 0}
            if facts:
                results[key].append(facts)
    return {key: rows[0] for key, rows in results.items() if all(row == rows[0] for row in rows)}


def read_products(archive, counts):
    dimensions = read_dimensions(archive)
    models = defaultdict(list)
    with io.TextIOWrapper(archive.open(PRODUCT_MEMBER), encoding="utf-8-sig", newline="") as source:
        reader = csv.reader(source, delimiter="|", quoting=csv.QUOTE_NONE)
        header = next(reader)
        first_attribute = header.index("Attribute 1 Label")
        if not PRODUCT_COLUMNS.issubset(header[:first_attribute]):
            raise ValueError("The Klein Tools product feed format changed")
        for values in reader:
            counts["feedRows"] += 1
            attributes = values[first_attribute:]
            if attributes and attributes[-1] == "":
                attributes = attributes[:-1]
            if len(values) < first_attribute or len(attributes) % 2:
                continue
            row = dict(zip(header[:first_attribute], values[:first_attribute]))
            sku = row["Catalog Number"].strip()
            if (row["Obsolete"] not in {"N", "Y"} or not row["Title"].strip()
                    or not re.fullmatch(r"[A-Za-z0-9]+(?:[-./][A-Za-z0-9]+)*", sku)
                    or len(re.sub(r"[-./]", "", sku)) < 4 or not re.search(r"\d", sku)):
                continue
            pairs = [(label.strip(), value.strip()) for label, value in zip(attributes[::2], attributes[1::2])]
            conflicts = {key for key, frequency in Counter(label.casefold() for label, _ in pairs).items() if frequency > 1}
            facts = {label: value for label, value in pairs if 0 < len(label) <= 200 and 0 < len(value) <= 4000
                     and label.casefold() not in conflicts}
            if not facts:
                continue
            categories = [row[f"Category {i}"].strip() for i in range(4, 0, -1)]
            documents = {url: name for key, name in DOCUMENT_TYPES for i in range(1, 4)
                         if (url := document_url(row[f"{key} {i}"]))}
            status = "Obsolete" if row["Obsolete"] == "Y" else "Listed as current in this feed"
            counts["eligibleFeedRows"] += 1
            models[slug_words(sku)].append({"model": sku, "upc": gtin(row["UPC"]), "status": status,
                "facts": facts, "categories": [category for category in categories if 0 < len(category) <= 160],
                "dimensions": dimensions.get((row["Product Number"].strip(), sku), {}), "documents": documents})
    return {sku: products[0] for sku, products in models.items() if len(products) == 1}


def matched_listings(db, models, counts):
    listings = defaultdict(list)
    for number, slug, existing in sitemap_matches(db, ["klein-tools-"]):
        if not slug.lower().startswith("klein-tools-") or not re.fullmatch(r"[A-Za-z0-9-]+", slug):
            continue
        counts["brandListings"] += 1
        title = slug.lower().removeprefix("klein-tools-")
        matches = [(dash.start(), title[dash.end():]) for dash in re.finditer("-", title) if title[dash.end():] in models]
        if len(matches) != 1:
            counts["withoutUniqueTerminalModel"] += 1
            continue
        split, model = matches[0]
        title = title[:split]
        listings[model].append((number, slug, title, existing))

    for model, offers in listings.items():
        row = models[model]
        if len(offers) > 1:
            counts["sharedModelListings"] += len(offers)
            continue
        number, slug, title, previous = offers[0]
        if (not re.search(r"[a-z]", title) or NON_SINGLE_LISTING.search(title)
                or has_slug_term(title, ("multi-pack", "multipack", "bundle", "pack-of", "compatible-with"))):
            counts["bundleOrVariantListings"] += 1
            continue
        yield row, number, slug, json.loads(previous) if previous else {}


def make_product(row, number, slug, previous, observed_at):
    known_model, known_upc, known_brand = (previous.get(key) for key in ("model", "upc", "brand"))
    if ((known_model and slug_words(known_model) != slug_words(row["model"]))
            or (known_brand and slug_words(known_brand) not in {"klein", "klein-tools"})
            or (known_upc and row["upc"] and known_upc.lstrip("0") != row["upc"].lstrip("0"))):
        return None
    facts = [{"group": PROVIDER, "name": name, "value": value} for name, value in row["facts"].items()]
    facts.append({"group": PROVIDER, "name": "Manufacturer catalog status", "value": row["status"]})
    dimension_facts = [{"group": DIMENSION_GROUP, "name": name, "value": value} for name, value in row["dimensions"].items()]
    other_facts = [spec for spec in previous.get("specifications", []) if spec["group"] not in {PROVIDER, DIMENSION_GROUP}]
    documents = {item["url"]: item for item in previous.get("documents", [])}
    for url, name in row["documents"].items():
        documents.setdefault(url, {"name": name, "url": url})
    sources = {source["url"]: source for source in previous.get("sources", [])}
    sources[SOURCE] = {"provider": PROVIDER, "url": SOURCE, "observedAt": observed_at}
    if len(sources) > 20 or len(documents) > 50 or len(other_facts) + len(facts) + len(dimension_facts) > 1000:
        return None
    product = {"internetNumber": str(number), "name": slug.replace("-", " "), "brand": "Klein Tools",
        "url": f"https://www.homedepot.com/p/{slug}/{number}", "department": "Tools",
        "categoryPath": list(dict.fromkeys(["Tools", *row["categories"]])), **previous,
        "model": known_model or row["model"], "specifications": other_facts + facts + dimension_facts,
        "sources": list(sources.values()), "documents": list(documents.values())}
    if row["upc"] and not known_upc:
        product["upc"] = row["upc"]
    return product


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--observed-at", required=True, help="Time of the download in UTC ISO format")
    args = parser.parse_args()
    observed = dt.datetime.fromisoformat(args.observed_at.replace("Z", "+00:00"))
    if observed.utcoffset() != dt.timedelta(0):
        parser.error("--observed-at must include a UTC timezone")
    observed_at = observed.isoformat().replace("+00:00", "Z")

    counts = Counter()
    with ZipFile(args.archive) as archive:
        models = read_products(archive, counts)
    counts["uniqueFeedModels"] = len(models)
    db = sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)
    with args.output.open("w", encoding="utf-8") as output:
        for row, number, slug, previous in matched_listings(db, models, counts):
            product = make_product(row, number, slug, previous, observed_at)
            if not product:
                counts["conflictingExistingDetails"] += 1
                continue
            output.write(json.dumps(product, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["enriched" if previous.get("specifications") else "newSpecifications"] += 1
            counts["technicalFields"] += len(row["facts"])
            counts["itemAndStandardPackFields"] += len(row["dimensions"])
            counts["manufacturerDocumentLinks"] += len(row["documents"])
            counts["obsoleteInManufacturerFeed"] += row["status"] == "Obsolete"
    db.close()
    print(json.dumps(counts, indent=2))


if __name__ == "__main__":
    main()
