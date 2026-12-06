#!/usr/bin/env python3
"""Match an Ekena dealer's published technical fields to exact Home Depot models."""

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
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

from bs4 import BeautifulSoup

from home_depot_catalog_match import gtin, sitemap_matches, slug_words


DEALER = "www.decorativeceilingtiles.net"
RETAILER_PREFIX = "ekena-millwork-"
MODEL = re.compile(r"(?=[a-z0-9]*[a-z])(?=[a-z0-9]*\d)[a-z0-9]{5,}(?:-[a-z0-9]{1,10}){0,4}", re.I)
PACK = re.compile(r"(?:^|-)(?:pack-of-(\d+)|(\d+)-?(?:pack|pieces|piece|pk|pc)s?)(?:-|$)")
TECHNICAL = re.compile(
    r"(?:(?:overall|product|actual|panel|moulding|tile) )?(?:"
    r"length|height|width(?: / face)?|depth|projection|thickness|diameter|weight|face width"
    r"|material|finish|color|style|type|collection|shape|size|coverage|edge(?: detail)?"
    r"|installation(?: method)?|surface(?: type)?|pattern(?: repeat)?|items per box|pieces per box)"
)
PROVIDER = "Decorative Ceiling Tiles product specifications"
MAX_HTML_BYTES = 5_000_000


def records(path):
    if path.exists():
        with path.open(encoding="utf-8") as source:
            for line in source:
                if line.strip():
                    yield json.loads(line)


def write(target, row):
    target.write(json.dumps(row, ensure_ascii=False) + "\n")


def dealer_path(url):
    parts = urlsplit(url)
    if parts.scheme == "https" and parts.netloc == DEALER and not parts.query and not parts.fragment:
        return parts.path.strip("/").rsplit("/", 1)[-1]
    return ""


def model_suffixes(slug):
    words = slug.split("-")
    for count in range(1, min(5, len(words)) + 1):
        suffix = "-".join(words[-count:])
        if len(suffix) >= 5 and MODEL.fullmatch(suffix):
            yield suffix


def plan_jobs(database, sitemap, output):
    dealer_urls = defaultdict(set)
    for element in ET.parse(sitemap).findall(".//{*}loc"):
        url = (element.text or "").strip()
        if slug := dealer_path(url):
            for model in model_suffixes(slug.casefold()):
                dealer_urls[model].add(url)

    candidates = defaultdict(list)
    counts = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for number, slug, details in sitemap_matches(db, [RETAILER_PREFIX]):
            text = slug.casefold()
            if not text.startswith(RETAILER_PREFIX):
                continue
            counts["retailerListings"] += 1
            models = [model for model in model_suffixes(text.removeprefix(RETAILER_PREFIX)) if model in dealer_urls]
            if len(models) != 1 or len(dealer_urls[models[0]]) != 1:
                continue
            candidates[models[0]].append((number, slug, json.loads(details) if details else {}))

    jobs = []
    for model, listings in candidates.items():
        if len(listings) != 1:
            counts["ambiguousRetailerModel"] += len(listings)
            continue
        number, slug, prior = listings[0]
        if (prior.get("specifications") or slug_words(prior.get("model") or model) != model
                or slug_words(prior.get("brand") or "Ekena Millwork") != "ekena-millwork"):
            continue
        jobs.append({"internetNumber": str(number), "slug": slug, "model": model,
                     "dealerUrl": next(iter(dealer_urls[model])), "previous": prior})
    jobs.sort(key=lambda job: job["internetNumber"])
    with output.open("w", encoding="utf-8") as target:
        for job in jobs:
            write(target, job)
    print(json.dumps({**counts, "queued": len(jobs)}), flush=True)


def pack_counts(value):
    return {int(first or second) for first, second in PACK.findall(value)}


