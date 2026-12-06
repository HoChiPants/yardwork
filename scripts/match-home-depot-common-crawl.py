#!/usr/bin/env python3
"""Recover dated Home Depot listing facts from the public Common Crawl archive."""

import argparse
import concurrent.futures
import datetime as dt
import gzip
import html
import io
import json
import re
import sqlite3
import time
from collections import Counter
from functools import partial
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen

ARCHIVE_ORIGINS = {
    "common-crawl": "https://data.commoncrawl.org/",
    "common-crawl-cloudfront": "https://ds5q9oxwqwsfj.cloudfront.net/",
    "hugging-face": "https://huggingface.co/buckets/commoncrawl/commoncrawl/resolve/",
}
RETAILER = "https://www.homedepot.com/"
PROVIDER = "Home Depot listing via Common Crawl"
PRODUCT_PATH = re.compile(r"/p/(?:[^/]+/)?([1-9][0-9]{8})/?$")
ARCHIVE_PATH = re.compile(r"crawl-data/(CC-MAIN-[0-9]{4}-[0-9]{2})/segments/[0-9.]+/warc/[A-Za-z0-9.-]+\.warc\.gz$")
APOLLO = re.compile(r"(?:w|window)\.__APOLLO_STATE__\s*=\s*(?=\{)")
MAX_RECORD = 4 * 1024 * 1024
MAX_HTML = 12 * 1024 * 1024


def listing_id(url):
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.netloc.lower() not in {"www.homedepot.com", "homedepot.com"}:
        return None
    match = PRODUCT_PATH.fullmatch(parts.path)
    return match.group(1) if match else None


def clean(value, max_length):
    if isinstance(value, (int, float)):
        value = str(value)
    if not isinstance(value, str):
        return ""
    value = html.unescape(value)
    value = re.sub(r"</?[A-Za-z][^<>]*>", " ", value)
    return " ".join(value.split())[:max_length]


def as_object(value):
    return value if isinstance(value, dict) else {}


def as_list(value):
    return value if isinstance(value, list) else []


def public_url(value):
    if not isinstance(value, str):
        return ""
    try:
        parts = urlsplit(urljoin(RETAILER, value.strip()))
        if parts.scheme != "https" or not parts.hostname or parts.username or parts.password or parts.port:
            return ""
    except ValueError:
        return ""
    return urlunsplit(("https", parts.netloc, parts.path.replace(" ", "%20"), "", ""))[:2048]


def parse_listing(source_url, captured_at, page):
    number = listing_id(source_url)
    match = APOLLO.search(page)
    if not number or not match:
        return None, "missing-product-data"
    state, _ = json.JSONDecoder().raw_decode(page, match.end())
    item = as_object(as_object(state).get(f"base-catalog-{number}"))
    identifiers = as_object(item.get("identifiers"))
    url = public_url(identifiers.get("canonicalUrl"))
    name = clean(identifiers.get("productLabel"), 500)
    if str(item.get("itemId")) != number or listing_id(url) != number or not name:
        return None, "identity-mismatch"

    specs = {}
    for group in as_list(item.get("specificationGroup")):
        title = clean(as_object(group).get("specTitle"), 100)
        if not title:
            continue
        for spec in as_list(as_object(group).get("specifications")):
            key = clean(as_object(spec).get("specName"), 200)
            value = clean(as_object(spec).get("specValue"), 4000)
            if key and value:
                specs[(title, key, value)] = {"group": title, "name": key, "value": value}

    taxonomy = as_object(item.get("taxonomy"))
    categories = [clean(crumb.get("label"), 160) for crumb in as_list(taxonomy.get("breadCrumbs"))
                  if isinstance(crumb, dict) and crumb.get("dimensionName") == "Category"]
    categories = list(dict.fromkeys(value for value in categories if value))[:20]
    resources = as_object(as_object(item.get("details")).get("additionalResources"))
    documents = {}
    for resource in as_list(resources.get("infoAndGuides")):
        label = clean(as_object(resource).get("name"), 200)
        link = public_url(as_object(resource).get("url"))
        if label and link and urlsplit(link).path.lower().endswith(".pdf"):
            documents[(label, link)] = {"name": label, "url": link}

    model = clean(identifiers.get("modelNumber"), 120)
    brand = clean(identifiers.get("brandName"), 160)
    sku = clean(identifiers.get("storeSkuNumber"), 16)
    upc = clean(identifiers.get("upc"), 14)
    record = {
        "internetNumber": number, "name": name, "url": url,
        "specifications": list(specs.values())[:1000],
        "sources": [{"provider": PROVIDER, "url": url, "observedAt": captured_at}],
    }
    if model and model.lower() not in {"n/a", "none", "null"}:
        record["model"] = model
    if brand:
        record["brand"] = brand
    if re.fullmatch(r"[0-9]{1,16}", sku) and sku.strip("0"):
        record["storeSku"] = sku
    if re.fullmatch(r"[0-9]{8,14}", upc) and upc.strip("0"):
        record["upc"] = upc
    if categories:
        record.update(department=categories[0], categoryPath=categories)
    if documents:
        record["documents"] = list(documents.values())[:50]
    return record, "captured"


