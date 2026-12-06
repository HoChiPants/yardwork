#!/usr/bin/env python3
"""Enrich exact Home Depot listings with California Energy Commission archive records."""

import argparse
import datetime as dt
import json
import re
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path
from typing import NamedTuple

from openpyxl import load_workbook

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


class Dataset(NamedTuple):
    file_id: int
    department: str
    category: str
    listing_terms: tuple
    fields: tuple


DATASETS = {
    "clothes-dryers-1994-2023": Dataset(9254, "Appliances", "Clothes dryers", ("dryer",), (
        "Energy Source", "Drum Capacity CuFt", "Voltage", "Vented", "Combination Unit", "Combined Energy Factor",
    )),
    "clothes-washers-1993-2023": Dataset(9255, "Appliances", "Clothes washers", ("washer", "washing-machine"), (
        "Washer Type", "Washer Axis", "Combination Unit", "Compartment Capacity Cu Ft", "Water Factor",
        "Integrated Modified Energy Factor", "Integrated Water Factor",
    )),
    "dishwashers-1993-2023": Dataset(9257, "Appliances", "Dishwashers", ("dishwasher",), (
        "Dishwasher Type", "Total Place Settings", "Per Cycle KWH", "Annual Energy Use KWH", "WaterUse Gallons per Cycle",
    )),
    "residential-cooking-2016-2023": Dataset(9258, "Appliances", "Residential cooking", (
        "microwave", "range", "cooktop", "oven", "cooking-top",
    ), (
        "Residential Cooking Type (*Type)", "Energy Source", "Installation Configuration", "Ignition Type",
        "Convection Fans? (T/F)", "Unit Width Inches", "Cavity Height Inches", "Cavity Width Inches",
        "Cavity Depth Inches", "Cavity Volume Cubic Feet", "Average Standby Power (Watts)",
    )),
    "high-efficacy-lighting-2016-2023": Dataset(9292, "Lighting", "High-efficacy lighting", (
        "light", "lighting", "bulb", "lamp", "luminaire", "downlight", "retrofit",
    ), (
        "Light Source Technology", "Product Type", "Connection Type", "Light Source Dimming Type",
        "Light Source Initial Luminous Efficacy", "Rated Correlated Color Temperature (CCT)", "Color Rendering Index",
        "Color Rendering R9", "Power Factor", "Rated Life (Hours) (Voluntary)", "Minimum Dimming Level (Percent)",
    )),
    "led-lighting-2017-2023": Dataset(9302, "Lighting", "LED lighting", (
        "light", "lighting", "bulb", "lamp", "luminaire", "downlight", "retrofit",
    ), (
        "Base Type", "Lamp Shape", "Dimmable (T/F)", "Minimum Dimming Level (%)",
        "Correlated Color Temperature (CCT)", "Rated Lifetime (hours)", "Lamp Power (watts)", "Lumen Output (lumens)",
        "Efficacy (lumens per watt)", "Color Rendering Index (Ra)", "Power Factor", "Dimming Control Compatibility",
    )),
    "plumbing-fittings-1983-2023": Dataset(9309, "Plumbing", "Plumbing fittings", (
        "faucet", "showerhead", "shower-head", "hand-shower", "aerator", "diverter", "spray-valve", "wash-fountain",
    ), (
        "Plumbing Fitting Type", "Pulsating? (Showerheads only)", "Minimum Flow Rate at 45 +/- 1 psi",
        "Minimum Flow Rate at 80 +/- 1 psi", "Minimum Flow Rate at 20 +/- 1 psi", "Flow Rate",
        "Leakage Rate (diverters only)", "Post Test Leakage Rate (diverters only)",
    )),
    "water-heaters-2019-2023": Dataset(9323, "Plumbing", "Water heaters", ("water-heater",), (
        "Energy Source", "Rated Volume", "Water Heater Type", "First Hour Rating", "Maximum Gallons Per Minute",
        "Recovery Efficiency", "Draw Pattern", "Uniform Energy Factor",
    )),
    "ice-makers-2008-2023": Dataset(9312, "Appliances", "Ice makers", ("ice-maker", "ice-machine"), (
        "Equipment Type", "Cooling Type", "Ice Type", "Ice Maker Process Type", "Harvest Rate Lbs/24 Hours",
        "Energy Consumption (Kwh/100 Lbs Of Ice)", "Water Consumption (Gallons/100 Lbs Of Ice)",
    )),
    "commercial-refrigerators-1991-2023": Dataset(9313, "Appliances", "Commercial refrigeration", (
        "refrigerator", "refrigerated", "freezer", "refrigeration", "merchandiser", "refrigerator-freezer",
    ), (
        "Comm Refrig Style", "Refrigerator Type", "Equipment Family", "Condensing Unit Configuration",
        "Compartment Type", "Refrig Defrost Type", "Refrigerant Type", "Total Volume Cu Ft",
        "Total Display Area Sq Ft", "Height Inches", "Width Inches", "Depth Inches", "Daily Energy Use",
    )),
    "misc-refrigerators-2020-2023": Dataset(9314, "Appliances", "Beverage coolers", (
        "beverage-cooler", "beverage-refrigerator", "wine-cooler", "wine-refrigerator", "beverage-center", "wine-cellar",
    ), (
        "Misc. Refrig. Product Class", "Variable Defrost Control (T/F)", "Total Refrigerated Volume (Cu. Ft.)",
        "Total Adjusted Volume (Cu. Ft.)", "Annual Energy Use (Kwh/Year)",
    )),
    "residential-refrigerators-1985-2023": Dataset(9315, "Appliances", "Residential refrigeration", (
        "refrigerator", "fridge", "freezer", "beverage-center", "wine-cooler", "wine-cellar",
    ), (
        "Refrig Style", "Refrig Defrost Type", "Refrigerator Type", "Refrig Access", "Built In Refrigerator",
        "Compact Refrigerator", "Automatic Ice Maker", "Refrigerant Type", "Fresh Food Volume Cu Ft",
        "Freezer Volume Cu Ft", "Total Volume Cu Ft", "Adjusted Volume Cu Ft", "Height Inches", "Width Inches",
        "Depth Inches", "Annual Energy Use KWH Yr",
    )),
    "water-dispensers-2007-2023": Dataset(9317, "Appliances", "Water dispensers", (
        "water-dispenser", "water-cooler", "water-dispenser-cooler",
    ), (
        "WaterDispType", "CoolingMedium", "WaterDispStyle", "RefrigeratedCompartment", "TemperaturesDelivered",
        "CoolingCapGPH", "HeatingCap6ozHr", "StandbykWhD",
    )),
    "ceiling-fans-2007-2023": Dataset(9267, "Lighting", "Ceiling fans", ("ceiling-fan",), (
        "Separate Fan & Light Controls", "Ceiling Fan Type", "Adjustable Speed Controls", "Reversible?",
        "Low CFM", "Low Watts", "Medium CFM", "Medium Watts", "High CFM", "High Watts",
        "(D) Ceiling Fan Blade Span (Inches) (As Required By Table D-4)", "Efficiency (CFM/Watt) (Not Large Diameter Fans)",
        "Light Source Type", "Standby Power (Watts)",
    )),
    "dehumidifiers-2011-2023": Dataset(9269, "Heating, Venting & Cooling", "Dehumidifiers", ("dehumidifier",), (
        "Dehumidifier Type", "Integrated Energy Factor (Liters/Kilowatt Hour)",
        "Case Volume (Cubic Feet) for Whole-Home Dehumidifiers", "Water Capacity (Pints/Day) for Portable Dehumidifiers",
        "Energy Factor (liters/kWh)",
    )),
    "exhaust-fans-2009-2023": Dataset(9271, "Heating, Venting & Cooling", "Exhaust fans", (
        "exhaust-fan", "ventilation-fan", "bath-fan", "bathroom-fan", "whole-house-fan", "ventilator",
    ), ("Fan Type", "Air Flow CFM", "Fan Motor Watts", "Air Flow Efficiency (CFM/Watts)")),
    "pumps-through-2023": Dataset(9273, "Plumbing", "Pumps", ("pump",), (
        "Pump Configuration", "Equipment Class", "PEICL", "PEIVL", "Pump Total Head (Ft)", "Volume Flow Rate (Gpm)",
        "Nominal Speed Of Rotation (Rpm)", "Motor Horsepower (Hp) For The Motor With Which The Pump Is Being Rated",
    )),
}

