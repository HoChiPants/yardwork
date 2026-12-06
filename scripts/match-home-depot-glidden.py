#!/usr/bin/env python3
"""Match Glidden formula-level specifications to exact Home Depot color listings."""

import argparse
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

import fitz

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


PROVIDER = "Glidden technical data sheet"
SERIES = {
    "D": ("Diamond", "interior"),
    "P": ("Premium", "interior"),
    "PX": ("Premium", "exterior"),
    "E": ("Essentials", "interior"),
    "EX": ("Essentials", "exterior"),
    "M": ("Multi-Pro", "interior"),
    "UH": ("Ultra-Hide", "interior"),
}
SHEENS = {"E": "eggshell", "F": "flat", "SA": "satin", "SG": "semi-gloss", "UF": "ultra-flat"}
PACKAGES = {1: ("1-gal", "1 gal"), 4: ("1-qt", "1 qt"), 5: ("5-gal", "5 gal")}
MODEL = re.compile(r"-(PPG\d{4}-\d{1,2})([A-Z]{1,3})-(\d{1,2})(ES|E|F|SA|SG|UF)$", re.I)
COVERAGE = re.compile(r"\bCOVERAGE:\s*(Up to|Approximately|Apply at)?\s*(\d{2,4})(?:\s*[-–−]\s*(\d{2,4}))?\s+sq\.\s*ft\.", re.I)
CONDITIONS = re.compile(r"DRYING TIME:\s*Dry time\s*@\s*77\s*[°º]F.*?50% relative humidity", re.I)
RECOAT = re.compile(r"To Recoat:\s*(\d+(?:[–-]\d+)?)\s+hours?\b", re.I)
TOUCH = re.compile(r"To Touch:\s*(\d+(?:[–-]\d+)?)\s+(minutes?|hours?)\b", re.I)


def load_sheets(evidence_file):
    sheets = {}
    for evidence in json.loads(evidence_file.read_text(encoding="utf-8")):
        series, finish, code = (evidence[key] for key in ("series", "sheen", "code"))
        path = evidence_file.parent / evidence["filename"]
        with path.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != evidence["sha256"]:
                raise ValueError(f"Technical sheet digest mismatch for {path.name}")
        with fitz.open(path) as pdf:
            first_page = " ".join(pdf[0].get_text(sort=True).split())
        heading = slug_words(first_page.split("GENERAL DESCRIPTION", 1)[0])
        family, use = SERIES[series]
        sheen = SHEENS[finish]
        if (not has_slug_term(heading, [slug_words(code)]) or not has_slug_term(heading, [use])
                or not has_slug_term(heading, [slug_words(family)]) or not has_slug_term(heading, [sheen])):
            raise ValueError(f"Formula, application or finish does not match {path.name}")
        found = COVERAGE.search(first_page)
        if not found or not found[1] or not CONDITIONS.search(first_page):
            raise ValueError(f"Coverage or drying conditions need review for {path.name}")
        qualifier, lower, upper = found.groups()
        coverage = f"{lower}–{upper}" if upper else f"{qualifier.capitalize()} {lower}"
        coverage = coverage.removeprefix("Apply at ")
        facts = {
            "Paint line": family,
            "Application": use.capitalize(),
            "Sheen": sheen.replace("ultra-flat", "ultra flat").capitalize(),
            "Published coverage per gallon": f"{coverage} sq ft/gal",
        }
        recoat = RECOAT.search(first_page)
        if recoat:
            facts["Recoat interval"] = f"{recoat[1].replace('-', '–')} hr at 77°F and 50% RH"
        touch = TOUCH.search(first_page)
        if touch:
            unit = "min" if touch[2].lower().startswith("min") else "hr"
            facts["Dry to touch"] = f"{touch[1].replace('-', '–')} {unit} at 77°F and 50% RH"
        sheets[series, finish] = (evidence["url"], code, facts)
    return sheets


def matching_title(title, color, series, finish, package):
    family, use = SERIES[series]
    size_term, _ = PACKAGES[package]
    prefix = f"glidden-{slug_words(family)}-{size_term}-"
    other_use = "exterior" if use == "interior" else "interior"
    return (
        title.startswith(prefix) and has_slug_term(title, [color.lower()])
        and all(has_slug_term(title, [term]) for term in [use, SHEENS[finish], "paint"])
        and not has_slug_term(title, [other_use, "sample", "pack", "bundle", "ceiling-paint", "kit", "aerosol"])
        and (finish != "F" or not has_slug_term(title, ["ultra-flat"]))
    )


def match(database, evidence_file, manifest):
    sheets = load_sheets(evidence_file)
    payload = manifest.with_suffix(".products.jsonl.gz")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    counters = Counter()
    classes = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        for number, original, existing in sitemap_matches(db, ["glidden-"]):
            slug = slug_words(original)
            identity = MODEL.search(slug)
            if not slug.startswith("glidden-") or not identity:
                continue
            color, series, size, finish = (part.upper() for part in identity.groups())
            package = int(size)
            evidence = sheets.get((series, "E" if finish == "ES" else finish))
            if not evidence or package not in PACKAGES:
                continue
            if not matching_title(slug[:identity.start()], color, series, "E" if finish == "ES" else finish, package):
                counters["titleModelConflict"] += 1
                continue
            prior = json.loads(existing) if existing else {}
            model = identity[0][1:].upper()
            if prior.get("specifications"):
                counters["alreadyHasSpecifications"] += 1
                continue
            if (slug_words(prior.get("brand") or "Glidden").split("-")[0] != "glidden"
                    or slug_words(prior.get("model") or model) != slug_words(model)):
                counters["priorIdentityConflict"] += 1
                continue
            sheet_url, sheet_code, facts = evidence
            url = f"https://www.homedepot.com/p/{original}/{number}"
            sources = [{"url": sheet_url, "provider": PROVIDER, "observedAt": now},
                       {"url": url, "provider": "Home Depot paint variant", "observedAt": now}]
            specs = [{"group": "Paint technical data", "name": name, "value": value} for name, value in facts.items()]
            specs.extend([
                {"group": "Retailer container", "name": "Nominal container size", "value": PACKAGES[package][1]},
                {"group": "Retailer variant", "name": "Paint color code", "value": color},
            ])
            name = MODEL.sub("", original).replace("-", " ")
            product = {
                "name": name, "url": url, "brand": f"Glidden {SERIES[series][0]}", "department": "Paint",
                **prior, "internetNumber": str(number), "model": prior.get("model") or model, "specifications": specs,
                "sources": (sources + prior.get("sources", []))[:20],
            }
            out.write(json.dumps(product, ensure_ascii=False) + "\n")
            counters["matched"] += 1
            counters["specificationFields"] += len(specs)
            classes[sheet_code] += 1
    if not counters["matched"]:
        raise ValueError("No uncovered Glidden colors matched the documented product lines.")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counters, "matchedBySheet": classes, "manifest": str(manifest)}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("evidence", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.evidence, args.manifest), indent=2))
