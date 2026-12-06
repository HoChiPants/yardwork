#!/usr/bin/env python3
"""Recover dated store pickup counts from archived Home Depot category pages."""

import argparse
import concurrent.futures
from collections import Counter
from contextlib import ExitStack, closing
from datetime import datetime, timezone
from functools import partial
from importlib import import_module
import json
import math
from pathlib import Path
import re
import sqlite3
from urllib.parse import parse_qs, urlsplit


archive = import_module("match-home-depot-common-crawl")
CATEGORY = re.compile(r"/b/.+/N-[A-Za-z0-9]+/?$")
STORE = re.compile(r"\d{1,4}")
PROVIDER = "Home Depot category page via Common Crawl"
TERMINAL_ERROR = re.compile(r"http-(?:401|403|429)")
TRANSIENT_ERROR = re.compile(r"archive-connection|http-(?:401|403|429|5\d{2})")


def records(path):
    if path.exists():
        with path.open(encoding="utf-8") as source:
            for line in source:
                if line.strip():
                    yield json.loads(line)


def write(target, row):
    target.write(json.dumps(row, ensure_ascii=False) + "\n")


def arguments(key, field):
    if key.startswith(field + "(") and key.endswith(")"):
        try:
            return archive.as_object(json.loads(key[len(field) + 1:-1]))
        except ValueError:
            pass
    return {}


def grid_products(state):
    grids = []
    for node in state.values():
        if archive.as_object(archive.as_object(node).get("metadata")).get("contentType") != "plppage":
            continue
        grids.extend(archive.as_list(value) for key, value in node.items() if arguments(key, "products"))
    if len(grids) != 1:
        return []
    return [archive.as_object(state.get(ref["__ref"])) for ref in grids[0]
            if isinstance(archive.as_object(ref).get("__ref"), str)]


def store_pickup(product, directory):
    for key, value in product.items():
        raw_store = arguments(key, "fulfillment").get("storeId")
        if not isinstance(raw_store, str) or not STORE.fullmatch(raw_store):
            continue
        selected = directory.get(raw_store.zfill(4))
        if not selected:
            continue
        for option in archive.as_list(archive.as_object(value).get("fulfillmentOptions")):
            if archive.as_object(option).get("type") != "pickup":
                continue
            for service in archive.as_list(option.get("services")):
                if archive.as_object(service).get("type") != "bopis":
                    continue
                for location in archive.as_list(service.get("locations")):
                    location = archive.as_object(location)
                    location_id, distance = location.get("locationId"), location.get("distance")
                    if location.get("type") != "store" or not isinstance(location_id, str) or not STORE.fullmatch(location_id):
                        continue
                    store = location_id.zfill(4)
                    entry = directory.get(store)
                    if not entry or location.get("state") != entry["state"]:
                        continue
                    anchor = location.get("isAnchor")
                    if anchor is True and location_id == raw_store:
                        search_zip = None
                    elif (anchor is False and store != raw_store.zfill(4) and type(distance) in (int, float)
                          and math.isfinite(distance) and distance > 0):
                        search_zip = selected["zip"]
                    else:
                        continue
                    name = archive.clean(location.get("storeName"), 160)
                    if not name:
                        continue
                    inventory = archive.as_object(location.get("inventory"))
                    quantity = inventory.get("quantity")
                    if type(quantity) is not int or quantity < 0:
                        continue
                    if quantity > 0:
                        if (inventory.get("isInStock") is not True or inventory.get("isOutOfStock") is True
                                or inventory.get("isUnavailable") is True or option.get("fulfillable") is not True):
                            continue
                        status = "in-stock"
                    elif inventory.get("isInStock") is True:
                        continue
                    else:
                        status = "out-of-stock" if inventory.get("isOutOfStock") is True else "unknown"
                    yield store, entry["zip"], name, quantity, status, search_zip


def parse_category(page, url, observed_at, directory):
    marker = archive.APOLLO.search(page)
    if not marker:
        return [], [], "missing-apollo-state"
    try:
        state, _ = json.JSONDecoder().raw_decode(page, marker.end())
    except ValueError:
        return [], [], "invalid-apollo-state"
    source = archive.public_url(url)
    observations = {}
    identities = {}
    ambiguous = set()
    for product in grid_products(archive.as_object(state)):
        identifiers = archive.as_object(product.get("identifiers"))
        canonical = archive.public_url(identifiers.get("canonicalUrl"))
        number = archive.listing_id(canonical)
        if (not number or product.get("__typename") != "BaseProduct"
                or product.get("itemId") != number or identifiers.get("itemId") != number):
            continue
        name = archive.clean(identifiers.get("productLabel"), 500)
        if name:
            identity = {
                "internetNumber": number, "name": name, "url": canonical, "specifications": [],
                "sources": [{"provider": PROVIDER, "url": source, "observedAt": observed_at}],
            }
            model = archive.clean(identifiers.get("modelNumber"), 120)
            brand = archive.clean(identifiers.get("brandName"), 160)
            sku = archive.clean(identifiers.get("storeSkuNumber"), 32)
            if model and model.lower() not in {"n/a", "none", "null"}:
                identity["model"] = model
            if brand:
                identity["brand"] = brand
            if re.fullmatch(r"[0-9]{1,16}", sku) and sku.strip("0"):
                identity["storeSku"] = sku
            identities[number] = identity
        for store, zip_code, name, quantity, status, search_zip in store_pickup(product, directory):
            key = (number, store, zip_code)
            row = {
                "internetNumber": number, "store": store, "zip": zip_code, "channel": "pickup",
                "availability": status, "quantity": quantity,
                "source": {"provider": PROVIDER, "url": source, "observedAt": observed_at, "storeName": name},
            }
            if search_zip:
                row["source"]["searchZip"] = search_zip
            previous = observations.get(key)
            if previous and (previous["quantity"], previous["availability"]) != (quantity, status):
                ambiguous.add(key)
            observations[key] = row
    rows = [row for key, row in observations.items() if key not in ambiguous]
    return rows, list(identities.values()), "captured" if rows else "no-store-pickup"