def parse_page(job, body, observed_at):
    soup = BeautifulSoup(body, "html.parser")
    canonical = soup.select_one('link[rel="canonical"]')
    heading = soup.select_one("h1.productView-title")
    brand = soup.select_one('.productView-brand [itemprop="name"]')
    if not (canonical and canonical.get("href") == job["dealerUrl"] and heading
            and brand and brand.get_text(" ", strip=True).casefold() in {"ekena", "ekena millwork"}):
        return None, "dealer-identity-mismatch"

    fields = defaultdict(set)
    for value in soup.select(".productView-details dd.productView-info-value"):
        label = value.find_previous_sibling("dt")
        if label:
            name = label.get_text(" ", strip=True).removesuffix(":").strip()
            fields[name.casefold()].add(value.get_text(" ", strip=True))
    models = fields.get("model no.", set())
    if len(models) != 1 or slug_words(next(iter(models))) != job["model"]:
        return None, "model-mismatch"
    name = heading.get_text(" ", strip=True)
    retail_title = job["slug"].casefold().removeprefix(RETAILER_PREFIX).removesuffix("-" + job["model"])
    if re.search(r"(?:^|-)(?:bundle|compatible-with|replacement-for)(?:-|$)", retail_title):
        return None, "ambiguous-retailer-package"
    retail_pack, dealer_pack = pack_counts(retail_title), pack_counts(slug_words(name))
    if (retail_pack or {1}) != (dealer_pack or {1}):
        return None, "purchase-pack-unverified"
    facts = []
    for label, values in fields.items():
        if len(values) == 1 and TECHNICAL.fullmatch(label):
            value = next(iter(values))
            if len(value) <= 200 and value.casefold() not in {"", "-", "n/a", "click here"}:
                facts.append({"group": "Dealer specifications", "name": label.title(), "value": value})
    if not facts:
        return None, "no-technical-fields"

    prior = job["previous"]
    provider = {"provider": PROVIDER, "url": job["dealerUrl"], "observedAt": observed_at}
    number = job["internetNumber"]
    record = {"name": name, "brand": "Ekena Millwork", "url": f"https://www.homedepot.com/p/{job['slug']}/{number}",
              **prior, "internetNumber": number, "model": next(iter(models)), "specifications": facts,
              "sources": [provider, *(source for source in prior.get("sources", []) if source["url"] != provider["url"])][:20]}
    codes = {gtin(value) for value in fields.get("upc", set())}
    codes.discard("")
    if len(codes) > 1:
        return None, "upc-conflict"
    if len(codes) == 1:
        code = next(iter(codes))
        if (prior.get("upc") or code).lstrip("0") != code.lstrip("0"):
            return None, "upc-conflict"
        record["upc"] = code
    return record, "captured"


def capture(plan, output, limit):
    receipt = output.with_suffix(".receipts.jsonl")
    done = {entry["internetNumber"] for entry in records(output)}
    done.update(entry["internetNumber"] for entry in records(receipt)
                if not re.fullmatch(r"network-error|http-(?:401|403|429|5\d\d)", entry["result"]))
    jobs = [job for job in records(plan) if job["internetNumber"] not in done][:limit]
    counts = Counter()
    print(json.dumps({"queued": len(jobs)}), flush=True)
    with output.open("a", encoding="utf-8", buffering=1) as target, receipt.open("a", encoding="utf-8", buffering=1) as ledger:
        for job in jobs:
            url = job["dealerUrl"]
            if not dealer_path(url):
                raise ValueError(f"Unexpected dealer URL: {url}")
            stamp = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            product = None
            try:
                with urlopen(Request(url, headers={"Accept": "text/html"}), timeout=15) as response:
                    if response.url != url:
                        result = "dealer-url-mismatch"
                    else:
                        body = response.read(MAX_HTML_BYTES + 1)
                        if len(body) > MAX_HTML_BYTES:
                            result = "oversize-page"
                        else:
                            product, result = parse_page(job, body, stamp)
            except HTTPError as error:
                result = f"http-{error.code}"
            except (OSError, URLError):
                result = "network-error"
            if product:
                write(target, product)
            write(ledger, {"internetNumber": job["internetNumber"], "url": url, "result": result, "observedAt": stamp})
            counts[result] += 1
            if counts.total() % 25 == 0:
                print(json.dumps(counts), flush=True)
            if result in {"http-401", "http-403", "http-429"}:
                break
            sleep(0.8)
    print(json.dumps({"completed": counts.total(), "outcomes": counts}), flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="command", required=True)
    plan = commands.add_parser("plan")
    plan.add_argument("database", type=Path)
    plan.add_argument("dealer_sitemap", type=Path)
    plan.add_argument("output", type=Path)
    run = commands.add_parser("capture")
    run.add_argument("queue", type=Path)
    run.add_argument("output", type=Path)
    run.add_argument("--limit", type=int, default=100)
    args = cli.parse_args()
    if args.command == "plan":
        plan_jobs(args.database, args.dealer_sitemap, args.output)
    elif args.limit < 1:
        cli.error("Use a positive capture limit")
    else:
        capture(args.queue, args.output, args.limit)
