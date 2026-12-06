#!/usr/bin/env python3
"""Capture published Safavieh rug size selections from its public U.S. product pages."""

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


ORIGIN = "https://shop.safavieh.com"
SITEMAP = re.compile(r"sitemap-(\d+)\.xml\.gz")
DESIGN = re.compile(r"-([a-z]{1,7}\d{2,10}[a-z]{0,2})/?$")
MODEL = re.compile(r"-([a-z]{1,7}\d{2,10}[a-z]{0,3})(?:-[a-z0-9]+){1,3}$")
FLIGHT = re.compile(r"<script[^>]*>self\.__next_f\.push\((\[1,.*?)\)</script>", re.S)
STOREFRONT_GROUP = re.compile(r'<script[^>]+type="application/ld\+json"[^>]*>(.*?)</script>', re.S)
COLORS_KEY = re.compile(r'"available_colors":(?=\[\{)')
EXCLUDED = ("rug-pad", "rug-pads", "mat-set", "rug-set", "set-of", "sample")


def directory(folder):
    urls = defaultdict(set)
    pages = []
    for path in sorted(folder.glob("sitemap-*.xml.gz")):
        match = SITEMAP.fullmatch(path.name)
        if not match:
            continue
        raw = path.read_bytes()
        xml = ElementTree.fromstring(gzip.decompress(raw))
        page = [loc.text for loc in xml.iter() if loc.tag.endswith("}loc")]
        pages.append({"file": path.name, "url": f"{ORIGIN}/sitemap-products/{match[1]}.xml",
                      "sha256": hashlib.sha256(raw).hexdigest(), "entries": len(page)})
        for url in page:
            parsed = urlsplit(url)
            if (parsed.scheme != "https" or parsed.hostname != "shop.safavieh.com"
                    or parsed.query or not parsed.path.startswith("/rugs/area-rugs/")):
                continue
            if design := DESIGN.search(parsed.path):
                urls[design[1]].add(url)
    return urls, pages


def wanted(database, urls):
    counts = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        for _, title, record in sitemap_matches(db, ("safavieh-",)):
            title = slug_words(title)
            if not title.startswith("safavieh-") or not has_slug_term(title, ["rug"]) or has_slug_term(title, EXCLUDED):
                continue
            if record and json.loads(record).get("specifications"):
                continue
            candidate = MODEL.search(title)
            if not candidate:
                continue
            key = candidate[1]
            choices = {key, key.rstrip("abcdefghijklmnopqrstuvwxyz")}
            for design in choices:
                counts.update(urls.get(design, ()))
    return counts


def structured_variants(html):
    groups = {}
    for script in STOREFRONT_GROUP.findall(html):
        if '"ProductGroup"' not in script:
            continue
        data = json.loads(script)
        for row in data if isinstance(data, list) else [data]:
            if row.get("@type") == "ProductGroup" and row.get("brand", {}).get("name", "").casefold() == "safavieh":
                key = str(row.get("productGroupID") or "").upper()
                if key:
                    extra = {p["name"]: p["value"] for p in row.get("additionalProperty", [])
                             if p.get("name") in {"Collection", "Construction", "Pile Height"} and p.get("value")}
                    if row.get("material"):
                        extra["Material"] = row["material"]
                    groups[key] = extra
    if len(groups) != 1:
        return None
    group, extra = groups.popitem()
    variants = defaultdict(set)
    for flight in FLIGHT.findall(html):
        if "available_colors" not in flight:
            continue
        block = json.loads(flight)[1]
        for match in COLORS_KEY.finditer(block):
            colors, _ = json.JSONDecoder().raw_decode(block, match.end())
            for color in colors:
                name = color.get("color_name")
                code = color.get("color_id")
                if not name or not code:
                    continue
                for size in color.get("sizes", []):
                    model = size.get("item_id")
                    dimensions = size.get("dimensions")
                    shape = size.get("shape")
                    if model and dimensions and shape and model.upper().startswith(group):
                        variants[model.upper()].add((name, code, dimensions, shape))
    verified = {}
    for model, rows in variants.items():
        if len(rows) == 1:
            color, color_code, dimensions, shape = next(iter(rows))
            verified[model] = {"color": color, "colorCode": color_code, "size": dimensions, "shape": shape}
    if verified:
        return group, extra, verified


def capture(database, folder, receipts, report, limit):
    urls, pages = directory(folder)
    priorities = wanted(database, urls)
    visited = set()
    if receipts.exists():
        for line in receipts.read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            if row["status"] in {"observed", "not found", "no variant table"}:
                visited.add(row["url"])
    remaining = [url for url, _ in sorted(priorities.items(), key=lambda item: (-item[1], item[0])) if url not in visited][:limit]
    stop = threading.Event()
    spacing = threading.Lock()
    next_send = 0.0

    def fetch(url):
        nonlocal next_send
        with spacing:
            time.sleep(max(0, next_send - time.monotonic()))
            if stop.is_set():
                return None
            next_send = time.monotonic() + 1.05
        now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        row = {"url": url, "observedAt": now}
        request = Request(url, headers={
            "User-Agent": "Yardwork catalog research/1.0 (public product specifications)",
            "Accept-Encoding": "gzip",
        })
        try:
            with urlopen(request, timeout=14) as response:
                if urlsplit(response.geturl()).hostname != "shop.safavieh.com":
                    return {**row, "status": "unexpected location"}
                data = response.read()
                if response.headers.get("Content-Encoding") == "gzip":
                    data = gzip.decompress(data)
        except HTTPError as error:
            if error.code in {401, 403, 429}:
                stop.set()
            return {**row, "status": "not found" if error.code in {404, 410} else f"HTTP {error.code}"}
        except (URLError, TimeoutError, OSError):
            return {**row, "status": "unavailable"}
        try:
            found = structured_variants(data.decode("utf-8"))
        except (ValueError, TypeError, KeyError):
            return {**row, "status": "could not parse"}
        if not found:
            return {**row, "status": "no variant table"}
        group, fields, variants = found
        return {**row, "status": "observed", "design": group, "collectionFields": fields,
                "variants": variants, "responseSha256": hashlib.sha256(data).hexdigest()}

    counters = Counter()
    with receipts.open("a", encoding="utf-8") as out, ThreadPoolExecutor(max_workers=2) as pool:
        for row in pool.map(fetch, remaining):
            if row is None:
                continue
            counters[row["status"]] += 1
            counters["variants"] += len(row.get("variants", {}))
            out.write(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n")
            out.flush()
    result = {"directoryPages": pages, "candidatePages": len(priorities),
              "requestedPages": len(remaining), "counts": counters, "pausedByProvider": stop.is_set()}
    report.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in result.items() if key != "directoryPages"}))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("directory", type=Path)
    cli.add_argument("receipts", type=Path)
    cli.add_argument("report", type=Path)
    cli.add_argument("--limit", type=int, default=330)
    args = cli.parse_args()
    if args.limit < 1:
        cli.error("--limit must be positive")
    capture(args.database, args.directory, args.receipts, args.report, args.limit)
