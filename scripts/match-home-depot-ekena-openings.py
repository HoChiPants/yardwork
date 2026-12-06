#!/usr/bin/env python3
"""Match Ekena gable vents and PVC ceiling medallions to listed dimensions."""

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


EKENA = "https://www.ekenamillwork.com/"
CDN = "https://cdn.ekenamillwork.com/"
WOOD_GUIDE = CDN + "pdf/2019-rustic-timber.pdf#page=17"
PVC_GUIDE = CDN + "pdf/pvc-catalog-2018-low.pdf#page=17"
SURFACE_GUIDE = CDN + "pdf/installation/GVSM.pdf"
URETHANE_GUIDE = CDN + "pdf/installation/GVUR.pdf"
MEDALLION_GUIDE = CDN + "pdf/installation/CM.pdf"
MEDALLION_DIMENSIONS = CDN + "pdf/architectural-specifications/CMPCE_rec.pdf"
CROSSHEAD_GUIDE = CDN + "pdf/installation/ekena-crosshead-installation.pdf"
GABLE_CATALOG = CDN + "catalogs/CAT-EKENA-MILLWORK-VOLIX/pdf/CAT-EKENA-MILLWORK-VOLIX.pdf#page=57"
NUMBER = r"([1-9]\d{0,2}(?:-\d{1,4}(?:-\d{1,2})?)?|0-\d{1,3}(?:-\d{1,2})?)"
PAIR = re.compile(rf"^ekena-millwork-{NUMBER}(?:-in)?(?:-(w|h))?-x-{NUMBER}(?:-in)?(?:-(w|h))?(?=-|$)")
LABELED_AXIS = re.compile(rf"(?:^|-x-){NUMBER}-in-(od|id|w|h|p|c)(?=-|$)")
LISTED_TRIPLE = re.compile(rf"^ekena-millwork-{NUMBER}-in-x-{NUMBER}-in-x-{NUMBER}-in(?=-|$)")
WOOD = re.compile(r"GVW([A-Z]{2})(\d{2,3})X(\d{2,3})(0[0123])([SR][FD])([UP])(WR|PI)")
PVC = re.compile(r"GVP([A-Z]{2})(\d{2,3})X(\d{2,3})(0[123])(SF|SN|FUN)")
URETHANE = re.compile(r"GV([A-Z]{2})(\d{2,3})X(\d{2,3})([FD])")
CONTEMPORARY = re.compile(r"-(CMP(\d{1,3})(?:X(\d{1,3}))?([A-Z]{2})(2)?(?:-(\d{5}))?)$", re.I)
PIERCED = re.compile(r"CMPP(\d{1,3})(?:X(\d{1,3}))?[A-Z]{2}(?:[A-Z]{3})?")
CROSSHEAD = re.compile(r"-(CRH(\d{2})X(\d{2,4})(?:[A-Z]{2})?(?:-(?:1|DE))?)$", re.I)
SHAPES = {
    "VE": ("Rectangular", ["rectangular", "rectangle", "vertical", "square"]),
    "RT": ("Round top", ["round-top"]),
    "AR": ("Arch top", ["arch-top", "round-top", "arched"]),
    "OT": ("Octagonal top", ["octagon", "octagonal"]),
    "OL": ("Elongated octagon", ["octagon", "octagonal"]),
    "OC": ("Octagon", ["octagon", "octagonal"]),
    "RO": ("Round", ["round", "circular"]),
    "TR": ("Triangle", ["triangle", "triangular"]),
    "DI": ("Diamond", ["diamond"]),
    "HR": ("Half round", ["half-round"]),
    "CA": ("Cathedral", ["cathedral", "round-top"]),
    "OV": ("Oval", ["oval"]),
}


def inches(value):
    parts = [int(part) for part in value.split("-")]
    if len(parts) == 1:
        return Fraction(parts[0])
    if len(parts) == 2:
        return Fraction(value.replace("-", "."))
    whole, numerator, denominator = parts
    if 0 < numerator < denominator and denominator in {2, 4, 8, 16, 32}:
        return whole + Fraction(numerator, denominator)


def inch_text(value):
    return f"{float(value):.5f}".rstrip("0").rstrip(".") + " in."


