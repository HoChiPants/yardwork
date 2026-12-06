#!/usr/bin/env python3
"""Save a public Shopify collection for the Yardwork catalog matcher."""

import argparse
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
from time import sleep
from urllib.error import HTTPError
from urllib.request import Request, urlopen


COLLECTION = "https://www.safaviehhome.com/collections/safavieh-rugs/products.json"
CANADIAN_COLLECTION = "https://safavieh.ca/collections/rugs/products.json"
RUGS_USA_COLLECTION = "https://www.rugsusa.com/collections/area-rugs/products.json"
COLLECTIONS = {"safavieh-home": COLLECTION, "safavieh-canada": CANADIAN_COLLECTION, "rugs-usa": RUGS_USA_COLLECTION,
               "calhome": "https://shopcalhome.com/collections/all/products.json",
               "wyndham-collection": "https://www.wyndhamcollection.com/products.json"}
PAGE_SIZE = 125
PRODUCT_FIELDS = ("id", "title", "handle", "vendor", "body_html", "product_type", "options")
VARIANT_FIELDS = ("id", "sku", "option1", "option2", "option3")


def fetch_page(url, page):
    request = Request(url, headers={"Accept": "application/json", "User-Agent": "Yardwork catalog reader/1.0"})
    try:
        with urlopen(request, timeout=30) as response:
            if response.geturl() != url or response.headers.get_content_type() != "application/json":
                raise ValueError(f"Unexpected content for {url}")
            raw = response.read(24_000_001)
    except HTTPError as error:
        retry_after = error.headers.get("Retry-After")
        server_detail = f" Retry-After is {retry_after}." if retry_after else ""
        raise SystemExit(f"Collection page {page} returned HTTP {error.code}.{server_detail} "
                         "Saved pages can be resumed.") from error
    if len(raw) > 24_000_000:
        raise ValueError(f"Collection page {page} exceeded the response size limit")
    products = json.loads(raw)["products"]
    entries = []
    for product in products:
        item = {key: product[key] for key in PRODUCT_FIELDS}
        item["variants"] = [{key: variant.get(key) for key in VARIANT_FIELDS}
                            for variant in product["variants"]]
        entries.append(item)
    return {"query": url, "page": page, "observedAt": datetime.now(timezone.utc).isoformat(),
            "rawResponseSha256": hashlib.sha256(raw).hexdigest(), "entries": entries}


def capture(destination, max_pages, collection=COLLECTION):
    destination.mkdir(parents=True, exist_ok=True)
    seen = set()
    downloaded = 0
    for page in range(1, max_pages + 1):
        path = destination / f"page-{page:03d}.json.gz"
        url = f"{collection}?limit={PAGE_SIZE}&page={page}"
        cached = path.exists()
        if cached:
            document = json.loads(gzip.decompress(path.read_bytes()))
        else:
            if downloaded:
                sleep(1.5)
            document = fetch_page(url, page)
            downloaded += 1
        if document["query"] != url or document["page"] != page:
            raise ValueError(f"Unexpected collection identity in page {page}")
        products = document["entries"]
        ids = {product["id"] for product in products}
        if len(ids) != len(products) or ids & seen or len(products) > PAGE_SIZE:
            raise ValueError(f"Unexpected or duplicate products in collection page {page}")
        seen.update(ids)
        if not cached:
            pending = path.with_suffix(".pending")
            pending.write_bytes(gzip.compress(json.dumps(document, ensure_ascii=False).encode(), mtime=0))
            pending.replace(path)
            print(f"Saved page {page} with {len(products)} products", flush=True)
        if len(products) < PAGE_SIZE:
            return {"pages": page, "products": len(seen), "reachedLastPage": True, "downloaded": downloaded}
    return {"pages": max_pages, "products": len(seen), "reachedLastPage": False, "downloaded": downloaded}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("destination", type=Path)
    cli.add_argument("--max-pages", type=int, default=100)
    cli.add_argument("--collection", choices=COLLECTIONS, default="safavieh-home")
    args = cli.parse_args()
    if args.max_pages < 1:
        cli.error("--max-pages must be positive")
    print(json.dumps(capture(args.destination, args.max_pages, COLLECTIONS[args.collection])))
