#!/usr/bin/env python3
"""Read Amerock's 2024 mounting-center matrix for exact Home Depot pulls."""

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


MATRIX = "https://www.amerock.com/content/files/content/homepage/2024_Amerock_Product-Matrix-Brochure_Web.pdf"
PROVIDER = "Amerock 2024 cabinet hardware matrix"
PROFILE = re.compile(r"([0-9]{3,6})[†*]*")
MM = re.compile(r"([0-9]{2,3})mm")
FINISH = r"(?:26D|26|PN|G10|SS|WN|3|BBZ|CZ|ORB|MB|FB|GM|BBR|MOP|PNK|EMG|NVB)"
MODEL = re.compile(rf"BP([0-9]{{3,6}}){FINISH}", re.I)
TITLE_MM = re.compile(r"(?:^|-)(\d{2,3})-?mm(?:-|$)")
MULTIPACK = re.compile(r"(?:^|-)(?:[2-9]|\d{2,})-packs?(?:-|$)|(?:^|-)packs?-of-|(?:^|-)(?:bulk|bundle|kit)(?:-|$)")


def text_spans(page):
    marks = page.get_text("dict", flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES)
    for block in marks["blocks"]:
        for line in block.get("lines", []):
            for span in line["spans"]:
                x0, top, x1, _ = span["bbox"]
                yield (x0 + x1) / 2, top, span["text"].strip(), span["color"]


def published_spacing(path):
    profiles = defaultdict(set)
    excluded = set()
    with fitz.open(path) as document:
        cover = {line.strip() for line in document[0].get_text().splitlines()}
        if len(document) != 48 or not {"Cabinet Hardware", "2024"} <= cover:
            raise ValueError("Expected the 48-page 2024 Amerock matrix")
        for page_number in range(14, 36):
            page = document[page_number - 1]
            spans = list(text_spans(page))
            columns = []
            for x, header_y, label, _ in spans:
                if label != "CTC" or not 175 < header_y < 214:
                    continue
                unit = {int(match[1]) for ux, uy, text, _ in spans if abs(ux - x) < 3 and 7 < header_y - uy < 14
                        and (match := MM.fullmatch(text))}
                if len(unit) != 1:
                    raise ValueError(f"Unresolved mounting-center header on page {page_number}")
                columns.append((x, unit.pop()))
            if not columns:
                raise ValueError(f"Missing mounting-center columns on page {page_number}")
            # Pages 34–35 start a second table for overall edge-pull length.
            bottom = 394 if page_number >= 34 else 738
            for x, y, text, color in spans:
                if color != 0xffffff or not 215 < y < bottom or not (model := PROFILE.fullmatch(text)):
                    continue
                if x < min(column_x for column_x, _ in columns) - 12:
                    continue
                exact_column = {spacing for column_x, spacing in columns if abs(x - column_x) <= 8}
                if len(exact_column) == 1:
                    profiles[model[1]].add((exact_column.pop(), page_number))
                elif x < max(column_x for column_x, _ in columns) + 10:
                    excluded.add(model[1])
    return {key: tuple(sorted(evidence)) for key, evidence in profiles.items()
            if key not in excluded and len({value for value, _ in evidence}) == 1}


def match(database, pdf, output):
    profiles = published_spacing(pdf)
    offers = defaultdict(dict)
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for number, slug, record in sitemap_matches(db, ["Amerock-"]):
            title, _, model = slug.rpartition("-")
            if title.casefold().startswith("amerock-") and MODEL.fullmatch(model):
                offers[model.upper()][number] = (title, slug, json.loads(record) if record else {})

    counts = Counter()
    observed = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    with output.open("w", encoding="utf-8") as destination:
        for model, listings in sorted(offers.items()):
            evidence = profiles.get(MODEL.fullmatch(model)[1])
            if not evidence:
                continue
            if len(listings) != 1:
                counts["ambiguous-retailer-model"] += 1
                continue
            number, (title, slug, prior) = next(iter(listings.items()))
            if prior.get("specifications"):
                counts["already-has-specifications"] += 1
                continue
            title = slug_words(title)
            spacing, page = evidence[0]
            if (not re.search(r"(?:^|-)(?:cabinet|appliance)-pull(?:-|$)", title) or MULTIPACK.search(title)
                    or set(TITLE_MM.findall(title)) != {str(spacing)}
                    or slug_words(prior.get("model") or model) != model.lower()
                    or slug_words(prior.get("brand") or "Amerock") != "amerock"):
                counts["unconfirmed-variant"] += 1
                continue
            record = {"name": f"{title.replace('-', ' ').title()} ({model})", "brand": "Amerock",
                      "department": "Hardware", "url": f"https://www.homedepot.com/p/{slug}/{number}", **prior,
                      "internetNumber": str(number), "model": model,
                      "sources": [{"provider": PROVIDER, "url": f"{MATRIX}#page={page}", "observedAt": observed},
                                  *prior.get("sources", [])][:20],
                      "specifications": [{"group": "Cabinet pull dimensions", "name": "Mounting center-to-center",
                                          "value": f"{spacing} mm"}]}
            destination.write(json.dumps(record, ensure_ascii=False) + "\n")
            counts["matched"] += 1
    print(json.dumps({"unambiguousManufacturerProfiles": len(profiles), "byOutcome": counts}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    match(args.database, args.pdf, args.output)
