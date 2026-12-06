#!/usr/bin/env python3
"""Recover labeled Prime-Line hardware facts and match full Home Depot models."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3

import fitz

from home_depot_catalog_match import sitemap_matches, slug_words


CATALOG = "https://s3.amazonaws.com/s3-absupply-net/pdf/prime-line_product_catalog_2017.pdf"
PROVIDER = "Prime-Line hardware catalog"
MODEL_HEADER = re.compile(r"([A-Z]{1,4})[ -](\d{3,6})(?:\s*\([^\n]*\))?")
MODEL_TAIL = re.compile(r"-([A-Z]{1,4})-?(\d{3,6})$", re.I)
INCH = r'(\d+(?:-\d+/\d+|/\d+|\.\d+)?)\s*[”"]'
COMPONENT = r"(?:wheel|bracket|track|guide|cap|base|pivot|housing|plate|roller)s?"
MATERIALS = r"(?:galvanized steel|plated steel|stainless steel|steel|nylon|polyethylene|aluminum|brass|diecast|wood|plastic)"
MATERIAL = re.compile(rf"\b({MATERIALS})\s+({COMPONENT})\b", re.I)
DIAMETER = re.compile(rf"{INCH}\s+(?:O\.D\.|diameter)\s+(?:(?:round|flat) edge\s+)?(?:{MATERIALS}\s+)?({COMPONENT})\b", re.I)
THICKNESS = re.compile(rf"{INCH}\s+(?:to|through)\s+{INCH}\s+(?:thick\s+)?(?:bi-fold |bifold |pocket |sliding )?doors\b", re.I)
MOUNT = re.compile(r"\b(top|bottom|side|face)\s+mount(?:ing|ed)?\b", re.I)
SHARED_MOUNT = re.compile(r"\b(top|bottom|side|face)\s+(?:and|or)\s+(?=(?:top|bottom|side|face)\s+mount)", re.I)
PACK = re.compile(r"(?:^|-)(\d{1,3})-(?:pack|count)(?:-|$)")
PACKAGE_FIRST = re.compile(r"^(\d+)\s+(pivot assemblies|pivots|roller assemblies|guide wheels|guides|risers|brackets|rollers|caps|tracks)\b", re.I)
STOPWORDS = {"and", "the", "for", "with", "part", "prime", "line", "pack", "hardware"}


def words(text):
    return {token.rstrip("s") for token in slug_words(text).split("-") if len(token) >= 3 and token.isalpha()} - STOPWORDS


def details(description):
    facts = defaultdict(set)
    for material, component in MATERIAL.findall(description):
        facts[f"{component.rstrip('s').capitalize()} material"].add(material.lower().capitalize())
    for diameter, component in DIAMETER.findall(description):
        facts[f"{component.rstrip('s').capitalize()} diameter"].add(f"{diameter} in.")
    for lower, upper in THICKNESS.findall(description):
        facts["Published door thickness range"].add(f"{lower} to {upper} in.")
    mounting = {mount.lower() for mount in MOUNT.findall(description) + SHARED_MOUNT.findall(description)}
    if mounting:
        facts["Published mounting position"].add(" / ".join(sorted(mounting)))
    return {name: next(iter(values)) for name, values in facts.items() if len(values) == 1}


def catalog_parts(pdf):
    with fitz.open(pdf) as document:
        for page_number, page in enumerate(document, 1):
            blocks = [(left, top, " ".join(text.split())) for left, top, _, _, text, *rest in
                      page.get_text("blocks", flags=fitz.TEXTFLAGS_BLOCKS & ~fitz.TEXT_PRESERVE_IMAGES)]
            headers = [(left, top, f"{model[1]}-{model[2]}") for left, top, text in blocks
                       if (model := MODEL_HEADER.fullmatch(text))]
            for left, top, model in headers:
                bottom = min((y for x, y, _ in headers if abs(x - left) < 3 and y > top + 5), default=740)
                below = [(y, text) for x, y, text in blocks if abs(x - left) < 3 and top+7 < y < min(bottom, top+150)]
                descriptions = [(y, text.removeprefix("Description:").strip()) for y, text in below if text.startswith("Description:")]
                contents = [(y, text.removeprefix("Contents:").strip()) for y, text in below if text.startswith("Contents:")]
                if len(descriptions) != 1 or len(contents) != 1:
                    continue
                heading = [text for y, text in below if y < contents[0][0] and 1 <= len(text.split()) <= 6]
                desc_y, description = descriptions[0]
                if len(heading) != 1 or not 5 < desc_y - contents[0][0] < 50:
                    continue
                facts = details(description)
                if facts:
                    yield model, page_number, heading[0], words(heading[0] + " " + description), facts, contents[0][1]


def match(database, pdf, output):
    parts = defaultdict(list)
    for model, *rows in catalog_parts(pdf):
        parts[model].append(rows)
    offers = defaultdict(dict)
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db:
        db.execute("PRAGMA query_only = ON")
        for number, slug, record in sitemap_matches(db, ["prime-line-"]):
            if slug.casefold().startswith("prime-line-") and (match := MODEL_TAIL.search(slug)):
                model = f"{match[1].upper()}-{match[2]}"
                if model in parts:
                    offers[model][number] = (slug, slug[:match.start()], json.loads(record) if record else {})

    counts = Counter()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    with output.open("w", encoding="utf-8") as out:
        for model, listings in sorted(offers.items()):
            if len(listings) != 1:
                counts["ambiguous-retailer-model"] += 1
                continue
            number, (slug, title, prior) = next(iter(listings.items()))
            if prior.get("specifications"):
                counts["already-has-specifications"] += 1
                continue
            if (slug_words(prior.get("brand") or "Prime-Line") != "prime-line"
                    or slug_words(prior.get("model") or model).replace("-", "") != model.lower().replace("-", "")):
                counts["identity-conflict"] += 1
                continue
            retail_terms = words(title)
            evidence = [r for r in parts[model] if words(r[1]) & retail_terms and len(r[2] & retail_terms) >= 2]
            if not evidence or len({tuple(sorted(r[3].items())) for r in evidence}) != 1:
                counts["unconfirmed-catalog-configuration"] += 1
                continue
            page, _, _, facts, contents = evidence[0]
            packs = set(PACK.findall(title.casefold()))
            if (package := PACKAGE_FIRST.match(contents)) and packs == {package[1]}:
                facts = {**facts, "Catalog package contents": f"{package[1]} {package[2]}"}
            listing = f"https://www.homedepot.com/p/{slug}/{number}"
            result = {"name": f"{title.replace('-', ' ').title()} ({model})", "url": listing, "brand": "Prime-Line",
                      "department": "Hardware", **prior, "internetNumber": str(number), "model": model,
                      "sources": [{"url": f"{CATALOG}#page={page}", "provider": PROVIDER, "observedAt": now},
                                  *prior.get("sources", [])][:20],
                      "specifications": [{"group": "Manufacturer hardware catalog", "name": name, "value": value}
                                         for name, value in facts.items()]}
            out.write(json.dumps(result, ensure_ascii=False) + "\n")
            counts["matched"] += 1
    print(json.dumps({"manufacturerModelsWithFacts": len(parts), "byOutcome": counts}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("catalog", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    match(args.database, args.catalog, args.output)
