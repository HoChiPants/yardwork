#!/usr/bin/env python3
"""Match Ekena polyurethane medallions to documented dimensions and retailer variants."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from dataclasses import dataclass, field
from datetime import datetime, timezone
from fractions import Fraction
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

import fitz

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words

POSTER_URL = "https://cdn.ekenamillwork.com/pdf/flyers/POSTER-Ceiling%20Medallions.pdf"
GUIDE_URL = "https://cdn.ekenamillwork.com/pdf/installation/CM.pdf"
MODEL_URL = "https://www.ekenamillwork.com/Ekena-Millwork-Ceiling-Accents-"
BASE = r"CM\d{2,3}(?:X\d{2,3})?[A-Z]{2}\d?"
MODEL = re.compile(rf"({BASE})([A-Z]{{3}})?")
PDF_MEASUREMENT = r'(\d+(?:\s+\d+/\d+|/\d+|\.\d+)?)\s*["”″]'
NUMBER = r"\d{1,3}(?:-\d{1,4}(?:-\d{1,2})?)?"
TITLE_MEASUREMENT = rf"({NUMBER})(?:-in)?(?:-(od|id|w|h|p))?"
TITLE_MEASURES = re.compile(rf"^{TITLE_MEASUREMENT}-x-{TITLE_MEASUREMENT}(?:-x-{TITLE_MEASUREMENT})?(?!-\d|-x-)(?=-|$)")
LENGTH = re.compile(rf"fits-canopies-(?:up-to|upto)-({NUMBER})(?:-in)?(?!-\d)(?=-|$)")
FINISHES = {
    "AGC": "Athenian Green Crackle", "AGF": "Athenian Green", "AMC": "Americana Crackle",
    "AMF": "Americana", "BBS": "Bronze Blue Patina", "BLF": "Jet Black", "BMC": "Burnished Mahogany Crackle",
    "BMF": "Brushed Mahogany", "BPS": "Black Pearl", "BRS": "Brass", "BZS": "Bronze",
    "CBC": "Cloud Burst Crackle", "CGS": "Copper Green Patina", "CPS": "Copper Penny", "FIF": "Firebrick",
    "FLS": "Flash Gold", "GDF": "Gobi Desert", "GGS": "Green Gold", "PAS": "Pale Gold",
    "PCC": "Pot of Cream Crackle", "PCF": "Pot of Cream", "PES": "Pewter", "PGS": "Pharaoh's Gold",
    "PLS": "Platinum", "PTF": "Painted Turtle", "PWS": "Pearl White", "RUS": "Rust",
    "RZS": "Rubbed Bronze", "UWC": "Ultra Pure White Crackle", "UWF": "Ultra Pure White", "WHC": "Witch Hazel Crackle",
}


@dataclass(frozen=True)
class Footprint:
    width: Fraction
    height: Fraction
    projection: Fraction


@dataclass(frozen=True)
class Dimensions:
    footprint: Footprint
    diameter: Fraction | None = None
    bore: Fraction | None = None
    canopy: Fraction | None = None


@dataclass
class Variant:
    number: int
    slug: str
    model: str
    base: str
    split: bool
    dimensions: Dimensions
    complete_footprint: bool
    facts: dict
    prior: dict = field(repr=False)

    @property
    def url(self):
        return f"https://www.homedepot.com/p/{self.slug}/{self.number}"


def measure(raw):
    parts = [int(part) for part in raw.split("-")]
    if len(parts) == 3:
        whole, numerator, denominator = parts
        if denominator in {2, 4, 8, 16, 32} and 0 < numerator < denominator:
            return whole + Fraction(numerator, denominator)
        return None
    if len(parts) == 2 and 0 < parts[0] < parts[1] and parts[1] in {2, 4, 8, 16, 32}:
        return Fraction(*parts)
    return Fraction(raw.replace("-", "."))


def inch_text(value):
    return f"{float(value):.5f}".rstrip("0").rstrip(".") + " in."


def poster_dimensions(path):
    model_re = re.compile(BASE)
    row_re = re.compile(rf"\b({BASE})\s+" + r"\s+".join([PDF_MEASUREMENT] * 3))
    results = defaultdict(set)
    with fitz.open(path) as document:
        for page in document:
            for word in page.get_text("words"):
                x0, y0, x1, y1, model, *_ = word
                if not model_re.fullmatch(model):
                    continue
                # Include the label above this model's dimensions to distinguish OD/ID from W/H.
                text = page.get_text("text", clip=fitz.Rect(x0 - 2, y0 - 20, x1 + 105, y1 + 2), sort=True)
                header, _, body = text.partition("\n")
                row = row_re.match(body.strip())
                if not row or row[1] != model:
                    continue
                first, second, projection = [sum(map(Fraction, raw.split()), Fraction()) for raw in row.groups()[1:]]
                if not first > projection > 0:
                    continue
                if re.match(r"Product ID\s+OD\s+ID\s+P\b", header) and 0 <= second < first:
                    result = Dimensions(Footprint(first, first, projection), first, second)
                elif re.match(r"Product ID\s+W\s+H\s+P\b", header) and second > projection:
                    result = Dimensions(Footprint(first, second, projection))
                else:
                    continue
                results[model].add((result, f"{POSTER_URL}#page={page.number + 1}"))
    clean = {}
    for model, sources in results.items():
        if len({dimensions for dimensions, _ in sources}) == 1:
            clean[model] = min(sources, key=lambda row: row[1])
    return clean


def title_dimensions(title, nominal_width, split):
    normalized = title.replace("-o-d", "-od").replace("-i-d", "-id")
    match = TITLE_MEASURES.match(normalized)
    if not match:
        return None
    measures = [measure(raw) for raw in match.groups()[::2] if raw is not None]
    axes = [axis for raw, axis in zip(match.groups()[::2], match.groups()[1::2]) if raw is not None]
    if any(value is None for value in measures):
        return None
    labeled = {axis: value for axis, value in zip(axes, measures) if axis}
    if len(labeled) != sum(bool(axis) for axis in axes):
        return None
    diameter, bore = labeled.get("od"), labeled.get("id")
    if axes[:2] == ["w", "h"] and len(measures) == 3 and axes[2] in {None, "p"}:
        width, height, projection = measures
    elif axes in (["od", "id", "p"], ["od", "p"], ["od", "id", None], [None, "id", None]):
        width = height = measures[0]
        diameter = width
        projection = measures[-1]
    elif axes == [None, None] or axes == [None, "p"]:
        width, projection = measures
        height = width
    elif axes == [None, None, None]:
        if measures[1] == measures[2] and measures[0] < measures[1] and not split:
            projection, width, height = measures
        elif split and measures[0] > measures[1] > measures[2]:
            diameter, bore, projection = measures
            width = height = diameter
        else:
            return None
    else:
        return None
    if not (0 < projection < min(width, height) and max(width, height) <= 96
            and abs(width - nominal_width) <= 2 and (bore is None or 0 <= bore < min(width, height))):
        return None
    canopy_match = LENGTH.search(normalized)
    canopy = measure(canopy_match[1]) if canopy_match else None
    if canopy is not None and not 0 < canopy < min(width, height):
        return None
    return Dimensions(Footprint(width, height, projection), diameter, bore, canopy), len(measures) == 3 or diameter is not None


def read_variant(number, slug, stored):
    title, _, model = slug_words(slug).rpartition("-")
    matched = MODEL.fullmatch(model.upper())
    if not matched or not title.startswith("ekena-millwork-"):
        return None
    title = title.removeprefix("ekena-millwork-")
    base, finish_code = matched.groups()
    nominal = int(re.match(r"CM(\d{2,3})", base)[1])
    if not has_slug_term(title, ["urethane", "polyurethane", "endurathane"]):
        return None
    if not has_slug_term(title, ["ceiling", "medallion"]) or has_slug_term(title, ["sample", "kit"]):
        return None
    finish = FINISHES.get(finish_code)
    if finish_code and not (finish and has_slug_term(title, [slug_words(finish), slug_words(finish.replace("'", ""))])):
        return None
    if not finish_code and not has_slug_term(title, ["ceiling-medallion"]):
        return None
    split = has_slug_term(title, ["2-piece", "two-piece"])
    if split and not base.endswith("2"):
        return None
    measurements = title_dimensions(title, nominal, split)
    if not measurements:
        return None
    dimensions, complete_footprint = measurements
    model = model.upper()
    prior = json.loads(stored) if stored else {}
    if (slug_words(prior.get("brand") or "Ekena Millwork") != "ekena-millwork"
            or (prior.get("model") or model).upper() != model):
        return None
    facts = {"Material": "Polyurethane"}
    if split:
        facts["Construction"] = "Two-piece"
    if finish:
        facts["Finish"] = finish
    return Variant(number, slug, model, base, split, dimensions, complete_footprint, facts, prior)


def reviewed_dimensions():
    return {
        ("CM12AD2", True): (Dimensions(Footprint(12, 12, Fraction(1, 2)), 12, 8, 8),
                            "Ekena Andrea two-piece dimensions", MODEL_URL + "CM12AD2"),
        ("CM24DI", False): (Dimensions(Footprint(24, 24, Fraction(5, 4)), 24, Fraction(29, 8), Fraction(25, 4)),
                            "Ekena Diane dimensions", MODEL_URL + "CM24DI"),
        ("CM25FE", False): (Dimensions(Footprint(Fraction(101, 4), Fraction(69, 4), Fraction(7, 4))),
                            "Ekena Felix dimensions", MODEL_URL + "CM25FE"),
        ("CM32JA", False): (Dimensions(Footprint(Fraction(131, 4), Fraction(131, 4), Fraction(5, 2)),
                                      Fraction(131, 4), canopy=Fraction(27, 2)),
                            "Home Depot Jackson design specifications", "https://www.homedepot.com/p/307525900"),
    }


def corroborated(variant, poster, reviewed, variants):
    dimensions = variant.dimensions
    source = reviewed.get((variant.base, variant.split))
    poster_row = poster.get(variant.base)
    if variant.split:
        # A one-piece drawing corroborates a split model only when the retailer gives all three measurements.
        poster_row = poster.get(variant.base[:-1]) if dimensions.bore is not None else None
    if not source and poster_row:
        published, url = poster_row
        source = published, "Ekena ceiling medallion dimensions poster", url
    if source:
        published, provider, url = source
        if (published.footprint != dimensions.footprint
                or dimensions.bore is not None and published.bore is not None and dimensions.bore != published.bore
                or dimensions.canopy is not None and published.canopy is not None and dimensions.canopy != published.canopy):
            return None
        result = Dimensions(dimensions.footprint, published.diameter or dimensions.diameter,
                            published.bore if published.bore is not None else dimensions.bore,
                            published.canopy if published.canopy is not None else dimensions.canopy)
        return result, [(provider, url)], "published"
    candidate_rows = variants[(variant.base, variant.split)]
    if len(candidate_rows) != 1:
        return None
    siblings = candidate_rows.get(dimensions.footprint, {})
    if len(siblings) < 2 or not any(sibling.complete_footprint for sibling in siblings.values()):
        return None
    sibling = max((other for other in siblings.values() if other.model != variant.model),
                  key=lambda other: other.complete_footprint)
    return dimensions, [("Home Depot matching medallion finish variant", sibling.url)], "variant-titles"


def specifications(dimensions, facts):
    footprint = dimensions.footprint
    fields = {"Overall width": inch_text(footprint.width), "Overall height": inch_text(footprint.height),
              "Projection": inch_text(footprint.projection)}
    for key, value in (("Outside diameter", dimensions.diameter), ("Inside diameter", dimensions.bore),
                       ("Listed canopy diameter", dimensions.canopy)):
        if value is not None:
            fields[key] = inch_text(value)
    return [{"group": group, "name": name, "value": value}
            for group, values in (("Ceiling medallion sizing", fields), ("Details", facts))
            for name, value in values.items()]


def run(database, poster_path, manifest):
    poster = poster_dimensions(poster_path)
    if len(poster) < 90:
        raise ValueError("The manufacturer poster did not yield its expected medallion rows")
    reviewed = reviewed_dimensions()
    variants = defaultdict(lambda: defaultdict(dict))
    rows = []
    with closing(sqlite3.connect(f"{database.resolve().as_uri()}?mode=rw", uri=True)) as db:
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        for number, slug, stored in sitemap_matches(db, ["ekena-millwork-"]):
            variant = read_variant(number, slug, stored)
            if variant:
                variants[(variant.base, variant.split)][variant.dimensions.footprint][variant.model] = variant
                if not variant.prior.get("specifications"):
                    rows.append(variant)
    payload = manifest.with_suffix(".products.jsonl.gz")
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    counts = Counter(posterModels=len(poster), candidates=len(rows))
    examples = {}
    with gzip.open(payload, "wt", encoding="utf-8") as output:
        for variant in rows:
            match = corroborated(variant, poster, reviewed, variants)
            if not match:
                counts["awaitingCorroboration"] += 1
                continue
            dimensions, references, method = match
            refs = [("Home Depot Ekena medallion listing", variant.url), *references,
                    ("Ekena medallion installation instructions", GUIDE_URL)]
            specs = specifications(dimensions, variant.facts)
            sources = {source["url"]: source for source in variant.prior.get("sources", [])}
            sources.update({url: {"provider": provider, "observedAt": now, "url": url} for provider, url in refs})
            product = {"name": variant.slug.rsplit("-", 1)[0].replace("-", " "), "department": "Millwork",
                       **variant.prior, "internetNumber": str(variant.number), "brand": "Ekena Millwork",
                       "url": variant.url, "model": variant.model, "specifications": specs,
                       "sources": list(sources.values())[-20:]}
            output.write(json.dumps(product) + "\n")
            counts["matched"] += 1
            counts["fields"] += len(specs)
            counts["withCanopy"] += dimensions.canopy is not None
            counts["withCenterHoleDimension"] += dimensions.bore is not None
            counts[method] += 1
            examples.setdefault(method, str(variant.number))
    if not counts["matched"]:
        raise ValueError("No uncovered medallions matched")
    digest = hashlib.sha256(payload.read_bytes()).hexdigest()
    manifest.write_text(json.dumps({"provider": "Ekena polyurethane medallion cross-reference", "deliveredAt": now,
                                   "files": [{"kind": "products", "path": payload.name, "sha256": digest}]},
                                  indent=2) + "\n", encoding="utf-8")
    receipt = {"counts": counts, "examples": examples, "posterSha256": hashlib.sha256(poster_path.read_bytes()).hexdigest()}
    manifest.with_suffix(".match-receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(receipt))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("poster", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    run(args.database, args.poster, args.manifest)
