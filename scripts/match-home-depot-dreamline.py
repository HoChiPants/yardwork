#!/usr/bin/env python3
"""Capture DreamLine listing dimensions and corroborate door openings with exact drawings."""

import argparse
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
from fractions import Fraction
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


BRAND = "DreamLine"
MODEL = re.compile(
    r"-(?P<model>(?:(?:SHDR|SHEN|SHBW|DLT|DL|SD|TD|WLDR|SHCM)-[A-Z0-9]{4,}"
    r"|(?:D|E|SD[A-Z]{2}|TD[A-Z]{2}|SE|SBW|DL|BWDS|WKDS|DALA|BT|FS|FT|LMBL|US|CS|SA|TL)"
    r"[A-Z]*\d[A-Z0-9]{5,}|(?:11|20|21)DN\d{4}|\d{8})"
    r"(?:-[A-Z0-9]{2,6}){0,4})$", re.I,
)
SIZE = re.compile(
    r"(?<![a-z0-9])(?P<size>\d{1,3}(?:-\d{1,2}){0,2})"
    r"(?:-(?P<first_unit>in))?(?:-(?:to-|(?<=-in-))(?P<maximum>\d{1,3}(?:-\d{1,2}){0,2}))?"
    r"(?:-?(?P<unit>in))?(?:-(?P<axis>[wdhl]))?(?=-|$)"
)
SERIES = (
    "Unidoor Plus", "Unidoor X", "Unidoor LS", "Unidoor Lux", "Unidoor Toulon", "Unidoor",
    "Enigma XO", "Enigma X", "Enigma", "Elegance LS", "Elegance", "Infinity Z", "SlimLine",
    "Prism Lux", "Prism Plus", "Prism", "Alliance Pro LT", "Alliance Pro", "Aqua Q Swing",
    "Aqua Ultra", "Aqua Fold", "Aqua", "Visions", "Flex", "Lumen", "Prime", "Linea",
    "QWall VS", "QWall", "DreamStone", "Accessible Living", "Sapphire V", "Sapphire",
    "Ambia", "Brilliance", "Ascend", "Abbey", "Essence H", "Essence", "Nile",
    "Allure", "Crest", "Chesapeake", "Duet", "Valencia", "Levantine", "Solice",
    "Charisma", "Continuum",
)
FINISHES = (
    "Brushed stainless steel", "Polished stainless steel", "Oil rubbed bronze",
    "Brushed nickel", "Polished nickel", "Brushed brass", "Polished brass",
    "Matte black", "Satin black", "Brushed gold", "Chrome",
)
DRAWING_HOSTS = ("https://homedepot.dreamline.com", "https://lowes.dreamline.com")
UNIDOOR = "https://dreamline.com/unidoor-collection"
AXES = {"w": "width", "d": "depth", "h": "height", "l": "length"}
ORDINALS = ("first dimension", "second dimension", "third dimension")


def slug_number(value):
    parts = value.split("-")
    if len(parts) == 3:
        whole, numerator, denominator = map(int, parts)
        if denominator not in (2, 4, 8, 16, 32, 64) or not 0 < numerator < denominator:
            raise ValueError("Unrecognized fractional size")
        return Fraction(whole) + Fraction(numerator, denominator)
    return Fraction(".".join(parts))


def size_value(match):
    low = match["size"]
    high = match["maximum"]
    if not high and re.fullmatch(r"\d{2}-\d{2}", low):
        first, second = map(int, low.split("-"))
        # The title sometimes drops "to" in whole-inch ranges such as 56-60 in.
        if 20 <= first < second and second - first <= 10:
            low, high = map(str, (first, second))
    low = slug_number(low)
    high = slug_number(high) if high else low
    if not (10 <= low <= high <= 120 and high - low <= 12):
        raise ValueError("Unrecognized listed size")
    return low, high


def inch(value):
    return f"{float(value):.6f}".rstrip("0").rstrip(".") + " in."


def dimension_pair(title):
    pairs = []
    for start in re.finditer(r"(?<![a-z0-9])\d{2,3}(?=-)", title):
        if re.search(r"\d-$", title[:start.start()]):
            continue
        token = SIZE.match(title, start.start())
        if not token:
            continue
        tokens = [token]
        while len(tokens) < 3 and title.startswith("-x-", tokens[-1].end()):
            following = SIZE.match(title, tokens[-1].end() + 3)
            if not following:
                break
            tokens.append(following)
        if len(tokens) < 2 or not any(t["unit"] or t["first_unit"] for t in tokens):
            continue
        if re.match(r"-[wdhl](?=-|$)", title[tokens[-1].end():]):
            continue
        try:
            dimensions = [(t["axis"], *size_value(t)) for t in tokens]
        except ValueError:
            continue
        pairs.append((dimensions, start.start(), tokens[-1].end()))
    # An inner pair can also match the tail of a three-axis dimension block.
    return [pair for pair in pairs if not any(other[1] < pair[1] < other[2] for other in pairs)]


