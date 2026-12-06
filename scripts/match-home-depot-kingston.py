#!/usr/bin/env python3
"""Join Kingston Brass storefront specifications to exact Home Depot listings."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
from fractions import Fraction
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from bs4 import BeautifulSoup

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


BRAND = "Kingston Brass"
SITE = "https://www.kingstonbrass.com/products/"
SITEMAP_PREFIX = "kingston-brass-"
SKU = re.compile(r"[a-zA-Z0-9]{4,40}(?:[.-][a-zA-Z0-9]{1,15})*")
NUM = r"(?:\d+[- ]\d+/\d+|\d+/\d+|\d+(?:\.\d+)?)"
INCH = rf"({NUM})\s*(?:\"|inches\b|in\.?\b)"
METRIC = r"(?:\s*\([0-9.]+\s*mm\))?"
MEASURES = {
    "Spout reach": r"spout reach(?!\s+from wall)",
    "Spout reach from wall": r"spout reach\s+from wall",
    "Spout clearance": r"spout clearance",
    "Spout height": r"spout height",
    "Hose length": r"hose length",
    "Bar diameter": r"bar diameter",
    "Center-to-center length": r"center\s+to\s+center length",
    "Minimum cabinet width": r"minimum cabinet (?:size|width)",
    "Water depth": r"water depth",
    "Shower head diameter": r"diameter shower head",
    "Shower head height": r"shower head height",
    "Maximum deck thickness": r"maximu[mn] deck thickness",
    "Internal arm length": r"bendable and trimmable internal arm",
}
FINISHES = (
    "polished-chrome", "brushed-nickel", "polished-nickel", "polished-brass", "brushed-brass",
    "oil-rubbed-bronze", "matte-black", "brushed-stainless-steel", "polished-stainless-steel",
    "black-stainless", "antique-brass", "antique-copper", "naples-bronze", "satin-nickel",
    "matte-white", "glossy-white", "antique-nickel", "antique-pewter", "chrome", "white", "black",
)
TYPE_TERMS = (
    ("sink vanity", ("vanity", "vanities")),
    ("sink legs", ("console", "legs", "pedestal")),
    ("sink drain", ("drain", "strainer", "pop-up")),
    ("tub drain", ("drain",)),
    ("plumbing trim", ("trim", "stop", "trap", "supply")),
    ("trim kit", ("trim",)),
    ("drop-in", ("sink",)),
    ("undermount", ("sink",)),
    ("bathtub", ("bathtub", "bath-tub", "tub")),
    ("faucet", ("faucet", "faucets", "potfiller", "pot-filler", "tub-filler")),
    ("shower head", ("shower-head", "showerhead")),
    ("shower arm", ("shower-arm", "showerarm")),
    ("hand shower", ("hand-shower", "handshower", "handheld")),
    ("shower system", ("shower",)),
    ("shower drain", ("drain",)),
    ("diverter", ("diverter",)),
    ("cartridge", ("cartridge",)),
    ("toilet tank lever", ("lever",)),
    ("toilet trim", ("toilet", "lever", "trim")),
    ("console sink", ("console", "sink")),
    ("lavatory sink", ("sink", "lavatory")),
    ("p-trap", ("trap", "p-trap", "ptrap")),
    ("accessory", ("accessory", "accessories", "bathroom-hardware")),
    ("towel rack", ("towel-rack", "towel-bar", "towel-shelf")),
    ("towel ring", ("towel-ring",)),
    ("towel bar", ("towel-bar", "towel-rack")),
    ("grab bar", ("grab-bar",)),
    ("robe hook", ("robe-hook", "j-hook")),
    ("paper holder", ("paper-holder",)),
    ("handle", ("handle", "replacement-handle")),
    ("escutcheon", ("escutcheon", "flange")),
)
MATERIALS = (
    ("Brass and ABS", r"solid brass and abs construction"),
    ("Solid brass", r"solid(?: \d+ gauge)? brass(?: construction| body| casting)?\b"),
    ("Brass", r"^(?:(?:heavy duty|high quality|durable|premium) )?brass construction(?:\.| for\b|$)"),
    ("Stainless steel", r"(?:stainless steel construction|(?:fabricat|construct)ed from[^.]{0,42}stainless steel)"),
    ("Acrylic", r"(?:acrylic construction|(?:made|fabricated|constructed) from[^.]{0,40}acrylic)"),
    ("Cast iron", r"(?:cast iron construction|constructed from[^.]{0,40}cast iron)"),
    ("Vitreous china", r"vitreous china construction|constructed from vitreous china"),
    ("Ceramic", r"(?:ceramic construction|constructed from[^.]{0,30}ceramic)"),
    ("Solid surface", r"solid surface construction"),
    ("Zinc alloy", r"zinc alloy construction"),
    ("ABS", r"^abs construction(?:\.| for\b|$)"),
)


def quantity(value):
    parts = value.replace("-", " ").split()
    return sum(map(Fraction, parts))


def decimal(value):
    return f"{float(value):.8f}".rstrip("0").rstrip(".")


def inches(value):
    return f"{decimal(value)} in."


def finish_terms(title):
    captured = set()
    for name in FINISHES:
        if has_slug_term(title, [name]) and not any(name in existing for existing in captured):
            captured.add(name)
    return {"polished-chrome" if name == "chrome" else name for name in captured}


def category_matches(kind, vendor_title, retailer_title):
    scope = next((terms for category, terms in TYPE_TERMS if category in kind), ())
    if not scope:
        scope = next((terms for _, terms in TYPE_TERMS if has_slug_term(vendor_title, terms)), ())
    if not has_slug_term(retailer_title, scope):
        return False
    for pair in (("wall-mount", "deck-mount"), ("single-bowl", "double-bowl"),
                 ("with-overflow", "without-overflow"), ("left-drain", "right-drain"),
                 ("plastic-pop-up", "brass-pop-up")):
        if any(has_slug_term(vendor_title, [term]) and has_slug_term(retailer_title, [other])
               for term, other in (pair, pair[::-1])):
            return False
    return True


def mounting(title, lines):
    surfaces = set(re.findall(r"\b(wall|deck)\s*-?\s*mount\b", title.lower()))
    counts = set()
    spacings = set()
    for line in lines:
        if re.search(r"\binstall(?:ation)?\b", line):
            surfaces.update(re.findall(r"\b(wall|deck)\s*-?\s*mount\b", line))
            hole_match = re.search(r"\b([1-8]|single)(?:\s*-?\s+or\s+([1-8]))?\s*-?\s*holes?\b", line)
            if hole_match:
                counts.add(tuple(sorted({1 if value == "single" else int(value) for value in hole_match.groups() if value})))
        pair = re.search(rf"{INCH}\s*(?:to|[-–])\s*{INCH}\s+(?:widespread|centers?\b)", line)
        if not pair:
            pair = re.search(rf"\bcenters?\s+from\s+{INCH}\s+to\s+{INCH}", line)
        if pair:
            spacings.add(tuple(map(quantity, pair.groups())))
        elif fixed := re.search(rf"{INCH}\s+(?:centerset\b|widespread\s+\d\s*-?\s*holes?\b|centers?\s+\d\s*-?\s*holes?\b)", line):
            spacings.add((quantity(fixed[1]), quantity(fixed[1])))
    result = {}
    if len(surfaces) == 1:
        result["Mounting surface"] = next(iter(surfaces)).capitalize()
    if len(counts) == 1:
        holes = next(iter(counts))
        result["Mounting hole counts"] = " or ".join(map(str, holes))
        if len(spacings) == 1 and 1 not in holes:
            low, high = next(iter(spacings))
            if 0 < low <= high <= 48:
                result.update({"Minimum mounting-center spacing": inches(low), "Maximum mounting-center spacing": inches(high)})
    return result


def vendor_specs(title, kind, body):
    soup = BeautifulSoup(body, "html.parser")
    lines = [entry.get_text(" ", strip=True).lower().replace("″", '"').replace("’", "'")
             for entry in soup.find_all("li")]
    observations = defaultdict(set)
    for line in lines:
        for name, key in MEASURES.items():
            amount = re.search(rf"{INCH}{METRIC}\s+{key}\b|\b{key}\s*:\s*{INCH}", line)
            if amount and (value := quantity(amount[1] or amount[2])) > 0:
                observations[name].add(inches(value))
        if flow := re.search(r"(\d+(?:\.\d+)?)\s*gpm.{0,70}?\bat\s+(\d+(?:\.\d+)?)\s*psi\b", line):
            observations["Rated flow and pressure"].add(f"{flow[1]} GPM at {flow[2]} PSI")
        if volume := re.search(r"(\d+(?:\.\d+)?)\s*(?:gal\.?|gallons?)\s+(?:tub\s+|water\s+)?capacity\b", line):
            observations["Listed capacity"].add(f"{volume[1]} gal.")
        if load := re.search(r"(?:supports|holds)\s+up to\s+(\d+(?:\.\d+)?)\s*(?:pounds|lbs?\.?)\b", line):
            observations["Manufacturer stated load limit"].add(f"{load[1]} lb.")
        if triple := re.search(r"\b(overall|bowl) (?:dimensions?|size):\s*(.+)$", line):
            for axis, value in re.findall(rf"\(([lwhd])\)\s*{INCH}", triple[2]):
                name = {"l": "length", "w": "width", "h": "height", "d": "depth"}[axis]
                observations[f"{triple[1].capitalize()} {name}"].add(inches(quantity(value)))
        if thread := re.match(rf"(?:standard )?({NUM}(?:-\d+)?\"?\s*(?:npsm|npt|ips|o\.?d\.? compression))\s+(?:hose\s+|inlet\s+|outlet\s+)?connection\b", line):
            observations["Listed connection"].add(thread[1].replace('"', " in.").upper().replace(" IN.", " in."))
        material = next((name for name, expression in MATERIALS if re.search(expression, line)), None)
        if material:
            observations["Listed construction material"].add(material)
        for trait, name in (("ceramic disc cartridge", "Ceramic disc"), ("washerless cartridge", "Washerless")):
            if trait in line:
                observations["Cartridge type"].add(name)
    specs = {name: next(iter(values)) for name, values in observations.items() if len(values) == 1}
    faucet = mounting(title, lines) if "faucet" in kind else {}
    return specs, faucet


def source_products(directory):
    capture = json.loads((directory / "capture.json").read_text(encoding="utf-8"))
    models, seen = defaultdict(dict), set()
    for page in capture["pages"]:
        raw = (directory / page["file"]).read_bytes()
        if hashlib.sha256(raw).hexdigest() != page["sha256"]:
            raise ValueError(f"Storefront checksum did not match for {page['file']}.")
        products = json.loads(gzip.decompress(raw))["products"]
        if len(products) != page["products"]:
            raise ValueError(f"Storefront row count did not match for {page['file']}.")
        for product in products:
            if product["id"] in seen:
                raise ValueError(f"Storefront pagination repeated product {product['id']}.")
            seen.add(product["id"])
            if slug_words(product["vendor"]) != "kingston-brass" or len(product["variants"]) != 1:
                continue
            model = product["variants"][0].get("sku") or ""
            if SKU.fullmatch(model) and re.search(r"\d", model) and has_slug_term(product["handle"], [slug_words(model)]):
                models[slug_words(model)][product["id"]] = product
    return capture, {sku: next(iter(products.values())) for sku, products in models.items() if len(products) == 1}


def maker_match(title, models):
    matches = []
    for split in re.finditer("-", title):
        retailer_key = title[split.end():]
        if retailer_key in models:
            matches.append((split.start(), retailer_key, retailer_key))
        elif retailer_key.startswith("h") and retailer_key[1:] in models:
            matches.append((split.start(), retailer_key, retailer_key[1:]))
    if len(matches) == 1:
        return matches[0]


def match_catalog(database, directory, output, reviewed):
    capture, models = source_products(directory)
    reviews = {row["internetNumber"]: row for row in map(json.loads, reviewed.read_text(encoding="utf-8").splitlines())}
    counts, types, matched_reviews = Counter(), Counter(), []
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    captured_at = capture["observedAt"].replace("+00:00", "Z")
    payload = output.with_suffix(".products.jsonl.gz")
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        for number, slug, existing in sitemap_matches(db, (SITEMAP_PREFIX,)):
            title = slug_words(slug)
            if not title.startswith(SITEMAP_PREFIX):
                continue
            counts["brandListings"] += 1
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            match = maker_match(title[len(SITEMAP_PREFIX):], models)
            if not match:
                counts["unverifiedModel"] += 1
                continue
            offset, retailer_key, maker_key = match
            title = title[:len(SITEMAP_PREFIX) + offset]
            maker = models[maker_key]
            maker_title = slug_words(maker["title"])
            kind = maker["product_type"].strip()
            if not kind or not category_matches(kind.lower(), maker_title, title):
                counts["categoryConflict"] += 1
                continue
            _, separator, vendor_finish = maker["title"].rpartition(",")
            finish = finish_terms(slug_words(vendor_finish)) if separator else set()
            _, separator, retailer_finish = title.rpartition("-in-")
            retail_finish = finish_terms(retailer_finish) if separator else set()
            if finish and retail_finish and not finish & retail_finish:
                counts["finishConflict"] += 1
                continue
            if slug_words(prior.get("brand") or BRAND) != slug_words(BRAND) or slug_words(prior.get("model") or retailer_key) != retailer_key:
                counts["priorIdentityConflict"] += 1
                continue
            fields, faucet = vendor_specs(maker["title"], kind.lower(), maker["body_html"] or "")
            if not fields and not faucet:
                counts["missingTechnicalFields"] += 1
                continue
            number = str(number)
            url = f"https://www.homedepot.com/p/{slug}/{number}"
            model = prior.get("model") or retailer_key.upper()
            maker_model = maker["variants"][0]["sku"]
            sources = [
                {"provider": "Kingston Brass product specifications", "url": SITE + maker["handle"], "observedAt": captured_at},
                {"provider": "Home Depot exact listing", "url": url, "observedAt": now},
            ]
            specifications = {
                "Details": {"Manufacturer model": maker_model, "Product type": kind},
                "Kingston Brass specifications": fields,
                "Faucet mounting": faucet,
            }
            if finish:
                specifications["Details"]["Manufacturer finish"] = " / ".join(name.replace("-", " ").title() for name in sorted(finish))
            documents = list(prior.get("documents", []))
            if review := reviews.get(number):
                if slug_words(review["model"]) != retailer_key or slug_words(review["manufacturerModel"]) != maker_key:
                    raise ValueError(f"Reviewed Kingston Brass model differs from the catalog match for {number}.")
                matched_reviews.append(number)
                review_groups = review.get("specifications", {})
                specifications.update(review_groups)
                for name, link in review["documents"].items():
                    sources.append({"provider": name, "url": link, "observedAt": now})
                    if not any(document["url"] == link for document in documents):
                        documents.append({"name": name, "url": link})
            product = {
                "name": slug[:-(len(retailer_key) + 1)].replace("-", " "),
                "url": url, "brand": BRAND, "department": "Plumbing", **prior,
                "internetNumber": number, "model": model, "sources": (sources + prior.get("sources", []))[:20],
                "specifications": [{"group": group, "name": name, "value": value}
                                  for group, values in specifications.items() for name, value in values.items()],
            }
            if documents:
                product["documents"] = documents[:50]
            out.write(json.dumps(product) + "\n")
            counts["matched"] += 1
            counts["manufacturerAliases"] += retailer_key != maker_key
            counts["faucetMountingChecks"] += {"Mounting surface", "Mounting hole counts"} <= faucet.keys()
            counts["faucetSpacingChecks"] += "Minimum mounting-center spacing" in faucet and "Mounting surface" in faucet
            counts["fields"] += len(product["specifications"])
            types[kind] += 1
    if not counts["matched"]:
        raise ValueError("No uncovered Kingston Brass listings matched this storefront capture.")
    with payload.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    output.write_text(json.dumps({"provider": "Kingston Brass retailer model specifications", "deliveredAt": now,
                                  "files": [{"kind": "products", "path": payload.name, "sha256": digest}]}, indent=2) + "\n")
    return {"counts": counts, "types": types, "reviewedInternetNumbers": sorted(matched_reviews),
            "storefrontProducts": capture["counts"]["distinctProducts"], "manifest": str(output)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("storefront", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--reviewed", type=Path, default=Path(__file__).with_name("home-depot-reviewed-kingston.jsonl"))
    args = parser.parse_args()
    print(json.dumps(match_catalog(args.database, args.storefront, args.manifest, args.reviewed), indent=2))
