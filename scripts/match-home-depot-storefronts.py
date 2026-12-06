#!/usr/bin/env python3
"""Join manufacturer storefront specifications to exact Home Depot listing IDs."""

import argparse
import datetime as dt
import hashlib
import json
import math
import re
import sqlite3
import threading
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote, urljoin, urlsplit

import requests
from bs4 import BeautifulSoup

from home_depot_catalog_match import gtin, has_slug_term, sitemap_matches, slug_words

BRANDS = {
    "feit": ("www.feit.com", "Feit Electric", ("feit-electric",)),
    "hunterfan": ("www.hunterfan.com", "Hunter", ("hunter-fan-company", "hunter")),
}
HUNTER_FAN_TERMS = ("ceiling-fan", "ceiling-fans")
HUNTER_LIGHT_TERMS = ("pendant", "chandelier", "light", "lighting", "vanity", "sconce", "flush-mount", "lantern")
HUNTER_TYPES = {
    "Ceiling Fans": HUNTER_FAN_TERMS,
    "Ceiling Fan Accessories": HUNTER_FAN_TERMS + ("downrod", "fan", "light-kit", "accessory-glass"),
    "Lighting": HUNTER_LIGHT_TERMS,
    "Collective": HUNTER_FAN_TERMS + HUNTER_LIGHT_TERMS,
    "Portable Fans": ("fan",),
}
PACK_QUANTITY = re.compile(r"(?:^|-)(?:pack-of-(\d+)|(\d+)-(?:pack|packs|per-box))(?=-|$)")
SKU = re.compile(r"[a-zA-Z0-9]+(?:[-./_][a-zA-Z0-9]+)*")
VALUE_PLACEHOLDERS = {"", "-", "–", "—", "n/a", "na", "null"}
MERCHANT_FIELDS = {"annual energy cost ($)", "hassle free returns", "price", "availability", "shipping", "rating"}
DOCUMENT_HOSTS = {"appshopfy.feit.com", "www.feit.com", "www.hunterfan.com", "image.hunterfan.com", "cdn.shopify.com"}
THREAD = threading.local()


def write_jsonl(path, records):
    with path.open("w", encoding="utf-8") as output:
        for record in records:
            output.write(json.dumps(record, ensure_ascii=False) + "\n")


def records(path):
    with path.open(encoding="utf-8") as source:
        yield from (json.loads(line) for line in source if line.strip())


def read_export(directory, brand):
    _, label, aliases = BRANDS[brand]
    rows = defaultdict(dict)
    product_ids = set()
    paths = sorted(directory.glob("catalog-*.json"), key=lambda p: int(p.stem.split("-")[-1]))
    if not paths:
        raise ValueError(f"No manufacturer catalog pages in {directory}")
    for path in paths:
        for product in json.loads(path.read_bytes())["products"]:
            if product["id"] in product_ids:
                raise ValueError(f"Manufacturer pagination returned a duplicate product {product['id']}")
            product_ids.add(product["id"])
            if slug_words(product["vendor"]) not in aliases or (brand == "hunterfan" and product["product_type"] not in HUNTER_TYPES):
                continue
            if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", product["handle"]):
                continue
            for variant in product["variants"]:
                sku = variant.get("sku") or ""
                if (not SKU.fullmatch(sku) or len(sku) < 4 or not re.search(r"\d", sku)
                        or (sku.isdecimal() and len(sku) < 5) or len(sku) > 120):
                    continue
                rows[slug_words(sku)][variant["id"]] = {
                    "brandKey": brand, "brand": label, "sku": sku, "handle": product["handle"], "variant": variant["id"],
                    "singleVariant": len(product["variants"]) == 1, "upc": gtin(variant.get("barcode")),
                    "type": product["product_type"], "title": product["title"],
                }
    return {model: next(iter(variants.values())) for model, variants in rows.items() if len(variants) == 1}