def first_term(title, choices):
    return next((label for label in choices if has_slug_term(title, [slug_words(label)])), None)


def installation_type(title, model):
    if model.startswith(("DL-", "DL69", "BWDS", "DALA", "D209")) or has_slug_term(
        title, ["shower-kit", "door-kit", "with-base", "and-base", "with-white-base",
                "with-black-base", "with-biscuit-base", "with-shower-base", "base-and-white-wall",
                "base-and-backwall", "base-and-backwalls"]
    ):
        return "Shower kit"
    for terms, label in (
        (["shower-enclosure"], "Shower enclosure"),
        (["tub-door", "bathtub-door"], "Bathtub door"),
        (["shower-screen", "fixed-shower-panel"], "Shower screen"),
        (["shower-base", "shower-pan"], "Shower base"),
        (["shower-backwalls", "wall-surround", "shower-wall-set"], "Shower wall surround"),
        (["shower-door"], "Shower door"),
        (["bathtub"], "Bathtub"),
        (["mirror"], "Mirror"),
        (["sink", "sink-basin"], "Sink"),
        (["sauna"], "Sauna"),
        (["faucet", "faucet-set"], "Faucet"),
    ):
        if has_slug_term(title, terms):
            return label
    return None


def describe_dimensions(target, dimensions, inferred_axes=None, prefix="Listed"):
    axes = [axis or (inferred_axes[index] if inferred_axes else None)
            for index, (axis, _, _) in enumerate(dimensions)]
    if len({axis for axis in axes if axis}) != len([axis for axis in axes if axis]):
        axes = [None] * len(axes)
    for index, (_, low, high) in enumerate(dimensions):
        label = AXES[axes[index]] if axes[index] else ORDINALS[index]
        if low == high:
            target[f"{prefix} {label}"] = inch(low)
        else:
            target[f"{prefix} minimum {label}"] = inch(low)
            target[f"{prefix} maximum {label}"] = inch(high)


def identify(slug):
    model_match = MODEL.search(slug)
    if not model_match:
        return None, "unrecognizedModel"
    model = model_match["model"].upper()
    title = slug_words(slug[:model_match.start()])
    product_type = installation_type(title, model)
    if not product_type:
        return None, "unrecognizedType"
    sizes = dimension_pair(title)
    if not sizes:
        return None, "unresolvedDimensions"
    dimensions, first, _ = sizes[0]
    series = first_term(title[:first].rstrip("-"), SERIES)
    # DreamLine labels its two-axis Unidoor, Unidoor Plus and Unidoor-X
    # alcove door dimensions width by height in its installation drawings.
    known_door_axes = (
        product_type == "Shower door" and series in {"Unidoor", "Unidoor Plus", "Unidoor X"}
        and len(dimensions) == 2 and dimensions[0][0] in (None, "w")
        and dimensions[1][0] in (None, "h") and 60 <= dimensions[1][1] <= 85
    )
    fields = {"Details": {"Installation type": product_type}, "Dimensions": {}}
    describe_dimensions(fields["Dimensions"], dimensions, "wh" if known_door_axes else None)
    if product_type == "Shower kit" and len(sizes) == 2:
        base, _, end = sizes[1]
        if title[end:].startswith(("-base-", "-shower-base-")):
            describe_dimensions(fields["Dimensions"], base, prefix="Listed base")
    details = fields["Details"]
    labels = (
        ("Series", series),
        ("Listed door action", first_term(title, ("Double bypass", "Bypass", "Sliding", "Hinged", "Pivot", "Folding", "Fixed"))),
        ("Listed frame", first_term(title, ("Semi frameless", "Frameless", "Framed"))),
        ("Listed glass", first_term(title, ("Clear glass", "Frosted glass", "Tinted glass", "Rain glass"))),
        ("Listed shape", first_term(title, ("Neo angle", "Quarter round", "Rectangular", "Square"))),
        ("Listed drain position", first_term(title, ("Left drain", "Right drain", "Off center drain", "Center drain", "Corner drain"))),
        ("Listed threshold type", first_term(title, ("Single threshold", "Double threshold"))),
    )
    details.update({label: value for label, value in labels if value})
    finishes = set()
    for finish in FINISHES:
        if has_slug_term(title, [slug_words(finish)]):
            finishes.add(finish)
    if len(finishes) == 1:
        details["Listed finish"] = finishes.pop()
    return (model, known_door_axes, fields), None


