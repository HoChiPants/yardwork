#!/usr/bin/env python3
"""Capture DEWALT technical data for exact Home Depot product matches."""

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
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

from bs4 import BeautifulSoup

from home_depot_catalog_match import gtin, has_slug_term, sitemap_matches, slug_words


PRODUCT_URL = re.compile(r"https://www\.dewalt\.com/en-us/product/([a-z0-9]+(?:-[a-z0-9]+)*)/[a-z0-9-]+/?")
PACK = re.compile(r"(?:^|-)(?:pack-of-(\d+)|(\d+)-?(?:pack|pk))(?=-|$)")
MAX_HTML = 5_000_000
PROVIDER = "DEWALT product page"


def clean(value, limit):
    if not isinstance(value, (str, int, float)):
        return ""
    return " ".join(str(value).split())[:limit]


def rows(path):
    if path.exists():
        with path.open(encoding="utf-8") as source:
            yield from (json.loads(line) for line in source if line.strip())


def write(target, row):
    target.write(json.dumps(row, ensure_ascii=False) + "\n")


def plan_jobs(database, sitemap, output):
    models = defaultdict(set)
    for element in ET.parse(sitemap).findall(".//{*}loc"):
        url = (element.text or "").strip()
        match = PRODUCT_URL.fullmatch(url)
        if match and len(match[1]) >= 4 and re.search(r"[a-z]", match[1]) and re.search(r"\d", match[1]):
            models[match[1]].add(url)
    if not models:
        raise ValueError("No valid products in the U.S. DEWALT sitemap")

    candidates = defaultdict(list)
    counts = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for number, slug, prior in sitemap_matches(db, ["dewalt-"]):
            title = slug.casefold()
            if not re.fullmatch(r"dewalt-[a-z0-9-]+", title):
                continue
            counts["brandListings"] += 1
            previous = json.loads(prior) if prior else {}
            if previous.get("brand", "DEWALT").casefold() != "dewalt":
                counts["conflictingBrand"] += 1
                continue
            possible_models = [title[boundary.end():] for boundary in re.finditer("-", title)
                               if title[boundary.end():] in models]
            if len(possible_models) != 1 or len(models[possible_models[0]]) != 1:
                counts["noUniqueManufacturerModel"] += 1
                continue
            model = possible_models[0]
            if slug_words(previous.get("model", model)) != model:
                counts["conflictingModel"] += 1
                continue
            title = title[len("dewalt-"):-len(model) - 1].removesuffix("-" + model)
            if not title or has_slug_term(title, ("bundle", "compatible-with", "multi-pack", "multipack")):
                counts["ambiguousRetailerPackage"] += 1
                continue
            candidates[model].append({"internetNumber": str(number), "slug": slug, "model": model,
                                      "sourceUrl": next(iter(models[model])), "retailTitle": title, "previous": previous})

    queue = []
    for matches in candidates.values():
        if len(matches) > 1:
            counts["sharedRetailerModel"] += len(matches)
        elif matches[0]["previous"].get("specifications"):
            counts["alreadyHasSpecifications"] += 1
        else:
            queue.extend(matches)
    queue.sort(key=lambda item: item["internetNumber"])
    with output.open("w", encoding="utf-8") as file:
        for item in queue:
            write(file, item)
    print(json.dumps({"manufacturerModels": len(models), **counts, "queued": len(queue)}), flush=True)


def manufacturer_product(soup, url, model):
    matches = []
    for script in soup.select('script[type="application/ld+json"]'):
        if not script.string or '"sku"' not in script.string:
            continue
        try:
            node = json.loads(script.string)
        except ValueError:
            continue
        if (isinstance(node, dict) and node.get("@type") == "Product" and node.get("@id") == url
                and clean(node.get("sku"), 120).casefold() == model
                and clean((node.get("brand") or {}).get("name"), 160).casefold() == "dewalt"):
            matches.append(node)
    canonical = soup.find("link", rel="canonical")
    if len(matches) == 1 and canonical and canonical.get("href") == url:
        return matches[0]
    return None


def technical_fields(soup, fields):
    specs = {}
    for field in fields:
        name, value = clean(field.get("name"), 200), clean(field.get("value"), 4000)
        if name and value.casefold() not in {"", "none", "n/a", "null", "-"}:
            specs[("Manufacturer specifications", name, value)] = None
    for heading in soup.find_all("h3"):
        if heading.get_text(" ", strip=True) != "Includes":
            continue
        for line in heading.parent.find_all("li"):
            match = re.fullmatch(r"\(([1-9][0-9]*)\)\s+(.+)", line.get_text(" ", strip=True))
            if match:
                specs[("Includes", clean(match[2], 200), match[1])] = None
    return [{"group": group, "name": name, "value": value} for group, name, value in list(specs)[:1000]]


