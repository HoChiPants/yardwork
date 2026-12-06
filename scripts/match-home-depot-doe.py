#!/usr/bin/env python3
"""Match DOE public CSV exports to exact individual Home Depot models."""

import argparse
import csv
import datetime as dt
import json
import re
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


ROOT = "https://www.regulations.doe.gov/certification-data/CCMS-4-"
PROVIDER = "U.S. DOE CCMS"
MODEL = "Individual_Model_Number_Covered_by_Basic_Model_m"
BASIC = "Basic_Model_Number_m"
BRAND = "Brand_Name_s__s"
EXCLUDED = ("accessory", "adapter", "bundle", "kit", "pack", "replacement", "parts", "compatible-with")
LED_FIXTURES = ("pendant", "chandelier", "wall-sconce", "vanity-light", "ceiling-light", "light-fixture")
CATEGORY_EXCLUSIONS = {
    "clothes-washers": ("pressure-washer", "stacking", "pedestal", "washer-dryer-combo", "washer-and-dryer"),
    "clothes-dryers-d2": ("hand-dryer", "hair-dryer", "stacking", "pedestal", "washer-dryer-combo", "washer-and-dryer"),
    "room-air-conditioners": ("portable", "mini-split", "installation-kit"),
    "air-cleaners": ("filter-pack", "filter-set", "filter-for"),
    "integrated-leds": LED_FIXTURES,
    "fluorescent-lamps": LED_FIXTURES + ("ballast", "led"),
}
TEST_SCOPE = {
    "Is_the_Certification_for_this_Basic_Model_Based_on_a_Waiver_of_DOE_s_Test_Procedure_Requirements__s": "DOE test procedure waiver",
    "Is_the_Certification_based_upon_any_Exception_Relief_from_an_Applicable_Standard_by_DOE_s_Office_of_Hearing_and_Appeals__s": "DOE standards exception relief",
}

