#!/usr/bin/env python3
"""Match WaterSense certification facts to exact Home Depot sitemap listings."""

import argparse
import csv
import datetime as dt
import io
import json
import re
import sqlite3
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words

PROVIDER = "EPA WaterSense"
CATEGORIES = {
    "LavatoryFaucets": ("Bath", "Bathroom faucets", "BathroomSinkAccessories", ("faucet", "aerator")),
    "FlushometerValveToilets": ("Bath", "Flushometer toilets", "Flushometer", ("toilet", "flushometer", "flush-valve")),
    "Showerheads": ("Bath", "Showerheads", "Showerhead", ("showerhead", "shower-head", "hand-shower", "handshower")),
    "SpraySprinklerBodies": ("Outdoors", "Spray sprinklers", "Sprinkler", ("sprinkler", "spray-head", "shrub-adapter")),
    "TankTypeToilets": ("Bath", "Toilets", "Toilets", ("toilet",)),
    "Urinals": ("Bath", "Urinals", "Urinal", ("urinal",)),
    "WeatherBasedIrrigationControllers": ("Outdoors", "Weather-based irrigation controls", "IrrigationController",
                                          ("irrigation-controller", "sprinkler-controller", "sprinkler-timer", "irrigation-timer")),
    "SoilMoistureBasedIrrigationControllers": ("Outdoors", "Soil-moisture irrigation controls",
                                              "SoilMoistureBasedIrrigationController", ("soil-moisture", "irrigation-controller")),
    "ReverseOsmosisSystems": ("Plumbing", "Reverse osmosis systems", "ReverseOsmosisSystems", ("reverse-osmosis",)),
}
BRAND_ALIASES = {"Rain Bird Industries": "Rain Bird", "Sloan Valve Company": "Sloan"}
IDENTITY_COLUMNS = {"Brand Name", "Model Name", "Model Number", "Universal Product Code(s)"}
CROSS_PRODUCT_TERMS = ("bundle", "replacement", "compatible-with", "repair-parts", "refill", "multi-pack", "pack-of")


def read_candidates(filename):
    candidates = defaultdict(dict)
    with ZipFile(filename) as archive:
        for kind in CATEGORIES:
            name = f"WaterSense-Products-{kind}.csv"
            with archive.open(name) as file:
                reader = csv.DictReader(io.TextIOWrapper(file, encoding="utf-8-sig", newline=""))
                if IDENTITY_COLUMNS.difference(reader.fieldnames or []):
                    raise ValueError(f"The required columns changed in {name}")
                for entry in reader:
                    model, brand = entry["Model Number"].strip(), entry["Brand Name"].strip()
                    if (not re.fullmatch(r"[A-Za-z0-9]+(?:[ .-][A-Za-z0-9]+)*", model)
                            or not re.search(r"[0-9]", model)):
                        continue
                    suffix = slug_words(model)
                    if len(suffix.replace("-", "")) < (6 if model.isdecimal() else 4):
                        continue
                    retailer_brand = slug_words(BRAND_ALIASES.get(brand, brand))
                    specs = tuple((key, value.strip()) for key, value in entry.items()
                                  if key not in IDENTITY_COLUMNS and value and value.strip() not in {"", "N/A"})
                    if not retailer_brand or not specs:
                        continue
                    # Ignore repeated submissions only if they have an identical model and set of technical facts.
                    identity = kind, retailer_brand, model.casefold(), specs
                    candidates[suffix][identity] = (brand, model)
    return candidates


def candidate_matches(kind, title, specs):
    if not has_slug_term(title, CATEGORIES[kind][3]):
        return False
    product_type = dict(specs).get("Product Type")
    if kind == "LavatoryFaucets":
        if product_type == "Faucet Accessory":
            return has_slug_term(title, ("aerator", "flow-regulator"))
        return product_type == "Faucet" and not has_slug_term(title, ("kitchen", "laundry", "aerator", "cartridge"))
    if kind == "TankTypeToilets":
        return not has_slug_term(title, ("toilet-seat", "toilet-tank", "toilet-bowl", "fill-valve", "flushometer"))
    if kind == "FlushometerValveToilets":
        if product_type == "Flushometer Valve":
            return has_slug_term(title, ("flushometer", "flush-valve")) and not has_slug_term(title, ("toilet-system",))
        return has_slug_term(title, ("toilet",)) and not has_slug_term(title, ("toilet-seat", "repair-kit"))
    if kind == "ReverseOsmosisSystems":
        return has_slug_term(title, ("filtration-system", "treatment-system", "filter-system", "water-system"))
    return True


def match_listings(db, candidates):
    matches = defaultdict(dict)
    listing_by_identity = defaultdict(set)
    terms = [term for _, _, _, group in CATEGORIES.values() for term in group]
    for number, slug, existing in sitemap_matches(db, terms):
        if not re.fullmatch(r"[A-Za-z0-9-]+", slug):
            continue
        lower = slug.lower()
        for dash in re.finditer("-", lower):
            suffix = lower[dash.end():]
            for identity, (brand, model) in candidates.get(suffix, {}).items():
                kind, retailer_brand, _, specs = identity
                prefix = retailer_brand + "-"
                if not lower.startswith(prefix):
                    continue
                title = lower[len(prefix):dash.start()]
                if has_slug_term(title, CROSS_PRODUCT_TERMS) or not candidate_matches(kind, title, specs):
                    continue
                listing_by_identity[identity].add(number)
                matches[number][identity] = brand, model, slug, existing
    for number, options in sorted(matches.items()):
        if len(options) == 1:
            identity, match = next(iter(options.items()))
            if len(listing_by_identity[identity]) == 1:
                yield number, identity, match


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("products_zip", type=Path, help="CSV ZIP from the EPA WaterSense Product Search page")
    parser.add_argument("output", type=Path)
    parser.add_argument("--observed-at", required=True, help="Time of CSV download, in UTC ISO format")
    args = parser.parse_args()
    observed = dt.datetime.fromisoformat(args.observed_at.replace("Z", "+00:00"))
    if observed.utcoffset() != dt.timedelta(0):
        parser.error("--observed-at must include a UTC timezone")
    observed_at = observed.isoformat().replace("+00:00", "Z")

    db = sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)
    counts = defaultdict(int)
    candidates = read_candidates(args.products_zip)
    with args.output.open("w", encoding="utf-8") as output:
        for number, (kind, _, _, specs), (brand, model, slug, existing) in match_listings(db, candidates):
            department, category, page, _ = CATEGORIES[kind]
            source_url = f"https://lookforwatersense.epa.gov/Product-Search-Results-{page}.html"
            if existing and any(source["provider"] != PROVIDER or source["url"] != source_url
                                for source in json.loads(existing)["sources"]):
                continue
            row = {
                "internetNumber": str(number), "name": slug.replace("-", " "),
                "url": f"https://www.homedepot.com/p/{slug}/{number}", "brand": brand, "model": model,
                "department": department, "categoryPath": [department, category],
                "specifications": [{"group": PROVIDER, "name": key, "value": value} for key, value in specs],
                "sources": [{"provider": PROVIDER, "url": source_url, "observedAt": observed_at}],
            }
            output.write(json.dumps(row, ensure_ascii=False) + "\n")
            counts[category] += 1
    db.close()
    print(json.dumps({"matched": sum(counts.values()), "byCategory": dict(counts)}))


if __name__ == "__main__":
    main()