def drawing_review(path):
    reviews = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        review = json.loads(line)
        model = review["model"]
        if model in reviews or review["url"] not in {
            f"{host}/media/drawings/PDF/{model}.pdf" for host in DRAWING_HOSTS
        }:
            raise ValueError(f"Invalid or duplicate DreamLine drawing for {model}.")
        reviews[model] = review
    return reviews


def attach_drawing(fields, review):
    drawing = review["dimensions"]
    listed = fields["Dimensions"]
    widths = list(map(Fraction, drawing["Model width"]))
    minimum, maximum = widths[0], widths[-1]
    height, = map(Fraction, drawing["Model height"])
    fields["Manufacturer drawing"] = {
        key: " to ".join(inch(Fraction(value)) for value in values) for key, values in drawing.items()
    }
    width_agrees = listed.get("Listed width") == inch(minimum) if minimum == maximum else (
        listed.get("Listed minimum width"), listed.get("Listed maximum width")
    ) == (inch(minimum), inch(maximum))
    if not width_agrees or listed.get("Listed height") != inch(height):
        fields["Manufacturer drawing"]["Dimension review"] = "Listed dimensions differ from the manufacturer drawing"
        return False
    if minimum < maximum and "Buttress wall height" not in drawing and "Buttress glass height" not in drawing:
        fields["Finished opening"] = {
            "Width check": "Hinged width range",
            "Minimum opening width": inch(minimum),
            "Maximum opening width": inch(maximum),
        }
    return True


def match_catalog(database, manifest, drawing_file):
    reviews = drawing_review(drawing_file)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    counts, categories, unmatched = Counter(), Counter(), Counter()
    reviewed = set()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        for internet_number, slug, existing in sitemap_matches(db, ("dreamline-",)):
            if not slug_words(slug).startswith("dreamline-"):
                continue
            counts["brandListings"] += 1
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            identification, reason = identify(slug)
            if not identification:
                unmatched[reason] += 1
                continue
            model, known_door_axes, fields = identification
            if slug_words(prior.get("brand") or BRAND) != "dreamline" or slug_words(prior.get("model") or model) != slug_words(model):
                unmatched["priorIdentityConflict"] += 1
                continue
            internet_number = str(internet_number)
            url = f"https://www.homedepot.com/p/{slug}/{internet_number}"
            sources = [{"url": url, "provider": "Home Depot exact listing", "observedAt": now}]
            documents = list(prior.get("documents", []))
            finish_variant = re.fullmatch(r"(.+)-(?:01|04|06|09)", model)
            base_model = finish_variant[1] if finish_variant else model
            series = fields["Details"].get("Series")
            if series in {"Unidoor", "Unidoor Plus", "Unidoor X", "Unidoor LS", "Unidoor Toulon"}:
                sources.append({"url": UNIDOOR, "provider": "DreamLine Unidoor collection", "observedAt": now})
            review = reviews.get(base_model) if known_door_axes else None
            if review:
                counts["drawingDimensionConflicts"] += not attach_drawing(fields, review)
                reviewed.add(base_model)
                counts["withExactDrawing"] += 1
                counts["openingChecks"] += "Finished opening" in fields
                link = review["url"]
                if not any(document["url"] == link for document in documents):
                    documents.append({"name": "DreamLine dimensional drawing", "url": link})
                sources.append({"url": link, "provider": "DreamLine exact model drawing", "observedAt": now})
            specifications = [{"group": group, "name": name, "value": value}
                              for group, entries in fields.items() for name, value in entries.items()]
            product = {
                "name": slug[:-(len(model) + 1)].replace("-", " "), "url": url, "brand": BRAND,
                "department": "Bath", **prior, "internetNumber": internet_number,
                "model": prior.get("model") or model, "specifications": specifications,
                "sources": (sources + prior.get("sources", []))[:20],
            }
            if documents:
                product["documents"] = documents[:50]
            out.write(json.dumps(product) + "\n")
            counts["matched"] += 1
            counts["specificationFields"] += len(specifications)
            categories[fields["Details"]["Installation type"]] += 1

    if not counts["matched"]:
        raise ValueError("No uncovered DreamLine listings matched.")
    with payload.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "DreamLine listing dimensions and exact drawings", "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "categories": categories, "unmatched": unmatched, "exactDrawingsUsed": len(reviewed)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--drawings", type=Path, default=Path(__file__).with_name("home-depot-reviewed-dreamline.jsonl"))
    args = parser.parse_args()
    print(json.dumps(match_catalog(args.database, args.manifest, args.drawings), indent=2))
