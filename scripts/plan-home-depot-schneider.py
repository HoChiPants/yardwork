#!/usr/bin/env python3
"""Match Home Depot Square D listings against Schneider Electric's U.S. sitemap."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
import datetime as dt
import json
from pathlib import Path
import re
import sqlite3
from urllib.request import urlopen
from xml.etree import ElementTree as ET

from home_depot_catalog_match import has_slug_term, sitemap_matches


BRANDS = ("square-d-", "schneider-electric-")
INDEX = "https://www.se.com/us/en/product/google-product-sitemapindex-US-en.xml"
SHARD = re.compile(r"https://www\.se\.com/us/en/product/google-product-sitemap-US-en(?:[1-9][0-9]?)?\.xml")
PRODUCT = re.compile(r"https://www\.se\.com/us/en/product/([A-Za-z0-9-]+)/[A-Za-z0-9-]+/")
SKU = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
PACK = re.compile(r"(?:^|-)(?:([0-9]+)-(?:pack|piece|count)|(?:pack|case|set)-of-([0-9]+))(?=-|$)")


def candidate_models(slug, previous):
    match = next((brand for brand in BRANDS if slug.casefold().startswith(brand)), None)
    if not match:
        return []
    body = slug[len(match):].casefold()
    known = previous.get("model", "").casefold()
    suggestions = []
    for dash in re.finditer("-", body):
        title, model = body[:dash.start()], body[dash.end():]
        if not SKU.fullmatch(model) or not re.search(r"[0-9]", model):
            continue
        repeated = title.endswith("-" + model)
        if known and model != known:
            continue
        if not (known or repeated or (len(model) >= 5 and "-" not in model and re.search(r"[a-z]", model))):
            continue
        if repeated:
            title = title[:-len(model) - 1]
        if (not title or has_slug_term(title, ("bundle", "compatible-with", "replacement-for", "multi-pack"))
                or any(int(before or after) != 1 for before, after in PACK.findall(title))):
            continue
        suggestions.append((model, 2 if known else 1 if repeated else 0))
    return suggestions


def stream(source):
    with urlopen(source, timeout=25) as response:
        if response.url != source:
            raise ValueError("Schneider sitemap redirected outside the published index URL")
        for _, node in ET.iterparse(response, events=("end",)):
            if node.tag.endswith("}loc") and node.text:
                yield node.text.strip()
            node.clear()


def plan(database, output):
    requests = defaultdict(list)
    counts = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for number, slug, raw in sitemap_matches(db, BRANDS):
            if not slug.casefold().startswith(BRANDS):
                continue
            counts["brandListings"] += 1
            previous = json.loads(raw) if raw else {}
            if previous.get("brand", "Square D").casefold() not in {"square d", "schneider electric"}:
                continue
            for model, confidence in candidate_models(slug, previous):
                requests[model].append((str(number), slug, previous, confidence))

    urls = defaultdict(set)
    shards = list(dict.fromkeys(stream(INDEX)))
    if not shards or any(not SHARD.fullmatch(shard) for shard in shards):
        raise ValueError("Unexpected U.S. Schneider product sitemap index")
    for shard in shards:
        before = len(urls)
        for url in stream(shard):
            match = PRODUCT.fullmatch(url)
            if match and (model := match[1].casefold()) in requests:
                urls[model].add(url)
        print(json.dumps({"shard": shard, "newManufacturerModels": len(urls) - before}), flush=True)

    by_number = defaultdict(list)
    for model, options in urls.items():
        if len(options) != 1:
            counts["ambiguousManufacturerModel"] += 1
            continue
        listings = requests[model]
        if len(listings) != 1:
            counts["sharedModelMatches"] += len(listings)
            continue
        number, slug, previous, confidence = listings[0]
        if previous.get("specifications"):
            counts["alreadyHasSpecifications"] += 1
            continue
        by_number[number].append((confidence, {"internetNumber": number, "slug": slug, "model": model,
            "sourceUrl": next(iter(options)), "previous": previous}))

    candidates = []
    for matches in by_number.values():
        matches.sort(key=lambda match: match[0], reverse=True)
        if len(matches) > 1 and matches[0][0] == matches[1][0]:
            counts["ambiguousRetailerModel"] += 1
            continue
        candidates.append(matches[0][1])
    candidates.sort(key=lambda item: item["internetNumber"])
    with output.open("w", encoding="utf-8") as target:
        for row in candidates:
            target.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(json.dumps({"index": INDEX, "checkedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "manufacturerModels": len(urls), **counts, "queued": len(candidates)}), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    plan(args.database, args.output)
