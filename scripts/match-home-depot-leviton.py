#!/usr/bin/env python3
"""Match exact Home Depot listing models to public Leviton specifications."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
import datetime as dt
import gzip
import json
import math
from pathlib import Path
import re
import sqlite3
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

from bs4 import BeautifulSoup

from home_depot_catalog_match import gtin, has_slug_term, sitemap_matches


PROVIDER = "Leviton product page"
PRODUCT_URL = re.compile(r"https://leviton\.com/products/([a-z0-9]+(?:-[a-z0-9]+)*)")
PACKAGE = re.compile(r"(?:^|-)(?:(\d+)-(?:piece|pack|count)|(?:case|pack|set)-of-(\d+))(?=-|$)")
PRIORITY = ("outlet", "receptacle", "switch", "wall-plate", "breaker", "dimmer", "load-center")
MAX_HTML = 4_000_000


def write_row(output, row):
    output.write(json.dumps(row, ensure_ascii=False) + "\n")


def model_urls(sitemap):
    urls = {}
    for element in ElementTree.parse(sitemap).findall(".//{*}loc"):
        url = (element.text or "").strip()
        match = PRODUCT_URL.fullmatch(url)
        if match and re.search(r"[0-9]", match[1]) and len(match[1].replace("-", "")) >= 4:
            urls[match[1]] = url
    if not urls:
        raise ValueError("No Leviton product URLs found in the supplied sitemap")
    return urls


def make_plan(database, sitemap, output):
    urls = model_urls(sitemap)
    candidates = defaultdict(list)
    counts = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for number, slug, prior in sitemap_matches(db, ["leviton-"]):
            lower = slug.casefold()
            if not lower.startswith("leviton-") or not re.fullmatch(r"[a-z0-9-]+", lower):
                continue
            counts["brandListings"] += 1
            previous = json.loads(prior) if prior else {}
            if previous.get("brand", "Leviton").casefold() != "leviton":
                counts["conflictingBrand"] += 1
                continue
            model = next((lower[dash.end():] for dash in re.finditer("-", lower)
                          if lower[dash.end():] in urls), None)
            if not model or (previous.get("model") and previous["model"].casefold() != model):
                counts["noMatchingModel"] += 1
                continue
            title = lower[len("leviton-"):-len(model) - 1]
            if title.endswith("-" + model):
                title = title[:-len(model) - 1]
            elif not previous.get("model"):
                # A bare suffix can be part of a different retailer model or retail-pack identifier.
                counts["unverifiedModelBoundary"] += 1
                continue
            if (not re.search(r"[a-z]", title) or has_slug_term(title, ("bundle", "multi-pack", "compatible-with"))
                    or any(int(a or b) != 1 for a, b in PACKAGE.findall(title))):
                counts["ambiguousPackageOrTitle"] += 1
                continue
            candidates[model].append({"internetNumber": str(number), "slug": slug, "model": model,
                                      "sourceUrl": urls[model], "previous": previous})

    selected = []
    for listings in candidates.values():
        if len(listings) != 1:
            counts["sharedModelListings"] += len(listings)
        elif listings[0]["previous"].get("specifications"):
            counts["alreadyHasSpecifications"] += 1
        else:
            selected.extend(listings)
    selected.sort(key=lambda entry: (not has_slug_term(entry["slug"].casefold(), PRIORITY), entry["internetNumber"]))
    with output.open("w", encoding="utf-8") as destination:
        for entry in selected:
            write_row(destination, entry)
    print(json.dumps({"manufacturerModels": len(urls), **counts, "queued": len(selected)}), flush=True)


def clean(value):
    return " ".join(value.split())


def parse_product(entry, final_url, html, observed_at):
    if final_url != entry["sourceUrl"] or not PRODUCT_URL.fullmatch(final_url):
        return None, "unexpected-url"
    page = BeautifulSoup(html, "html.parser")
    canonical = page.select_one('link[rel="canonical"]')
    if not canonical or canonical.get("href") != final_url:
        return None, "unexpected-canonical"
    heading = next((node for node in page.select("h2.cmp-title__text")
                    if clean(node.get_text(" ", strip=True)).casefold() == entry["model"]), None)
    if heading is None:
        return None, "model-mismatch"
    title = page.select_one("h1.cmp-title__text")
    if not title:
        return None, "missing-title"

    fields = {}
    upcs = set()
    for item in page.select("section.technical-spec-tab li.leviton-product-tech-specs-item"):
        parts = [clean(p.get_text(" ", strip=True)) for p in item.find_all("p", recursive=False)]
        if len(parts) < 2 or not parts[0] or len(parts[0]) > 90:
            continue
        group = f"Leviton · {parts[0]}"
        for part in parts[1:]:
            name, separator, value = part.partition(" : ")
            if not separator or not name or not value or len(name) > 200 or len(value) > 4000:
                continue
            if name.casefold() in {"upc", "gtin"} and (code := gtin(value)):
                upcs.add(code)
            fields[(group, name)] = value
    if len(fields) < 2:
        return None, "no-specifications"

    previous = entry["previous"]
    if len({code.lstrip("0") for code in upcs}) > 1 or (
        previous.get("upc") and upcs and previous["upc"].lstrip("0") not in {code.lstrip("0") for code in upcs}
    ):
        return None, "upc-mismatch"
    documents = {link["url"]: link for link in previous.get("documents", [])}
    for link in page.select("section.product-sections__item h2.leviton-product-spec-link-pdf__title a[href]"):
        url = urljoin(final_url, link["href"])
        parsed = urlsplit(url)
        name = clean(link.get_text(" ", strip=True))
        if (parsed.scheme == "https" and parsed.netloc == "leviton.com" and parsed.path.startswith("/content/dam/leviton/")
                and Path(parsed.path.lower()).suffix in {".pdf", ".jpg", ".jpeg", ".png", ".dwg", ".dxf"}
                and name and len(name) <= 200 and len(url) <= 2048):
            documents.setdefault(url, {"name": name, "url": url})

    number = entry["internetNumber"]
    source = {"provider": PROVIDER, "url": final_url, "observedAt": observed_at}
    sources = [source, *(item for item in previous.get("sources", []) if item["url"] != final_url)]
    record = {"internetNumber": number, "name": clean(title.get_text(" ", strip=True))[:500],
              "url": f"https://www.homedepot.com/p/{entry['slug']}/{number}", "brand": "Leviton", **previous,
              "model": clean(heading.get_text(" ", strip=True)), "sources": sources[:20],
              "specifications": [{"group": group, "name": name, "value": value}
                                 for (group, name), value in fields.items()],
              "documents": list(documents.values())[:50]}
    if upcs and not previous.get("upc"):
        record["upc"] = min(upcs, key=lambda code: (len(code), code))
    return record, "captured"


def fetch(entry):
    if not PRODUCT_URL.fullmatch(entry["sourceUrl"]):
        raise ValueError("The plan contains a URL outside the public Leviton product catalog")
    try:
        request = Request(entry["sourceUrl"], headers={"Accept-Encoding": "gzip", "Accept": "text/html"})
        with urlopen(request, timeout=16) as response:
            if response.headers.get_content_type() != "text/html":
                return None, "unexpected-content"
            if response.headers.get("Content-Encoding") == "gzip":
                with gzip.GzipFile(fileobj=response) as decoded:
                    body = decoded.read(MAX_HTML + 1)
            else:
                body = response.read(MAX_HTML + 1)
            if len(body) > MAX_HTML:
                return None, "oversize-page"
            observed_at = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
            return parse_product(entry, response.url, body, observed_at)
    except HTTPError as error:
        return None, f"http-{error.code}"
    except (OSError, EOFError, URLError):
        return None, "network-error"


def capture(plan, products, limit, interval):
    receipts = products.with_suffix(".receipts.jsonl")
    attempted = set()
    for path in (products, receipts):
        if path.exists():
            with path.open(encoding="utf-8") as rows:
                attempted.update(row["internetNumber"] for row in map(json.loads, rows))
    with plan.open(encoding="utf-8") as rows:
        queue = [row for row in map(json.loads, rows) if row["internetNumber"] not in attempted][:limit]
    print(json.dumps({"queued": len(queue), "attemptedPreviously": len(attempted)}), flush=True)
    counts = Counter()
    consecutive_errors = 0
    with products.open("a", encoding="utf-8", buffering=1) as output, receipts.open("a", encoding="utf-8", buffering=1) as evidence:
        for entry in queue:
            start = time.monotonic()
            product, result = fetch(entry)
            if product:
                write_row(output, product)
            counts[result] += 1
            write_row(evidence, {"internetNumber": entry["internetNumber"], "url": entry["sourceUrl"], "result": result})
            if counts.total() % 50 == 0:
                print(json.dumps(counts), flush=True)
            consecutive_errors = consecutive_errors + 1 if result.startswith("http-5") or result == "network-error" else 0
            if result in {"http-401", "http-403", "http-429"} or consecutive_errors >= 3:
                break
            time.sleep(max(0, interval - (time.monotonic() - start)))
    print(json.dumps({"completed": counts.total(), "deferred": len(queue) - counts.total(), "byOutcome": counts}), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    plan = commands.add_parser("plan")
    plan.add_argument("database", type=Path)
    plan.add_argument("sitemap", type=Path)
    plan.add_argument("output", type=Path)
    run = commands.add_parser("capture")
    run.add_argument("plan", type=Path)
    run.add_argument("products", type=Path)
    run.add_argument("--limit", type=int, default=250)
    run.add_argument("--interval", type=float, default=1)
    args = parser.parse_args()
    if args.command == "plan":
        make_plan(args.database, args.sitemap, args.output)
    elif args.limit < 1 or not math.isfinite(args.interval) or args.interval < 0.5:
        parser.error("Use a positive limit and at least 0.5 seconds between requests")
    else:
        capture(args.plan, args.products, args.limit, args.interval)


if __name__ == "__main__":
    main()