DATASETS = {
    "water-heaters": ("Plumbing", "Water heaters", "Water_Heaters", ("water-heater", "water-heating"), {
        "Type_of_Heater_s": "Heater type",
        "Rated_Storage_Volume__gallons__d": "Rated storage volume (gal)",
        "Draw_Pattern_s": "Draw pattern",
        "Uniform_Energy_Factor__UEF__d": "Uniform energy factor (UEF)",
        "Energy_Factor__EF__d": "Energy factor (EF)",
        "First_Hour_Rating__Gallons__d": "First hour rating (gal)",
        "Maximum_Gallons_Per_Minute_d": "Maximum flow (gal/min)",
        "Recovery_Efficiency_____d": "Recovery efficiency (%)",
    }),
    "ceiling-fans": ("Lighting", "Ceiling fans", "Ceiling_Fans", ("ceiling-fan",), {
        "Product_Group_Code_Description_s": "Fan classification",
        "Blade_Span__inches__d": "Blade span (in)",
        "Number_of_Speed_Control_Settings_s": "Speed settings",
        "Small_Diameter_Ceiling_Fans___Is_the_Model_a_Multi_Head_Ceiling_Fan__s": "Multi-head fan",
        "Small_Diameter_Ceiling_Fans___Ceiling_Fan_Efficiency__CFM_W__d": "Small fan efficiency (CFM/W)",
        "Large_Diameter_Ceiling_Fans___Ceiling_Fan_Energy_Index__CFEI__for_High_Speed_d": "Large fan energy index at high speed (CFEI)",
        "Large_Diameter_Ceiling_Fans___Ceiling_Fan_Energy_Index__CFEI__for_40_Percent_Speed_or_the_Nearest_Speed_that_is_Not_Less_than_40_Percent_Speed_d": "Large fan energy index at or just above 40% speed (CFEI)",
        "FTC_Data_Submission___Wattage_Excluding_Any_Lights_d": "FTC fan wattage excluding lights (W)",
        "FTC_Data_Submission___Airflow__Cubic_feet_per_Minute__d": "FTC fan airflow (CFM)",
    }),
    "integrated-leds": ("Lighting", "Integrated LED lamps", "Lamps_-_General_Service_Lamps_-_Integrated_LEDs", (
        "led-light-bulb", "led-light-bulbs", "led-bulb", "led-bulbs", "led-lamp",
    ), {
        "Lamp_Efficacy__Lumens__Watt__d": "Lamp efficacy (lm/W)",
        "Initial_Lumen_Output__Lumens__d": "Initial luminous output (lm)",
        "Input_Power__Watts__d": "Input power (W)",
        "Correlated_Color_Temperature__CCT___Kelvin__d": "Correlated color temperature (K)",
        "Power_Factor_d": "Power factor",
        "Lifetime__Hours__d": "Lifetime (hours)",
        "Is_Lifetime_Estimated__s": "Lifetime is estimated",
        "Prediction_Method_Used_for_Lifetime__if_Applicable_s": "Lifetime prediction method",
        "Life__Years__d": "Life (years)",
        "Is_Life_Estimated__s": "Life in years is estimated",
        "Prediction_Method_for_Life__if_Applicable_s": "Life in years prediction method",
    }),
    "refrigerators": ("Appliances", "Refrigerators and freezers", "Refrigerators__Refrigerator-Freezers__and_Freezers", (
        "refrigerator", "freezer", "fridge",
    ), {
        "Product_Group_Code_Description_s": "DOE product class",
        "Total_Adjusted_Volume__Cubic_Feet__d": "Total adjusted volume (cu ft)",
        "Annual_Energy_Use__Kilowatt_Hours_Year__d": "Annual energy use (kWh/year)",
        "Total_Refrigerated_Volume__ft3__d": "Total refrigerated volume (cu ft)",
    }),
    "dishwashers": ("Appliances", "Dishwashers", "Dishwashers", ("dishwasher",), {
        "Product_Group_Code_Description_s": "DOE product class",
        "Estimated_Annual_Energy_Use__kWh_year__d": "Estimated annual energy use (kWh/year)",
        "Water_Consumption__Gallons_Cycle__d": "Water consumption (gal/cycle)",
        "Capacity__Number_of_Place_Settings__d": "Capacity (place settings)",
    }),
    "clothes-washers": ("Appliances", "Clothes washers", "Clothes_Washers", ("washer", "washing-machine"), {
        "Product_Group_Code_Description_s": "DOE product class",
        "Clothes_Container_Capacity__Cubic_Feet__d": "Drum capacity (cu ft)",
        "Integrated_Modified_Energy_Factor__cubic_feet_per_kilowatt_hour_per_cycle__d": "Integrated modified energy factor (cu ft/kWh/cycle)",
        "Integrated_Water_Factor__gallons_per_cycle_per_cubic_foot__d": "Integrated water factor (gal/cycle/cu ft)",
        "Corrected_Remaining_Moisture_Content_____d": "Corrected remaining moisture content (%)",
    }),
    "clothes-dryers-d2": ("Appliances", "Clothes dryers", "Clothes_Dryers_-_Appendix_D2", ("dryer",), {
        "Product_Group_Code_Description_s": "DOE product class",
        "Capacity__cubic_feet__d": "Drum capacity (cu ft)",
        "Voltage__volts___For_Electric_Models_Only__d": "Electric model voltage (V)",
        "Hourly_BTU_Rating_of_the_Burner__For_Gas_Models_Only__d": "Gas burner rating (BTU/hour)",
        "Does_the_Dryer_Have_Automatic_Termination_Controls__s": "Automatic termination controls",
        "Combined_Energy_Factor__pounds_per_kilowatt_hour__d": "Combined energy factor (lb/kWh)",
        "Cycle_Settings_for_Energy_Test_Cycle___Program_Cycle_Setting_s": "Test program setting",
        "Cycle_Settings_for_Energy_Test_Cycle___Temperature_Setting_s": "Test temperature setting",
        "Cycle_Settings_for_Energy_Test_Cycle___Dryness_Setting_s": "Test dryness setting",
        "Cycle_Settings_for_Energy_Test_Cycle___Other_Optional_Cycle_Settings_in_the_As_Shipped_Position__If_Applicable__s": "Other test cycle settings",
    }),
    "portable-air-conditioners": ("Heating, Venting & Cooling", "Portable air conditioners", "Air_Conditioners_and_Heat_Pumps_-_Portable_Air_Conditioners", ("air-conditioner", "portable-ac"), {
        "Combined_Energy_Efficiency_Ratio__CEER__in_Btu_Wh_d": "Combined energy efficiency ratio (BTU/Wh)",
        "Seasonally_Adjusted__Cooling_Capacity__SACC__in_Btu_h_d": "Seasonally adjusted cooling capacity (BTU/hour)",
        "Full_Load_Seasonally_Adjusted_Cooling_Capacity__SACCFull__in_Btu_h__if_Applicable_d": "Full-load seasonally adjusted cooling capacity (BTU/hour)",
        "Duct_Configuration_Used_for_Testing_s": "Duct configuration tested",
        "Presence_of_Heating_Function_s": "Heating function",
        "Primary_Condensate_Removal_Feature_s": "Primary condensate removal",
        "Variable_Speed__s": "Variable speed",
    }),
    "room-air-conditioners": ("Heating, Venting & Cooling", "Room air conditioners", "Air_Conditioners_and_Heat_Pumps_-_Room_Air_Conditioners", ("air-conditioner", "window-ac"), {
        "Product_Group_Code_Description_s": "DOE product class",
        "Cooling_Capacity__BTU_Hour__d": "Cooling capacity (BTU/hour)",
        "Electrical_Power_Input__Watts__d": "Electrical power input (W)",
        "Combined_Energy_Efficiency_Ratio_d": "Combined energy efficiency ratio (BTU/Wh)",
    }),
    "dehumidifiers": ("Heating, Venting & Cooling", "Dehumidifiers", "Dehumidifiers", ("dehumidifier",), {
        "Product_Group_Code_Description_s": "DOE product class",
        "Capacity__Pints_Day__d": "Capacity (pints/day)",
        "For_Whole_Home_Dehumidifiers__Case_Volume__Cubic_Feet__d": "Whole-home case volume (cu ft)",
        "Integrated_Energy_Factor__Liters_Kilowatt_Hour__d": "Integrated energy factor (L/kWh)",
    }),
    "air-cleaners": ("Heating, Venting & Cooling", "Room air cleaners", "Air_Cleaners", ("air-cleaner", "air-purifier", "air-purification"), {
        "Product_Group_Code_Description_s": "DOE product class",
        "Smoke_Clean_Air_Delivery_Rate__CADR___cfm__d": "Smoke clean air delivery rate (CFM)",
        "Dust_CADR__cfm__d": "Dust clean air delivery rate (CFM)",
        "PM2_5_CADR__cfm__d": "PM2.5 clean air delivery rate (CFM)",
        "Annual_Energy_Consumption__kWh_yr__d": "Annual energy use (kWh/year)",
        "Integrated_Energy_Factor__PM2_5_CADR_W__d": "Integrated energy factor (PM2.5 CADR/W)",
        "Effective_Room_Size__square_feet__d": "Effective room size (sq ft)",
    }),
    "pool-pumps": ("Outdoors", "Pool pumps", "Dedicated-Purpose_Pool_Pumps", ("pool-pump", "pool-filter-pump", "booster-pump", "sand-filter-pump"), {
        "Equipment_Family_s": "Equipment family",
        "Motor_Phase_s": "Motor phase",
        "Rated_Hydraulic_Horsepower__hp__d": "Rated hydraulic horsepower (hp)",
        "Weighted_Energy_Factor__WEF___kgal_kWh__d": "Weighted energy factor (kgal/kWh)",
        "Speed_Configuration_for_Which_the_Pump_is_Being_Rated_s": "Speed configuration tested",
        "Dedicated_Purpose_Pool_Pump_Service_Factor_d": "Service factor",
        "Dedicated_Purpose_Pool_Pump_Nominal_Motor_Horsepower__hp__d": "Nominal motor horsepower (hp)",
        "Dedicated_Purpose_Pool_Pump_Motor_Total_Horsepower__hp__d": "Total motor horsepower (hp)",
        "For_Self_Priming_Pool_Filter_Pumps_and_Non_Self_Priming_Pool_Filter_Pumps__Maximum_Head__ft__d": "Maximum head (ft)",
        "For_Self_Priming_Pool_Filter_Pumps_and_Non_Self_Priming_Pool_Filter_Pumps__Is_Freeze_Protection_Shipped_Enabled_or_Disabled__s": "Freeze protection at shipment",
        "Calculated_Driver_Flow_Rate_at_High_Load_Point__Optional__gpm__d": "Calculated high-load flow (gal/min)",
        "Calculated_Driver_Flow_Rate_at_Low_Load_Point__Optional_if_Applicable__gpm__d": "Calculated low-load flow (gal/min)",
    }),
    "fluorescent-lamps": ("Lighting", "Fluorescent lamps", "Lamps_-_General_Service_Fluorescent", ("fluorescent-light-bulb", "fluorescent-light-bulbs", "fluorescent-bulb", "fluorescent-lamp", "fluorescent-tube"), {
        "Product_Group_Code_Description_s": "DOE product class",
        "Average_Lamp_Efficacy__Lumens__Watt__d": "Average lamp efficacy (lm/W)",
        "Rated_Lamp_Wattage__Watts__d": "Rated lamp power (W)",
        "Correlated_Color_Temperature__CCT___Kelvin__d": "Correlated color temperature (K)",
        "Color_Rendering_Index__CRI__d": "Color rendering index (CRI)",
    }),
}


