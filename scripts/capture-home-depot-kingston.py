#!/usr/bin/env python3
"""Capture public Kingston Brass product data for the Home Depot matcher."""

import argparse
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import time

import requests


SITE = "https://www.kingstonbrass.com"
PAGE_SIZE = 250
STOREFRONT_PAGE_LIMIT = 100
COLLECTIONS = (
    "bridge-kitchen-faucets", "kitchen-sink-faucets", "widespread-bathroom-faucets",
    "4-centerset-bathroom-faucets", "single-hole-bathroom-faucets", "wall-mount-bathroom-faucets",
    "diverters", "bathtubs", "toilet-tank-levers", "grab-bars", "plumbing-parts",
)


def write_file(path, data):
    temporary = path.with_suffix(path.suffix + ".partial")
    temporary.write_bytes(data)
    temporary.replace(path)


def fetch_page(client, directory, route, file, page):
    url = f"{SITE}{route}?limit={PAGE_SIZE}&page={page}"
    path = directory / file
    if path.exists():
        compressed = path.read_bytes()
        products = json.loads(gzip.decompress(compressed))["products"]
    else:
        for attempt in range(4):
            try:
                response = client.get(url, timeout=25)
                if response.status_code in (429, 500, 502, 503, 504):
                    retry = response.headers.get("Retry-After", "")
                    time.sleep(int(retry) if retry.isdecimal() else 30 * (attempt + 1))
                    continue
                response.raise_for_status()
            except (requests.ConnectionError, requests.Timeout):
                if attempt == 3:
                    raise
                time.sleep(2 ** attempt)
                continue
            products = response.json()["products"]
            compressed = gzip.compress(response.content, mtime=0)
            write_file(path, compressed)
            time.sleep(1.25)
            break
        else:
            raise RuntimeError(f"Kingston Brass storefront did not return {url}.")
    return products, {"url": url, "file": str(file), "products": len(products),
                      "sha256": hashlib.sha256(compressed).hexdigest()}


def capture_storefront(directory, collection_page_limit):
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "collections").mkdir(exist_ok=True)
    pages, collection_receipts = [], []
    known, supplemental = set(), {}
    with requests.Session() as client:
        client.headers["User-Agent"] = "Yardwork catalog research/1.0 (public product specifications)"
        for page in range(1, STOREFRONT_PAGE_LIMIT + 1):
            products, receipt = fetch_page(client, directory, "/products.json", Path(f"page-{page:03}.json.gz"), page)
            identifiers = {item["id"] for item in products}
            if len(identifiers) != len(products) or known & identifiers:
                raise ValueError("The public catalog repeated a product. Capture in a new directory after it settles.")
            known.update(identifiers)
            pages.append({"page": page, **receipt})
            if len(products) < PAGE_SIZE:
                break
        for collection in COLLECTIONS:
            for page in range(1, collection_page_limit + 1):
                file = Path("collections") / f"{collection}-{page:02}.json.gz"
                route = f"/collections/{collection}/products.json"
                products, receipt = fetch_page(client, directory, route, file, page)
                collection_receipts.append(receipt)
                for item in products:
                    if item["id"] not in known:
                        supplemental.setdefault(item["id"], item)
                if len(products) < PAGE_SIZE:
                    break

    extra = "supplemental-collection-products.json.gz"
    compressed = gzip.compress(json.dumps({"products": list(supplemental.values())}).encode(), mtime=0)
    write_file(directory / extra, compressed)
    pages.append({"file": extra, "products": len(supplemental), "sha256": hashlib.sha256(compressed).hexdigest()})
    receipt = {
        "source": f"{SITE}/products.json",
        "observedAt": datetime.now(timezone.utc).isoformat(),
        "counts": {"distinctProducts": len(known) + len(supplemental),
                   "additionalCollectionProducts": len(supplemental), "duplicateIds": 0},
        "storefrontPageLimit": STOREFRONT_PAGE_LIMIT,
        "collectionPageLimit": collection_page_limit,
        "pages": pages,
        "collections": collection_receipts,
    }
    write_file(directory / "capture.json", (json.dumps(receipt, indent=2) + "\n").encode())
    return receipt["counts"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Use a new directory to capture a fresh snapshot.")
    parser.add_argument("--collection-page-limit", type=int, choices=range(1, 101), default=24, metavar="1–100")
    args = parser.parse_args()
    print(json.dumps(capture_storefront(args.directory, args.collection_page_limit)))
