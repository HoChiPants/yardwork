#!/usr/bin/env python3
"""Add retailer store names to matching locations from archived state-directory pages."""

import argparse
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3
import unicodedata

from bs4 import BeautifulSoup


HOME_DEPOT = "https://www.homedepot.com"
ARCHIVE_NAME = re.compile(r"([A-Z]{2})-(\d{14})\.archive\.html")
STORE_LINK = re.compile(r"https://www\.homedepot\.com/l/[^/]+/([A-Z]{2})/[^/]+/(\d{5})/(\d{1,4})/?")
ADDRESS_WORDS = {
    "avenue": "ave", "boulevard": "blvd", "circle": "cir", "court": "ct", "drive": "dr",
    "highway": "hwy", "lane": "ln", "parkway": "pkwy", "place": "pl", "road": "rd",
    "route": "rte", "street": "st", "terrace": "ter", "trail": "trl",
    "north": "n", "south": "s", "east": "e", "west": "w",
}


def address_words(value):
    normalized = unicodedata.normalize("NFKD", value.casefold())
    plain = "".join(char for char in normalized if not unicodedata.combining(char))
    return tuple(ADDRESS_WORDS.get(word, word) for word in re.findall(r"\w+", plain))


def directory(path):
    name = ARCHIVE_NAME.fullmatch(path.name)
    if not name:
        raise ValueError(f"Expected a state and original UTC capture date in {path.name}")
    state, stamp = name.groups()
    url = f"{HOME_DEPOT}/l/{state}"
    observed = datetime.strptime(stamp, "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc)
    soup = BeautifulSoup(path.read_bytes(), "html.parser")
    canonical = soup.select_one('link[rel="canonical"]')
    if not canonical or canonical.get("href") != url:
        raise ValueError(f"{path.name} does not have the exact state-directory canonical URL")
    evidence = {"provider": "Home Depot state directory via Common Crawl", "url": url,
                "observedAt": observed.isoformat().replace("+00:00", "Z")}
    found = set()
    for anchor in soup.select("article section a[href]"):
        link = STORE_LINK.fullmatch(anchor["href"])
        if not link:
            continue
        link_state, zip_code, store = link.groups()
        store = store.zfill(4)
        location = anchor.parent.find("ul", recursive=False)
        if link_state != state or not location:
            continue
        items = location.find_all("li", recursive=False)
        if len(items) < 2:
            continue
        region = re.fullmatch(r"(.+),\s*([A-Z]{2}) (\d{5})", items[1].get_text(" ", strip=True))
        if not region or region.groups()[1:] != (state, zip_code):
            continue
        address, label = items[0].get_text(" ", strip=True), anchor.get_text(" ", strip=True)
        if not address or not label:
            continue
        if store in found:
            raise ValueError(f"Duplicate store {store} in {path.name}")
        found.add(store)
        yield store, zip_code, address, region[1], state, label, evidence
    if not found:
        raise ValueError(f"No store cards in {path.name}")


def normalize(database, snapshots, output):
    counts = Counter()
    merged = {}
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db:
        db.execute("PRAGMA query_only = ON")
        db.execute("BEGIN")
        for snapshot in sorted(snapshots, reverse=True):
            for store, zip_code, address, city, state, label, evidence in directory(snapshot):
                counts["storeCards"] += 1
                if store in merged:
                    continue
                entry = db.execute("SELECT location FROM store_location WHERE store = ?", (store,)).fetchone()
                if not entry:
                    counts["notInDirectory"] += 1
                    continue
                previous = json.loads(entry[0])
                if (previous["zip"] != zip_code or previous["state"] != state
                        or address_words(previous["address"]) != address_words(address)
                        or address_words(previous["city"]) != address_words(city)):
                    counts["addressMismatch"] += 1
                    continue
                if previous.get("label"):
                    counts["alreadyNamed"] += 1
                    continue
                merged[store] = {**previous, "label": label, "labelSource": evidence}
    with output.open("w", encoding="utf-8") as target:
        for store in sorted(merged):
            target.write(json.dumps(merged[store], ensure_ascii=False) + "\n")
    print(json.dumps({"snapshots": len(snapshots), **counts, "named": len(merged)}))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("snapshots", type=Path, nargs="+")
    args = cli.parse_args()
    if args.output.resolve() in {args.database.resolve(), *(path.resolve() for path in args.snapshots)}:
        cli.error("Provide a separate output file")
    normalize(args.database, args.snapshots, args.output)
