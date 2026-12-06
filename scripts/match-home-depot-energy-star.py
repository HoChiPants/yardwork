#!/usr/bin/env python3
"""Match EPA ENERGY STAR specifications to exact Home Depot sitemap identities."""

import argparse
import csv
import datetime as dt
import json
import re
import sqlite3
from collections import defaultdict
from pathlib import Path
from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words

DATASETS = {
    "p5st-her9": ("Appliances", "Refrigerators", ("refrigerator", "fridge"), (
        "Type", "Product Class", "Defrost Type", "Compact", "Built-in", "Thru the Door Dispenser", "Ice Maker",
        "Counter Depth", "Height (in)", "Width (in)", "Capacity (Total Volume) (ft3)", "Adjusted Volume (ft3)",
        "Annual Energy Use (kWh/yr)", "US Federal Standard (kWh/yr)", "Refrigerant Type", "Refrigerant with GWP",
    )),
    "q8py-6w3f": ("Appliances", "Dishwashers", ("dishwasher",), (
        "Type", "Width (inches)", "Depth (inches)", "Capacity - Maximum Number of Place Settings",
        "Soil-Sensing Capability", "Tub Material", "Drying Method", "Additional Product Features",
        "Annual Energy Use (kWh/yr)", "Water Use (gallons/cycle)", "Connected Capable",
    )),
    "bghd-e2wd": ("Appliances", "Clothes washers", ("washer", "washing-machine"), (
        "Load Configuration", "Special Type", "Additional Washer Features", "Volume (cu. ft.)", "Height (inches)",
        "Width (inches)", "Depth (inches)", "Integrated Modified Energy Factor (IMEF)", "Annual Energy Use (kWh/yr)",
        "Integrated Water Factor (IWF)", "Annual Water Use (gallons/yr)", "Connected",
    )),
    "t9u7-4d2j": ("Appliances", "Clothes dryers", ("dryer",), (
        "Product Type", "Fuel Type", "Special Type", "Heat Pump Technology", "Voltage (V)", "Drum Capacity (cu-ft)",
        "Height (inches)", "Width (inches)", "Depth (inches)", "Combined Energy Factor (CEF)",
        "Estimated Annual Energy Use (kWh/yr)", "Estimated Energy Test Cycle Time (min)", "Vented or Ventless",
        "Additional Dryer Features", "Connected",
    )),
    "pbpq-swnu": ("Plumbing", "Water heaters", ("water-heater", "tankless-water-heating"), (
        "Type", "Heat Pump Type", "Fuel", "Vent Type", "Storage Volume (gallons)", "First Hour Rating (gallons)",
        "Maximum Gallons Per Minute", "Minimum Gallons Per Minute", "Uniform Energy Factor (UEF)",
        "Electric Usage (kWh/yr)", "Therms/year for Natural Gas", "Gallons/year for Propane",
        "Max. Input Rate for Gas Products (Btu/hr)", "Electric Input (kW)", "Input Voltage for HPWH (V)",
        "Tank Height (inches)", "Height to Vent (inches)", "Tank Diameter (inches)",
        "Water Heater Depth (inches)", "Water Heater Height (inches)", "Water Heater Width (inches)", "Sound Pressure Level",
    )),
    "5xn2-dv4h": ("Heating, Venting & Cooling", "Room air conditioners", ("air-conditioner",), (
        "Height (inches)", "Width (inches)", "Depth (inches)", "Weight (lbs)", "Cooling Capacity (Btu/hr)",
        "Voltage (volts)", "Type", "Installation Mounting Type", "Support Bracket", "Heating Mode", "Casement Window",
        "Variable Speed Compressor", "Combined Energy Efficiency Ratio (CEER)", "Annual Energy Use (kWh/yr)",
        "Refrigerant Type", "Connected Capable",
    )),
    "mgiu-hu4z": ("Heating, Venting & Cooling", "Dehumidifiers", ("dehumidifier",), (
        "Dehumidifier Type", "Alternate Configuration Type", "Dehumidifier Efficiency (Integrated Energy Factor - L/kWh)",
        "Dehumidifier Water Removal Capacity (pints/day)", "Whole-home Dehumidifier Case Volume (cu. ft.)",
        "Annual Energy Consumption (kWh/year)", "Refrigerant Type", "Refrigerant Charge (ounces)", "Connected Capable",
        "Connected Features",
    )),
    "2te3-nmxp": ("Lighting", "Ceiling fans", ("ceiling-fan",), (
        "Indoor/Outdoor", "Product Type", "Blade Span (Diameter) (in.)", "Ceiling Fan Efficiency (CFM/W)",
        "Fan Power Consumption-Low Speed (W)", "Fan Power Consumption-High Speed (W)", "Fan Power Consumption-Standby (W)",
        "Ceiling Fan Features", "Ceiling Fan Components Warranty (Years)", "Light Source Technology",
        "Total Light Output (lumens)", "Total Lighting Input Power (Watts)", "Light Color Appearance (CCT)",
        "Light Color Quality (CRI)", "Light Kit Dimmability", "Connected Functionality",
    )),
    "ej6d-wb4c": ("Lighting", "Downlights", ("downlight", "recessed-light", "led-recessed", "recessed-led", "retrofit-light"), (
        "Indoor/Outdoor", "Fixture Type", "Total Light Output (lumens)", "Total Input Power (Watts)",
        "Energy Efficiency (lumens/Watt)", "Appearance/Correlated Color Temperature (Kelvin)", "Color Quality (CRI)",
        "Light Source Life (hours)", "Can Size(s) (inches)", "Can Rating(s)", "Light Source Connection/Base Type",
    )),
    "8dv7-nngq": ("Heating, Venting & Cooling", "Ventilating fans", (
        "exhaust-fan", "bath-fan", "bathroom-fan", "ventilation-fan", "ventilator", "range-hood", "inline-fan", "in-line-fan",
    ), (
        "Type", "Number of Speeds", "Duct Size", "Sound Level (sones)", "Lighting", "Airflow 1 (cfm)", "Airflow 2 (cfm)",
        "Airflow 3 (cfm)", "Bathroom and Utility Room Airflow at 0.25 in. w.g.",
        "Bathroom and Utility Room Sound Level (sones) at 0.25 in. w.g.", "Ventilating Fan Features",
    )),
    "8t9c-g3tn": ("Appliances", "Residential freezers", ("freezer",), (
        "Type", "Product Class", "Defrost Type", "Compact", "Built-in", "Capacity (cu. ft.)",
        "Adjusted Volume (cu. ft.)", "Annual Energy Use (kWh/yr)", "Refrigerant Type", "Connected Functionality",
    )),
    "m6gi-ng33": ("Appliances", "Electric cooking", ("range", "cooktop", "cooking-top"), (
        "Product Type", "Installation Type", "Cooking Top Technology", "Width (inches)", "Height (inches)", "Depth (inches)",
        "Number of Cooking Zones", "Control Type", "Voltage (volts)", "Amperage (amps)", "Annual Energy Consumption (kWh/year)",
    )),
    "qsc8-7f7k": ("Appliances", "Water dispensers", ("water-dispenser", "water-cooler"), (
        "Type", "Water Source", "Water Conditioning", "Daily Energy Use (On Mode With No Water Draw) (kWh/day)",
        "Cold-Water Dispenser Capacity (gal/hour)", "Hot-Water Dispenser Capacity (exact 6 oz. cups/hour)",
        "Dispensed Water Temperature - Cold Water (F)", "Dispensed Water Temperature - Hot Water (F)", "Refrigerant Type",
    )),
    "wati-2tfp": ("Appliances", "Commercial refrigeration", (
        "refrigerator", "refrigerated", "freezer", "merchandiser", "refrigeration",
    ), (
        "Type", "Configuration (Vertical/Chest)", "Product Description", "Defrost Type", "Number of Doors", "Number of Drawers",
        "Total Volume (cu. ft.)", "Total Display Area (sq. ft.)", "Height (in.)", "Width (in.)", "Depth (in.)",
        "Reported Daily Energy Consumption (kWh/day)", "Refrigerant Type",
    )),
    "m8cf-pkii": ("Outdoors", "Pool pumps", ("pool-pump", "booster-pump", "swimming-pool-pump"), (
        "Product Type", "Motor Design", "Weighted Energy Factor (WEF) (kgal/kWh)", "Flow (GPM) at low speed measurement point",
        "Flow (GPM) at high speed measurement point", "Power (W) at low speed measurement point",
        "Power (W) at high speed measurement point", "Hydraulic Horsepower (HHP)", "Rated Horsepower (HP)", "Freeze Protection",
    )),
    "7p2p-wkbf": ("Heating, Venting & Cooling", "Smart thermostats", ("thermostat",), (
        "Static Temperature Accuracy (±°F)", "Standby Power (W)", "Time to Enter Standby (s)",
        "Thermostat Heating and Cooling Control Features", "Thermostat Communication Method",
    )),
    "e4mh-a2u3": ("Heating, Venting & Cooling", "Packaged commercial HVAC", ("air-conditioner", "heat-pump", "package-unit"), (
        "Type", "Split System or Single Package", "Cooling Capacity (kBtu/h)", "Heating Capacity at 47°F (kBtu/h)",
        "Heating Capacity at 17°F (kBtu/h)", "EER2 Rating (Btu/Wh)", "SEER2 Rating (Btu/Wh)", "IEER Rating (Btu/Wh)",
        "HSPF2 Rating (Btu/Wh)", "Refrigerant Type",
    )),
    "gaa3-swy6": ("Heating, Venting & Cooling", "Room air cleaners", ("air-cleaner", "air-purifier", "air-purification"), (
        "Room Size (sq.ft.)", "Dust-Free Clean Air Delivery Rate (cfm)", "Smoke-Free Clean Air Delivery Rate (cfm)",
        "Pollen-Free Clean Air Delivery Rate (cfm)", "PM2.5-Free Clean Air Delivery Rate (cfm)",
        "Dust-Free Clean Air Delivery Rate per Watt (cfm/Watt)", "Smoke-Free Clean Air Delivery Rate per Watt (cfm/Watt)",
        "Pollen-Free Clean Air Delivery Rate per Watt (cfm/Watt)", "Integrated Energy Factor (cfm/Watt)",
        "Annual Energy Use (kWh/yr)", "Technology Types", "Ozone Emissions (ppb)",
        "Filter #1 Type", "Replacement Model Number for Filter #1", "Filter #2 Type", "Replacement Model Number for Filter #2",
        "Filter #3 Type", "Replacement Model Number for Filter #3", "Filter #4 Type", "Replacement Model Number for Filter #4",
        "Connected Capable", "Connects Using", "Connected Features", "Automatic Mode",
    )),
    "qaxz-ikcb": ("Doors & Windows", "Storm windows", ("storm-window",), (
        "Product Type", "ENERGY STAR Storm Window Zone", "Operator type", "Number of tracks", "Frame Material",
        "Frame Finished (painted or coated)", "Glazing Material", "Number of glazing layers", "Emissivity", "Solar Transmittance",
        "AERC 1.2 Air Leakage Rating", "Screen included", "Screen Size", "Weep Holes", "Alternate  Moisture Management",
        "Weather Stripping included", "Thermal breaks for metal frame mounting included", "Manufacturer Warranty Period",
    )),
    "xmq6-bm79": ("Plumbing", "Commercial water heaters", ("water-heater", "water-heating"), (
        "Type", "Fuel Type", "Vent Type", "Storage Volume (gallons)", "Tank Height (in.)", "Height to Vent (in.)",
        "Tank Diameter (in.)", "Vent Size (in.)", "Vent Size 2 (in.)", "Input Rate  - Gas-fired (kBtu/hr)",
        "Thermal Efficiency (TE)", "Standby Loss (Btu/hr)", "Electric Input - Electric Heat Pump (kW)",
        "Coefficient of Performance (COPh)", "Optional Status and Messaging Features",
    )),
    "5jwe-c8xm": ("Electrical", "AC-output EV chargers", ("ev-charger", "ev-charging", "electric-vehicle-charger", "charging-station", "evse"), (
        "Product Type", "Max Nameplate Output Current (A)", "Input Voltage (V)", "Maximum Output Power (kW)",
        "Number of Outputs", "Maximum Output Cord Length (ft.)", "Output Cord Gauge (AWG)", "Network Capability",
        "Network Connection Types Available", "Connected Capable", "Connects Using", "Protocols Used to Support Smart Charging",
        "Is Broadband Internet Connection Needed for Demand Response?", "Auxiliary Product Features", "Product Features",
        "No Vehicle Mode Input Power (watts)", "Partial On Mode Input Power (watts)", "Idle Mode Input Power (watts)",
        "Full Current Operation Mode Test: Total Loss (watts)",
    )),
    "t3a6-mkxz": ("Electrical", "DC-output EV chargers", ("ev-charger", "ev-charging", "electric-vehicle-charger", "charging-station", "evse"), (
        "DC-input or AC-input", "Single Phase or Three Phase", "Product Configuration", "Connector Type", "Network Capability",
        "Network Connection Types Available", "Output Cord Length (ft.)", "Output Cord Gauge (AWG)", "Connected Capable",
        "Maximum Available Output Power", "Maximum Nameplate Output Current (A) AC-Input", "Rated Input Voltage (V) AC-Input",
        "Maximum Nameplate Output Current (A) DC- Input", "Rated Input Voltage (V) DC-Input", "Number of Outputs",
        "Integral Battery Bank", "Average Loading-Adjusted Efficiency (%) AC-Input", "Average Loading-Adjusted Efficiency (%) DC-Input",
    )),
}
ORIGINAL_DATASETS = ("p5st-her9", "q8py-6w3f", "bghd-e2wd")
RELATED_ITEMS = ("bundle", "hose", "handle", "replacement", "parts", "accessory", "cart", "compatible-with", "pack-of")
DATASET_RELATED_ITEMS = {
    "gaa3-swy6": ("filter-pack", "filter-set", "hepa-filter-for", "prefilter-for"),
    "5jwe-c8xm": ("charging-cable-for", "adapter", "mounting-bracket", "holder", "pedestal-only"),
    "t3a6-mkxz": ("charging-cable-for", "adapter", "mounting-bracket", "holder", "pedestal-only"),
}
PROVIDER = "EPA ENERGY STAR"
BRAND_ALIASES = {"feit": ("feit-electric",), "general-electric": ("ge",), "kitchen-aid": ("kitchenaid",)}


