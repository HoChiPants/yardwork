#!/usr/bin/env python3
"""Match CALHOME doors to manufacturer variants or corroborated Home Depot measurements."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words
from home_depot_shopify_capture import captured_pages, option_values


COLLECTION = "https://shopcalhome.com/collections/all/products.json"
PROVIDER = "CALHOME published door variant"
FAMILY_PROVIDER = "CALHOME published door family"
TITLE_SIZE = re.compile(r"(?<!\d)-(\d{2})-in(?:-w)?-x-(\d{2,3})-in(?:-h)?(?=-|$)")
MODEL_SIZE = re.compile(r"-(\d{2,3})x(\d{2})(?=-|$)")
SHOP_SIZE = re.compile(r"(\d{2,3})\s*(?:in\.?|\")?\s*[x×]\s*(\d{2,3})\s*(?:in\.?|\")?", re.I)
RAIL = re.compile(r"^(swd11-(?:ab|mk))-(?:60|66|72|78|79|80|84|96|120)(?=-|$)")
SINGLE_BARN = "Single sliding barn door kit"
DOUBLE_BARN = "Double sliding barn door kit"
BYPASS = "Bypass closet doors"
BIFOLD = "Bi-fold door kit"
SLAB = "Door slab"
PREHUNG = "Prehung interior"
RETAILER_PROVIDER = "Home Depot CALHOME title and model"
LISTING_MODEL = re.compile(
    r"-(?P<model>(?P<prefix>"
    r"swd11-(?:ab|mk)-(?:60|66|72|78|79|80|84|96|120)|"
    r"ass001(?:-ss)?-(?:60|66|72|78|79|80|84|96|120)|"
    r"tsq05-(?:ab|mk|orb|dark|ss)|"
    r"bf-(?:1100-2|1300-4)-(?:s|t)|"
    r"[lr]ph-(?:dfj|dmd)-cnc|"
    r"(?:dfj|dmd)-cnc|vn-(?:door|flush)"
    r")-[a-z0-9][a-z0-9-]*)$"
)
LISTING_MODEL_SIZE = re.compile(r"-(\d{2,3})x(\d{2})(?:[a-z][a-z0-9]*)?(?=-|$)")
# Thickness and track dimensions are taken from exact retailer specification tables.
EXACT_DIMENSIONS = {
    "320845691": ("swd11-ab-79-cnc-h07-84x30-w", "1.5 in.", "6.6 ft."),
    "321338639": ("swd11-ab-79-cnc-h07-84x30-sg", "1.5 in.", "6.6 ft."),
    "322222428": ("swd11-ab-79-fj-cnc-v08-80x36-bt", "1.5 in.", "6.6 ft."),
    "317006750": ("tsq05-orb-1panel-lp-30d", "1.5 in.", "6 ft."),
    "335273128": ("vn-door-3ht8-92x34", "1.375 in.", ""),
    "337220441": ("vn-flush-agoak1-92x24", "1.375 in.", ""),
    "326218815": ("dmd-cnc-01-80x40-bp", "1.375 in.", ""),
    "322492955": ("dfj-cnc-m1-84x42-wt", "1.375 in.", ""),
    "331874460": ("bf-1100-2-t-bf-md-sq01-84x36-d", "1.125 in.", ""),
}
REVIEWED_PREHUNG = {
    "332346070": ("lph-dfj-cnc-01-80x24-wt", 26, 82),
    "332381096": ("lph-dmd-cnc-02-80x26-bp", 28, 82),
    "332385144": ("rph-dfj-cnc-flush-96x24-unf", 26, 98),
}
REVIEWED_LISTING_DIMENSIONS = {
    "321797022": ("swd11-ab-96-door-cnc-3d-96x42-w", "1.5 in.", "8 ft."),
    "324341256": ("tsq05-mk-cnc-sun-80x24-g", "1.5 in.", "6 ft."),
    "339237917": ("swd11-mk-72-x-80x36cg", "1.5 in.", "6 ft."),
    "339354871": ("vn-flush-js-80x32", "1.375 in.", ""),
    "340277599": ("bf-1100-2-t-flush-agwalnut5-84x28", "1.375 in.", ""),
    "338950952": ("bf-1300-4-s-03-80x22ct-2", "1.5 in.", ""),
}
PREHUNG_INSTRUCTIONS = "https://images.thdstatic.com/catalog/pdfImages/a1/a15a6018-c26e-415d-89aa-034d1092e39b.pdf"


def door_type(title):
    if has_slug_term(title, ["replacement", "sample", "hardware-only", "partition", "shed"]):
        return ""
    if not has_slug_term(title, ["door", "doors"]):
        return ""
    if has_slug_term(title, ["bifold", "bi-fold"]):
        return BIFOLD
    if has_slug_term(title, ["bypass", "double-sliding-closet", "double-closet-sliding"]):
        return BYPASS
    if has_slug_term(title, ["slab", "slabs"]) and not has_slug_term(title, ["with-hardware", "hardware-kit"]):
        return SLAB
    if has_slug_term(title, ["pocket-door"]):
        return "Pocket door kit" if has_slug_term(title, ["hardware-kit", "frame-and-hardware"]) else ""
    if has_slug_term(title, ["barn-door", "barn-doors"]) and has_slug_term(title, ["hardware-kit", "hardware-set"]):
        if has_slug_term(title, ["hidden-track"]):
            return "Hidden-track barn door kit"
        return DOUBLE_BARN if has_slug_term(title, ["double", "pair"]) else SINGLE_BARN
    return ""


def is_double(title, installation):
    return installation in {DOUBLE_BARN, BYPASS} or has_slug_term(title, ["double", "pair"])


def door_identity(title):
    if has_slug_term(title, ["frosted-glass"]):
        glazing = "Frosted glass"
    elif has_slug_term(title, ["clear-glass"]):
        glazing = "Clear glass"
    elif has_slug_term(title, ["mirror", "mirrored"]):
        glazing = "Mirror"
    else:
        glazing = ""
    if has_slug_term(title, ["pine"]):
        material = "Pine"
    elif has_slug_term(title, ["mahogany"]):
        material = "Mahogany"
    elif has_slug_term(title, ["mdf"]):
        material = "MDF"
    elif has_slug_term(title, ["fiberglass"]):
        material = "Fiberglass"
    elif has_slug_term(title, ["composite"]):
        material = "Composite"
    elif has_slug_term(title, ["wood"]):
        material = "Wood"
    else:
        material = ""
    if has_slug_term(title, ["hollow-core"]):
        core = "Hollow core"
    elif has_slug_term(title, ["solid-core"]):
        core = "Solid core"
    else:
        core = ""
    return material, core, glazing


def compatible_identity(title, maker_title):
    retailer = door_identity(title)
    maker = door_identity(maker_title)
    materials = {retailer[0], maker[0]}
    if len(materials) == 2 and "" not in materials and materials not in (
            {"Wood", "Pine"}, {"Wood", "Mahogany"}, {"Composite", "MDF"}):
        return False
    return all(not given or not published or given == published
               for given, published in zip(retailer[1:], maker[1:]))


def sku_dimensions(model, width, height, multiple):
    sizes = list(MODEL_SIZE.finditer(model))
    if not sizes:
        return None
    if len(sizes) != 1:
        return False
    leaf_height, leaf_width = map(int, sizes[0].groups())
    return leaf_height == height and (width == leaf_width or multiple and width == 2 * leaf_width)


def shop_dimensions(options, width, height):
    parsed = []
    for name, value in options.items():
        key = slug_words(name)
        if key != "size" and not has_slug_term(key, ["door-size", "door-dimensions"]):
            continue
        size = SHOP_SIZE.fullmatch(value.strip())
        if not size:
            continue
        dimensions = tuple(map(int, size.groups()))
        if has_slug_term(key, ["w-x-h"]):
            parsed.append(dimensions == (width, height))
        elif has_slug_term(key, ["h-x-w"]):
            parsed.append(dimensions == (height, width))
        else:
            parsed.append(dimensions in {(width, height), (height, width)})
    return all(parsed) if parsed else None


def alias_key(model):
    return MODEL_SIZE.sub("", RAIL.sub(r"\1", model))


def market_models(capture, counts):
    exact = defaultdict(list)
    pages = []
    for products, page in captured_pages(capture, COLLECTION):
        pages.append(page)
        counts["sourceProducts"] += len(products)
        for product in products:
            counts["sourceVariants"] += len(product["variants"])
            title = slug_words(product["title"])
            if product["vendor"].lower() != "calhome" or not door_type(title):
                continue
            for variant in product["variants"]:
                model = (variant["sku"] or "").strip()
                key = slug_words(model)
                if not key or "-" not in key:
                    continue
                exact[key].append((product, variant, model, title, page["observedAt"]))
    counts["sourceDoorModels"] = len(exact)
    aliases = {key: entries for key, entries in exact.items() if not MODEL_SIZE.search(key)}
    return exact, aliases, pages


def variant_facts(source, model, title, width, height, alias):
    product, variant, _, maker_title, observed = source
    installation = door_type(title)
    if not installation or installation != door_type(maker_title) or not compatible_identity(title, maker_title):
        return
    multiple = is_double(title, installation)
    if multiple != is_double(maker_title, installation):
        return
    full_model_size = sku_dimensions(model, width, height, multiple)
    if full_model_size is False or alias and full_model_size is not True:
        return
    options = option_values(product, variant)
    published_size = shop_dimensions(options, width, height)
    if published_size is False or not (published_size is True or full_model_size is True):
        return
    material, core, glass = door_identity(maker_title)
    details = {"Door installation": installation}
    for name, value in {"Panel material": material, "Core type": core, "Glass type": glass}.items():
        if value:
            details[name] = value
    for name, value in options.items():
        label = slug_words(name)
        if value and label in {"door-finish", "color", "color-finish", "finish"}:
            details["Door finish option"] = value
        if value and (has_slug_term(label, ["hardware-kit", "hardware-finish"]) or label == "hardware"):
            details["Published hardware option"] = value
    if has_slug_term(maker_title, ["pre-assembled", "pre-assemble", "fully-assembled"]):
        details["Door assembly"] = "Pre-assembled"
    if alias:
        details["Manufacturer family SKU"] = source[2]
    dimensions = {
        ("Nominal assembly width" if multiple or installation == BIFOLD else "Nominal door width"): f"{width} in.",
        ("Nominal assembly height" if multiple or installation == BIFOLD else "Nominal door height"): f"{height} in.",
    }
    url = f"https://shopcalhome.com/products/{product['handle']}?variant={variant['id']}"
    return {"Dimensions": dimensions, "Details": details}, url, observed


def stored_model(original, key, source_model, alias):
    if not alias:
        return source_model
    model = "-".join(original.split("-")[-len(key.split("-")):])
    model = re.sub(r"^(SWD11-(?:AB|MK)-\d{2,3})-", r"\1+", model, flags=re.I)
    if source_model.endswith("(2)") and model.endswith("-2"):
        model = model[:-2] + "(2)"
    return model


def reviewed_listing_fields(number, model, installation):
    prehung = REVIEWED_PREHUNG.get(number)
    if prehung and prehung[0] == model and installation == PREHUNG:
        return {"Verified retailer dimensions": {
            "Rough opening shape": "Rectangular",
            "Rough opening width": f"{prehung[1]} in.",
            "Rough opening height": f"{prehung[2]} in.",
        }, "Retailer specification table": {"Door thickness": "1.375 in.", "Jamb width": "4.5625 in."}}
    exact_dimensions = REVIEWED_LISTING_DIMENSIONS.get(number)
    if exact_dimensions and exact_dimensions[0] == model:
        fields = {"Door thickness": exact_dimensions[1]}
        if exact_dimensions[2]:
            fields["Listed track length"] = exact_dimensions[2]
        return {"Retailer specification table": fields}
    return {}


def retailer_listing_facts(slug, number):
    suffix = LISTING_MODEL.search(slug)
    if not suffix:
        return
    title, model, prefix = slug[:suffix.start()], suffix["model"], suffix["prefix"]
    if has_slug_term(title, ["door-not-included", "hardware-only", "sample", "replacement"]):
        return
    sizes = TITLE_SIZE.findall(title)
    model_sizes = LISTING_MODEL_SIZE.findall(model)
    if len(sizes) != 1 or len(model_sizes) != 1:
        return
    width, height = map(int, sizes[0])
    model_height, model_width = map(int, model_sizes[0])
    if not 12 <= width <= 120 or not 64 <= height <= 120 or model_height != height:
        return
    installation = door_type(title)
    handing = ""
    if prefix.startswith(("lph-", "rph-")):
        handing = "Left-handed" if prefix.startswith("lph-") else "Right-handed"
        opposite = "right-handed" if prefix.startswith("lph-") else "left-handed"
        if not title.endswith("-single-prehung-interior-door") or not has_slug_term(title, [slug_words(handing)]):
            return
        if has_slug_term(title, [opposite]):
            return
        installation = PREHUNG
    elif prefix.startswith(("swd11-", "ass001-", "tsq05-")):
        if installation != SINGLE_BARN or not title.endswith("-sliding-barn-door-with-hardware-kit"):
            return
    elif prefix.startswith("bf-"):
        if installation != BIFOLD or not title.endswith(("-sliding-hardware-kit", "-sliding-barn-door-hardware-kit")):
            return
    elif installation != SLAB or not title.endswith("-interior-door-slab"):
        return

    double_bifold = installation == BIFOLD and prefix.startswith("bf-1300-4-")
    if installation == BIFOLD:
        if is_double(title, installation) != double_bifold or model.endswith("-2") != double_bifold:
            return
    if width != model_width * (2 if double_bifold else 1):
        return
    if installation != BIFOLD and model.removeprefix(prefix).startswith("-2-"):
        return

    details = {"Door installation": installation}
    if handing:
        details["Door handing"] = handing
    material, core, glazing = door_identity(title)
    for key, value in (("Panel material", material), ("Core type", core), ("Glass type", glazing)):
        if value:
            details[key] = value
    finish = next((label for label in ("Unfinished", "Painted", "Stained", "Primed")
                   if has_slug_term(title, [label.lower()])), None)
    if finish:
        details["Listed finish type"] = finish
    if has_slug_term(title, ["assembly-required"]):
        details["Door assembly"] = "Assembly required"
    elif has_slug_term(title, ["fully-assembled", "pre-assembled", "pre-assemble"]):
        details["Door assembly"] = "Pre-assembled"
    if double_bifold:
        details["Door configuration"] = "Double bi-fold"

    size_label = "assembly" if installation == BIFOLD else "door"
    dimensions = {f"Nominal {size_label} width": f"{width} in.", f"Nominal {size_label} height": f"{height} in."}
    fields = {"Dimensions": dimensions, "Details": details}
    exact = reviewed_listing_fields(number, model, installation)
    if exact and installation == SINGLE_BARN:
        fields["Dimensions"] = {"Door slab width": f"{width} in.", "Door slab height": f"{height} in."}
    fields.update(exact)
    return model, prefix, fields


def match_retailer_listings(database, manifest):
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    counts, kinds = Counter(), Counter()
    exact_tables = []
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, \
            gzip.open(payload, "wt", encoding="utf-8") as output:
        db.execute("PRAGMA query_only=ON")
        for number, original, stored in sitemap_matches(db, ["calhome-"]):
            slug = slug_words(original)
            if not slug.startswith("calhome-"):
                continue
            number = str(number)
            prior = json.loads(stored) if stored else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            found = retailer_listing_facts(slug, number)
            if not found:
                counts["notCorroborated"] += 1
                continue
            model, prefix, fields = found
            if (slug_words(prior.get("brand") or "CALHOME") != "calhome"
                    or slug_words(prior.get("model") or model) != model):
                counts["priorIdentityConflict"] += 1
                continue
            title_tokens = original.split("-")[:-len(model.split("-"))]
            url = f"https://www.homedepot.com/p/{original}/{number}"
            product_model = "-".join(original.split("-")[-len(model.split("-")):])
            installation = fields["Details"]["Door installation"]
            if installation in {SINGLE_BARN, BIFOLD}:
                product_model = product_model[:len(prefix)] + "+" + product_model[len(prefix) + 1:]
                if fields["Details"].get("Door configuration") == "Double bi-fold":
                    product_model = product_model[:-2] + "(2)"
            sources = [{"url": url, "provider": RETAILER_PROVIDER, "observedAt": now}]
            if "Retailer specification table" in fields:
                sources[0]["provider"] = "Home Depot CALHOME specification table and model"
                exact_tables.append(number)
            if "Verified retailer dimensions" in fields:
                sources.append({"url": PREHUNG_INSTRUCTIONS, "provider": "CALHOME prehung assembly instructions",
                                "observedAt": now})
            specs = [{"group": group, "name": name, "value": value}
                     for group, pairs in fields.items() for name, value in pairs.items()]
            row = {"name": " ".join(title_tokens), "url": url, "brand": "CALHOME", "department": "Doors & Windows",
                   **prior, "model": prior.get("model") or product_model, "internetNumber": number,
                   "sources": (sources + prior.get("sources", []))[:20], "specifications": specs}
            output.write(json.dumps(row, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["fields"] += len(specs)
            counts["verifiedRoughOpenings"] += "Verified retailer dimensions" in fields
            kinds[installation] += 1
    if not counts["matched"]:
        raise ValueError("No uncovered CALHOME listings have corroborated title and model measurements")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": RETAILER_PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "doorTypes": kinds, "exactRetailerTables": sorted(exact_tables)}


def match(database, capture, manifest):
    counts = Counter()
    exact, aliases, pages = market_models(capture, counts)
    payload = manifest.with_suffix(".products.jsonl.gz")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    kinds = Counter()
    reviewed_tables = []
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, \
            gzip.open(payload, "wt", encoding="utf-8") as output:
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        for number, original, stored in sitemap_matches(db, ["calhome-"]):
            slug = slug_words(original)
            if not slug.startswith("calhome-"):
                continue
            prior = json.loads(stored) if stored else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            for index, char in enumerate(slug):
                if char != "-":
                    continue
                title, model = slug[:index], slug[index + 1:]
                candidates = exact.get(model)
                key = alias_key(model)
                alias = not candidates and key != model and bool(aliases.get(key))
                if not candidates and not alias:
                    continue
                sizes = list(TITLE_SIZE.finditer(title))
                if len(sizes) != 1:
                    break
                width, height = map(int, sizes[0].groups())
                if not 12 <= width <= 120 or not 64 <= height <= 120:
                    break
                if (slug_words(prior.get("brand") or "CALHOME") != "calhome"
                        or slug_words(prior.get("model") or model) != model):
                    counts["priorIdentityConflict"] += 1
                    break
                possible = []
                for source in candidates or aliases[key]:
                    facts = variant_facts(source, model, title, width, height, alias)
                    if facts:
                        possible.append((source[2], *facts))
                if not possible:
                    counts["variantConflictOrMissingDimensions"] += 1
                    break
                first = possible[0]
                if any(entry[1] != first[1] for entry in possible[1:]):
                    counts["duplicateVariantConflict"] += 1
                    break
                maker_model, fields, maker_url, observed = min(possible, key=lambda entry: entry[2])
                retailer_url = f"https://www.homedepot.com/p/{original}/{number}"
                sources = [{"url": retailer_url, "provider": "Home Depot door listing", "observedAt": now},
                           {"url": maker_url, "provider": FAMILY_PROVIDER if alias else PROVIDER, "observedAt": observed}]
                exact_dimensions = EXACT_DIMENSIONS.get(str(number))
                if exact_dimensions and exact_dimensions[0] == model:
                    group = fields["Retailer specification table"] = {"Door thickness": exact_dimensions[1]}
                    if exact_dimensions[2]:
                        group["Listed track length"] = exact_dimensions[2]
                    reviewed_tables.append(str(number))
                specs = [{"group": group, "name": name, "value": value}
                         for group, pairs in fields.items() for name, value in pairs.items()]
                name = "-".join(original.split("-")[:-len(model.split("-"))]).replace("-", " ")
                product = {"name": name, "url": retailer_url, "brand": "CALHOME", "department": "Doors & Windows",
                           **prior, "internetNumber": str(number), "model": prior.get("model") or stored_model(original, model, maker_model, alias),
                           "sources": (sources + prior.get("sources", []))[:20], "specifications": specs}
                output.write(json.dumps(product, ensure_ascii=False) + "\n")
                counts["matched"] += 1
                counts["familyMatches" if alias else "exactVariantMatches"] += 1
                counts["fields"] += len(specs)
                kinds[fields["Details"]["Door installation"]] += 1
                break
            else:
                counts["noMatchingManufacturerModel"] += 1
    if not counts["matched"]:
        raise ValueError("No Home Depot listings matched published CALHOME door models")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    receipt = {"collection": COLLECTION, "reachedLastPage": pages[-1]["products"] < 125, "pages": pages,
               "counts": counts, "doorTypes": kinds, "exactRetailerTables": reviewed_tables}
    manifest.with_suffix(".match-receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    return {key: value for key, value in receipt.items() if key != "pages"}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("capture", type=Path, nargs="?")
    cli.add_argument("manifest", type=Path)
    cli.add_argument("--retailer-title-models", action="store_true")
    args = cli.parse_args()
    if args.retailer_title_models:
        if args.capture:
            cli.error("Omit the storefront capture when using --retailer-title-models")
        result = match_retailer_listings(args.database, args.manifest)
    elif args.capture:
        result = match(args.database, args.capture, args.manifest)
    else:
        cli.error("Provide the storefront capture or use --retailer-title-models")
    print(json.dumps(result, indent=2))
