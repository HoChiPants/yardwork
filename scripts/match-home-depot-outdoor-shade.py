#!/usr/bin/env python3
"""Join Home Depot outdoor shade listings to model and manufacturer size evidence."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
from decimal import Decimal
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words
from home_depot_shopify_capture import option_values


VENDORS = {
    "colourtree": ("COLOURTREE", "https://colourtreeusa.com"),
    "royal-shade": ("ROYAL SHADE", "https://royalshadeusa.com"),
    "amgo": ("AMGO", "https://shopamgo.com"),
    "shademart": ("ShadeMart", "https://shade-mart.com"),
    "ecoopts": ("ECOOPTS", None),
    "sealtech": ("SEALTECH", None),
}
SCREEN = "Fence privacy screen"
SAIL = "Shade sail"
CLOTH = "Shade cloth"
CATEGORIES = {"fence-screen": SCREEN, "shade-sail": SAIL, "shade-cloth": CLOTH}
FENCE_GUIDE = "https://images.thdstatic.com/catalog/pdfImages/e8/e8258417-ca4c-488f-b8fe-235306d2e972.pdf"
COLOURTREE_FENCE = "https://colourtreeusa.com/products/fence-screen-mutliple-sizes"
UNBRANDED_PREFIXES = ("super-ring-", "pro-ring-", "sun-shade-") + tuple(f"{n}-" for n in range(4, 49))
HOUSE_MODEL = re.compile(
    r"-(?P<model>(?:(?:(?:rs|ag|sm|cw|cp|cpr|cr|ck|ckr|cc|ch|"
    r"rpr|rpk|rk|rkr|rr|rc|rh|rw|rwr|sr|sk|skr|sc|sh|"
    r"ak|akr|ar|ac|ah|aw|awr|tawal-r|tawal-t)-){0,3}"
    r"(?P<series>tap(?:rt|[rst])?|ta[wv][rst]|ta[abc]r|tad[rst]|tds|tb[abcrs])"
    r"(?P<code>\d{1,5})p?-(?:1[0567]|[1-9])"
    r"|(?P<custom_width>\d{1,2})x(?P<custom_length>\d{1,3})(?P<custom_kind>fs|ss)-(?:1[0567]|[1-9])"
    r"|st-20[1-9]-(?P<seal_width>\d{1,2})x(?P<seal_length>\d{1,3})"
    r"|(?:ecss|pfs|zyw|pms|ss[rw]?)\d[a-z0-9]{1,8}"
    r"|rs(?P<legacy_height>[3-8])(?P<legacy_length>\d{2})-(?:beige|black|brown|green|grey|gray|white)"
    r"|(?:rectangle|square|triangle|right)-(?:\d{1,2}x)?\d{1,2}-(?:sand-beige|beige|brown|"
    r"black|white|gray|grey|blue|turquoise|red|green)))$"
)
SIZES = re.compile(
    r"(?<![a-z0-9])(?P<a>\d{1,3}(?:-\d{1,2})?)-?ft-?x-?"
    r"(?P<b>\d{1,3}(?:-\d{1,2})?)-?ft"
    r"(?:-?x-?(?P<c>\d{1,3}(?:-\d{1,2})?)-?ft)?(?![a-z0-9])"
)
LEGACY_SCREEN_SIZE = re.compile(r"(?<![a-z0-9])(\d{2})-in-x-(\d{1,3})-ft(?![a-z0-9])")
SHARED_FOOT_UNIT = re.compile(r"(?<![a-z0-9])(\d{1,2})-x-(\d{1,2})(?:-x-(\d{1,2}))?-ft(?![a-z0-9])")
VENDOR_AXIS = r"\d{1,3}(?:\.\d{1,3})?\s*(?:['′]|ft\.?)?"
VENDOR_SIZE = re.compile(rf"{VENDOR_AXIS}(?:\s*[x×]\s*{VENDOR_AXIS}){{1,2}}", re.I)
COLORS = ("Sand beige", "Turquoise", "Beige", "Brown", "Black", "White", "Grey", "Red", "Blue", "Green", "Orange", "Yellow")


def title_color(value):
    return slug_words(value).replace("gray", "grey")


def dimensions(values):
    return tuple(Decimal(value.replace("-", ".")) for value in values if value is not None)


def feet(value):
    return f"{value.normalize():f} ft."


def kind(title):
    if has_slug_term(title, ["fence-screen"]):
        return SCREEN
    if has_slug_term(title, ["shade-sail", "sunshade-sail"]):
        return SAIL
    if has_slug_term(title, ["shade-cloth"]):
        return CLOTH
    return None


def shape(title, code, sides):
    if has_slug_term(title, ["right-triangle"]) or code == "taprt":
        return "Right triangle"
    if has_slug_term(title, ["equilateral-triangle"]) or code in {"tapt", "tawt", "tavt"}:
        return "Equilateral triangle"
    if has_slug_term(title, ["triangle"]) or len(sides) == 3:
        return "Triangle"
    if has_slug_term(title, ["square"]) or code.endswith("s"):
        return "Square"
    if has_slug_term(title, ["rectangle", "rectangular"]) or code.endswith("r"):
        return "Rectangle"


def exact_model(sides, model, product_type, brand):
    series = model["series"]
    size_code = model["code"]
    if model["custom_width"]:
        expected_kind = SCREEN if model["custom_kind"] == "fs" else SAIL
        return product_type == expected_kind and dimensions((model["custom_width"], model["custom_length"])) == sides
    if model["seal_width"]:
        return product_type == SCREEN and brand == "sealtech" and dimensions((model["seal_width"], model["seal_length"])) == sides
    if model["legacy_height"]:
        return product_type == SCREEN and brand == "royal-shade" and sides[1] == Decimal(model["legacy_length"])
    if series == "tap":
        return product_type == SCREEN and len(size_code) in (4, 5) and dimensions((size_code[:2], size_code[2:])) == sides
    if series and product_type == SAIL and series[-1] in "rt" and not series.startswith("tad"):
        if series.endswith("r") and series != "taprt" and len(size_code) == 4:
            return sorted(dimensions((size_code[:2], size_code[2:]))) == sorted(sides)
        if series.endswith("t") and len(size_code) <= 2:
            return sides[0] == sides[1] == Decimal(size_code)
    return True


def identify(original, prior):
    slug = slug_words(original)
    brand = next((name for name in VENDORS if slug.startswith(name + "-")), None)
    model = HOUSE_MODEL.search(slug)
    if not model:
        return None
    title = slug[:model.start()]
    product_type = kind(title)
    if not product_type:
        return None
    if not brand and not (product_type == SAIL and model["series"] and slug.startswith(UNBRANDED_PREFIXES)):
        return None
    model_key = model["model"].upper()
    if prior.get("model") and slug_words(prior["model"]) != model_key.lower():
        return None
    if brand and prior.get("brand") and slug_words(prior["brand"]) != brand:
        return None
    measurement = SIZES.findall(title)
    inches_high = None
    if not measurement and model["legacy_height"]:
        legacy_sizes = LEGACY_SCREEN_SIZE.findall(title)
        if len(legacy_sizes) == 1:
            inches_high, length = map(Decimal, legacy_sizes[0])
            measurement = [(str(inches_high / 12), str(length), "")]
    if not measurement and product_type == SAIL:
        measurement = SHARED_FOOT_UNIT.findall(title)
    if len(measurement) != 1:
        return None
    sides = dimensions(part or None for part in measurement[0])
    if any(side < 1 or side > 250 for side in sides):
        return None
    if product_type == SCREEN and (len(sides) != 2 or not 2 <= sides[0] <= 12):
        return None
    if not exact_model(sides, model, product_type, brand):
        return None
    details = {"Product type": product_type}
    normalized = title_color(title)
    if has_slug_term(normalized, ["sand-beige"]):
        details["Listed color"] = "Sand beige"
    else:
        colors = [label for label in COLORS if has_slug_term(normalized, [slug_words(label)])]
        if len(colors) == 1:
            details["Listed color"] = colors[0]
    if weight := re.search(r"(?<!\d)(\d{2,3})-gsm(?![a-z0-9])", title):
        details["Listed fabric weight"] = weight[1] + " GSM"
    if has_slug_term(title, ["hdpe", "high-density-polyethylene"]):
        details["Listed fabric"] = "HDPE"
    if product_type == SCREEN:
        size_fields = {"Listed screen length": feet(sides[1])}
        if inches_high is not None:
            size_fields["Listed fabric height"] = f"{inches_high:g} in."
        else:
            size_fields["Listed fence height"] = feet(sides[0])
        if has_slug_term(title, ["grommets"]):
            details["Listed attachment"] = "Grommets"
        if has_slug_term(title, ["with-poles", "ground-spikes", "fence-kit", "trellis", "faux-ivy"]):
            details["Product type"] = "Fence screen kit or trellis"
    else:
        size_fields = {"Listed side dimensions": " × ".join(map(feet, sides))}
        if product_type == SAIL:
            if profile := shape(title, model["series"] or "", sides):
                details["Listed shape"] = profile
            if has_slug_term(title, ["super-ring", "pro-ring"]):
                details["Listed series"] = "Super Ring" if has_slug_term(title, ["super-ring"]) else "Pro Ring"
            if has_slug_term(title, ["with-hardware-kit", "with-hardware", "with-winch-kit"]):
                details["Listed hardware"] = "Included"
    return brand, model_key, title, sides, {"Details": details, "Listed dimensions": size_fields}


def content_matches(folder, brand, origin):
    prefix = brand.replace("-", "")
    path = folder / f"{prefix}-capture.json"
    if not path.exists():
        return {}, 0
    capture = json.loads(path.read_text(encoding="utf-8"))
    observed = datetime.fromisoformat(capture["observedAt"]).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    variants = defaultdict(list)
    found = set()
    for receipt in capture["pages"]:
        raw = (folder / receipt["file"]).read_bytes()
        if not receipt["url"].startswith(origin + "/products.json?") or hashlib.sha256(raw).hexdigest() != receipt["sha256"]:
            raise ValueError(f"Storefront capture mismatch for {receipt['file']}")
        products = json.loads(gzip.decompress(raw))["products"]
        if len(products) != receipt["products"]:
            raise ValueError(f"Storefront capture count mismatch for {receipt['file']}")
        for product in products:
            if product["id"] in found:
                raise ValueError(f"Repeated storefront product in {receipt['file']}")
            found.add(product["id"])
            category = kind(slug_words(product["title"] + " " + product["handle"]))
            if not category and has_slug_term(slug_words(product["title"]), ["privacy-screen"]):
                category = SCREEN
            if not category:
                continue
            for variant in product["variants"]:
                sku = slug_words(variant["sku"] or "")
                if not sku:
                    continue
                options = option_values(product, variant)
                value = options.get("size", "").strip()
                if not value and options.get("height") and (options.get("length") or options.get("width")):
                    value = f'{options["height"]} x {options.get("length") or options.get("width")}'
                if not VENDOR_SIZE.fullmatch(value) or not options.get("color"):
                    continue
                sides = tuple(map(Decimal, re.findall(r"\d+(?:\.\d+)?", value)))
                url = f"{origin}/products/{product['handle']}?variant={variant['id']}"
                variants[sku].append((category, sides, title_color(options["color"]), url, observed))
    if len(found) != capture["products"]:
        raise ValueError(f"Storefront total mismatch in {path}")
    return variants, len(found)


def vendor_match(index, brand, model, title, sides, category):
    sku = slug_words(model)
    keys = [sku]
    # The retailer's base-item brand prefix is absent from matching direct-store SKU labels.
    for prefix in ("rs-", "ag-", "sm-"):
        if sku.startswith(prefix):
            keys.append(sku.removeprefix(prefix))
    for key in keys:
        candidates = [row for row in index.get(brand, {}).get(key, [])
                      if row[0] == category and row[1] == sides and has_slug_term(title_color(title), [row[2]])]
        if candidates:
            return min(candidates, key=lambda row: row[3])


REVIEWS = {
    "313467158": ("TAP0450-10", {"Reported screen height": "3.83 ft.", "Reported screen width": "50 ft."}),
    "314381824": ("3X91FS-1", {"Reported screen height": "3 ft.", "Reported screen width": "91 ft."}),
    "340657502": ("RS-TAP0420-2", {"Reported screen height": "4 ft.", "Reported screen width": "20 ft."}),
    "329730892": ("ST-205-4X100", {"Reported screen height": "4 ft.", "Reported screen width": "100 ft."}),
    "314351863": ("10X19SS-10", {"Reported product length": "120 in.", "Reported product width": "228 in.",
                                  "Reported product height": "0.5 in."}),
    "339227419": ("SK_TAWR1618-1", {"Reported product length": "192 in.", "Reported product width": "216 in.",
                                    "Reported product height": "0.1 in."}),
}


def match(database, capture_folder, manifest):
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    index, vendor_totals = {}, {}
    for name, (_, origin) in VENDORS.items():
        if origin:
            index[name], vendor_totals[name] = content_matches(capture_folder, name, origin)
    payload = manifest.with_suffix(".products.jsonl.gz")
    counts, brands, product_types = Counter(), Counter(), Counter()
    used_reviews = []
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        db.execute("PRAGMA query_only=ON")
        for number, original, existing in sitemap_matches(db, (*CATEGORIES, "sunshade-sail")):
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                continue
            result = identify(original, prior)
            if not result:
                counts["unresolvedOrOutsideFamilies"] += 1
                continue
            brand, model, title, sides, fields = result
            category = fields["Details"]["Product type"]
            number = str(number)
            url = f"https://www.homedepot.com/p/{original}/{number}"
            sources = [{"url": url, "provider": "Home Depot exact listing", "observedAt": now}]
            documents = list(prior.get("documents", []))
            if found := vendor_match(index, brand, model, title, sides, category):
                _, published, _, vendor_url, observed = found
                sources.append({"url": vendor_url, "provider": f"{VENDORS[brand][0]} exact variant", "observedAt": observed})
                fields["Manufacturer variant"] = {"Published size": " × ".join(map(feet, published))}
                counts["exactManufacturerVariants"] += 1
            if category == SCREEN and brand == "colourtree" and re.fullmatch(r"(?:\d{1,2}X\d{1,3}FS|TAP\d{4,5})-\d{1,2}", model):
                fields.setdefault("Manufacturer dimensions", {})["Published height deduction"] = "3 in."
                fields["Manufacturer dimensions"]["Implied fabric height"] = f"{(sides[0] * 12 - 3).normalize():f} in."
                sources.append({"url": COLOURTREE_FENCE, "provider": "COLOURTREE fence screen specifications", "observedAt": now})
                if not any(item["url"] == FENCE_GUIDE for item in documents):
                    documents.append({"name": "COLOURTREE fence screen installation", "url": FENCE_GUIDE})
                counts["colourtreeFabricHeight"] += 1
            if review := REVIEWS.get(number):
                expected, reviewed = review
                if slug_words(model) != slug_words(expected):
                    raise ValueError(f"Reviewed model does not match listing {number}")
                model = expected
                fields["Retailer specification table"] = reviewed
                used_reviews.append(number)
            specifications = [{"group": group, "name": name, "value": value}
                              for group, values in fields.items() for name, value in values.items()]
            record = {
                "name": original[:-(len(model) + 1)].replace("-", " "), "url": url,
                "department": "Outdoors", **prior, "internetNumber": number,
                **({"brand": VENDORS[brand][0]} if brand else {}),
                "model": prior.get("model") or model, "specifications": specifications,
                "sources": (sources + prior.get("sources", []))[:20],
            }
            if documents:
                record["documents"] = documents[:50]
            out.write(json.dumps(record, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["specificationFields"] += len(specifications)
            brands[brand or "brand absent from retailer title"] += 1
            product_types[category] += 1
    if not counts["matched"]:
        raise ValueError("No uncovered outdoor shade listings matched")
    with payload.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "Home Depot outdoor shade listings with manufacturer evidence",
                                    "deliveredAt": now, "files": [{"kind": "products", "path": payload.name,
                                                                  "sha256": digest}]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "brands": brands, "types": product_types, "captureProducts": vendor_totals,
            "exactRetailerTables": sorted(used_reviews)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("capture_folder", type=Path)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    print(json.dumps(match(args.database, args.capture_folder, args.manifest), indent=2))
