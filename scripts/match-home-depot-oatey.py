#!/usr/bin/env python3
"""Match labeled rows from the Oatey wholesale catalog to exact retailer models."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import re
import sqlite3

import fitz

from home_depot_catalog_match import sitemap_matches, slug_words


CATALOG = "https://oatey.dcatalog.com/v/Oatey-Wholesale-Catalog---V2-October-2026/"
PROVIDER = "Oatey October 2026 wholesale catalog"
BRANDS = ("oatey", "cherne", "hercules", "dearborn", "harvey", "keeney", "plumb-pak", "quickdrain")
PART = re.compile(r"(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{2,19}")
CASE = re.compile(r"[1-9]\d{0,3}")
STOPWORDS = set("the with without for and inch pack each white black model product assembly replacement".split())
PACK = re.compile(r"(?:^|-)(?:[2-9]|\d{2,})-(?:packs?|cases?|cartons?)(?:-|$)|(?:^|-)(?:pack|case)-of-")
FIELDS = {"Size": "Published size", "Description": "Catalog configuration", "Ctn. Qty.": "Manufacturer carton quantity"}


def page_lines(page):
    content = page.get_text("dict", flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES)
    for block in content["blocks"]:
        for line in block.get("lines", []):
            value = "".join(span["text"] for span in line["spans"]).strip()
            x, y, right, _ = line["bbox"]
            if value:
                yield x, y, right, value


def catalog_rows(pdf):
    with fitz.open(pdf) as document:
        for number, page in enumerate(document, 1):
            lines = list(page_lines(page))
            model_headers = sorted((y, x) for x, y, _, text in lines if text == "Product No.")
            for header_y, model_x in model_headers:
                table_right = min((x for y, x in model_headers if abs(y - header_y) < 2 and x > model_x), default=page.rect.x1)
                columns = {label: left for left, top, _, label in lines if (model_x + 15 < left < table_right
                           and abs(top - header_y) < 2 and label in FIELDS)}
                if "Description" not in columns:
                    continue
                bottom = min((y for y, x in model_headers if y > header_y + 8 and abs(x - model_x) < 4), default=738)
                for model_left, y, _, model in lines:
                    if not (header_y + 10 < y < bottom and abs(model_left - model_x) < 2 and PART.fullmatch(model)):
                        continue
                    facts = {}
                    for label, x in columns.items():
                        values = {value for left, top, right, value in lines if abs(top - y) < 2
                                  and (x - 2 <= left <= x + 2 or label == "Ctn. Qty." and x <= left and right <= x + 40)}
                        if len(values) == 1:
                            value = values.pop()
                            if (label == "Ctn. Qty." and CASE.fullmatch(value)) or (label != "Ctn. Qty." and len(value) > 1 and value != "--"):
                                facts[FIELDS[label]] = value
                    if "Catalog configuration" in facts:
                        yield model, number, facts


def terms(value):
    return {token.rstrip("s") for token in slug_words(value).split("-") if len(token) >= 3 and token.isalpha()} - STOPWORDS


def match(database, catalog, output, save_rows=None):
    products = defaultdict(list)
    if catalog.suffix == ".gz":
        with gzip.open(catalog, "rt", encoding="utf-8") as source:
            for line in source:
                model, page, facts = json.loads(line)
                products[model].append((page, facts))
    else:
        for model, page, facts in catalog_rows(catalog):
            products[model].append((page, facts))
    if save_rows:
        with gzip.open(save_rows, "wt", encoding="utf-8") as snapshot:
            for model, rows in sorted(products.items()):
                for page, facts in rows:
                    snapshot.write(json.dumps((model, page, facts), ensure_ascii=False) + "\n")
    candidates = defaultdict(dict)
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db:
        for number, slug, record in sitemap_matches(db, BRANDS):
            title = slug.casefold()
            brand = next((brand for brand in BRANDS if title.startswith(brand + "-")), None)
            if not brand:
                continue
            models = {title[i + 1:].upper() for i, char in enumerate(title) if char == "-"} & products.keys()
            if len(models) != 1:
                continue
            model = models.pop()
            candidates[brand, model][number] = (slug, json.loads(record) if record else {})

    counts = Counter()
    observed = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    with output.open("w", encoding="utf-8") as destination:
        for (brand, model), offers in sorted(candidates.items()):
            if len(offers) != 1:
                counts["ambiguous-retailer-model"] += 1
                continue
            number, (slug, prior) = next(iter(offers.items()))
            if prior.get("specifications"):
                counts["already-has-specifications"] += 1
                continue
            title = slug_words(slug).removesuffix("-" + model.casefold())
            if (PACK.search(title) or slug_words(prior.get("brand") or brand) != brand
                    or slug_words(prior.get("model") or model) != slug_words(model)):
                counts["unconfirmed-retailer-identity"] += 1
                continue
            title_terms = terms(title.removeprefix(brand + "-"))
            evidence = [(page, facts) for page, facts in products[model]
                        if len(title_terms & terms(facts["Catalog configuration"])) >= 2]
            if not evidence or len({tuple(sorted(facts.items())) for _, facts in evidence}) != 1:
                counts["unconfirmed-catalog-configuration"] += 1
                continue
            page, facts = evidence[0]
            listing = f"https://www.homedepot.com/p/{slug}/{number}"
            reference = {"name": f"{title.replace('-', ' ').title()} ({model})", "brand": brand.title(),
                         "department": "Plumbing", "url": listing, **prior, "internetNumber": str(number),
                         "model": model, "sources": [{"provider": PROVIDER, "url": f"{CATALOG}?page={page}",
                                                       "observedAt": observed}, *prior.get("sources", [])][:20],
                         "specifications": [{"group": "Manufacturer catalog", "name": name, "value": value}
                                            for name, value in facts.items()]}
            destination.write(json.dumps(reference, ensure_ascii=False) + "\n")
            counts["matched"] += 1
    print(json.dumps({"catalogModels": len(products), "byOutcome": counts}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("catalog", type=Path, help="Publisher PDF or a saved .jsonl.gz table snapshot")
    parser.add_argument("output", type=Path)
    parser.add_argument("--save-rows", type=Path, help="Preserve the extracted table as JSONL gzip")
    args = parser.parse_args()
    match(args.database, args.catalog, args.output, args.save_rows)