def plan_listings(db, brand, models, report):
    _, _, aliases = BRANDS[brand]
    matches = defaultdict(list)
    for number, slug, _ in sitemap_matches(db, [alias + "-" for alias in aliases]):
        lower = slug.lower()
        prefix = next((alias for alias in aliases if lower.startswith(alias + "-")), None)
        if not prefix or not re.fullmatch(r"[a-z0-9-]+", lower):
            continue
        tail = lower.removeprefix(prefix + "-")
        options = [(tail[:dash.start()], tail[dash.end():]) for dash in re.finditer("-", tail) if tail[dash.end():] in models]
        if len(options) != 1:
            continue
        title, model = options[0]
        row = models[model]
        if has_slug_term(title, ("compatible-with", "bundle", "multipack", "multi-pack")) or (
                brand == "hunterfan" and not has_slug_term(title, HUNTER_TYPES[row["type"]])):
            report["categoryOrBundleExcluded"] += 1
            continue
        matches[model].append(row | {"internetNumber": str(number), "slug": slug, "retailTitle": title})
    for offers in matches.values():
        if len(offers) == 1:
            yield offers[0]
        else:
            report["sharedRetailModelExcluded"] += len(offers)


def product_identity(soup, row):
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            node = json.loads(script.string or "")
        except json.JSONDecodeError:
            continue
        if not isinstance(node, dict) or node.get("@type") not in {"Product", "ProductGroup"}:
            continue
        variants = node.get("hasVariant", []) if node["@type"] == "ProductGroup" else [node]
        for variant in variants if isinstance(variants, list) else []:
            if isinstance(variant, dict) and slug_words(str(variant.get("sku", ""))) == slug_words(row["sku"]):
                return variant
    return None


def specification_pairs(soup, brand):
    if brand == "feit":
        for label in soup.select('#custom-tab-1 h4'):
            parent = label.parent.parent
            value = parent.select_one("p.accordion-list-tag")
            if value:
                yield label.get_text(" ", strip=True), value.get_text(" ", strip=True)
    else:
        for row in soup.select(".pdp-details table tr"):
            cells = row.find_all(["th", "td"], recursive=False)
            if len(cells) == 2:
                yield tuple(cell.get_text(" ", strip=True) for cell in cells)


def is_product_fact(label, value):
    return (0 < len(label) <= 120 and not label.endswith("?") and len(value) <= 220
            and label.casefold() not in MERCHANT_FIELDS and value.casefold() not in VALUE_PLACEHOLDERS
            and not value.casefold().startswith("n/a "))


def published_facts(soup, brand):
    candidates = defaultdict(set)
    for label, value in specification_pairs(soup, brand):
        label, value = " ".join(label.split()), " ".join(value.split())
        if is_product_fact(label, value):
            candidates[label].add(value)
    return {label: next(iter(values)) for label, values in candidates.items() if len(values) == 1}


def published_documents(soup, source_url):
    documents = {}
    for link in soup.find_all("a", href=True):
        url = urlsplit(urljoin(source_url, link["href"]))
        if (url.scheme != "https" or url.netloc not in DOCUMENT_HOSTS or not url.path.lower().endswith(".pdf")):
            continue
        label = " ".join(link.stripped_strings)
        if 0 < len(label) <= 180 and re.search(r"manual|instructions|installation|specification|submittal|user guide|energy guide", label, re.I):
            documents.setdefault(url.geturl(), {"name": label, "url": url.geturl()})
    return list(documents.values())


def capture(row, stop):
    brand = row["brandKey"]
    host = BRANDS[brand][0]
    canonical = f"https://{host}/products/{quote(row['handle'])}"
    url = f"{canonical}?variant={row['variant']}" if brand == "hunterfan" else canonical
    if stop.is_set():
        return row | {"status": "deferred"}
    if not hasattr(THREAD, "session"):
        THREAD.session = requests.Session()
    try:
        response = THREAD.session.get(url, timeout=(8, 16))
    except requests.RequestException as error:
        return row | {"status": "error", "detail": type(error).__name__}
    if response.status_code in (403, 429):
        stop.set()
    if response.status_code != 200:
        return row | {"status": "error", "detail": f"HTTP {response.status_code}",
                      "observedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
                      "retryAfter": response.headers.get("Retry-After")}
    observed_at = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    soup = BeautifulSoup(response.content, "lxml")
    link = soup.select_one('link[rel="canonical"]')
    identity = product_identity(soup, row)
    if (not link or link.get("href") != canonical or not identity or (brand == "hunterfan" and not row["singleVariant"]
            and not any(item.get("value") == str(row["variant"]) for item in
                        soup.select('form[id^="product-form-"][id$="__main"][action*="/cart/add"] input[name="id"]')))):
        return row | {"status": "identityMismatch"}
    facts = published_facts(soup, brand)
    if not facts:
        return row | {"status": "noPublishedSpecs"}
    expected = {int(a or b) for a, b in PACK_QUANTITY.findall(row["retailTitle"])}
    packed = next((value for label, value in facts.items() if label.casefold() in {"pack quantity", "pack count"}), "")
    published = {int(packed)} if packed.isdecimal() else {int(a or b) for a, b in PACK_QUANTITY.findall(slug_words(row["title"]))}
    if expected and published != expected:
        return row | {"status": "packUnverified"}
    barcode = next((code for size in ("gtin12", "gtin13", "gtin14", "gtin8", "gtin") if (code := gtin(identity.get(size)))), "")
    if barcode and row["upc"] and barcode.lstrip("0") != row["upc"].lstrip("0"):
        return row | {"status": "barcodeConflict"}
    return row | {"status": "captured", "facts": facts, "upc": barcode or row["upc"], "sourceUrl": url,
                  "documents": published_documents(soup, url), "observedAt": observed_at,
                  "pageSha256": hashlib.sha256(response.content).hexdigest()}


