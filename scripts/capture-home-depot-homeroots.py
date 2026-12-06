#!/usr/bin/env python3
"""Collect dimensional text from HomeRoots' public, anonymous product page data."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from home_depot_catalog_match import sitemap_matches, slug_words


API = "https://api.homeroots.co/api/v2/buyer/inventory/full-info/"
FOOTPRINT = re.compile(
    r'(?<![\d.])(\d+(?:\.\d+)?)\s*(?:-?inch(?:es)?|")\s*h\s*[x×]\s*'
    r'(\d+(?:\.\d+)?)\s*(?:-?inch(?:es)?|")\s*w\s*[x×]\s*'
    r'(\d+(?:\.\d+)?)\s*(?:-?inch(?:es)?|")\s*d\b',
    re.I,
)
MODEL = re.compile(r"-(2000)?(\d{6})$")
PRODUCT_PAGE = "https://www.homeroots.co/inventory/"
DIRECTORY_PROVIDER = "HomeRoots exact model directory"


def requested_models(database):
    by_category = {"furniture": set(), "rugs": set(), "wall": set(), "other": set()}
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        for _, title, prior in sitemap_matches(db, ("homeroots-",)):
            title = slug_words(title)
            model = MODEL.search(title)
            if not title.startswith("homeroots-") or not model:
                continue
            if prior:
                existing = json.loads(prior)
                if existing.get("specifications") and not any(
                    source["provider"] == DIRECTORY_PROVIDER for source in existing.get("sources", [])
                ):
                    continue
            if any(x in title for x in ("area-rug", "runner-rug", "round-rug")):
                category = "rugs"
            elif any(x in title for x in ("-table-", "nightstand", "console", "chair", "cabinet", "dresser", "shelf", "ottoman", "bench")):
                category = "furniture"
            elif any(x in title for x in ("wall-art", "mirror", "graphic-print", "picture-frame")):
                category = "wall"
            else:
                category = "other"
            by_category[category].add(model[2])
    # Interleave categories so early runs provide both rugs and room furniture.
    groups = [iter(sorted(keys, key=int, reverse=True)) for keys in by_category.values()]
    while groups:
        next_groups = []
        for group in groups:
            if (value := next(group, None)) is not None:
                yield value
                next_groups.append(group)
        groups = next_groups


def capture(database, output, report, limit):
    completed = {}
    if output.exists():
        with output.open(encoding="utf-8") as previous:
            for line in previous:
                entry = json.loads(line)
                completed[entry["model"]] = entry["status"]
    eligible = (key for key in requested_models(database) if completed.get(key) not in {"observed", "not found"})
    unique = list(dict.fromkeys(eligible))[:limit]
    stop = threading.Event()
    spacing = threading.Lock()
    next_send = 0.0

    def fetch(key):
        nonlocal next_send
        with spacing:
            time.sleep(max(0, next_send - time.monotonic()))
            next_send = time.monotonic() + 0.19
            if stop.is_set():
                return None
        observed = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        request = Request(API + key, headers={"User-Agent": "Yardwork catalog research/1.0 (public product specifications)"})
        try:
            with urlopen(request, timeout=12) as response:
                product = json.load(response)
        except HTTPError as error:
            if error.code in {401, 403, 429}:
                stop.set()
            return {"model": key, "observedAt": observed,
                    "status": "not found" if error.code == 404 else f"HTTP {error.code}"}
        except (URLError, TimeoutError, ValueError):
            return {"model": key, "observedAt": observed, "status": "unavailable"}
        if (not isinstance(product, dict) or str(product.get("ocid")) != key or not product.get("title") or
                not re.fullmatch(r"[a-z0-9-]{1,300}", product.get("slug") or "")):
            return {"model": key, "observedAt": observed, "status": "unverified identity"}
        raw = product.get("description") or ""
        found = {match.groups() for match in FOOTPRINT.finditer(raw)}
        return {"model": key, "observedAt": observed, "status": "observed",
                "title": product["title"], "url": f"{PRODUCT_PAGE}{key}/{product['slug']}",
                "dimensions": list(next(iter(found))) if len(found) == 1 else None}

    statuses = Counter()
    with output.open("a", encoding="utf-8") as out, ThreadPoolExecutor(max_workers=4) as pool:
        for row in pool.map(fetch, unique):
            if row is None:
                continue
            statuses[row["status"]] += 1
            statuses["dimension triples"] += bool(row.get("dimensions"))
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
            out.flush()
    result = {"planned": len(unique), "deferred": len(unique) - sum(n for k, n in statuses.items() if k != "dimension triples"),
              "counts": statuses, "pausedByProvider": stop.is_set()}
    report.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result))


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("database", type=Path)
    args.add_argument("output", type=Path)
    args.add_argument("report", type=Path)
    args.add_argument("--limit", type=int, default=1500)
    options = args.parse_args()
    if options.limit <= 0:
        args.error("--limit must be positive")
    capture(options.database, options.output, options.report, options.limit)
