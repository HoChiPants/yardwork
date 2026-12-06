#!/usr/bin/env python3
"""Match Charlotte Pipe manufacturer parts to independently corroborated Home Depot variants."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
import csv
from datetime import datetime, timezone
from fractions import Fraction
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from openpyxl import load_workbook

from home_depot_catalog_match import gtin, has_slug_term, sitemap_matches, slug_words


BRAND = "Charlotte Pipe"
PROVIDER = "Charlotte Pipe manufacturer catalog"
SITE = "https://www.charlottepipe.com"
HUB = "https://hub.charlottepipe.com/Products"
PUBLIC_FILES = {
    "price-plastics.csv": HUB + "/ListPricesFile/InventoryListPricesPL.csv",
    "price-cast-iron.csv": HUB + "/ListPricesFile/InventoryListPricesCI.csv",
    "measure-plastics.xls": HUB + "/UOMDataFiles/UOM_PL.xls",
    "measure-cast-iron.xls": HUB + "/UOMDataFiles/UOM_CI.xls",
}
DWV_CATALOG = SITE + "/uploads/documents/technical/Plastic_Pipe_Fittings_DC-DWV609.pdf"
INSTALLATION = SITE + "/uploads/documents/technical/TM-PL.pdf"
PRESSURE_PIPE = SITE + "/uploads/documents/technical/FO-SUB-PVC-40-PIPE.pdf"
RETAIL_MODEL = re.compile(r"-((?:pvc|abs|cts)-?\d{4,5}[a-z]?-?\d{4}[a-z]{0,3})$")
PART_DESC = re.compile(r"^(?:PVC|ABS|CTS)\s+\d+[A-Z]?\s+", re.I)
SIZE = r"(?:\d{1,2}\s+)?\d{1,2}/\d{1,2}|\d{1,2}(?:\.\d{1,3})?"
DIMENSIONS = re.compile(rf"({SIZE})(?:\s*[xX]\s*({SIZE}))?(?:\s*[xX]\s*({SIZE}))?(?![0-9A-Z/])(?=\s|$)")
SLUG_SIZE = r"\d{1,2}(?:-\d{1,2}){0,2}"
TITLE_SIZE = re.compile(rf"^charlotte-pipe-({SLUG_SIZE})(?:-in)?(?:-x-({SLUG_SIZE})(?:-in|-ft)?(?:-x-({SLUG_SIZE})(?:-in)?)?)?-")
MATERIALS = {"pvc": "Rigid PVC", "abs": "ABS", "cts": "CPVC"}
# Exact retailer model, nominal inches, length in feet, outside and inside diameters, verified core, use.
REVIEWED_PIPE = {
    "100585960": ("PVC072000200HA", "2", "2", "2.375", "2.067", "Solid", "DWV and pressure"),
    "100348479": ("PVC 04300 0600", "3", "10", "3.5", "3.068", "Cellular", "DWV"),
    "100348480": ("PVC 04400 0600", "4", "10", "4.5", "4.026", "Cellular", "DWV"),
    "202017947": ("PVC 04007 0200", "0.75", "2", "1.05", "", "Solid", "Pressure"),
}
REVIEWED_PACKS = {
    "307852036": ("PVC 02300 0835HD", Fraction("3/4"), "90-degree elbow"),
    "307851835": ("PVC 02100 0635HD", Fraction("1/2"), "Coupling"),
}
SOLID_DWV = {"07100": ("1.25", "1.66", "0.14"), "07112": ("1.5", "1.9", "0.145"),
             "07200": ("2", "2.375", "0.154"), "07300": ("3", "3.5", "0.216"), "07400": ("4", "4.5", "0.237")}
CELLULAR_DWV = {"04112": ("1.5", "1.9", "0.145"), "04200": ("2", "2.375", "0.154"),
                "04300": ("3", "3.5", "0.216"), "04400": ("4", "4.5", "0.237"), "04600": ("6", "6.625", "0.280")}


def compact(value):
    return re.sub(r"[^a-z0-9]", "", value.lower())


def fraction(text):
    return sum((Fraction(part) for part in text.split()), Fraction(0))


def slug_size(text):
    parts = text.split("-")
    if len(parts) == 1:
        return Fraction(parts[0])
    if parts[-1] not in {"2", "4", "8", "16", "32"} or not 0 < int(parts[-2]) < int(parts[-1]):
        return None
    return Fraction(int(parts[-2]), int(parts[-1])) + (int(parts[0]) if len(parts) == 3 else 0)


def size_text(value):
    return f"{float(value):g}"


def distinct_adjacent(values):
    return tuple(value for i, value in enumerate(values) if i == 0 or value != values[i - 1])


def candidate_sizes(description):
    text = PART_DESC.sub("", description.strip())
    results = set()
    for match in DIMENSIONS.finditer(text):
        previous = text[:match.start()]
        if not previous or re.fullmatch(r"[A-Z -]*", previous):
            values = tuple(fraction(item) for item in match.groups() if item)
            if all(0 < n <= 24 for n in values):
                results.add(distinct_adjacent(values))
    return results


def checked_upc(value):
    if len(value) != 11 or not value.isascii() or not value.isdecimal():
        return ""
    checksum = sum(int(digit) * (3 if index % 2 == 0 else 1) for index, digit in enumerate(value))
    return gtin(value + str((-checksum) % 10))


def manufacturer_parts(folder):
    prices, packages = defaultdict(list), defaultdict(list)
    for name in PUBLIC_FILES:
        if name.startswith("price-"):
            with (folder / name).open(encoding="latin-1", newline="") as source:
                for model, upc, desc, extension, weight, unit, _, _, _, _, _, _ in csv.reader(source):
                    prices[compact(model)].append((model, upc, f"{desc} {extension}".strip(), weight, unit, name))
        else:
            with (folder / name).open("rb") as source:
                workbook = load_workbook(source, read_only=True, data_only=True)
                try:
                    lines = workbook.active.values
                    assert next(lines) == ("Division", "CPF Part Number", "Description", "UPC", "Packaging UPC", "UOM", "UOM Description", "Quantity")
                    for _, model, desc, upc, _, unit, _, qty in lines:
                        if isinstance(model, str) and isinstance(desc, str) and isinstance(qty, (int, float)) and qty > 0:
                            packages[compact(model)].append((model, str(upc), desc, unit, qty, name))
                finally:
                    workbook.close()
    return prices, packages


def pipe_dimensions(title, key, listed):
    if (not listed or not key.startswith("pvc") or not has_slug_term(title, ["schedule-40", "sch-40"])
            or not has_slug_term(title, ["dwv"]) or not has_slug_term(title, ["pipe"])):
        return None
    diameter, length = listed
    core = "Cellular" if has_slug_term(title, ["foam-core", "cellular-core"]) else "Solid"
    row = (CELLULAR_DWV if core == "Cellular" else SOLID_DWV).get(key[3:8])
    if not row or diameter != Fraction(row[0]):
        return None
    return {"Pipe service": "DWV", "Pipe core": core, "Nominal pipe size": row[0] + " in.",
            "Pipe length": size_text(length) + " ft.", "Pipe outside diameter": row[1] + " in.",
            "Minimum wall thickness": row[2] + " in."}


def identify(number, slug, prices, packages):
    model = RETAIL_MODEL.search(slug)
    if not model:
        return None
    title = slug[:model.start()]
    size = TITLE_SIZE.match(title)
    if not size:
        return None
    seller_model = model[1]
    key = compact(seller_model)
    values = tuple(slug_size(value) for value in size.groups() if value)
    if any(value is None for value in values):
        return None
    length = values if len(values) == 2 and has_slug_term(title, ["ft"]) and has_slug_term(title, ["pipe"]) else None
    exact = REVIEWED_PIPE.get(number)
    if exact:
        exact_model, nominal, section_length, outside, inside, core, service = exact
        if slug_words(exact_model) != seller_model or length != (Fraction(nominal), Fraction(section_length)):
            return None
        geometry = {"Pipe service": service, "Pipe core": core, "Nominal pipe size": nominal + " in.",
                    "Pipe length": section_length + " ft.", "Pipe outside diameter": outside + " in."}
        if inside:
            geometry["Retailer listed inside diameter"] = inside + " in."
        group = "Verified pipe dimensions"
    else:
        geometry = pipe_dimensions(title, key, length)
        group = "Verified pipe dimensions"
    count = re.search(r"-(\d{1,4})-pack(?:-|$)", title)
    pack = int(count[1]) if count else None
    if pack is None and has_slug_term(title, ["pro-pack", "multi-pack", "bundle", "case"]):
        return None
    base = key if key in prices or key in packages else re.sub(r"(?:hd|ha|hc|rs|r)$", "", key)
    source_prices = prices.get(base, [])
    source_uom = packages.get(base, [])
    choices = {r[0] for r in source_prices + source_uom}
    descriptions = {r[2].strip() for r in source_prices + source_uom}
    size_options = set().union(*(candidate_sizes(desc) for desc in descriptions))
    agrees = (length if length else distinct_adjacent(values)) in size_options
    single_fit = agrees and len(choices) == 1 and pack in {None, 1}
    # Factory boxes and retail pro packs have distinct identities. A retail pack needs a same-model unit row.
    same_pack = (agrees and len(choices) == 1 and pack is not None and pack > 1 and base == key
                 and any(unit == "UN" and quantity == pack for _, _, _, unit, quantity, _ in source_uom))
    reviewed_pack = REVIEWED_PACKS.get(number)
    if reviewed_pack and (slug_words(reviewed_pack[0]) != seller_model or pack != 35
                          or distinct_adjacent(values) != (reviewed_pack[1],)):
        return None
    if not geometry and not (single_fit or same_pack or reviewed_pack):
        return None
    details = {"Material": MATERIALS[key[:3]], "Model identifier in listing URL": seller_model.upper()}
    if single_fit or same_pack:
        details["Manufacturer part number"] = next(iter(choices))
        canonical_desc = sorted(descriptions, key=lambda desc: (-len(desc), desc))[0]
        details["Manufacturer part description"] = canonical_desc
    dimensions = {"Listed nominal size": " × ".join(size_text(value) for value in (values[:1] if length else values)) + " in."}
    if length:
        dimensions["Listed pipe length"] = size_text(length[1]) + " ft."
    if pack:
        dimensions["Retail pack count"] = str(pack)
    fields = {"Details": details, "Listed dimensions": dimensions}
    sources = []
    if geometry:
        if number == "202017947":
            geometry.pop("Pipe length")
            fields["Retailer specification table"] = {"Table pipe length": "24 ft."}
        fields[group] = geometry
        sheet = PRESSURE_PIPE if geometry["Pipe service"] == "Pressure" else DWV_CATALOG + ("#page=6" if geometry["Pipe core"] == "Cellular" else "#page=7")
        sources.append((sheet, "Charlotte Pipe dimensional or service specification"))
    if reviewed_pack:
        fields["Retailer verified fitting"] = {"Fitting type": reviewed_pack[2], "Connections": "Socket × socket",
                                              "Schedule": "40", "Pack size": "35 fittings"}
    if single_fit:
        weights = {(r[3], r[4]) for r in source_prices if r[3] and r[4] in {"ST", "FT"}}
        upcs = {checked_upc(r[1]) for r in source_prices + source_uom} - {""}
        if len(upcs) == 1:
            fields.setdefault("Manufacturer units", {})["Manufacturer item UPC"] = next(iter(upcs))
        if len(weights) == 1:
            weight, unit = next(iter(weights))
            fields.setdefault("Manufacturer units", {})["Manufacturer listed shipping weight"] = f"{weight} lb {'per foot' if unit == 'FT' else 'per manufacturer stock unit'}"
        factory_boxes = {qty for _, _, _, unit, qty, _ in source_uom if unit == "BOX" and qty > 1}
        if len(factory_boxes) == 1:
            fields.setdefault("Manufacturer units", {})["Manufacturer carton quantity"] = str(next(iter(factory_boxes)))
    if single_fit or same_pack:
        for file in sorted({r[-1] for r in source_prices + source_uom}):
            sources.append((PUBLIC_FILES[file], "Charlotte Pipe product data" if file.startswith("price-") else "Charlotte Pipe units of measure"))
    reviewed_model = exact or reviewed_pack
    return seller_model, fields, sources, reviewed_model[0] if reviewed_model else None


def run(database, folder, manifest):
    payload = manifest.with_suffix(".products.jsonl.gz")
    prices, packages = manufacturer_parts(folder)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    stats = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        stock = {str(n) for n, in db.execute("SELECT DISTINCT id FROM store_observation_history")}
        for number, original, existing in sitemap_matches(db, ["charlotte-pipe-"]):
            number = str(number)
            prior = json.loads(existing) if existing else {}
            item = identify(number, slug_words(original), prices, packages)
            if not item:
                stats["ambiguousOrUnmatched"] += 1
                continue
            model_key, fields, manufacturer_sources, exact_model = item
            if slug_words(prior.get("brand") or BRAND) != slug_words(BRAND) or compact(prior.get("model") or model_key) != compact(model_key):
                stats["priorIdentityConflict"] += 1
                continue
            if prior.get("specifications"):
                if "Verified pipe dimensions" not in fields:
                    stats["alreadyHasSpecifications"] += 1
                    continue
                # Preserve the prior exact listing's labels and evidence, and attach only covered pipe geometry.
                fields = {"Verified pipe dimensions": fields["Verified pipe dimensions"]}
                stats["additionalGeometry"] += 1
            elif number in stock:
                stats["firstSpecsWithStoreHistory"] += 1
            url = f"https://www.homedepot.com/p/{original}/{number}"
            new_specs = [{"group": group, "name": name, "value": value}
                         for group, entries in fields.items() for name, value in entries.items()]
            replaced_groups = {row["group"] for row in new_specs}
            specs = [row for row in prior.get("specifications", []) if row["group"] not in replaced_groups] + new_specs
            docs = [{"name": "Charlotte Pipe plastics technical manual", "url": INSTALLATION}] if "Verified pipe dimensions" in fields else []
            sources = [{"url": link, "provider": provider, "observedAt": now}
                       for link, provider in [(url, "Home Depot exact pipe or fitting listing"), *manufacturer_sources]]
            product = {"name": original[:-(len(model_key) + 1)].replace("-", " "), "url": url, "brand": BRAND,
                       "department": "Plumbing", **prior, "internetNumber": number, "specifications": specs,
                       "sources": (sources + prior.get("sources", []))[:20]}
            if not product.get("model") and exact_model:
                product["model"] = exact_model
            if docs:
                product["documents"] = (docs + prior.get("documents", []))[:50]
                stats["geometryRecords"] += 1
            out.write(json.dumps(product) + "\n")
            stats["matched"] += 1
            stats["newFields"] += len(new_specs)

    if not stats["matched"]:
        raise ValueError("No Charlotte Pipe products matched the published model and dimensions.")
    with payload.open("rb") as stream:
        sha = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": sha},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": stats, "manifest": str(manifest), "manufacturerPriceModels": len(prices), "manufacturerShippingModels": len(packages)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("sources", type=Path)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    print(json.dumps(run(args.database, args.sources, args.manifest), indent=2))
