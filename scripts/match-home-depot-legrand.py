#!/usr/bin/env python3
"""Match specifications in Legrand's published PDFs to exact Home Depot models."""

import argparse
from bisect import bisect_right
from collections import Counter, defaultdict
from contextlib import closing
import datetime as dt
import json
from pathlib import Path
import re
import sqlite3
from urllib.parse import urlencode

import fitz

from home_depot_catalog_match import sitemap_matches, slug_words


PROVIDER = "Legrand manufacturer catalog"
DESIGNER_ASSET = "ti=346825343&tok=28CLSfnFYUlstaZge6ER5QRR&token=$2y$10$vmHAri2Tf5Ne5tnP2Ntsyeu.glAGs2yOuliUeutlJ0S7fO0KjSMSq"
PLATE_ASSET = "ti=357113720&tok=cWYs5Z6ePeEHiSR6oADl0QRR&token=$2y$10$fLB.oo2beDOrUG6b.Hma9ebXCgOc6AizG8Oa6jXAaUxZioSzdPAFW"
INCH = r'(\d+(?:\.\d+)?)[”"]'
DIMENSIONS = re.compile(rf"{INCH}\s*[xX]\s*{INCH}\s*[xX]\s*{INCH}")
MODEL = re.compile(r"(?=[A-Z0-9-]*\d)[A-Z][A-Z0-9-]{2,}")
PLATE = re.compile(r"(?:^|-)(?:wall-?plates?|faceplates?)(?:-|$)")
DEVICE = re.compile(r"(?:^|-)(?:switch|dimmer|outlet|receptacle|blank-insert|fan-speed-control)(?:-|$)")
PACKAGE = re.compile(r"(?:^|-)(?:[2-9]-pack|\d{2,}-pack|pack-of-(?:[2-9]|\d{2,})|bundle|multipack|multi-pack|compatible-with)(?:-|$)")
BRANDS = ("legrand", "pass-and-seymour", "legrand-pass-seymour")


def source_url(asset, page):
    return "https://www.legrand.us/p/view-asset?" + urlencode({
        "downloadUrl": "https://legrand.webdamdb.com/directdownload.php?" + asset,
        "fileExtension": "pdf",
    }) + f"#page={page}"


def lines(page, rect=None):
    for block in page.get_text("dict", clip=rect)["blocks"]:
        for line in block.get("lines", []):
            x, y, _, _ = line["bbox"]
            value = "".join(span["text"] for span in line["spans"]).strip()
            if value:
                yield x, y, value


def designer_specs(path):
    with fitz.open(path) as pdf:
        page = pdf[37]
        if "DIMENSIONS (H x W x D)" not in page.get_text() or "adorne Dimensions" not in page.get_text():
            raise ValueError("The Legrand adorne dimensions table has moved")
        for part_left, part_right, dimensions_right in ((157, 220, 310), (394, 455, 542)):
            # Dimensions begin on the first model's baseline and extend to the next
            # printed dimension in the same column. Each device row starts a new one.
            sizes = sorted((y, match.groups()) for _, y, value in lines(
                page, fitz.Rect(part_right, 105, dimensions_right, 610)
            ) if (match := DIMENSIONS.fullmatch(value)))
            starts = [y for y, _ in sizes]
            for _, y, model in lines(page, fitz.Rect(part_left, 105, part_right, 610)):
                if not MODEL.fullmatch(model):
                    raise ValueError(f"Unexpected adorne model cell: {model}")
                index = bisect_right(starts, y + .5) - 1
                if index < 0 or y - starts[index] > 45:
                    raise ValueError(f"Missing nearby adorne dimensions for {model}")
                fields = tuple((axis, f"{value} in.") for axis, value in zip(("Height", "Width", "Depth"), sizes[index][1]))
                yield model, fields, DESIGNER_ASSET, 38, DEVICE