BRAND_ALIASES = {
    "a-o-smith": ("ao-smith",),
    "black-decker": ("black-decker", "blackdecker"),
    "black-decker-appliances": ("black-decker", "blackdecker"),
    "feit": ("feit-electric",),
    "general-electric": ("ge",),
    "kitchen-aid": ("kitchenaid",),
    "price-pfister": ("pfister",),
    "sterling-faucet": ("sterling",),
}
GE_SUBBRANDS = ("ge-profile-", "ge-adora-", "ge-cafe-")
UNRELATED = ("compatible-with", "replacement-for", "bundle", "combo", "pack-of", "multi-pack",
             "pedestal", "trim-kit", "supply-line", "installation-kit")
PROVIDER = "California Energy Commission archive"
MODEL = re.compile(r"[A-Za-z0-9]+(?:[-./][A-Za-z0-9]+)*", re.ASCII)


class Record(NamedTuple):
    brand: str
    model: str
    identity: str
    updated: str
    specs: dict
    listing_terms: tuple


def value_text(value):
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Yes" if value else "No"
    value = str(value).strip()
    if value.lower() in {"n/a", "na", "-", "null", "not applicable"}:
        return ""
    if value.lower() in {"true", "false"}:
        return "Yes" if value.lower() == "true" else "No"
    return value