def measured_pair(title):
    pair = PAIR.match(title)
    if not pair:
        return
    first, first_axis, second, second_axis = pair.groups()
    if first_axis and first_axis == second_axis:
        return
    width, height = inches(first), inches(second)
    if width and height:
        return (height, width) if first_axis == "h" or second_axis == "w" else (width, height)


def frame_fields(width, height):
    return {"Overall frame width": inch_text(width), "Overall frame height": inch_text(height)}


def opening_fields(width, height):
    return {"Published rough opening width": inch_text(width), "Published rough opening height": inch_text(height)}


def usage_matches(title, functional):
    decorative = has_slug_term(title, ["non-functional", "nonfunctional", "decorative"])
    labeled_functional = has_slug_term(title, ["functional"]) and not decorative
    return not (decorative and functional or labeled_functional and not functional)


def shape_matches(title, shape):
    return shape in SHAPES and has_slug_term(title, SHAPES[shape][1]) and not (
        shape == "RO" and has_slug_term(title, ["half-round", "round-top"])
    )


def gable_facts(title, model):
    pair = measured_pair(title)
    if not pair or not has_slug_term(title, ["gable-vent", "gable-louver-vent"]) or has_slug_term(title, ["trim-for", "sample"]):
        return
    width, height = pair
    if wood := WOOD.fullmatch(model):
        shape, inner_width, inner_height, _, usage, finish, species = wood.groups()
        functional = usage.endswith("F")
        material, marker = ("Pine", "pine") if species == "PI" else ("Western red cedar", "western-red-cedar")
        if not has_slug_term(title, [marker]) or not has_slug_term(title, ["primed" if finish == "P" else "unfinished"]):
            return
        if not shape_matches(title, shape) or not usage_matches(title, functional):
            return
        inner_width, inner_height = int(inner_width), int(inner_height)
        # The timber catalog diagrams show the five-inch frame allowance.
        # Angled frames vary with pitch, so the title supplies only the listed outside size.
        if shape == "TR":
            if width <= inner_width or height <= inner_height:
                return
        elif (width - inner_width, height - inner_height) != (5, 5):
            return
        fields = frame_fields(width, height)
        if functional and shape in {"VE", "RT"}:
            fields.update(opening_fields(inner_width, inner_height))
        return "Rustic wood gable vents", material, functional, shape, fields, (
            ("Ekena Rustic Timber gable vent dimensions", WOOD_GUIDE),
            ("Ekena gable vent materials and configurations", GABLE_CATALOG),
        )

    if pvc := PVC.fullmatch(model):
        shape, code_width, code_height, _, usage = pvc.groups()
        functional = usage in {"SF", "FUN"}
        recessed = usage == "FUN"
        if not has_slug_term(title, ["pvc"]) or not shape_matches(title, shape) or not usage_matches(title, functional):
            return
        if width != int(code_width):
            return
        if height != int(code_height) and not (shape == "TR" and not recessed and abs(height - int(code_height)) <= Fraction(1, 2)):
            return
        if recessed:
            if not has_slug_term(title, ["rough-opening", "recessed"]):
                return
            fields = opening_fields(width, height)
            references = (("Ekena recessed PVC vent catalog", PVC_GUIDE),)
        else:
            if has_slug_term(title, ["rough-opening", "recessed"]):
                return
            fields = frame_fields(width, height)
            references = (
                ("Ekena PVC surface mount vent catalog", PVC_GUIDE),
                ("Ekena surface mount installation guide", SURFACE_GUIDE),
            )
        fields["Mount style"] = "Recessed" if recessed else "Surface mount"
        return "TrueCraft PVC gable vents", "Expanded cellular PVC", functional, shape, fields, references

    if urethane := URETHANE.fullmatch(model):
        shape, code_width, code_height, usage = urethane.groups()
        functional = usage == "F"
        if not has_slug_term(title, ["polyurethane", "urethane"]) or not shape_matches(title, shape):
            return
        if not usage_matches(title, functional) or (width, height) != (int(code_width), int(code_height)):
            return
        return "Endurathane gable vents", "Polyurethane", functional, shape, frame_fields(width, height), (
            ("Ekena gable vent materials and configurations", GABLE_CATALOG),
            ("Ekena urethane installation guide", URETHANE_GUIDE),
        )