def read_exports(directory, datasets, stats):
    by_identity = defaultdict(set)
    for dataset in datasets:
        fields = DATASETS[dataset][4] | TEST_SCOPE
        with (directory / f"{dataset}.csv").open(encoding="utf-8-sig", newline="") as source:
            reader = csv.DictReader(source)
            if not {MODEL, BASIC, BRAND, *fields} <= set(reader.fieldnames or []):
                raise ValueError(f"Unexpected CSV columns for {dataset}")
            for row in reader:
                stats["input"][dataset] += 1
                model = row[MODEL].strip()
                compact = re.sub(r"[^A-Za-z0-9]", "", model)
                if (not re.fullmatch(r"[A-Za-z0-9]+(?:[ ./_-][A-Za-z0-9]+)*", model)
                        or not re.search(r"[0-9]", model) or len(compact) < 5
                        or (compact.isdecimal() and dataset != "ceiling-fans" and len(compact) < 7)):
                    stats["excludedIdentity"][dataset] += 1
                    continue
                brand = row[BRAND].strip()
                if not slug_words(brand):
                    stats["excludedIdentity"][dataset] += 1
                    continue
                facts = tuple((label, row[column].strip()) for column, label in fields.items() if row[column].strip())
                if facts:
                    identity = (dataset, slug_words(brand), slug_words(model))
                    # Letter case does not distinguish a model. Keep punctuation and complete suffixes.
                    by_identity[identity].add((brand, model.upper(), row[BASIC].strip().upper(), facts))

    candidates = defaultdict(list)
    for identity, rows in by_identity.items():
        dataset, brand_key, model_key = identity
        technical = {(model, facts) for _, model, _, facts in rows}
        if len(technical) != 1:
            stats["conflictingRecords"][dataset] += 1
            continue
        brand, model, _, facts = min(rows)
        basics = tuple(sorted({basic for _, _, basic, _ in rows if basic}))
        candidates[model_key].append((identity, brand, model, basics, facts))
    return candidates


