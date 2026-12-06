#!/usr/bin/env python3
"""Match published Nourison rug variants to exact Home Depot assortment listings."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3
from urllib.parse import unquote, urlsplit
import xml.etree.ElementTree as ET

import fitz

from home_depot_catalog_match import gtin, has_slug_term, sitemap_matches, slug_words


SITE = "https://www.nourison.com"
PROVIDER = "Nourison Home published variant index"
PDF_2026 = "https://marketing.nourison.com/marketing/catalogs/collectivecatalog/2026/Nourison-Collections-Book_2026_EMAIL.pdf"
PDF_2025 = "https://ramarugs.com/content/uploads/library/Nourison-Collections-Volume-{volume}-2025.pdf"
SITEMAP = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
MAP = "{http://www.google.com/schemas/sitemap-pagemap/1.0}"
STYLE = re.compile(r"^(.+?)-([a-z]{2,6}[0-9]{2,4})-(.+)$")
VARIANT = re.compile(r"(?<=[a-z-])-([0-9]+)(?:-([0-9]+))?-x-([0-9]+)(?:-([0-9]+))?(?:-(?:round|square|runner))?(?:-area-rug)?$")
SIZE_NAME = re.compile(r'''(\d+)\s*['′](?:\s*(\d+)\s*["″])?\s*x\s*(\d+)\s*['′](?:\s*(\d+)\s*["″])?''', re.I)
SIZE_SLUG = re.compile(r"(?<![a-z0-9])(\d+)-ft(?:-(\d+)-in)?-x-(\d+)-ft(?:-(\d+)-in)?(?![a-z0-9])")
UPC_FILE = re.compile(r"_(\d{12})(?:_|\.)")
CONSTRUCTION = re.compile(r"(?:POWER[ -]LOOMED|HAND[ -](?:TUFTED|KNOTTED|WOVEN|HOOKED)|LOOM[ -](?:WOVEN|KNOTTED)|MACHINE[ -]MADE)")
FIBERS = re.compile(r"[A-Z0-9%,®™ :–-]+")
FIBER_TERMS = re.compile(r"\b(?:POLYESTER|POLYPROPYLENE|WOOL|RAYON|ACRYLIC|LYOCELL|VISCOSE|JUTE|COTTON|LUXCELLE|POLYAMIDE|NYLON|BAMBOO|SISAL)\b")
FIBER_EXCLUSIONS = re.compile(r"\b(?:OR|VARIES|SELECT|OPTIONAL)\b")


def dimensions(match):
    a, b, c, d = (int(n or 0) for n in match.groups())
    if b >= 12 or d >= 12 or not a or not c:
        return None
    return 12 * a + b, 12 * c + d


def parse_variant(element):
    url = element.findtext(f"{SITEMAP}loc", "")
    path = urlsplit(url)
    match = STYLE.fullmatch(path.path.removeprefix("/"))
    url_size = VARIANT.search(path.path)
    if path.netloc != "www.nourison.com" or not match or not url_size:
        return None
    collection, style, _ = match.groups()
    thumb = element.find(f".//{MAP}DataObject[@type='thumbnail']")
    if thumb is None:
        return None
    attributes = {value.get("name"): value.get("value", "") for value in thumb}
    name = attributes.get("name", "")
    image_path = urlsplit(attributes.get("src", "")).path
    barcode = UPC_FILE.search(unquote(image_path.rsplit("/", 1)[-1]))
    size = SIZE_NAME.search(name)
    if not barcode or not gtin(barcode[1]) or not size or not dimensions(size) or dimensions(size) != dimensions(url_size):
        return None
    heading = re.split(rf"\b{style}\b", name[:size.start()], flags=re.I)
    if len(heading) != 2 or slug_words(heading[0]) != collection:
        return None
    color = re.sub(r"\b(?:area\s+)?rug\s*$", "", heading[1].strip(), flags=re.I).strip()
    color_slug = slug_words(color.lower().replace("grey", "gray"))
    if not color_slug:
        return None
    shape = next((word for word in ("round", "square", "oval") if has_slug_term(slug_words(name), [word])), "")
    return barcode[1], (url, collection, style.upper(), color_slug, dimensions(size), shape)


def read_variants(directory):
    variants = defaultdict(set)
    for file in sorted(directory.glob("sitemap-2-*.xml")):
        for _, element in ET.iterparse(file, events=("end",)):
            if element.tag == f"{SITEMAP}url":
                if variant := parse_variant(element):
                    barcode, values = variant
                    variants[barcode[-6:]].add((barcode, *values))
                element.clear()
    return variants


def collection_specs(directory):
    collections = defaultdict(list)
    catalogs = [("collections-2026.pdf", PDF_2026)]
    catalogs.extend((f"collections-v{number}-2025.pdf", PDF_2025.format(volume=number)) for number in (1, 2))
    for filename, source in catalogs:
        path = directory / filename
        if not path.exists():
            continue
        with fitz.open(path) as document:
            for number, page in enumerate(document, 1):
                text = page.get_text()
                links = set(re.findall(r"NOURISON\.COM/([A-Z][A-Z0-9-]+)", text))
                if len(links) != 1 or "AVAILABLE SIZES" not in text:
                    continue
                blocks = [(left, top, " ".join(block.split())) for left, top, _, _, block, *_ in
                          page.get_text("blocks", flags=fitz.TEXTFLAGS_BLOCKS & ~fitz.TEXT_PRESERVE_IMAGES)]
                facts = {}
                for label, display in [("FIBER", "Fiber composition"), ("CONSTRUCTION", "Construction technique")]:
                    headers = [(x, y) for x, y, value in blocks if value == label]
                    if len(headers) != 1:
                        continue
                    left, top = headers[0]
                    below = sorted((y, value) for x, y, value in blocks if abs(x - left) < 2 and 10 < y - top < 24)
                    if len(below) != 1:
                        continue
                    value = below[0][1]
                    if label == "FIBER":
                        if not FIBERS.fullmatch(value) or not FIBER_TERMS.search(value) or FIBER_EXCLUSIONS.search(value):
                            continue
                    elif not CONSTRUCTION.fullmatch(value):
                        continue
                    facts[display] = value.title()
                if facts:
                    # Keep only constructions for the same style family shown on the collection pages.
                    family = next(iter(links)).lower()
                    keys = {model.lower().rstrip("0123456789") for model in re.findall(r"\b[A-Z]{2,6}\d{2,4}\b", text)}
                    if len(keys) == 1:
                        collections[family].append((f"{source}#page={number}", next(iter(keys)), facts))
    return collections


def format_inches(inches):
    feet, remainder = divmod(inches, 12)
    return f"{feet} ft {remainder} in." if remainder else f"{feet} ft"


def compatible_size(retail, manufacturer):
    return all(published == actual or (precision is None and abs(published - actual) <= 6)
               for published, actual, precision in zip(dimensions(retail), manufacturer, (retail[2], retail[4])))


def match(database, directory, output):
    variants = read_variants(directory)
    collections = collection_specs(directory)
    stats = Counter()
    matched_collections = Counter()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, output.open("w") as stream:
        db.execute("PRAGMA query_only = ON")
        for number, original_slug, record in sitemap_matches(db, ["nourison-"]):
            slug = slug_words(original_slug).replace("grey", "gray")
            model = slug.rsplit("-", 1)[-1]
            if not slug.startswith("nourison-") or not has_slug_term(slug, ["rug"]) or not re.fullmatch(r"[0-9]{6}", model):
                continue
            prior = json.loads(record) if record else {}
            if prior.get("specifications"):
                stats["alreadyHasSpecs"] += 1
                continue
            size = SIZE_SLUG.search(slug)
            if not size or not dimensions(size):
                stats["noExplicitRetailSize"] += 1
                continue
            candidates = variants.get(model, set())
            shape = next((word for word in ("round", "square", "oval") if has_slug_term(slug, [word])), "")
            exact = [(code, url, family, style, color, nominal_size, variant_shape)
                     for code, url, family, style, color, nominal_size, variant_shape in candidates
                     if slug.startswith((f"nourison-{family}-", f"nourison-home-{family}-"))
                     and has_slug_term(slug, [color]) and compatible_size(size, nominal_size) and shape == variant_shape]
            identities = {(code, family, style, color, nominal_size) for code, _, family, style, color, nominal_size, _ in exact}
            if len(identities) != 1:
                stats["noExactVariant" if not exact else "ambiguousVariant"] += 1
                continue
            code, url, family, style, _, nominal_size, _ = sorted(exact)[0]
            if (slug_words(prior.get("brand") or "Nourison") not in {"nourison", "nourison-home"}
                    or (prior.get("model") or model) != model or (prior.get("upc") or code).lstrip("0") != code.lstrip("0")):
                stats["retailRecordConflict"] += 1
                continue
            group = "Manufacturer rug variant"
            facts = [{"group": group, "name": "Manufacturer listed size", "value": " × ".join(map(format_inches, nominal_size))}]
            sources = [{"url": url, "provider": PROVIDER, "observedAt": now}]
            grouped = [(source, facts) for source, prefix, facts in collections.get(family, [])
                       if style.lower().rstrip("0123456789") == prefix]
            if grouped and len({tuple(sorted(values.items())) for _, values in grouped}) == 1:
                source, values = grouped[0]
                sources.append({"url": source, "provider": "Nourison Home collection catalog", "observedAt": now})
                facts.extend({"group": "Manufacturer rug collection", "name": name, "value": value}
                             for name, value in values.items())
                stats["withCollectionFacts"] += 1
            listing_url = f"https://www.homedepot.com/p/{original_slug}/{number}"
            result = {"name": original_slug.rsplit("-", 1)[0].replace("-", " "), "url": listing_url, "brand": "Nourison",
                      "department": "Flooring", **prior, "internetNumber": str(number), "model": model, "upc": code,
                      "sources": (sources + prior.get("sources", []))[:20], "specifications": facts}
            stream.write(json.dumps(result, ensure_ascii=False) + "\n")
            stats["matched"] += 1
            stats["withWholeFootRetailRounding"] += nominal_size != dimensions(size)
            matched_collections[family] += 1
    print(json.dumps({"indexedValidVariantSuffixes": len(variants), "collectionTables": len(collections),
                      "byOutcome": stats, "matchedCollections": matched_collections}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("source_directory", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    match(args.database, args.source_directory, args.output)