def read_index(paths):
    products = {}
    for path in paths:
        with path.open(encoding="utf-8") as rows:
            for line in rows:
                row = json.loads(line)
                number = listing_id(row.get("url", ""))
                if not number or row.get("status") != "200" or row.get("mime-detected") != "text/html":
                    continue
                if not ARCHIVE_PATH.fullmatch(row.get("filename", "")):
                    continue
                stamp = dt.datetime.strptime(row["timestamp"], "%Y%m%d%H%M%S").replace(tzinfo=dt.timezone.utc)
                if int(row["offset"]) < 0 or not 0 < int(row["length"]) <= MAX_RECORD:
                    continue
                previous = products.get(number)
                if not previous or previous["timestamp"] < row["timestamp"]:
                    products[number] = {**row, "captureAt": stamp.isoformat().replace("+00:00", "Z")}
    return products


def fetch_archived_page(row, archive_origin=ARCHIVE_ORIGINS["common-crawl"]):
    start, size = int(row["offset"]), int(row["length"])
    if not ARCHIVE_PATH.fullmatch(row.get("filename", "")) or start < 0 or not 0 < size <= MAX_RECORD:
        return None, "invalid-archive-member"
    end = start + size - 1
    request = Request(archive_origin + row["filename"], headers={"Range": f"bytes={start}-{end}"})
    for attempt in range(2):
        try:
            with urlopen(request, timeout=18) as response:
                if response.status != 206 or not response.headers.get("Content-Range", "").startswith(f"bytes {start}-{end}/"):
                    return None, "invalid-archive-range"
                compressed = response.read(size + 1)
            if len(compressed) != size:
                return None, "truncated-archive-member"
            with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as archive:
                body = archive.read(MAX_HTML + 1)
            if len(body) > MAX_HTML:
                return None, "archive-record-too-large"
            warc_header, _, message = body.partition(b"\r\n\r\n")
            target = re.search(rb"^WARC-Target-URI: ([^\r\n]+)", warc_header, re.MULTILINE | re.IGNORECASE)
            if not target or target[1].decode("utf-8", "replace") != row["url"]:
                return None, "archive-target-mismatch"
            header, _, page = message.partition(b"\r\n\r\n")
            if not re.match(rb"HTTP/\d(?:\.\d)? 200\b", header):
                return None, "archived-page-unavailable"
            if page.startswith(b"\x1f\x8b"):
                with gzip.GzipFile(fileobj=io.BytesIO(page)) as html_file:
                    page = html_file.read(MAX_HTML + 1)
                if len(page) > MAX_HTML:
                    return None, "archive-record-too-large"
            return page.decode("utf-8", "replace"), "captured"
        except HTTPError as error:
            if error.code not in {429, 500, 502, 503, 504} or attempt:
                return None, f"http-{error.code}"
            wait = error.headers.get("Retry-After", "")
            if wait and (not wait.isdecimal() or int(wait) > 30):
                return None, f"http-{error.code}"
            time.sleep(int(wait) if wait else 2)
        except (URLError, TimeoutError):
            if attempt:
                return None, "archive-connection"
            time.sleep(2)
        except (ValueError, OSError, EOFError):
            return None, "malformed-capture"
    return None, "archive-connection"