def plate_specs(path):
    with fitz.open(path) as pdf:
        for page_number in (18, 19, 22, 23, 24, 25, 26, 29, 30):
            page_lines = list(lines(pdf[page_number - 1]))
            _, header_y, _ = next(cell for cell in page_lines if cell[2] == "DESCRIPTION")
            columns = sorted((x, value) for x, y, value in page_lines if abs(y - header_y) < 1 and value in {
                "COLOR", "TRADEMASTER® PLATES", "SMOOTH", "MATERIAL"
            })
            headings = {value for _, y, value in page_lines if abs(y - header_y + 15) < 3}
            if ([value for _, value in columns] != ["COLOR", "TRADEMASTER® PLATES", "SMOOTH", "MATERIAL", "SMOOTH"]
                    or not {"NYLON", "THERMOSET", "METAL"} <= headings):
                raise ValueError(f"Unexpected Pass & Seymour material headings on page {page_number}")
            color_x, nylon_x, thermoset_x, material_x, metal_x = [x for x, _ in columns]
            body = [(x, y, value) for x, y, value in page_lines if y > header_y + 17]
            for x, y, value in body:
                model = value.removesuffix(" ●").strip()
                if not MODEL.fullmatch(model):
                    continue
                if abs(x - nylon_x) < 4:
                    material, label_x, prefix = "Nylon", color_x, "TP"
                elif abs(x - thermoset_x) < 4:
                    material, label_x, prefix = "Thermoset plastic", color_x, "SP"
                elif abs(x - metal_x) < 4:
                    material, label_x, prefix = None, material_x, ("SA", "SB", "SL", "SS")
                else:
                    continue
                if not model.startswith(prefix):
                    continue
                labels = {label for left, top, label in body if abs(left - label_x) < 4 and abs(top - y) < 1}
                if len(labels) != 1:
                    continue
                label = labels.pop()
                fields = (("Material", material), ("Color", label)) if material else (("Material", label),)
                yield model, fields, PLATE_ASSET, page_number, PLATE


def match(database, source_dir, output):
    candidates = defaultdict(list)
    for model, fields, asset, page, category in (
        *designer_specs(source_dir / "designer-switches.pdf"), *plate_specs(source_dir / "wall-plates-catalog.pdf")
    ):
        candidates[model].append((fields, asset, page, category))

    matches = defaultdict(list)
    competing_models = set()
    prefixes = tuple(brand + "-" for brand in BRANDS)
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for number, slug, prior in sitemap_matches(db, BRANDS):
            slug = slug.casefold()
            if not slug.startswith(prefixes):
                continue
            models = candidates.keys() & {slug[i + 1:].upper() for i, char in enumerate(slug) if char == "-"}
            if len(models) > 1:
                competing_models.add(str(number))
            for model in models:
                matches[model].append((str(number), slug, json.loads(prior) if prior else {}))

    counts = Counter()
    observed = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    with output.open("w", encoding="utf-8") as destination:
        for model, evidence in sorted(candidates.items()):
            if len({row[0] for row in evidence}) != 1:
                counts["conflicting-manufacturer-specs"] += 1
                continue
            if len(matches[model]) != 1:
                counts["ambiguous-retailer-model" if matches[model] else "missing-retailer-model"] += 1
                continue
            fields, _, _, category = evidence[0]
            number, slug, prior = matches[model][0]
            if prior.get("specifications"):
                counts["already-has-specifications"] += 1
                continue
            retail_title = slug.removesuffix("-" + model.casefold())
            if (number in competing_models or slug_words(prior.get("model") or model) != model.casefold() or not category.search(retail_title)
                    or PACKAGE.search(retail_title) or slug_words(prior.get("brand") or "Legrand") not in BRANDS):
                counts["retailer-identity-or-package-conflict"] += 1
                continue
            urls = {source_url(asset, page) for _, asset, page, _ in evidence}
            sources = [{"provider": PROVIDER, "url": u, "observedAt": observed} for u in sorted(urls)]
            sources.extend(source for source in prior.get("sources", []) if source["url"] not in urls)
            group = "Device dimensions" if category == DEVICE else "Wall plate specifications"
            record = {"name": f"{retail_title.replace('-', ' ').title()} ({model})", "brand": "Legrand",
                      "department": "Electrical", "url": f"https://www.homedepot.com/p/{slug}/{number}", **prior,
                      "internetNumber": number, "model": model, "sources": sources[:20], "specifications": [
                          {"group": group, "name": name, "value": value} for name, value in fields
                      ]}
            destination.write(json.dumps(record, ensure_ascii=False) + "\n")
            counts[group] += 1
    print(json.dumps({"manufacturerModels": len(candidates), "byOutcome": counts}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("source_dir", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    match(args.database, args.source_dir, args.output)