def capture_plan(plan, output, interval):
    crawl_done = {row["internetNumber"] for row in records(output) if row["status"] not in {"error", "deferred"}} if output.exists() else set()
    report = Counter()
    stop = threading.Event()
    schedule = threading.Lock()
    next_start = 0.0

    def run(row):
        nonlocal next_start
        with schedule:
            if not stop.is_set():
                time.sleep(max(0.0, next_start - time.monotonic()))
                next_start = time.monotonic() + interval
        return capture(row, stop)

    with output.open("a", encoding="utf-8") as stream, ThreadPoolExecutor(max_workers=5) as pool:
        for result in pool.map(run, (row for row in records(plan) if row["internetNumber"] not in crawl_done)):
            report[result["status"]] += 1
            if result["status"] != "deferred":
                stream.write(json.dumps(result, ensure_ascii=False) + "\n")
                stream.flush()
            if sum(report.values()) % 75 == 0:
                print(json.dumps(report), flush=True)
    print(json.dumps(report), flush=True)


def normalize(db, capture_file, report):
    for row in records(capture_file):
        report[row["status"]] += 1
        if row["status"] != "captured":
            continue
        listing = db.execute("""SELECT e.slug, d.product FROM sitemap_latest s JOIN sitemap_entry e ON e.seq=s.seq
            LEFT JOIN product_details d ON d.id=s.id WHERE s.id=:id
            UNION ALL
            SELECT l.slug, d.product FROM listing l LEFT JOIN product_details d ON d.id=l.id
            WHERE l.id=:id AND l.sitemap_run>0 AND NOT EXISTS (SELECT 1 FROM sitemap_latest s WHERE s.id=l.id)
            """, {"id": int(row["internetNumber"])}).fetchone()
        if not listing or listing[0] != row["slug"]:
            report["retailerIdentityChanged"] += 1
            continue
        previous = json.loads(listing[1]) if listing[1] else {}
        known_upc = previous.get("upc")
        brands = (*BRANDS[row["brandKey"]][2], "feit" if row["brandKey"] == "feit" else "hunter-fan")
        if ((previous.get("model") and slug_words(previous["model"]) != slug_words(row["sku"]))
                or (previous.get("brand") and slug_words(previous["brand"]) not in brands)
                or (known_upc and row["upc"] and known_upc.lstrip("0") != row["upc"].lstrip("0"))):
            report["existingIdentityConflict"] += 1
            continue
        provider = f"{row['brand']} product specifications"
        sources = {source["url"]: source for source in previous.get("sources", [])}
        source_url = row["sourceUrl"]
        current = sources.get(source_url)
        if (current and current["provider"] == provider
                and dt.datetime.fromisoformat(current["observedAt"]) >= dt.datetime.fromisoformat(row["observedAt"])):
            report["alreadyImportedCapture"] += 1
            continue
        sources[source_url] = {"url": source_url, "provider": provider, "observedAt": row["observedAt"]}
        documents = {doc["url"]: doc for doc in [*previous.get("documents", []), *row["documents"]]}
        specs = [spec for spec in previous.get("specifications", []) if spec["group"] != provider]
        observed_facts = [{"group": provider, "name": name, "value": value} for name, value in row["facts"].items()
                          if is_product_fact(name, value)]
        if not observed_facts:
            report["noUsableSpecs"] += 1
            continue
        specs.extend(observed_facts)
        if len(sources) > 20 or len(documents) > 50 or len(specs) > 1000:
            report["schemaLimit"] += 1
            continue
        department = {"Ceiling Fans": "Heating, Venting & Cooling", "Portable Fans": "Heating, Venting & Cooling",
                      "SMART CAMERAS": "Smart Home"}.get(row["type"], "Lighting")
        product = {"internetNumber": row["internetNumber"], "name": row["slug"].replace("-", " "), "brand": row["brand"],
                   "department": department, "url": f"https://www.homedepot.com/p/{row['slug']}/{row['internetNumber']}", **previous,
                   "model": previous.get("model") or row["sku"], "specifications": specs,
                   "sources": list(sources.values()), "documents": list(documents.values())}
        if row["upc"] and not known_upc:
            product["upc"] = row["upc"]
        report["updatedSpecifications" if previous.get("specifications") else "newSpecifications"] += 1
        report["fields"] += len(observed_facts)
        yield product