def certification_rows(directory, datasets):
    candidates = defaultdict(list)
    for dataset in datasets:
        _, _, _, fields = DATASETS[dataset]
        prefix = "Thermostat " if dataset == "7p2p-wkbf" else ""
        model_column, brand_column = f"{prefix}Model Number", f"{prefix}Brand Name"
        with (directory / f"{dataset}.csv").open(encoding="utf-8-sig", newline="") as source:
            reader = csv.DictReader(source)
            required = {model_column, brand_column, "Markets", "ENERGY STAR Unique ID", *fields}
            if required.difference(reader.fieldnames or []):
                raise ValueError(f"The required CSV columns changed for {dataset}")
            for row in reader:
                model = row[model_column].strip()
                brand = row[brand_column].strip()
                cert_id = row["ENERGY STAR Unique ID"].strip()
                markets = {value.strip() for value in row["Markets"].split(",")}
                if "United States" not in markets or not cert_id.isascii() or not cert_id.isdecimal():
                    continue
                if dataset == "e4mh-a2u3" and row["Split System or Single Package"] != "Packaged":
                    continue
                if (not re.fullmatch(r"[a-z0-9]{2,}(?:[-./][a-z0-9]+)*", model, re.I | re.ASCII)
                        or len(re.sub(r"[-./]", "", model)) < (5 if dataset == "ej6d-wb4c" else 6)
                        or (dataset != "ej6d-wb4c" and not re.search(r"[A-Za-z]", model))
                        or not re.search(r"[0-9]", model)):
                    continue
                brand_slug = slug_words(brand)
                if brand_slug:
                    candidates[slug_words(model)].append((dataset, cert_id, brand_slug, row | {
                        "Model Number": model, "Brand Name": brand,
                    }))
    return candidates