def match(db, candidates, datasets, stats):
    by_listing = defaultdict(list)
    by_identity = defaultdict(set)
    terms = {term for dataset in datasets for term in DATASETS[dataset][3]}
    for number, slug, existing in sitemap_matches(db, terms):
        if not re.fullmatch(r"[A-Za-z0-9-]+", slug):
            continue
        lower = slug.lower()
        for split in (dash.end() for dash in re.finditer("-", lower)):
            for candidate in candidates.get(lower[split:], ()):
                identity = candidate[0]
                dataset, brand, _ = identity
                if not lower.startswith(brand + "-"):
                    continue
                title = lower[len(brand) + 1:split - 1]
                if not has_slug_term(title, DATASETS[dataset][3]) or has_slug_term(title, EXCLUDED):
                    continue
                if has_slug_term(title, CATEGORY_EXCLUSIONS.get(dataset, ())):
                    stats["excludedRelatedListings"][dataset] += 1
                    continue
                if dataset == "portable-air-conditioners" and not has_slug_term(title, ("portable",)):
                    continue
                if brand == "ge" and title.startswith(("profile-", "adora-", "cafe-")):
                    continue
                by_identity[identity].add(number)
                by_listing[number].append((candidate, slug, existing))
    for number, matches in sorted(by_listing.items()):
        candidate, slug, existing = matches[0]
        identity = candidate[0]
        if len(matches) != 1 or len(by_identity[identity]) != 1:
            stats["ambiguousListings"][identity[0]] += 1
            continue
        yield number, candidate, slug, existing


