#!/usr/bin/env python3
"""Match Simpson Strong-Tie product information table rows to Home Depot IDs."""

import argparse
import datetime as dt
import json
import re
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words

PROVIDER = "Simpson Strong-Tie Product Information"
BRAND = "simpson-strong-tie"
PAGE_URL = re.compile(r"https://www\.strongtie\.com/[a-z0-9_.-]+/[a-z0-9_.-]+/p/[a-z0-9_.-]+", re.I)
MODEL = re.compile(r"[A-Za-z0-9]+(?:[./-][A-Za-z0-9]+)*")
FIELD_NAMES = {"Ga.": "Steel gauge", "Packaging Qty.": "Manufacturer packaging quantity",
               "Box Qty.": "Manufacturer box quantity", "Carton Qty.": "Manufacturer carton quantity"}
PRODUCT_FIELDS = {"Coating/Material", "Coating", "Finish", "Material", "Anchor Body Material", "Fastener Material",
                  "Screw Size", "Fastener Size", "Nail Size", "Drive Type", "Head Type", "Thread Type", "TPI",
                  "Point Type", "Product Includes", "Joist Size", "Member Size", "Installs With",
                  "Shank Type", "Grip Length", "Collation Type", "Collation Angle", "Color", "Nominal Post Size",
                  "Compatible Tools", "Approx. Count per Lb.", "Drilling Depth", "Pipe Diameter", "Skew L/R",
                  "No. of Color Bands", *FIELD_NAMES}
MEASUREMENT = re.compile(r"[A-Za-z][A-Za-z .0-9/-]{0,60} \((?:in\.|mm|mil|deg)\)")
PACK_QUANTITY = re.compile(r"(?:^|-)(?:pack-of-(\d+)|(\d+)-(?:pack|packs|per-box))(?:-|$)")


def read_model_rows(captures, counts):
    candidates = defaultdict(list)
    for path in captures:
        with path.open(encoding="utf-8") as source:
            for line in source:
                capture = json.loads(line)
                counts["pageAttempts"] += 1
                url = capture["url"]
                if capture["status"] != "captured" or not PAGE_URL.fullmatch(url):
                    continue
                counts["capturedPages"] += 1
                observed_at = capture["observedAt"]
                if dt.datetime.fromisoformat(observed_at).utcoffset() != dt.timedelta(0):
                    raise ValueError(f"Expected a UTC capture date for {url}")
                for table in capture["tables"]:
                    columns = table["columns"]
                    if columns.count("Model No.") != 1 or len(set(columns)) != len(columns):
                        continue
                    for cells in table["rows"]:
                        if len(cells) != len(columns):
                            continue
                        row = dict(zip(columns, cells))
                        model = row["Model No."]
                        if (not MODEL.fullmatch(model) or len(model) < 3 or model.isdigit() or not re.search(r"\d", model)):
                            continue
                        fields = {FIELD_NAMES.get(name, name): value for name, value in row.items()
                                  if (name in PRODUCT_FIELDS or MEASUREMENT.fullmatch(name)) and len(value) <= 4000
                                  and value not in {"", "—", "–", "-", "N/A"}}
                        if fields:
                            counts["capturedModelRows"] += 1
                            candidates[slug_words(model)].append((model, fields, url, observed_at))

    records = {}
    for key, rows in candidates.items():
        fields = defaultdict(set)
        for _, row, _, _ in rows:
            for name, value in row.items():
                fields[name].add(value)
        if any(len(values) > 1 for values in fields.values()):
            counts["conflictingSourceModels"] += 1
            continue
        # Use the source that displays the largest set of agreed fields together.
        records[key] = max(rows, key=lambda row: (len(row[1]), row[3], row[2]))
    counts["uniqueSourceModels"] = len(records)
    return records


def match_listings(db, models, counts):
    offers = defaultdict(list)
    for number, slug, previous in sitemap_matches(db, [BRAND + "-"]):
        if not slug.lower().startswith(BRAND + "-") or not re.fullmatch(r"[A-Za-z0-9-]+", slug):
            continue
        counts["brandListings"] += 1
        tail = slug.lower().removeprefix(BRAND + "-")
        matches = [(tail[:dash.start()], tail[dash.end():]) for dash in re.finditer("-", tail) if tail[dash.end():] in models]
        if len(matches) != 1:
            counts["withoutUniqueTerminalModel"] += 1
            continue
        title, model = matches[0]
        if not re.search(r"[a-z]", title) or has_slug_term(title, ("compatible-with", "multi-pack", "multipack", "bundle")):
            counts["bundleOrVariantListings"] += 1
            continue
        fields = models[model][1]
        offered_quantities = {int(a or b) for a, b in PACK_QUANTITY.findall(title)}
        manufacturer_quantity = fields.get("Manufacturer packaging quantity", fields.get("Manufacturer box quantity", "")).replace(",", "")
        if offered_quantities and (not manufacturer_quantity.isdecimal() or offered_quantities != {int(manufacturer_quantity)}):
            counts["packageMismatch"] += 1
            continue
        offers[model].append((number, slug, json.loads(previous) if previous else {}))

    for model, listings in offers.items():
        if len(listings) != 1:
            counts["sharedModelListings"] += len(listings)
            continue
        yield models[model], *listings[0]


def make_product(record, number, slug, previous):
    model, fields, source_url, observed_at = record
    if ((previous.get("model") and slug_words(previous["model"]) != slug_words(model))
            or (previous.get("brand") and slug_words(previous["brand"]) not in {"simpson", BRAND})):
        return None
    sources = {source["url"]: source for source in previous.get("sources", [])}
    sources[source_url] = {"provider": PROVIDER, "url": source_url, "observedAt": observed_at}
    specifications = [spec for spec in previous.get("specifications", []) if spec["group"] != PROVIDER]
    specifications.extend({"group": PROVIDER, "name": name, "value": value} for name, value in fields.items())
    if len(sources) > 20 or len(specifications) > 1000:
        return None
    return {"internetNumber": str(number), "name": slug.replace("-", " "), "brand": "Simpson Strong-Tie",
            "url": f"https://www.homedepot.com/p/{slug}/{number}", "department": "Hardware", **previous,
            "model": previous.get("model") or model, "specifications": specifications, "sources": list(sources.values())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("captures", nargs="+", type=Path)
    args = parser.parse_args()
    counts = Counter()
    models = read_model_rows(args.captures, counts)
    db = sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)
    with args.output.open("w", encoding="utf-8") as output:
        for row, number, slug, previous in match_listings(db, models, counts):
            product = make_product(row, number, slug, previous)
            if not product:
                counts["conflictingExistingDetails"] += 1
                continue
            output.write(json.dumps(product, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["enriched" if previous.get("specifications") else "newSpecifications"] += 1
            counts["technicalFields"] += len(row[1])
    db.close()
    print(json.dumps(counts, indent=2))


if __name__ == "__main__":
    main()