def match_listings(db, candidates, datasets):
    matches = defaultdict(list)
    identities = defaultdict(set)
    terms = [term for dataset in datasets for term in DATASETS[dataset][2]]
    for number, slug, existing in sitemap_matches(db, terms):
        lower = slug.lower()
        if not re.fullmatch(r"[a-zA-Z0-9-]+", slug):
            continue
        for position in (dash.end() for dash in re.finditer("-", lower)):
            for dataset, cert_id, brand_slug, row in candidates.get(lower[position:], ()):
                prefixes = (brand_slug, *BRAND_ALIASES.get(brand_slug, ()))
                prefix = next((candidate for candidate in prefixes if lower.startswith(candidate + "-")), None)
                if prefix is None:
                    continue
                product_title = lower[len(prefix) + 1:position - 1]
                excluded = RELATED_ITEMS + DATASET_RELATED_ITEMS.get(dataset, ()) + (
                    () if dataset in {"ej6d-wb4c", "e4mh-a2u3"} else ("kit", "package")
                )
                if (has_slug_term(product_title, excluded) or not has_slug_term(product_title, DATASETS[dataset][2])
                        or (prefix == "ge" and product_title.startswith(("profile-", "adora-", "cafe-")))):
                    continue
                identity = (dataset, cert_id)
                identities[identity].add(number)
                matches[number].append((identity, row, slug, existing))
    for number, options in sorted(matches.items()):
        if len(options) == 1 and len(identities[options[0][0]]) == 1:
            yield number, *options[0]