def medallion_facts(title, model_match):
    if not all(has_slug_term(title, [word]) for word in ["pvc", "contemporary", "ceiling-medallion"]):
        return
    if has_slug_term(title, ["thermoformed", "sample", "trim-kit"]):
        return
    _, code_width, code_height, _, split, code_bore = model_match.groups()
    if not split and has_slug_term(title, ["two-piece", "2-piece"]):
        return
    dimensions = {}
    for value, axis in LABELED_AXIS.findall(title.removeprefix("ekena-millwork-")):
        measured = inches(value)
        if measured is None or axis in dimensions:
            return
        dimensions[axis] = measured
    if dimensions.get("p") != 1:
        return
    if code_height:
        if dimensions.get("w") != int(code_width) or "od" in dimensions or "h" not in dimensions:
            return
        if abs(dimensions["h"] - int(code_height)) > Fraction(1, 2):
            return
    elif dimensions.get("od") != int(code_width) or "w" in dimensions or "h" in dimensions:
        return
    if code_bore and dimensions.get("id") != Fraction(int(code_bore), 1000):
        return
    labels = {"p": "Projection", "c": "Listed canopy diameter", "od": "Outside diameter",
              "id": "Inside diameter", "w": "Overall width", "h": "Overall height"}
    fields = {labels[axis]: inch_text(value) for axis, value in dimensions.items()}
    if split and has_slug_term(title, ["two-piece", "2-piece"]):
        fields["Construction"] = "Two-piece"
    return fields


def pierced_facts(title, model):
    code = PIERCED.fullmatch(model)
    if not code or not all(has_slug_term(title, [word]) for word in ["pvc", "pierced", "ceiling-medallion"]):
        return
    model_width = int(code[1])
    model_height = int(code[2] or code[1])
    dimensions = {}
    normalized = title.replace("-o-d-", "-od-").replace("-i-d-", "-id-")
    for value, axis in LABELED_AXIS.findall(normalized.removeprefix("ekena-millwork-")):
        measured = inches(value)
        if measured is None or axis in dimensions:
            return
        dimensions[axis] = measured
    if "od" in dimensions and dimensions["od"] == model_width == model_height:
        labels = {"od": "Outside diameter", "id": "Inside diameter", "p": "Projection"}
        return {labels[axis]: inch_text(value) for axis, value in dimensions.items() if axis in labels}
    if (dimensions.get("w"), dimensions.get("h")) == (model_width, model_height):
        labels = {"w": "Overall width", "h": "Overall height", "id": "Inside diameter", "p": "Projection"}
        return {labels[axis]: inch_text(value) for axis, value in dimensions.items() if axis in labels}
    if triple := LISTED_TRIPLE.match(title):
        projection, width, height = [inches(value) for value in triple.groups()]
        if (width, height) == (model_width, model_height) and projection and projection < min(width, height):
            return {"Overall width": inch_text(width), "Overall height": inch_text(height), "Projection": inch_text(projection)}


def crosshead_facts(title, code):
    if not has_slug_term(title, ["crosshead"]) or not has_slug_term(title, ["polyurethane", "endurathane"]):
        return
    if has_slug_term(title, ["sample", "pack", "endcap", "end-cap"]):
        return
    triple = LISTED_TRIPLE.match(title)
    if not triple:
        return
    dimensions = [inches(value) for value in triple.groups()]
    if any(not value for value in dimensions):
        return
    reference_height, reference_width = int(code[2]), int(code[3])
    widths = {Fraction(reference_width)}
    if len(code[3]) >= 3 and code[3].endswith("5"):
        widths.add(Fraction(reference_width, 10))
    matches = [
        (width, height, dimensions[3 - width_index - height_index])
        for width_index, width in enumerate(dimensions) if width in widths
        for height_index, height in enumerate(dimensions)
        if height_index != width_index and abs(height - reference_height) <= Fraction(1, 2)
    ]
    if len(set(matches)) == 1:
        width, height, projection = matches[0]
        return {"Listed width": inch_text(width), "Listed height": inch_text(height), "Listed projection": inch_text(projection)}


