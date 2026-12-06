#!/usr/bin/env python3
"""Capture and match Filterbuy's published measurements to Home Depot pack models."""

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
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words

BASE = "https://filterbuy.com"
PROVIDER = "Filterbuy manufacturer measurements and Home Depot pack models"
DIMENSION = r"\d{1,3}(?:[.-]\d{1,3})?"
SIZE = rf"{DIMENSION}x{DIMENSION}x{DIMENSION}"
TERMINAL_MODEL = re.compile(rf"-(?P<model>(?P<series>[a-z]{{2,4}})"
                            rf"(?P<size>{SIZE})(?P<grade>m8|m11|m13|oe)(?P<revision>a|-[a-z]{{2}})?"
                            r"(?P<package>pk(?P<pack>\d{1,2})(?:-new)?))$", re.I)
TITLE_DIMENSIONS = re.compile(rf"^filterbuy-({DIMENSION})-in-x-({DIMENSION})-in-x-({DIMENSION})-in-")
TITLE_PACK = re.compile(r"(?<![a-z0-9])(\d{1,2})-pack(?=-|$)")
TITLE_RATING = re.compile(r"(?<![a-z0-9])merv-(\d+)(?=-|$)")
JSON_LD = re.compile(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', re.S)
MERV_CODES = {"m8": "8", "m11": "11", "m13": "13", "oe": "10"}
SIZE_HINT = re.compile(rf"(?:^|[-/])({DIMENSION})x({DIMENSION})(?:x({DIMENSION}))?(?=[^0-9.]|$)")
PUBLISHED_SIZE = re.compile(r"(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)(?:\s+inches)?", re.I)
BRAND_FAMILIES = {
    "abr": ("air-bear", "trion"), "car": ("carrier", "amana", "bryant"),
    "hrf": ("honeywell",), "hrfg": ("honeywell",), "asg": ("aprilaire",),
    "lrf": ("lennox",), "trf": ("trane",), "rrf": ("rheem", "ruud"),
    "wen": ("wen",), "wr": ("electro-air", "white-rodgers"),
}


def stamp():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def number(value):
    return Decimal(value.replace("-", "."))


def size_values(value):
    return tuple(number(part) for part in value.lower().split("x"))


def display(value):
    return format(value.normalize(), "f")


def size_label(values):
    return " × ".join(display(value) for value in values) + " in."


def retailer_models(database):
    with closing(sqlite3.connect(f"{database.resolve().as_uri()}?mode=rw", uri=True)) as db:
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        seen = set()
        for id, slug, stored in sitemap_matches(db, ["filterbuy-"]):
            if id in seen or not slug_words(slug).startswith("filterbuy-"):
                continue
            seen.add(id)
            prior = json.loads(stored) if stored else {}
            if not prior.get("specifications"):
                yield id, slug, prior


def capture_targets(database, index):
    urls = {node.text for node in ET.parse(index).getroot().findall(".//{*}loc")}
    brand_pages = sorted(url for url in urls if url and url.startswith(BASE + "/brand/")
                         and len(urlsplit(url).path.strip("/").split("/")) == 3)
    weights = Counter()
    for _, slug, _ in retailer_models(database):
        model = TERMINAL_MODEL.search(slug_words(slug))
        if not model:
            continue
        series = model["series"]
        nominal = model["size"]
        standard = BASE + f"/air-filters/{nominal}/"
        if series == "afb":
            if standard in urls:
                weights[standard] += 1
            continue
        families = BRAND_FAMILIES.get(series, ())
        width, height, _ = size_values(nominal)
        for url in brand_pages:
            if not any(family in url for family in families):
                continue
            sizes = [(number(pair[0]), number(pair[1])) for pair in SIZE_HINT.findall(urlsplit(url).path)]
            if (width, height) in sizes:
                weights[url] += 1
    return weights


def published_products(body):
    allowed = ("name", "mpn", "sku", "height", "width", "depth", "additionalProperty", "material", "url")
    output = []
    for script in JSON_LD.findall(body):
        try:
            root = json.loads(script)
        except json.JSONDecodeError:
            continue
        if not isinstance(root, dict):
            continue
        for node in root.get("@graph", [root]):
            if not isinstance(node, dict):
                continue
            for product in node.get("hasVariant", [node]):
                if (not isinstance(product, dict) or product.get("@type") != "Product"
                        or product.get("brand", {}).get("name") != "Filterbuy"):
                    continue
                output.append({key: product[key] for key in allowed if key in product})
    return output


def capture_page(url):
    request = Request(url, headers={"Accept": "text/html", "Accept-Encoding": "gzip",
                                    "User-Agent": "Yardwork catalog reader/1.0"})
    with urlopen(request, timeout=18) as response:
        if response.geturl() != url or response.headers.get_content_type() != "text/html":
            raise ValueError("Published page identity changed")
        content = response.read(6_000_001)
        if response.headers.get("Content-Encoding") == "gzip":
            content = gzip.decompress(content)
    if len(content) > 6_000_000:
        raise ValueError("Page exceeds the capture size limit")
    return {"source": url, "observedAt": stamp(), "sha256": hashlib.sha256(content).hexdigest(),
            "products": published_products(content.decode("utf-8"))}


def capture(database, index, destination):
    weights = capture_targets(database, index)
    destination.mkdir(parents=True, exist_ok=True)
    counts = Counter()
    coverage = sum(weights.values())
    print(json.dumps({"pages": len(weights), "candidatePageMatches": coverage}), flush=True)
    for url, count in weights.most_common():
        path = destination / (urlsplit(url).path.strip("/").replace("/", "--") + ".json.gz")
        if path.exists():
            counts["cached"] += 1
            continue
        if counts["downloaded"] or counts["skipped"]:
            sleep(0.9)
        try:
            record = capture_page(url)
        except HTTPError as error:
            if error.code in {403, 429, 503}:
                raise SystemExit(f"Manufacturer returned HTTP {error.code}. The capture can resume from saved pages.") from error
            print(f"{url}: HTTP {error.code}", flush=True)
            counts["skipped"] += 1
            continue
        except (ValueError, URLError, TimeoutError) as error:
            print(f"{url}: {error}", flush=True)
            counts["skipped"] += 1
            continue
        pending = path.with_suffix(".pending")
        pending.write_bytes(gzip.compress((json.dumps(record, ensure_ascii=False) + "\n").encode(), mtime=0))
        pending.replace(path)
        counts["downloaded"] += 1
        counts["withoutProducts"] += not record["products"]
        if counts["downloaded"] % 20 == 0:
            print(json.dumps({"progress": counts, "total": len(weights), "lastCandidates": count}), flush=True)
    print(json.dumps(counts), flush=True)


def manufacturer_model(value):
    return value.strip().lower().replace(".", "-") if isinstance(value, str) else ""


def retailer_model_base(maker_model, source):
    # Air Bear size pages append =TRI to the manufacturer code. Home Depot omits it before the pack suffix.
    if maker_model.startswith("abr") and source.startswith(BASE + "/brand/trion-air-bear-air-filters/"):
        return maker_model.removesuffix("=tri")
    return maker_model


def verified_sizes(product):
    values = defaultdict(set)
    for field in product.get("additionalProperty", []):
        if isinstance(field.get("value"), str):
            values[field.get("name")].add(field["value"].strip())
    sizes = []
    for label in ("Nominal Size", "Actual Size"):
        published = values[label]
        if len(published) != 1 or not (match := PUBLISHED_SIZE.fullmatch(next(iter(published)))):
            return None
        sizes.append(tuple(Decimal(part) for part in match.groups()))
    measured = []
    for axis in ("height", "width", "depth"):
        axis_value = product.get(axis)
        if (not isinstance(axis_value, dict) or axis_value.get("unitCode") != "INH"
                or type(axis_value.get("value")) not in {int, float}):
            return None
        measured.append(Decimal(str(axis_value["value"])))
    if tuple(measured) != sizes[1] or not all(0 < value <= 100 for triple in sizes for value in triple):
        return None
    grade = values["MERV Rating"]
    if len(grade) != 1:
        return None
    return *sizes, next(iter(grade))


def manufacturer_models(directory):
    models = defaultdict(dict)
    pages = 0
    for path in sorted(directory.glob("*.json.gz")):
        record = json.loads(gzip.decompress(path.read_bytes()))
        source = record["source"]
        if not source.startswith((BASE + "/air-filters/", BASE + "/brand/")):
            raise ValueError(f"Unexpected manufacturer page in {path.name}")
        pages += 1
        for item in record["products"]:
            model = manufacturer_model(item.get("mpn"))
            if not model or model != manufacturer_model(item.get("sku")) or not (verified := verified_sizes(item)):
                continue
            url = item.get("url", "")
            if not url.startswith((BASE + "/air-filters/", BASE + "/brand/")):
                continue
            retailer_model = retailer_model_base(model, source)
            source_row = (url, record["observedAt"], source, item["mpn"])
            current = models[retailer_model].get(verified)
            if current is None or source_row < current:
                models[retailer_model][verified] = source_row
    if not models:
        raise ValueError("No validated Filterbuy manufacturer models found")
    return models, pages


def checked_listing(slug, prior, require_encoded_size=True):
    title = slug_words(slug)
    parsed = TERMINAL_MODEL.search(title)
    if not parsed:
        return None, "missingTerminalModel"
    if not has_slug_term(title, ["air-filters", "air-filter"]):
        return None, "notAirFilter"
    prefix = title[:parsed.start()]
    title_dimensions = TITLE_DIMENSIONS.search(prefix)
    pack = int(parsed["pack"])
    code_size = size_values(parsed["size"])
    rating = MERV_CODES[parsed["grade"]]
    if (not title_dimensions or not 1 <= pack <= 24
            or TITLE_PACK.findall(prefix) != [str(pack)] or TITLE_RATING.findall(prefix) != [rating]):
        return None, "retailerModelTitleConflict"
    retailer_model = parsed["model"]
    if (slug_words(prior.get("brand") or "Filterbuy") != "filterbuy"
            or manufacturer_model(prior.get("model") or retailer_model) != retailer_model):
        return None, "priorIdentityConflict"
    base_model = retailer_model.removesuffix(parsed["package"])
    nominal = tuple(map(number, title_dimensions.groups()))
    if require_encoded_size and nominal != code_size:
        return None, "retailerModelTitleConflict"
    return (retailer_model, base_model, nominal, rating, pack, parsed["grade"] == "oe"), "checkedListing"


def make_product(id, slug, prior, identity, measurements, sources, model_provider="Filterbuy published model dimensions"):
    _, base_model, retail_nominal, retail_rating, pack, carbon = identity
    nominal, actual, confirmed_rating = measurements
    maker_url, observed_at, group_url, maker_model = sources
    url = f"https://www.homedepot.com/p/{slug}/{id}"
    rating_title = "Odor Eliminator" if carbon else f"MERV {retail_rating}"
    short, long = sorted(actual[:2])
    dimensions = {"Actual short side": display(short) + " in.", "Actual long side": display(long) + " in.",
                  "Actual thickness": display(actual[2]) + " in."}
    other = {"Manufacturer filter model": maker_model, "Package Quantity": str(pack)}
    if carbon:
        other.update({"Manufacturer filter media": confirmed_rating, "Retailer-listed MERV": retail_rating})
    else:
        other["MERV rating"] = confirmed_rating
    fields = [("Air filter actual dimensions", dimensions), ("Dimensions", {"Nominal filter size": size_label(nominal)}),
              ("Details", other)]
    if nominal != retail_nominal:
        fields.append(("Retailer title dimensions", {"Retailer nominal filter size": size_label(retail_nominal)}))
    specifications = [{"group": group, "name": key, "value": value} for group, items in fields for key, value in items.items()]
    evidence = {maker_url: model_provider}
    if group_url != maker_url:
        evidence[group_url] = "Filterbuy published size group"
    evidence.setdefault(url, "Home Depot Filterbuy pack listing")
    observed = [{"provider": provider, "url": address, "observedAt": observed_at} for address, provider in evidence.items()]
    observed.extend(src for src in prior.get("sources", []) if src["url"] not in evidence)
    title = f"Filterbuy {size_label(retail_nominal)} {rating_title} Pleated Air Filter ({pack}-Pack)"
    retailer_base = maker_model.split("=", 1)[0] if manufacturer_model(maker_model) != base_model else maker_model
    terminal = prior.get("model") or retailer_base + TERMINAL_MODEL.search(slug)["package"]
    return {"name": title, "department": "Heating, Venting & Cooling", **prior, "internetNumber": str(id),
            "url": url, "brand": "Filterbuy", "model": terminal, "specifications": specifications, "sources": observed[:20]}


def retailer_measurements(path):
    models = defaultdict(dict)
    if path is None:
        return models
    for line in path.read_text(encoding="utf-8").splitlines():
        row = json.loads(line)
        source = re.fullmatch(r"https://www\.homedepot\.com/p/([A-Za-z0-9-]+)/(\d{8,9})", row["url"])
        if not source:
            raise ValueError("Retailer dimensions must identify an exact Home Depot listing")
        identity, _ = checked_listing(source[1], {}, require_encoded_size=False)
        parsed = TERMINAL_MODEL.search(source[1])
        if not identity or not parsed or identity[-1]:
            raise ValueError(f"Unexpected retailer model in {row['url']}")
        _, code, nominal, rating, _, _ = identity
        actual = size_values(row["actual"])
        if len(actual) != 3 or not all(0 < value <= 100 for value in actual):
            raise ValueError(f"Invalid retailer measurements in {row['url']}")
        known = (nominal, actual, rating)
        retailer_base = parsed["series"] + parsed["size"].replace("-", ".") + parsed["grade"] + (parsed["revision"] or "")
        models[code][known] = (row["url"], row["observedAt"], row["url"], retailer_base)
    return models


def match(database, directory, manifest, retailer_evidence=None):
    models, pages = manufacturer_models(directory)
    reviewed = retailer_measurements(retailer_evidence)
    payload = manifest.with_suffix(".products.jsonl.gz")
    counts = Counter(manufacturerPages=pages, validManufacturerModels=len(models))
    examples = {}
    with gzip.open(payload, "wt", encoding="utf-8") as output:
        for id, slug, prior in retailer_models(database):
            identity, verdict = checked_listing(slug, prior, require_encoded_size=False)
            if identity is None:
                counts[verdict] += 1
                continue
            _, base_model, nominal, rating, _, carbon = identity
            model_provider = "Filterbuy published model dimensions"
            variants = models.get(base_model, {})
            if len(reviewed.get(base_model, {})) == 1 and not variants:
                variants = reviewed[base_model]
                model_provider = "Home Depot published Filterbuy model measurements"
            elif nominal != size_values(TERMINAL_MODEL.search(slug_words(slug))["size"]):
                counts["retailerModelTitleConflict"] += 1
                continue
            if len(variants) != 1:
                counts["conflictingManufacturerDimensions" if variants else "noManufacturerModel"] += 1
                continue
            measured, source = next(iter(variants.items()))
            maker_nominal, _, maker_rating = measured
            if (any(abs(published - listed) > Decimal("0.005") for published, listed in zip(maker_nominal, nominal))
                    or (maker_rating != rating and not (carbon and maker_rating == "Carbon"))):
                counts["manufacturerNominalSizeOrGradeConflict"] += 1
                continue
            record = make_product(id, slug, prior, identity, measured, source, model_provider)
            output.write(json.dumps(record, ensure_ascii=False) + "\n")
            counts["records"] += 1
            counts["fields"] += len(record["specifications"])
            counts["carbon"] += carbon
            counts["alternateNominalRounding"] += maker_nominal != nominal
            counts["specialty"] += not base_model.startswith("afb")
            counts["retailerDocumentedVariants"] += base_model in reviewed and model_provider.startswith("Home Depot")
            examples.setdefault("carbon" if carbon else f"MERV {rating}", id)
    if not counts["records"]:
        raise ValueError("No uncovered Filterbuy listings matched the captured manufacturer data")
    checksum = hashlib.sha256(payload.read_bytes()).hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": stamp(), "files": [
        {"kind": "products", "path": payload.name, "sha256": checksum},
    ]}, indent=2) + "\n", encoding="utf-8")
    receipt = {"counts": counts, "examples": examples}
    manifest.with_suffix(".match-receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(receipt))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["capture", "match"])
    parser.add_argument("database", type=Path)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--retailer-evidence", type=Path)
    args = parser.parse_args()
    if args.mode == "capture":
        capture(args.database, args.source, args.destination)
    else:
        match(args.database, args.source, args.destination, args.retailer_evidence)