def make_product(number, identity, row, slug, existing, observed_at):
    dataset, cert_id = identity
    source_url = f"https://data.energystar.gov/resource/{dataset}.json?pd_id={cert_id}"
    known = json.loads(existing) if existing else {}
    model = row["Model Number"]
    if known.get("model") and slug_words(known["model"]) != slug_words(model):
        return None
    sources = {source["url"]: source for source in known.get("sources", [])}
    if any(source["provider"] == PROVIDER and source["url"] != source_url for source in sources.values()):
        return None
    sources[source_url] = {"provider": PROVIDER, "url": source_url, "observedAt": observed_at}
    department, category, _, fields = DATASETS[dataset]
    specifications = [{"group": PROVIDER, "name": key, "value": row[key].strip()} for key in fields if row[key].strip()]
    if not specifications:
        return None
    specifications.insert(0, {"group": PROVIDER, "name": "ENERGY STAR Unique ID", "value": cert_id})
    return {
        "internetNumber": str(number), "name": slug.replace("-", " "),
        "url": f"https://www.homedepot.com/p/{slug}/{number}", "model": model,
        "brand": row["Brand Name"], "department": department, "categoryPath": [department, category], **known,
        "specifications": [spec for spec in known.get("specifications", []) if spec["group"] != PROVIDER] + specifications,
        "sources": list(sources.values()),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("csv_directory", type=Path, help="Directory containing each DATASETS key as a CSV filename")
    parser.add_argument("output", type=Path)
    parser.add_argument("--observed-at", required=True, help="Time of CSV download, in UTC ISO format")
    parser.add_argument("--dataset", action="append", choices=DATASETS, help="Use this dataset ID, repeat for multiple exports")
    args = parser.parse_args()
    observed = dt.datetime.fromisoformat(args.observed_at.replace("Z", "+00:00"))
    if observed.utcoffset() != dt.timedelta(0):
        parser.error("--observed-at must include a UTC timezone")
    observed_at = observed.isoformat().replace("+00:00", "Z")

    db = sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)
    datasets = tuple(dict.fromkeys(args.dataset or ORIGINAL_DATASETS))
    candidates = certification_rows(args.csv_directory, datasets)
    with args.output.open("w", encoding="utf-8") as output:
        counts = defaultdict(int)
        additions = defaultdict(int)
        facts = 0
        for number, identity, row, slug, existing in match_listings(db, candidates, datasets):
            product = make_product(number, identity, row, slug, existing, observed_at)
            if product:
                output.write(json.dumps(product, ensure_ascii=False) + "\n")
                counts[DATASETS[identity[0]][1]] += 1
                additions["enriched" if existing else "new"] += 1
                facts += sum(spec["group"] == PROVIDER and spec["name"] != "ENERGY STAR Unique ID"
                             for spec in product["specifications"])
    db.close()
    print(json.dumps({"matched": sum(counts.values()), "byCategory": dict(counts), "results": dict(additions),
                      "technicalFacts": facts}))


if __name__ == "__main__":
    main()
