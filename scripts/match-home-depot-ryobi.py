#!/usr/bin/env python3
"""Capture RYOBI's technical fields for verified Home Depot listings."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
import datetime as dt
import gzip
import json
from pathlib import Path
import re
import sqlite3
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

from bs4 import BeautifulSoup

from home_depot_catalog_match import gtin, has_slug_term, sitemap_matches, slug_words


PRODUCT_URL = re.compile(r"https://www\.ryobitools\.com/products/([0-9]{10,15}|[a-z0-9]+(?:-[a-z0-9]+)+)")
SHARD_PATH = re.compile(r"products-([1-9][0-9]*)\.xml")
MODEL = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*", re.I)
PACK = re.compile(r"(?:^|-)(?:pack-of-(\d+)|(\d+)-?(?:pack|pk))(?=-|$)")
INTERNET_NUMBER = re.compile(r"[1-9][0-9]{8}")
MAX_HTML = 4_000_000


def clean(text, maximum):
    if not isinstance(text, (str, int, float)):
        return ""
    return " ".join(str(text).split())[:maximum]


def write_row(target, item):
    target.write(json.dumps(item, ensure_ascii=False) + "\n")


def read_rows(path):
    if path.exists():
        with path.open(encoding="utf-8") as source:
            yield from (json.loads(line) for line in source if line.strip())


def product_urls(sitemaps):
    shards = [path for path in sitemaps.glob("products-*.xml") if SHARD_PATH.fullmatch(path.name)]
    shards.sort(key=lambda path: int(SHARD_PATH.fullmatch(path.name)[1]))
    urls = {}
    for path in shards:
        for node in ET.parse(path).findall(".//{*}loc"):
            url = (node.text or "").strip()
            if not PRODUCT_URL.fullmatch(url):
                raise ValueError(f"Unexpected RYOBI product URL in {path.name}")
            urls[url] = None
    if not urls:
        raise ValueError("No RYOBI product URLs in the downloaded shards")
    return list(urls)


def retailer_listings(db):
    by_id = {}
    tails = defaultdict(set)
    for number, slug, prior in sitemap_matches(db, ["ryobi-"]):
        lower = slug.casefold()
        if not re.fullmatch(r"ryobi-[a-z0-9-]+", lower):
            continue
        number = str(number)
        previous = json.loads(prior) if prior else {}
        by_id[number] = (slug, previous)
        for boundary in re.finditer("-", lower):
            suffix = lower[boundary.end():]
            if len(suffix) <= 30 and re.search(r"[0-9]", suffix):
                tails[suffix].add(number)
    return by_id, tails


def page_identity(soup, url):
    matched = []
    for script in soup.select('script[type="application/ld+json"]'):
        if not script.string or '"mpn"' not in script.string:
            continue
        try:
            payload = json.loads(script.string)
        except ValueError:
            continue
        for node in payload if isinstance(payload, list) else [payload]:
            if isinstance(node, dict) and node.get("@type") == "Product" and node.get("url") == url:
                matched.append(node)
    if len(matched) != 1:
        return None
    product = matched[0]
    model = clean(product.get("sku"), 120)
    if (not MODEL.fullmatch(model) or not re.search(r"[0-9]", model) or len(model) < 4
            or (model.isdecimal() and len(model) < 6)
            or clean(product.get("mpn"), 120).casefold() != model.casefold()
            or product.get("brand", {}).get("name", "").casefold() not in {"ryobi tools", "ryobi"}):
        return None
    return product


def cross_references(soup, handle, model):
    numbers = set()
    barcodes = set()
    for tag in soup.select('input[name="cartFormInput"][value]'):
        try:
            lines = json.loads(tag["value"]).get("inputs", {}).get("lines", [])
        except ValueError:
            continue
        for line in lines:
            variant = line.get("selectedVariant") or {}
            product = variant.get("product") or {}
            if clean(variant.get("sku"), 120).casefold() != model or product.get("handle") != handle:
                continue
            product_model = (product.get("modelNumber") or {}).get("value", model)
            if clean(product_model, 120).casefold() != model:
                continue
            number = clean((product.get("omsid") or {}).get("value"), 120)
            if INTERNET_NUMBER.fullmatch(number):
                numbers.add(number)
            barcode = gtin(variant.get("barcode"))
            if barcode:
                barcodes.add(barcode)
    return numbers, barcodes


def technical_facts(soup, product):
    fields = {}
    for table in soup.select("#specs .specs-table"):
        title = table.select_one(".specs-table__title")
        group = clean(title.get_text(" ", strip=True), 100) if title else ""
        for item in table.select(".specs-table__item"):
            term, definition = item.find("dt"), item.find("dd")
            if term and definition:
                name = clean(term.get_text(" ", strip=True), 200)
                value = clean(definition.get_text(" ", strip=True), 4000)
                if name and value:
                    fields[(group or "Manufacturer specifications", name, value)] = None
    if not fields:
        for field in product.get("additionalProperty", []):
            name, value = clean(field.get("name"), 200), clean(field.get("value"), 4000)
            if name and value:
                fields[("Manufacturer specifications", name, value)] = None
    for section in soup.select(".accordion_item"):
        heading = section.find("h3", recursive=False)
        if not heading or heading.get_text(" ", strip=True) != "Includes":
            continue
        for row in section.find_all("li"):
            match = re.fullmatch(r"\(([1-9][0-9]*)\)\s+(.+)", row.get_text(" ", strip=True))
            if match:
                fields[("Includes", clean(match[2], 200), match[1])] = None
    return [{"group": group, "name": name, "value": value} for group, name, value in list(fields)[:1000]]


def parse_page(url, html, observed_at, listings, tails, evidence=None):
    handle = PRODUCT_URL.fullmatch(url)
    if not handle:
        return None, "manufacturer-url-mismatch"
    soup = BeautifulSoup(html, "html.parser")
    manufacturer = page_identity(soup, url)
    if not manufacturer:
        return None, "manufacturer-identity-mismatch"
    original_model = manufacturer["sku"].strip()
    model = original_model.casefold()
    slug_model = slug_words(model)
    product_name = clean(manufacturer.get("name"), 500)
    ids, barcodes = cross_references(soup, handle[1], model)
    if evidence is not None:
        evidence["manufacturerModel"] = original_model
        if ids:
            evidence["manufacturerInternetNumbers"] = sorted(ids)
    if len(ids) > 1 or len(barcodes) > 1 or not product_name:
        return None, "manufacturer-variant-conflict"
    candidates = tails.get(slug_model, set())
    if ids:
        if not ids.issubset(candidates):
            return None, "retailer-cross-reference-unconfirmed"
        candidates = ids
    if len(candidates) != 1:
        return None, "no-unique-retailer-listing"
    number = next(iter(candidates))
    slug, previous = listings[number]
    if previous.get("specifications"):
        return None, "already-has-specifications"
    if (previous.get("brand", "RYOBI").casefold() not in {"ryobi", "ryobi tools"}
            or slug_words(previous.get("model", model)) != slug_model):
        return None, "retailer-identity-conflict"
    retail_title = slug.casefold()[len("ryobi-"):-len(slug_model)-1].removesuffix("-" + slug_model)
    if not retail_title or has_slug_term(retail_title, ("compatible-with", "multipack", "multi-pack", "bundle")):
        return None, "ambiguous-retailer-package"
    # Manufacturer-listed Internet numbers distinguish offers even when retailer titles omit a pack count.
    retailer_packs = {int(a or b) for a, b in PACK.findall(retail_title)}
    vendor_packs = {int(a or b) for a, b in PACK.findall(slug_words(product_name))} or {1}
    if retailer_packs and retailer_packs != vendor_packs:
        return None, "purchase-pack-unverified"

    upc = next(iter(barcodes), "")
    if upc and previous.get("upc", upc).lstrip("0") != upc.lstrip("0"):
        return None, "upc-conflict"
    specifications = technical_facts(soup, manufacturer)
    if not specifications:
        return None, "no-technical-fields"
    source = {"provider": "RYOBI product page", "url": url, "observedAt": observed_at}
    sources = [source, *(item for item in previous.get("sources", []) if item["url"] != url)]
    record = {"name": product_name, "url": f"https://www.homedepot.com/p/{slug}/{number}", "brand": "RYOBI", **previous,
              "internetNumber": number, "model": original_model, "specifications": specifications, "sources": sources[:20]}
    if upc:
        record["upc"] = upc
    return record, "captured-cross-reference" if ids else "captured-unique-model"


def capture(database, sitemaps, output, limit):
    receipts = output.with_suffix(".receipts.jsonl")
    products = {row["internetNumber"] for row in read_rows(output)}
    completed = {source["url"] for row in read_rows(output) for source in row["sources"]
                 if source["provider"] == "RYOBI product page"}
    retry = re.compile(r"(?:network-error|http-(?:401|403|429|5\d\d))")
    completed.update(row["url"] for row in read_rows(receipts) if not retry.fullmatch(row["outcome"]))
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        listings, tails = retailer_listings(db)
    urls = product_urls(sitemaps)
    queue = [url for url in urls if url not in completed][:limit]
    counts = Counter()
    print(json.dumps({"manufacturerUrls": len(urls), "retailerListings": len(listings), "queued": len(queue)}), flush=True)
    with output.open("a", encoding="utf-8", buffering=1) as target, receipts.open("a", encoding="utf-8", buffering=1) as ledger:
        for url in queue:
            observed = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
            receipt = {"url": url, "observedAt": observed}
            try:
                request = Request(url, headers={"Accept": "text/html", "Accept-Encoding": "gzip"})
                with urlopen(request, timeout=16) as response:
                    if response.headers.get("Content-Encoding") == "gzip":
                        with gzip.GzipFile(fileobj=response) as decoded:
                            body = decoded.read(MAX_HTML + 1)
                    else:
                        body = response.read(MAX_HTML + 1)
                    final_url = response.url
            except HTTPError as error:
                row, outcome = None, f"http-{error.code}"
            except (OSError, EOFError, URLError):
                row, outcome = None, "network-error"
            else:
                if len(body) > MAX_HTML:
                    row, outcome = None, "oversize-page"
                elif final_url != url:
                    row, outcome = None, "manufacturer-url-mismatch"
                else:
                    try:
                        row, outcome = parse_page(url, body.decode("utf-8"), observed, listings, tails, receipt)
                    except (TypeError, AttributeError, ValueError):
                        row, outcome = None, "unreadable-specifications"
            receipt["outcome"] = outcome
            if row:
                number = row["internetNumber"]
                if number in products:
                    receipt["outcome"] = "duplicate-retailer-listing"
                else:
                    write_row(target, row)
                    products.add(number)
                    receipt.update(internetNumber=number, fields=len(row["specifications"]))
            write_row(ledger, receipt)
            counts[receipt["outcome"]] += 1
            if counts.total() % 25 == 0:
                print(json.dumps(counts), flush=True)
            if outcome in {"http-401", "http-403", "http-429"}:
                break
            sleep(1)
    print(json.dumps({"queued": len(queue), "completed": counts.total(), "outcomes": counts}), flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("sitemaps", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--limit", type=int, default=250)
    args = cli.parse_args()
    if args.limit < 1:
        cli.error("Use a positive capture limit")
    capture(args.database, args.sitemaps, args.output, args.limit)