def build_product(number, candidate, slug, existing, observed_at, stats):
    (dataset, _, _), brand, model, basics, facts = candidate
    department, category, source_page, _, _ = DATASETS[dataset]
    known = json.loads(existing) if existing else {}
    if known.get("model") and slug_words(known["model"]) != slug_words(model):
        stats["retailerModelConflicts"][dataset] += 1
        return None
    source = {"provider": PROVIDER, "url": ROOT + source_page + ".html", "observedAt": observed_at}
    sources = {row["url"]: row for row in known.get("sources", [])}
    sources[source["url"]] = source
    specs = [spec for spec in known.get("specifications", []) if spec["group"] != PROVIDER]
    source_facts = (("Individual model number", model), ("Basic models in export", ", ".join(basics)), *facts)
    specs.extend({"group": PROVIDER, "name": name, "value": value} for name, value in source_facts if value)
    if len(sources) > 20 or len(specs) > 1000:
        stats["schemaCapacity"][dataset] += 1
        return None
    stats["updatedSpecifications" if known.get("specifications") else "newSpecifications"][dataset] += 1
    stats["technicalFacts"][dataset] += len(facts)
    return {"internetNumber": str(number), "name": slug.replace("-", " "),
            "url": f"https://www.homedepot.com/p/{slug}/{number}", "model": model, "brand": brand,
            "department": department, "categoryPath": [department, category], **known,
            "specifications": specs, "sources": list(sources.values())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("csv_directory", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--observed-at", required=True)
    parser.add_argument("--dataset", choices=DATASETS, action="append")
    args = parser.parse_args()
    observed = dt.datetime.fromisoformat(args.observed_at.replace("Z", "+00:00"))
    if observed.utcoffset() != dt.timedelta(0):
        parser.error("--observed-at must use UTC")
    datasets = tuple(dict.fromkeys(args.dataset or DATASETS))
    stats = defaultdict(Counter)
    candidates = read_exports(args.csv_directory, datasets, stats)
    with sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        with args.output.open("w", encoding="utf-8") as output:
            for number, candidate, slug, existing in match(db, candidates, datasets, stats):
                product = build_product(number, candidate, slug, existing, args.observed_at, stats)
                if product:
                    output.write(json.dumps(product, ensure_ascii=False) + "\n")
    print(json.dumps(stats, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
