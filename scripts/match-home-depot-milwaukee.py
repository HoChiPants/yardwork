#!/usr/bin/env python3
"""Capture exact Home Depot listings from Milwaukee Tool's public product pages."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
import datetime as dt
from html import unescape
import json
from pathlib import Path
import re
import sqlite3
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import urlopen
from xml.etree import ElementTree

from home_depot_catalog_match import gtin, has_slug_term, sitemap_matches, slug_words


PRODUCT = re.compile(r"https://www\.milwaukeetool\.com/products/details/[a-z0-9-]+/([a-z0-9-]+)", re.I)
MODEL = re.compile(r"(?:\d{2}-\d{2}-\d{4}[a-z0-9]{0,5}|\d{4}-[a-z0-9]{2,8}|[a-z]{1,4}\d{3,7}[a-z0-9]{0,3})")
PACK = re.compile(r"(?:^|-)(?:pack-of-(\d+)|(\d+)-?(?:pack|pk))(?=-|$)")
LD = re.compile(r'<script[^>]*\bid="product-jsonld"[^>]*>(.*?)</script>', re.S)
FLIGHT = re.compile(r'<script[^>]*>\s*self\.__next_f\.push\((\[.*?\])\);?\s*</script>', re.S)
MAX_HTML = 5_000_000


def clean(value, maximum):
    if not isinstance(value, (str, int, float)):
        return ""
    return " ".join(unescape(re.sub(r"<[^>]+>", " ", str(value))).split())[:maximum]


def read_rows(path):
    if path.exists():
        with path.open(encoding="utf-8") as source:
            yield from (json.loads(line) for line in source if line.strip())


def write_row(target, row):
    target.write(json.dumps(row, ensure_ascii=False) + "\n")


def plan(database, sitemap, output):
    urls = defaultdict(set)
    for element in ElementTree.parse(sitemap).findall(".//{*}loc"):
        url = (element.text or "").strip()
        if (match := PRODUCT.fullmatch(url)) and MODEL.fullmatch(match[1].casefold()):
            urls[match[1].casefold()].add(url)
    if not urls:
        raise ValueError("No exact U.S. Milwaukee Tool products in sitemap")

    listings = defaultdict(list)
    counts = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for number, slug, previous in sitemap_matches(db, ["milwaukee-"]):
            lower = slug.casefold()
            if not re.fullmatch(r"milwaukee-[a-z0-9-]+", lower):
                continue
            counts["brandListings"] += 1
            previous = json.loads(previous) if previous else {}
            if previous.get("brand", "Milwaukee").casefold() not in {"milwaukee", "milwaukee tool"}:
                counts["conflictingBrand"] += 1
                continue
            candidates = [lower[boundary.end():] for boundary in re.finditer("-", lower)
                          if lower[boundary.end():] in urls]
            if len(candidates) != 1 or len(urls[candidates[0]]) != 1:
                counts["noUniqueManufacturerModel"] += 1
                continue
            model = candidates[0]
            if previous.get("model", model).casefold() != model:
                counts["conflictingModel"] += 1
                continue
            title = lower[len("milwaukee-"):-len(model) - 1].removesuffix("-" + model)
            if not title or has_slug_term(title, ("bundle", "compatible-with", "multi-pack", "multipack")):
                counts["ambiguousPackage"] += 1
                continue
            listings[model].append({"internetNumber": str(number), "model": model, "slug": slug,
                                    "sourceUrl": next(iter(urls[model])), "retailTitle": title, "previous": previous})

    queue = []
    for options in listings.values():
        if len(options) != 1:
            counts["sharedModelListings"] += len(options)
        elif options[0]["previous"].get("specifications"):
            counts["alreadyHasSpecifications"] += 1
        else:
            queue.append(options[0])
    queue.sort(key=lambda item: item["internetNumber"])
    with output.open("w", encoding="utf-8") as target:
        for item in queue:
            write_row(target, item)
    print(json.dumps({"manufacturerModels": len(urls), **counts, "queued": len(queue)}), flush=True)


def product_data(source, model):
    payload = []
    for match in FLIGHT.finditer(source):
        chunk = json.loads(match[1])
        if len(chunk) == 2 and chunk[0] == 1 and isinstance(chunk[1], str):
            payload.append(chunk[1])
    flight = "".join(payload)
    sku = re.compile(r'\{"sku":"' + re.escape(model) + r'","familyIdentifier":', re.I)
    products = {}
    for match in sku.finditer(flight):
        item, _ = json.JSONDecoder().raw_decode(flight, match.start())
        if any(isinstance(item.get(key), list) and item[key] for key in ("specs", "includes")):
            fields = {key: item.get(key) for key in ("specs", "includes", "documents", "upc", "title")}
            products[json.dumps(fields, sort_keys=True)] = fields
    if len(products) == 1:
        return next(iter(products.values()))
    return None


def parse_page(item, url, html, observed_at):
    match = PRODUCT.fullmatch(url)
    if not match or match[1].casefold() != item["model"]:
        return None, "manufacturer-url-mismatch"
    metadata = LD.search(html)
    graph = json.loads(metadata[1]).get("@graph", []) if metadata else []
    matches = [node for node in graph if node.get("@type") == "Product" and node.get("@id") == url
               and str(node.get("sku", "")).casefold() == item["model"]
               and str(node.get("mpn", "")).casefold() == item["model"]
               and node.get("brand", {}).get("name") == "Milwaukee Tool"]
    if len(matches) != 1:
        return None, "manufacturer-identity-mismatch"
    product = product_data(html, item["model"])
    if not product:
        return None, "no-unique-specifications"
    name = clean(matches[0].get("name"), 500)
    packs = {int(a or b) for a, b in PACK.findall(item["retailTitle"])}
    manufacturer_packs = {int(a or b) for a, b in PACK.findall(slug_words(name))} or {1}
    if not name or (packs and packs != manufacturer_packs):
        return None, "purchase-pack-unverified"

    fields = {}
    for field in product["specs"] or []:
        label = clean(field.get("name"), 200)
        value = clean(field.get("display") or field.get("value"), 4000)
        if label and value.casefold() not in {"", "-", "n/a", "null"} and not value.startswith("Actual="):
            fields[("Manufacturer specifications", label)] = value
    for component in product["includes"] or []:
        title = clean(component.get("title"), 150)
        model = clean(component.get("sku"), 44)
        units = component.get("quantity")
        if title and type(units) is int and units > 0:
            fields[("Includes", f"{title} ({model})" if model else title)] = str(units)
    if not fields:
        return None, "no-technical-fields"

    documents = {}
    for document in product["documents"] or []:
        link = document.get("url", "")
        parsed = urlsplit(link)
        if parsed.scheme != "https" or parsed.netloc != "documents.milwaukeetool.com" or not parsed.path.endswith(".pdf"):
            continue
        label = clean(document.get("type"), 80).replace("_", " ").title()
        reference = clean(document.get("title"), 110)
        if label:
            documents[link] = {"name": " ".join(part for part in (label, reference) if part), "url": link}
    previous = item["previous"]
    upc = gtin(product["upc"])
    if upc and previous.get("upc", upc).lstrip("0") != upc.lstrip("0"):
        return None, "upc-mismatch"
    number = item["internetNumber"]
    source = {"provider": "Milwaukee Tool product page", "url": url, "observedAt": observed_at}
    sources = [source, *(record for record in previous.get("sources", []) if record["url"] != url)]
    record = {"internetNumber": number, "name": name, "brand": "Milwaukee",
              "url": f"https://www.homedepot.com/p/{item['slug']}/{number}", **previous,
              "model": matches[0]["sku"], "sources": sources[:20],
              "specifications": [{"group": group, "name": label, "value": value}
                                 for (group, label), value in list(fields.items())[:1000]],
              "documents": list({**{doc["url"]: doc for doc in previous.get("documents", [])}, **documents}.values())[:50]}
    if upc:
        record["upc"] = upc
    return record, "captured"


def capture(plan_path, output, limit):
    receipts = output.with_suffix(".receipts.jsonl")
    done = {row["internetNumber"] for row in read_rows(output)}
    retry = re.compile(r"(?:network-error|http-(?:401|403|429|5\d\d))")
    done.update(row["internetNumber"] for row in read_rows(receipts) if not retry.fullmatch(row["result"]))
    queue = [row for row in read_rows(plan_path) if row["internetNumber"] not in done][:limit]
    counts = Counter()
    with output.open("a", encoding="utf-8", buffering=1) as products, receipts.open("a", encoding="utf-8", buffering=1) as evidence:
        for item in queue:
            url = item["sourceUrl"]
            if not PRODUCT.fullmatch(url):
                raise ValueError(f"Not a public Milwaukee Tool product URL: {url}")
            timestamp = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
            try:
                with urlopen(url, timeout=18) as response:
                    body = response.read(MAX_HTML + 1)
                    final_url = response.url
            except HTTPError as error:
                row, result = None, f"http-{error.code}"
            except (URLError, OSError):
                row, result = None, "network-error"
            else:
                if len(body) > MAX_HTML:
                    row, result = None, "oversize-page"
                else:
                    try:
                        row, result = parse_page(item, final_url, body.decode("utf-8"), timestamp)
                    except (UnicodeError, ValueError, TypeError, AttributeError):
                        row, result = None, "unreadable-specifications"
            if row:
                write_row(products, row)
            write_row(evidence, {"internetNumber": item["internetNumber"], "url": url, "observedAt": timestamp, "result": result})
            counts[result] += 1
            if sum(counts.values()) % 25 == 0:
                print(json.dumps(counts), flush=True)
            if result in {"http-401", "http-403", "http-429"}:
                break
            sleep(1)
    print(json.dumps({"queued": len(queue), "completed": sum(counts.values()), "outcomes": counts}), flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="command", required=True)
    planning = commands.add_parser("plan")
    planning.add_argument("database", type=Path)
    planning.add_argument("sitemap", type=Path)
    planning.add_argument("output", type=Path)
    capturing = commands.add_parser("capture")
    capturing.add_argument("plan", type=Path)
    capturing.add_argument("output", type=Path)
    capturing.add_argument("--limit", type=int, default=250)
    args = cli.parse_args()
    if args.command == "plan":
        plan(args.database, args.sitemap, args.output)
    elif args.limit < 1:
        cli.error("Use a positive capture limit")
    else:
        capture(args.plan, args.output, args.limit)