def parse_stock(page, url, observed_at, directory):
    rows, _, outcome = parse_category(page, url, observed_at, directory)
    return rows, outcome


def index_pages(paths):
    candidates = {}
    for path in paths:
        for row in records(path):
            url = row.get("url", "")
            parts = urlsplit(url)
            if (not CATEGORY.fullmatch(parts.path) or not archive.public_url(url).startswith(archive.RETAILER)
                    or row.get("status") != "200" or row.get("mime-detected") != "text/html"
                    or not archive.ARCHIVE_PATH.fullmatch(row.get("filename", ""))):
                continue
            stamp = datetime.strptime(row["timestamp"], "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc)
            row["captureAt"] = stamp.isoformat().replace("+00:00", "Z")
            candidates[url, row["captureAt"]] = row
    return candidates


def priority(job):
    query = parse_qs(urlsplit(job["url"]).query)
    return (not bool(query.get("storeSelection")), "/pick-up-today/" not in job["url"].lower(),
            job["url"], job["captureAt"])


def recover(job, directory, origin):
    page, outcome = archive.fetch_archived_page(job, origin)
    if page is None:
        return [], [], outcome
    return parse_category(page, job["url"], job["captureAt"], directory)


def stock_key(row):
    return row["internetNumber"], row["store"], row["zip"], row["channel"], row["source"]["observedAt"]


def capture(args):
    receipt_path = args.output.with_suffix(".receipts.jsonl")
    done = {(row["url"], row["observedAt"]) for row in records(receipt_path)
            if not TRANSIENT_ERROR.fullmatch(row["result"])}
    seen = {stock_key(row): (row["quantity"], row["availability"]) for row in records(args.output)}
    seen_identities = ({(row["internetNumber"], row["sources"][0]["observedAt"]) for row in records(args.identity_output)}
                       if args.identity_output else set())
    pages = index_pages(args.indexes)
    jobs = sorted((job for key, job in pages.items() if key not in done), key=priority)[:args.limit]
    with closing(sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        directory = {store: json.loads(location) for store, location in db.execute("SELECT store, location FROM store_location")}
    origin = archive.ARCHIVE_ORIGINS[args.archive_origin]
    fetch = partial(recover, directory=directory, origin=origin)
    counts = Counter()
    print(json.dumps({"eligiblePages": len(pages), "queued": len(jobs)}), flush=True)
    with ExitStack() as outputs:
        target = outputs.enter_context(args.output.open("a", encoding="utf-8", buffering=1))
        receipt = outputs.enter_context(receipt_path.open("a", encoding="utf-8", buffering=1))
        identities_out = (outputs.enter_context(args.identity_output.open("a", encoding="utf-8", buffering=1))
                          if args.identity_output else None)
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            for start in range(0, len(jobs), args.workers):
                window = jobs[start:start+args.workers]
                denied = 0
                for job, (rows, identities, outcome) in zip(window, pool.map(fetch, window)):
                    saved = conflicted = 0
                    for row in rows:
                        key = stock_key(row)
                        value = row["quantity"], row["availability"]
                        if key in seen:
                            conflicted += seen[key] != value
                            continue
                        write(target, row)
                        seen[key] = value
                        saved += 1
                    if identities_out:
                        for identity in identities:
                            key = identity["internetNumber"], identity["sources"][0]["observedAt"]
                            if key not in seen_identities:
                                write(identities_out, identity)
                                seen_identities.add(key)
                    write(receipt, {"url": job["url"], "observedAt": job["captureAt"], "result": outcome,
                                    "archiveUrl": origin + job["filename"], "offset": job["offset"], "length": job["length"],
                                    "saved": saved, "conflicts": conflicted})
                    counts[outcome] += 1
                    denied += bool(TERMINAL_ERROR.fullmatch(outcome))
                if denied == len(window):
                    break
                if counts.total() % 40 == 0:
                    print(json.dumps({"byOutcome": counts, "stockRows": len(seen), "identities": len(seen_identities)}), flush=True)
    print(json.dumps({"byOutcome": counts, "stockRows": len(seen), "identities": len(seen_identities),
                      "remaining": len(jobs)-counts.total()}), flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("indexes", nargs="+", type=Path)
    cli.add_argument("--identity-output", type=Path, help="Save verified retailer product identities alongside stock")
    cli.add_argument("--limit", type=int, default=300)
    cli.add_argument("--workers", type=int, choices=range(1, 5), default=2)
    cli.add_argument("--archive-origin", choices=archive.ARCHIVE_ORIGINS, default="hugging-face")
    args = cli.parse_args()
    if args.limit < 1:
        cli.error("Use a positive capture limit")
    paths = [args.output.resolve(), args.output.with_suffix(".receipts.jsonl").resolve()]
    if args.identity_output:
        paths.append(args.identity_output.resolve())
    outputs = set(paths)
    inputs = {args.database.resolve(), *(path.resolve() for path in args.indexes)}
    if len(outputs) != len(paths) or outputs & inputs:
        cli.error("Use separate paths for the output files, catalog and indexes")
    capture(args)