def parse_page(item, url, body, observed_at):
    match = PRODUCT_URL.fullmatch(url)
    if not match or match[1] != item["model"]:
        return None, "manufacturer-url-mismatch"
    soup = BeautifulSoup(body, "html.parser")
    product = manufacturer_product(soup, url, item["model"])
    if not product:
        return None, "manufacturer-identity-mismatch"
    name = clean(product.get("name"), 500)
    retailer_packs = {int(a or b) for a, b in PACK.findall(item["retailTitle"])}
    manufacturer_packs = {int(a or b) for a, b in PACK.findall(slug_words(name))} or {1}
    if not name or (retailer_packs and retailer_packs != manufacturer_packs):
        return None, "purchase-pack-unverified"

    fields = product.get("additionalProperty") or []
    specs = technical_fields(soup, fields)
    if not specs:
        return None, "no-technical-fields"
    previous = item["previous"]
    codes = {gtin(field.get("value")) for field in fields
             if clean(field.get("name"), 200).casefold() in {"barcode", "upc", "gtin"}}
    codes.discard("")
    upc = next(iter(codes), "")
    if len(codes) > 1 or (upc and previous.get("upc", upc).lstrip("0") != upc.lstrip("0")):
        return None, "upc-conflict"

    documents = {doc["url"]: doc for doc in previous.get("documents", [])}
    for anchor in soup.select('a[href^="https://assets.dewalt.com/"]'):
        link = anchor["href"].strip()
        path = urlsplit(link).path.casefold()
        if f"/{item['model']}/" not in path or not path.endswith(".pdf"):
            continue
        label = clean(anchor.get_text(" ", strip=True), 200)
        if label:
            documents[link] = {"name": label, "url": link}
    source = {"provider": PROVIDER, "url": url, "observedAt": observed_at}
    sources = [source, *(prior for prior in previous.get("sources", []) if prior["url"] != url)]
    number = item["internetNumber"]
    record = {"name": name, "brand": "DEWALT", "url": f"https://www.homedepot.com/p/{item['slug']}/{number}", **previous,
              "internetNumber": number, "model": product["sku"].strip(), "specifications": specs,
              "sources": sources[:20], "documents": list(documents.values())[:50]}
    if upc:
        record["upc"] = upc
    return record, "captured"


def capture(plan_path, output, limit):
    receipt_path = output.with_suffix(".receipts.jsonl")
    completed = {row["internetNumber"] for row in rows(output)}
    retry = re.compile(r"(?:network-error|http-(?:401|403|429|5\d\d))")
    completed.update(row["internetNumber"] for row in rows(receipt_path) if not retry.fullmatch(row["result"]))
    jobs = [row for row in rows(plan_path) if row["internetNumber"] not in completed][:limit]
    counts = Counter()
    print(json.dumps({"queued": len(jobs)}), flush=True)
    with output.open("a", encoding="utf-8", buffering=1) as target, receipt_path.open("a", encoding="utf-8", buffering=1) as ledger:
        for item in jobs:
            url = item["sourceUrl"]
            if not PRODUCT_URL.fullmatch(url):
                raise ValueError(f"Unexpected DEWALT source: {url}")
            observed = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
            try:
                request = Request(url, headers={"Accept": "text/html", "Accept-Encoding": "gzip"})
                with urlopen(request, timeout=16) as response:
                    if response.headers.get("Content-Encoding") == "gzip":
                        with gzip.GzipFile(fileobj=response) as decoded:
                            content = decoded.read(MAX_HTML + 1)
                    else:
                        content = response.read(MAX_HTML + 1)
                    final = response.url
            except HTTPError as error:
                row, result = None, f"http-{error.code}"
            except (OSError, EOFError, URLError):
                row, result = None, "network-error"
            else:
                if final != url:
                    row, result = None, "manufacturer-url-mismatch"
                elif len(content) > MAX_HTML:
                    row, result = None, "oversize-page"
                else:
                    try:
                        row, result = parse_page(item, final, content.decode("utf-8"), observed)
                    except (TypeError, AttributeError, ValueError):
                        row, result = None, "unreadable-specifications"
            receipt = {"internetNumber": item["internetNumber"], "model": item["model"], "url": url,
                       "observedAt": observed, "result": result}
            if row:
                write(target, row)
                receipt["fields"] = len(row["specifications"])
            write(ledger, receipt)
            counts[result] += 1
            if counts.total() % 25 == 0:
                print(json.dumps(counts), flush=True)
            if result in {"http-401", "http-403", "http-429"}:
                break
            sleep(1)
    print(json.dumps({"queued": len(jobs), "completed": counts.total(), "outcomes": counts}), flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="command", required=True)
    plan = commands.add_parser("plan")
    plan.add_argument("database", type=Path)
    plan.add_argument("sitemap", type=Path)
    plan.add_argument("output", type=Path)
    run = commands.add_parser("capture")
    run.add_argument("plan", type=Path)
    run.add_argument("output", type=Path)
    run.add_argument("--limit", type=int, default=500)
    args = cli.parse_args()
    if args.command == "plan":
        plan_jobs(args.database, args.sitemap, args.output)
    elif args.limit < 1:
        cli.error("Use a positive capture limit")
    else:
        capture(args.plan, args.output, args.limit)
