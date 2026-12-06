#!/usr/bin/env python3
"""Save the published Wyndham variant specification tables used by the Home Depot catalog match."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from home_depot_catalog_match import sitemap_matches, slug_words

BASE = "https://www.wyndhamcollection.com/products/"
HANDLE = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
SPEC_TABLE = re.compile(r'<script[^>]+id="variant-metafields"[^>]*>(.*?)</script>', re.S)
RESOURCE_RECORD = re.compile(r'"(\d+)":\s*\{\s*guides_titles:\s*(.*?)\s*,\s*guides_links:\s*(.*?)\s*,'
                             r'\s*spec_titles:\s*(.*?)\s*,\s*spec_links:\s*(.*?)\s*,\s*acc_titles:', re.S)
RETAILER_RECORD = re.compile(r'"(\d+)":\s*\{\s*links:\s*(\[[^\r\n]*?\]),\s*prices:')
RETAILER_LINK = re.compile(r"https://(?:www\.)?homedepot\.com/p/(?:[^/?#]+/)?(\d{8,9})(?:[/?#]|$)")


def listed_handles(database, catalog):
    models = defaultdict(set)
    for path in sorted(catalog.glob("page-*.json.gz")):
        document = json.loads(gzip.decompress(path.read_bytes()))
        for product in document["entries"]:
            handle = product["handle"]
            if product["vendor"] != "Wyndham Collection" or not HANDLE.fullmatch(handle):
                continue
            for variant in product["variants"]:
                sku = (variant.get("sku") or "").strip()
                if re.fullmatch(r"[A-Z0-9]{8,30}", sku):
                    models[sku.lower()].add(handle)
    if not models:
        raise ValueError("No Wyndham variants found in the manufacturer collection capture")
    handles = Counter()
    with closing(sqlite3.connect(f"{database.resolve().as_uri()}?mode=rw", uri=True)) as db:
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        for _, slug, prior in sitemap_matches(db, ["wyndham-collection-"]):
            if not slug_words(slug).startswith("wyndham-collection-") or (prior and json.loads(prior).get("specifications")):
                continue
            for handle in models.get(slug_words(slug).rsplit("-", 1)[-1], ()):
                handles[handle] += 1
    return handles


def parse_variant_specifications(body):
    spec_table = SPEC_TABLE.search(body)
    specs = json.loads(spec_table[1]) if spec_table else {}
    resources = {id: {"guideTitles": json.loads(guides), "guideLinks": json.loads(guide_urls),
                      "specTitles": json.loads(labels), "specLinks": json.loads(spec_urls)}
                 for id, guides, guide_urls, labels, spec_urls in RESOURCE_RECORD.findall(body)}
    links = {id: sorted({match[1] for url in json.loads(urls) if isinstance(url, str)
                         and (match := RETAILER_LINK.fullmatch(url.split("?")[0]))})
             for id, urls in RETAILER_RECORD.findall(body)}
    return specs, resources, {id: ids for id, ids in links.items() if ids}


def capture_page(handle):
    source = BASE + handle
    request = Request(source, headers={"Accept": "text/html", "User-Agent": "Yardwork catalog reader/1.0"})
    with urlopen(request, timeout=18) as response:
        if response.geturl() != source or response.headers.get_content_type() != "text/html":
            raise ValueError("Product page identity changed")
        raw = response.read(8_000_001)
    if len(raw) > 8_000_000:
        raise ValueError("Product page exceeds the capture size limit")
    specs, resources, links = parse_variant_specifications(raw.decode("utf-8"))
    return {"source": source, "observedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "sha256": hashlib.sha256(raw).hexdigest(), "variants": specs, "resources": resources, "retailerNumbers": links}


def capture(database, catalog, destination):
    handles = listed_handles(database, catalog)
    destination.mkdir(parents=True, exist_ok=True)
    counts = Counter()
    print(json.dumps({"handles": len(handles), "potentialMatches": sum(handles.values())}), flush=True)
    for handle, candidates in handles.most_common():
        path = destination / (handle + ".json.gz")
        if path.exists():
            counts["cached"] += 1
            continue
        if counts["downloaded"] or counts["skipped"]:
            sleep(1.0)
        try:
            record = capture_page(handle)
        except HTTPError as error:
            if error.code in {403, 429, 503}:
                raise SystemExit(f"Publisher returned HTTP {error.code}. Saved pages can be resumed.") from error
            counts["skipped"] += 1
            print(f"{handle}: HTTP {error.code}", flush=True)
            continue
        except (URLError, ValueError, TimeoutError) as error:
            counts["skipped"] += 1
            print(f"{handle}: {error}", flush=True)
            continue
        pending = path.with_suffix(".pending")
        pending.write_bytes(gzip.compress((json.dumps(record, ensure_ascii=False) + "\n").encode(), mtime=0))
        pending.replace(path)
        counts["downloaded"] += 1
        if counts["downloaded"] % 10 == 0:
            print(json.dumps({"progress": counts, "handles": len(handles), "lastCandidates": candidates}), flush=True)
    print(json.dumps(counts))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("collection", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    capture(args.database, args.collection, args.destination)
