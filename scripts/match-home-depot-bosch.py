#!/usr/bin/env python3
"""Match Bosch U.S. technical tables to exact Home Depot listings."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

from bs4 import BeautifulSoup

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


PRODUCT_URL = re.compile(r"https://www\.boschtools\.com/us/en/products/([a-z0-9-]+)-[0-9]{10}")
AMBIGUOUS_PACKAGE = re.compile(r"(?:^|-)(?:bundle|compatible-with|multi-pack|multipack|pack-of-\d+|\d+-?(?:pack|pk))(?:-|$)")
MAX_HTML = 4_000_000


def write(target, row):
    target.write(json.dumps(row, ensure_ascii=False) + "\n")


def plan_jobs(database, sitemap, output):
    models = defaultdict(set)
    for element in ET.parse(sitemap).findall(".//{*}loc"):
        url = (element.text or "").strip()
        match = PRODUCT_URL.fullmatch(url)
        if match and re.search(r"[a-z]", match[1]) and re.search(r"\d", match[1]):
            models[match[1]].add(url)
    if not models:
        raise ValueError("No exact model URLs in the Bosch U.S. sitemap")

    matches = defaultdict(list)
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for number, slug, product in sitemap_matches(db, ["bosch-"]):
            title = slug_words(slug)
            if not title.startswith("bosch-"):
                continue
            terminal = [title[boundary.end():] for boundary in re.finditer("-", title)
                        if title[boundary.end():] in models]
            if len(terminal) != 1 or len(models[terminal[0]]) != 1:
                continue
            model = terminal[0]
            retail_title = title[len("bosch-"):-len(model) - 1]
            prior = json.loads(product) if product else {}
            matches[model].append((number, slug, retail_title, prior))

    queued = 0
    with output.open("w", encoding="utf-8") as target:
        for model, listings in sorted(matches.items()):
            if len(listings) != 1:
                continue
            number, slug, title, prior = listings[0]
            if (not title or AMBIGUOUS_PACKAGE.search(title) or has_slug_term(title, ("replacement-for",))
                    or prior.get("specifications") or prior.get("brand", "Bosch").casefold() != "bosch"
                    or slug_words(prior.get("model", model)) != model):
                continue
            write(target, {"internetNumber": str(number), "slug": slug, "model": model,
                           "sourceUrl": next(iter(models[model])), "previous": prior})
            queued += 1
    print(json.dumps({"manufacturerModels": len(models), "matchedModels": len(matches), "queued": queued}))


def parse_page(job, body, observed_at):
    url = job["sourceUrl"]
    soup = BeautifulSoup(body, "html.parser")
    canonical = soup.select_one('link[rel="canonical"]')
    name = soup.select_one("h1.product-detail-stage__title")
    model = soup.select_one("h2.product-detail-stage__subtitle")
    if not canonical or canonical.get("href") != url or not model or not name:
        return None, "manufacturer-identity-mismatch"
    model_name = model.get_text(" ", strip=True)
    if slug_words(model_name) != job["model"]:
        return None, "manufacturer-identity-mismatch"

    details = {}
    for row in soup.select("section.o-technical_data .table__body-row"):
        cells = [cell.get_text(" ", strip=True) for cell in row.select(".table__body-cell")]
        if len(cells) == 2 and cells[0] and cells[1].casefold() not in {"", "-", "n/a", "null"}:
            details[tuple(cells)] = None
    if not details:
        return None, "no-technical-fields"

    previous = job["previous"]
    documents = {document["url"]: document for document in previous.get("documents", [])}
    for link in soup.select('a[href^="https://ocsmedia.boschtools.com/binary/"]'):
        label = link.get_text(" ", strip=True)
        if label and link["href"].lower().endswith(".pdf") and link.get("data-track_elementinfo") == model_name:
            documents[link["href"]] = {"name": label[:200], "url": link["href"]}
    number = job["internetNumber"]
    source = {"provider": "Bosch Tools product page", "url": url, "observedAt": observed_at}
    result = {"name": name.get_text(" ", strip=True)[:500], "brand": "Bosch",
              "url": f"https://www.homedepot.com/p/{job['slug']}/{number}", **previous,
              "internetNumber": number, "model": model_name,
              "specifications": [{"group": "Manufacturer specifications", "name": field[:200], "value": value[:4000]}
                                 for field, value in list(details)[:1000]],
              "sources": [source, *(prior for prior in previous.get("sources", []) if prior["url"] != url)][:20],
              "documents": list(documents.values())[:50]}
    return result, "captured"


def capture(plan, output, limit):
    receipt = output.with_suffix(".receipts.jsonl")
    completed = set()
    for archive in (output, receipt):
        if archive.exists():
            with archive.open(encoding="utf-8") as existing:
                for line in existing:
                    row = json.loads(line)
                    if row.get("result") not in {"network-error", "http-401", "http-403", "http-429", "http-503"}:
                        completed.add(row["internetNumber"])
    with plan.open(encoding="utf-8") as queue:
        jobs = [json.loads(line) for line in queue]
    counts = Counter()
    pending = [job for job in jobs if job["internetNumber"] not in completed][:limit]
    print(json.dumps({"queued": len(pending)}), flush=True)
    with output.open("a", encoding="utf-8", buffering=1) as target, receipt.open("a", encoding="utf-8", buffering=1) as ledger:
        for job in pending:
            url = job["sourceUrl"]
            match = PRODUCT_URL.fullmatch(url)
            if not match or match[1] != job["model"]:
                raise ValueError(f"Unexpected Bosch product URL: {url}")
            observed_at = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            product = None
            try:
                with urlopen(Request(url, headers={"Accept": "text/html"}), timeout=15) as response:
                    if response.url != url:
                        result = "manufacturer-url-mismatch"
                    else:
                        body = response.read(MAX_HTML + 1)
                        if len(body) > MAX_HTML:
                            result = "oversize-page"
                        else:
                            product, result = parse_page(job, body, observed_at)
            except HTTPError as error:
                result = f"http-{error.code}"
            except (OSError, URLError):
                result = "network-error"
            if product:
                write(target, product)
            write(ledger, {"internetNumber": job["internetNumber"], "url": url,
                           "observedAt": observed_at, "result": result})
            counts[result] += 1
            if counts.total() % 25 == 0:
                print(json.dumps(counts), flush=True)
            if result in {"http-401", "http-403", "http-429"}:
                break
            sleep(1)
    print(json.dumps({"attempted": counts.total(), "outcomes": counts}), flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="command", required=True)
    plan = commands.add_parser("plan")
    plan.add_argument("database", type=Path)
    plan.add_argument("sitemap", type=Path)
    plan.add_argument("output", type=Path)
    run = commands.add_parser("capture")
    run.add_argument("queue", type=Path)
    run.add_argument("output", type=Path)
    run.add_argument("--limit", type=int, default=500)
    args = cli.parse_args()
    if args.command == "plan":
        plan_jobs(args.database, args.sitemap, args.output)
    elif args.limit < 1:
        cli.error("Use a positive capture limit")
    else:
        capture(args.queue, args.output, args.limit)