def checkpoint(db, directory):
    now = dt.datetime.now(dt.timezone.utc)
    stamp = now.strftime("%Y-%m-%d-%H%M%S-%f")
    files = []
    reports = {}
    for brand in BRANDS:
        source = directory / brand / "capture.jsonl"
        if not source.exists():
            continue
        raw = source.read_bytes()
        end = raw.rfind(b"\n")
        if end < 0:
            continue
        # The live capture can be appending a line while this snapshot is created.
        complete = raw[:end + 1]
        snapshot = directory / f"{brand}-capture-{stamp}.jsonl"
        snapshot.write_bytes(complete)
        report = Counter()
        rows = list(normalize(db, snapshot, report))
        if len({row["internetNumber"] for row in rows}) != len(rows):
            raise ValueError(f"Duplicate Home Depot listing IDs in {snapshot.name}")
        report["captureSha256"] = hashlib.sha256(complete).hexdigest()
        if rows:
            output = directory / f"{brand}-products-{stamp}.jsonl"
            write_jsonl(output, rows)
            sha = hashlib.sha256(output.read_bytes()).hexdigest()
            files.append({"path": output.name, "kind": "products", "sha256": sha})
            report["productsSha256"] = sha
        (directory / f"{brand}-report-{stamp}.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        reports[brand] = report
    manifest = None
    if files:
        manifest = directory / f"lighting-import-{stamp}.json"
        manifest.write_text(json.dumps({"provider": "Feit Electric and Hunter product pages",
            "deliveredAt": now.isoformat(timespec="seconds").replace("+00:00", "Z"), "files": files}, indent=2) + "\n",
            encoding="utf-8")
    return {"manifest": str(manifest) if manifest else None, "reports": reports}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    tasks = parser.add_subparsers(dest="task", required=True)
    for task, args in {"plan": ("database", "directory", "output"), "capture": ("plan", "output"),
                       "products": ("database", "capture", "output"), "checkpoint": ("database", "directory")}.items():
        sub = tasks.add_parser(task)
        for arg in args:
            sub.add_argument(arg, type=Path)
        if task == "plan":
            sub.add_argument("--brand", choices=BRANDS, required=True)
        elif task == "capture":
            sub.add_argument("--interval", type=float, default=1.25, help="Minimum seconds between requests")
    args = parser.parse_args()
    if args.task == "capture":
        if not math.isfinite(args.interval) or args.interval < 0.5:
            parser.error("Use at least 0.5 seconds between requests")
        capture_plan(args.plan, args.output, args.interval)
        return
    db = sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)
    report = Counter()
    try:
        if args.task == "plan":
            models = read_export(args.directory, args.brand)
            planned = list(plan_listings(db, args.brand, models, report))
            report["uniqueManufacturerModels"] = len(models)
            report["plannedListings"] = len(planned)
            write_jsonl(args.output, planned)
        elif args.task == "checkpoint":
            db.execute("BEGIN")
            print(json.dumps(checkpoint(db, args.directory), indent=2))
            return
        else:
            write_jsonl(args.output, normalize(db, args.capture, report))
    finally:
        db.close()
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