def fetch_product(row, archive_origin=ARCHIVE_ORIGINS["common-crawl"]):
    page, outcome = fetch_archived_page(row, archive_origin)
    if page is None:
        return None, outcome
    try:
        return parse_listing(row["url"], row["captureAt"], page)
    except ValueError:
        return None, "malformed-capture"


def read_previous(path):
    if not path.exists():
        return {}
    with path.open(encoding="utf-8") as rows:
        return {row["internetNumber"]: row["sources"][0]["observedAt"] for row in map(json.loads, rows)}


def catalog_with_specifications(path):
    """Return the Internet numbers already supported by technical specifications."""
    if path is None:
        return set()
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    try:
        return {str(row[0]) for row in db.execute(
            "SELECT id FROM product_details WHERE json_array_length(product, '$.specifications') > 0"
        )}
    finally:
        db.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("indexes", nargs="+", type=Path)
    parser.add_argument("--limit", type=int, help="Maximum new captures to request in this run")
    parser.add_argument("--workers", type=int, default=6, choices=range(1, 13))
    parser.add_argument("--archive-origin", choices=ARCHIVE_ORIGINS, default="common-crawl",
                        help="Choose a published Common Crawl archive endpoint")
    parser.add_argument("--missing-specs-in", type=Path, metavar="CATALOG.sqlite",
                        help="Skip listings that already have specifications in this catalog")
    args = parser.parse_args()
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be positive")
    products = read_index(args.indexes)
    previous = read_previous(args.output)
    covered = catalog_with_specifications(args.missing_specs_in)
    queued = [(number, row) for number, row in products.items()
              if number not in covered and previous.get(number, "") < row["captureAt"]][:args.limit]
    counts = Counter()
    archive_origin = ARCHIVE_ORIGINS[args.archive_origin]
    fetch = partial(fetch_product, archive_origin=archive_origin)
    print(json.dumps({"catalogCandidates": len(products), "existing": len(previous),
                      "alreadyHasSpecifications": len(products.keys() & covered), "queued": len(queued)}), flush=True)
    receipt = args.output.with_suffix(".receipts.jsonl")
    window = args.workers * 2
    with args.output.open("a", encoding="utf-8", buffering=1) as output, receipt.open("a", encoding="utf-8", buffering=1) as evidence:
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as executor:
            for index in range(0, len(queued), window):
                group = queued[index:index + window]
                unavailable = 0
                for (number, row), (product, result) in zip(group, executor.map(fetch, (row for _, row in group))):
                    if product:
                        output.write(json.dumps(product, ensure_ascii=False) + "\n")
                    counts[result] += 1
                    unavailable += result in {"http-403", "http-429"}
                    evidence.write(json.dumps({"internetNumber": number, "result": result, "observedAt": row["captureAt"],
                        "url": row["url"], "filename": row["filename"], "archiveUrl": archive_origin + row["filename"],
                        "offset": row["offset"], "length": row["length"]}) + "\n")
                    if counts.total() % 100 == 0:
                        print(json.dumps(counts), flush=True)
                if unavailable == len(group):
                    break
    print(json.dumps({"completed": counts.total(), "deferred": len(queued) - counts.total(), "byOutcome": counts}), flush=True)


if __name__ == "__main__":
    main()