def model_key(value):
    if not MODEL.fullmatch(value):
        return ""
    key = slug_words(value)
    compact = key.replace("-", "")
    if len(compact) < 5 or not any(char.isdigit() for char in compact):
        return ""
    return key


def record_date(value):
    if isinstance(value, dt.datetime):
        return value.date().isoformat()
    if isinstance(value, str) and value.strip():
        try:
            return dt.datetime.strptime(value.strip(), "%m/%d/%Y").date().isoformat()
        except ValueError:
            return ""
    return ""


def listing_terms(dataset, row):
    if dataset.file_id == 9309:
        kind = value_text(row["Plumbing Fitting Type"]).lower()
        if "aerator" in kind:
            return ("aerator",)
        if "diverter" in kind:
            return ("diverter",)
        if "showerhead" in kind:
            return ("showerhead", "shower-head", "hand-shower")
        if "faucet" in kind:
            return ("faucet",)
        if "val" in kind:
            return ("spray-valve",)
        if "fountain" in kind:
            return ("wash-fountain",)
        return ()
    if dataset.file_id == 9258:
        kind = value_text(row["Residential Cooking Type (*Type)"]).lower()
        if "micr" in kind:
            return ("microwave",)
        if "range" in kind:
            return ("range",)
        if "top" in kind:
            return ("cooktop", "cooking-top")
        if "oven" in kind:
            return ("oven",)
        return ()
    return dataset.listing_terms


def read_records(directory, names):
    records = defaultdict(list)
    source_counts = Counter()
    for name in names:
        dataset = DATASETS[name]
        workbook = load_workbook(directory / f"{name}.xlsx", read_only=True, data_only=True)
        try:
            rows = iter(workbook.active.values)
            columns = next(rows)
            required = {"Brand", "Model Number", "Add Date", "Modified Date", *dataset.fields}
            if missing := required.difference(columns):
                raise ValueError(f"{name} is missing columns: {', '.join(sorted(missing))}")
            for cells in rows:
                source_counts[name] += 1
                row = dict(zip(columns, cells))
                brand = value_text(row["Brand"])
                model = value_text(row["Model Number"])
                key = model_key(model)
                if not key or not brand or "/" in brand or len(brand) > 160 or len(model) > 120:
                    continue
                if not (terms := listing_terms(dataset, row)):
                    continue
                specs = {field: text for field in dataset.fields if (text := value_text(row.get(field)))}
                if not specs:
                    continue
                identity = value_text(row.get("Reference Number"))
                updated = record_date(row["Modified Date"]) or record_date(row["Add Date"])
                records[(name, slug_words(brand), key)].append(Record(brand, model, identity, updated, specs, terms))
        finally:
            workbook.close()
    return records, source_counts


def unambiguous_records(rows):
    if len({row.model.lower() for row in rows}) != 1:
        return None
    updated = max(row.updated for row in rows)
    recent = [row for row in rows if row.updated == updated]
    if len({row.listing_terms for row in recent}) != 1:
        return None
    specs = {}
    for row in recent:
        for field, value in row.specs.items():
            if field in specs and value != specs[field]:
                return None
            specs[field] = value
    chosen = max(recent, key=lambda row: (bool(row.identity), len(row.specs), row.identity))
    identities = sorted({row.identity for row in recent if row.identity})
    return chosen._replace(specs=specs, identity=", ".join(identities))