def match(database, manifest):
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    count = Counter()
    groups = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, gzip.open(
        payload, "wt", encoding="utf-8"
    ) as stream:
        db.executescript("PRAGMA query_only = ON; PRAGMA temp_store = MEMORY;")
        for ident, original, saved in sitemap_matches(db, ["ekena-millwork-"]):
            if not original.lower().startswith("ekena-millwork-"):
                continue
            title = slug_words(original)
            model = original.rsplit("-", 1)[-1].upper()
            if measured := gable_facts(title, model):
                family, material, functional, shape, technical, references = measured
                facts = {"Material": material, "Shape": SHAPES[shape][0],
                         "Airflow type": "Functional" if functional else "Decorative"}
                sizing_group = "Gable vent sizing"
            elif (medallion := CONTEMPORARY.search(original)) and (technical := medallion_facts(title, medallion)):
                family = "TrueCraft PVC contemporary ceiling medallions"
                model = medallion[1].upper()
                facts = {"Material": "Expanded cellular PVC"}
                references = (
                    ("Ekena PVC medallion dimensions", MEDALLION_DIMENSIONS),
                    ("Ekena medallion installation guide", MEDALLION_GUIDE),
                )
                sizing_group = "Ceiling medallion sizing"
            elif technical := pierced_facts(title, model):
                family = "TrueCraft PVC pierced ceiling medallions"
                facts = {"Material": "Expanded cellular PVC"}
                references = (
                    ("Ekena PVC pierced medallion family", EKENA + "Ekena-Millwork-Ceiling-Accents-CMPPDI"),
                    ("Ekena medallion installation guide", MEDALLION_GUIDE),
                )
                sizing_group = "Ceiling medallion sizing"
            elif (crosshead := CROSSHEAD.search(original)) and (technical := crosshead_facts(title, crosshead)):
                family = "Endurathane crossheads"
                model = crosshead[1].upper()
                facts = {"Material": "Polyurethane"}
                references = (
                    ("Ekena crosshead size labels", EKENA + "Ekena-Millwork-Door-Window-Trim-CRH12X36"),
                    ("Ekena crosshead installation guide", CROSSHEAD_GUIDE),
                )
                sizing_group = "Crosshead sizing"
            else:
                continue
            prior = json.loads(saved) if saved else {}
            if prior.get("specifications"):
                count["alreadyHasSpecifications"] += 1
                continue
            if slug_words(prior.get("brand") or "Ekena Millwork") not in {"ekena", "ekena-millwork"} or (
                (prior.get("model") or model).upper() != model
            ):
                count["identityConflict"] += 1
                continue
            retailer = f"https://www.homedepot.com/p/{original}/{ident}"
            source_records = {url: {"provider": name, "url": url, "observedAt": now}
                              for name, url in (*references, ("Home Depot product sitemap", retailer))}
            for source in prior.get("sources", []):
                source_records.setdefault(source["url"], source)
            documents = {doc["url"]: doc for doc in prior.get("documents", [])}
            for name, url in references:
                documents.setdefault(url, {"name": name, "url": url})
            fields = [{"group": "Manufacturer family", "name": name, "value": value} for name, value in facts.items()]
            fields.extend({"group": sizing_group, "name": name, "value": value} for name, value in technical.items())
            product = {
                "name": original[:-(len(model) + 1)].replace("-", " "), "brand": "Ekena Millwork",
                "department": "Moulding & Millwork", **prior, "internetNumber": str(ident), "url": retailer,
                "model": model, "specifications": fields, "sources": list(source_records.values())[:20],
                "documents": list(documents.values())[:50],
            }
            stream.write(json.dumps(product, ensure_ascii=False) + "\n")
            count["products"] += 1
            count["specificationFields"] += len(fields)
            count["roughOpenings"] += "Published rough opening width" in technical
            count["listedCanopyDiameters"] += "Listed canopy diameter" in technical
            groups[family] += 1
    if not count["products"]:
        raise ValueError("No uncovered Ekena listings match these dimensional checks.")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "Ekena Millwork dimensional specifications", "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": count, "families": groups, "manifest": str(manifest)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    print(json.dumps(match(args.database, args.manifest), indent=2))