def index_models(records):
    by_model = defaultdict(list)
    for (name, brand, model), rows in records.items():
        if record := unambiguous_records(rows):
            by_model[model].append((name, brand, record))
    return by_model


def match_listings(db, models, names):
    terms = {term for name in names for term in DATASETS[name].listing_terms}
    choices = defaultdict(dict)
    for number, slug, existing in sitemap_matches(db, terms):
        if not re.fullmatch(r"[A-Za-z0-9-]+", slug):
            continue
        lower = slug.lower()
        if has_slug_term(lower, UNRELATED):
            continue
        for dash in re.finditer("-", lower):
            suffix = lower[dash.end():]
            for name, brand, record in models.get(suffix, ()):
                accepted = (brand, *BRAND_ALIASES.get(brand, ()))
                if "ge" in accepted and lower.startswith(GE_SUBBRANDS):
                    continue
                if any(lower.startswith(prefix + "-")
                       and has_slug_term(lower[len(prefix) + 1:dash.start()], record.listing_terms)
                       for prefix in accepted):
                    choices[(name, brand, suffix)][number] = (slug, existing, record)
    matches = defaultdict(dict)
    for (dataset, _, _), listings in choices.items():
        if len(listings) == 1:
            number, (slug, existing, record) = next(iter(listings.items()))
            matches[number].setdefault(dataset, []).append((slug, existing, record))
    return matches


def make_product(number, datasets, observed_at):
    entries = [(name, *options[0]) for name, options in sorted(datasets.items()) if len(options) == 1]
    if not entries:
        return None
    first_name, slug, existing, first_record = entries[0]
    product = json.loads(existing) if existing else {}
    known_model = product.get("model")
    if len({row.model.lower() for _, _, _, row in entries}) != 1:
        return None
    if known_model and MODEL.fullmatch(known_model) and model_key(known_model) != model_key(first_record.model):
        return None
    if known_model and not model_key(known_model):
        return None
    sources = {source["url"]: source for source in product.get("sources", [])}
    groups = {}
    for name, _, _, record in entries:
        dataset = DATASETS[name]
        url = f"https://www.energy.ca.gov/filebrowser/download/{dataset.file_id}?fid={dataset.file_id}"
        group = f"{PROVIDER} · {dataset.category}"
        sources[url] = {"provider": group, "url": url, "observedAt": observed_at}
        specs = dict(record.specs)
        if record.updated:
            specs["Archive record last updated"] = record.updated
        if record.identity:
            specs["Archive reference number"] = record.identity
        groups[group] = [{"group": group, "name": field, "value": value} for field, value in specs.items()]
    department, category = DATASETS[first_name][1:3]
    return {
        "internetNumber": str(number), "name": slug.replace("-", " "), "url": f"https://www.homedepot.com/p/{slug}/{number}",
        "department": department, "categoryPath": [department, category], "brand": first_record.brand, **product,
        "model": known_model or first_record.model, "sources": list(sources.values()),
        "specifications": [spec for spec in product.get("specifications", []) if spec["group"] not in groups]
        + [spec for group in groups.values() for spec in group],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("workbook_directory", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--observed-at", required=True, help="UTC ISO time the workbooks were downloaded")
    parser.add_argument("--dataset", choices=DATASETS, action="append")
    args = parser.parse_args()
    observed = dt.datetime.fromisoformat(args.observed_at.replace("Z", "+00:00"))
    if observed.utcoffset() != dt.timedelta(0):
        parser.error("--observed-at must include a UTC timezone")
    observed_at = observed.isoformat().replace("+00:00", "Z")
    names = tuple(dict.fromkeys(args.dataset or DATASETS))
    records, source_counts = read_records(args.workbook_directory, names)
    models = index_models(records)
    with sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        matches = match_listings(db, models, names)
    counts = Counter()
    categories = Counter()
    with args.output.open("w", encoding="utf-8") as output:
        for number, options in sorted(matches.items()):
            product = make_product(number, options, observed_at)
            if not product:
                continue
            output.write(json.dumps(product, ensure_ascii=False) + "\n")
            counts["enriched" if next(iter(options.values()))[0][1] else "new"] += 1
            for group in {spec["group"] for spec in product["specifications"] if spec["group"].startswith(PROVIDER)}:
                categories[group.removeprefix(f"{PROVIDER} · ")] += 1
    print(json.dumps({"sourceRows": dict(source_counts), "results": dict(counts), "byCategory": dict(categories)}))


if __name__ == "__main__":
    main()
