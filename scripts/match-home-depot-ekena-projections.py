#!/usr/bin/env python3
"""Recover Ekena millwork dimensions with explicit width, height, and projection roles."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
from fractions import Fraction
import gzip
import hashlib
from itertools import permutations, product
import json
from pathlib import Path
import re
import sqlite3

import fitz

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


CDN = "https://cdn.ekenamillwork.com/"
PROVIDER = "Ekena millwork dimensional cross-reference"
BRACKET_POSTER = CDN + "pdf/flyers/POSTER-Brackets%20and%20Corbels.pdf"
CROWN_POSTER = CDN + "pdf/flyers/POSTER-Crown%20Moulding.pdf"
RUSTIC = CDN + "pdf/2019-rustic-timber.pdf"
PVC = CDN + "pdf/pvc-catalog-2018-low.pdf"
WOOD = "https://www.ekenamillwork.com/wood-corbels-and-brackets"
PROFILE = {
    "BKT": ("Bracket", "202606342"), "BKTW": ("Bracket", "206662276"),
    "BKTWD": ("Bracket", "309299624"), "BKTM": ("Bracket", "206686927"),
    "BKTP": ("Bracket", "304609994"), "BKTUR": ("Bracket", "326801003"),
    "BKTS": ("Bracket", "331802273"), "COR": ("Corbel", "203861127"),
    "CORW": ("Corbel", "206662366"), "CORWD": ("Corbel", "309300087"),
    "CORP": ("Corbel", "304613958"), "CORUR": ("Corbel", "325551195"),
    "CORU": ("Corbel", "325551195"), "CORS": ("Corbel", "336287118"),
    "OUT": ("Outlooker", "205777038"), "OUTUR": ("Outlooker", "327004005"),
    "OUTS": ("Outlooker", "331613522"), "BRC": ("Knee brace", "205771559"),
    "BRCUR": ("Knee brace", "326370392"), "BRCS": ("Knee brace", "332608034"),
    "BRCP": ("Knee brace", "307377991"),
}
TRIM_MODEL = re.compile(rf"({'|'.join(sorted(PROFILE, key=len, reverse=True))})(\d{{2,4}})X(\d{{2,3}})X(\d{{2,3}})([A-Z][A-Z0-9]+)")
DECIMAL_WIDTH_FAMILIES = {"BKTUR", "OUTUR", "CORS", "BRCS"}
PVC_FAMILIES = {"BKTP", "CORP", "BRCP"}
URETHANE_FAMILIES = {"BKTUR", "BKTS", "CORUR", "CORU", "CORS", "OUTUR", "OUTS", "BRCUR", "BRCS"}
STOCK_SKU = re.compile(r"(?:BKTW?|CORW?)\d{2}X\d{2,3}X\d{2,3}[A-Z0-9]+")
CROWN_SKU = re.compile(r"MLD[A-Z0-9]*\d[A-Z0-9]*")
SPECIES_SUFFIX = {"AL": "Alder", "CH": "Cherry", "MA": "Maple", "RO": "Red oak", "RW": "Rubberwood",
                  "RDF": "Douglas fir", "SDF": "Douglas fir", "RWR": "Western red cedar", "SWR": "Western red cedar"}
DIMENSION = r"(\d{1,3}(?:-\d{1,3}-\d{1,3}|-\d{1,3})?)(-in)?(?:-([whd]))?"
TRIPLE = re.compile(rf"(?<!\d)-{DIMENSION}-x-{DIMENSION}-x-{DIMENSION}(?=-|$)")
TITLE_INCH = re.compile(r"(?:^|-)(\d{1,3}(?:-\d{1,3}-\d{1,3}|-\d{1,3})?)-in(?=-|$)")
PDF_INCH = r"(\d{1,3}(?:\s+\d{1,2}/\d{1,2}|/\d{1,2}|\.\d{1,4})?)\s*[”″\"]"
ROLES = ("w", "h", "d")
KNOWN_TITLE_CONFLICTS = {
    "205765237": ("BKT04X22X34OLY01SWR", "Bracket", (Fraction(7, 2), Fraction(34), Fraction(22)),
                  (Fraction(3), Fraction(34), Fraction(22))),
    "205768885": ("BKT06X26X26WTL01SWR", "Corbel", (Fraction(11, 2), Fraction(26), Fraction(26)),
                  (Fraction(5), Fraction(26), Fraction(26))),
}


def inches(value):
    return f"{float(value):.5f}".rstrip("0").rstrip(".") + " in."


def fraction(text):
    parts = text.split("-")
    if len(parts) == 3:
        whole, top, bottom = map(int, parts)
        if not 0 < top < bottom or bottom not in {2, 4, 8, 16, 32}:
            return
        return whole + Fraction(top, bottom)
    return Fraction(text.replace("-", "."))


def mixed_fraction(text):
    return sum(map(Fraction, text.split()), Fraction(0))


def extract_poster(filename, model_pattern, columns, address):
    rows = defaultdict(set)
    pattern = re.compile(rf"\b({model_pattern.pattern})\s+" + r"\s+".join([PDF_INCH] * columns))
    with fitz.open(filename) as document:
        for page_number, page in enumerate(document, 1):
            for line in page.get_text(sort=True).splitlines():
                for match in pattern.finditer(line):
                    try:
                        dimensions = tuple(mixed_fraction(text) for text in match.groups()[1:])
                    except (ValueError, ZeroDivisionError):
                        continue
                    if all(value > 0 for value in dimensions):
                        rows[match[1]].add((dimensions, f"{address}#page={page_number}"))
    return rows


def title_dimensions(title):
    measurements = list(TRIPLE.finditer(title))
    if len(measurements) != 1:
        return
    groups = measurements[0].groups()
    values = []
    for i in (0, 3, 6):
        text = groups[i]
        value = fraction(text)
        if value is None:
            return
        alternatives = {value}
        if text.count("-") == 1:
            numerator, denominator = map(int, text.split("-"))
            if denominator in {2, 4, 8, 16, 32} and 0 < numerator < denominator:
                alternatives.add(Fraction(numerator, denominator))
        values.append({value for value in alternatives if 0 < value <= 72})
    labels = groups[2::3]
    if not all(values):
        return
    if any(not unit and not axis for unit, axis in zip(groups[1::3], labels)):
        return
    if len({label for label in labels if label}) != sum(label is not None for label in labels):
        return
    return values, labels


def assignments(measurements):
    output = set()
    for proposed in permutations(zip(*measurements)):
        if all(label is None or label == role for (_, label), role in zip(proposed, ROLES)):
            output.update(product(*(choices for choices, _ in proposed)))
    return output


def wood_species(title, model):
    names = ("Western red cedar", "Douglas fir", "Alder", "Cherry", "Maple", "Red oak", "Rubberwood", "Walnut", "Mahogany")
    stated = [name for name in names if has_slug_term(title, [slug_words(name)])]
    if len(stated) > 1:
        return None
    for suffix, name in sorted(SPECIES_SUFFIX.items(), key=lambda pair: -len(pair[0])):
        if model.endswith(suffix) and stated and stated[0] == name:
            return name
    return stated[0] if stated else ""


def material_facts(family, title, model):
    facts = {}
    if family == "BKTM":
        named = ("Wrought iron", "Stainless steel", "Steel", "Metal")
        material = next((item for item in named if has_slug_term(title, [slug_words(item)])), None)
    elif family in PVC_FAMILIES:
        material = "PVC" if has_slug_term(title, ["pvc"]) else None
    elif family in URETHANE_FAMILIES or has_slug_term(title, ["urethane", "polyurethane", "timberthane"]):
        eligible = has_slug_term(title, ["urethane", "polyurethane", "timberthane", "woodgrain", "faux-wood"])
        material = "Polyurethane" if eligible else None
    else:
        species = wood_species(title, model)
        if species is None or not (species or has_slug_term(title, ["wood", "vintage-decor"])):
            return
        material = "Wood"
        if species:
            facts["Wood species"] = species
        if has_slug_term(title, ["rough-sawn"]):
            facts["Surface"] = "Rough sawn"
    if material:
        return {"Material": material, **facts}


def stock_poster_rows(poster, model, material):
    if model in poster:
        return poster[model]
    if material.get("Wood species"):
        for suffix, name in sorted(SPECIES_SUFFIX.items(), key=lambda pair: -len(pair[0])):
            if model.endswith(suffix) and material["Wood species"] == name:
                return poster.get(model[:-len(suffix)], ())
    return ()


def role_sources(profile, material, family):
    if family in PVC_FAMILIES:
        page = {"Bracket": 3, "Knee brace": 5, "Corbel": 6}[profile]
        return [("Ekena PVC specifications", PVC + f"#page={page}")]
    if family in {"BKTUR", "CORUR", "CORU", "OUTUR", "BRCUR"}:
        return [("Ekena TimberThane product line", "https://www.ekenamillwork.com/timberthane-corbels-and-brackets")]
    if material.get("Wood species") in {"Douglas fir", "Western red cedar"}:
        page = {"Bracket": 5, "Outlooker": 7, "Knee brace": 9, "Corbel": 11}[profile]
        return [("Ekena rustic timber dimensions", RUSTIC + f"#page={page}")]
    if material["Material"] == "Wood":
        return [("Ekena wood millwork specifications", WOOD)]
    return []


def checked_profile(title, model, poster):
    parsed = TRIM_MODEL.fullmatch(model)
    if not parsed:
        return None
    family, code_width, code_depth, code_height, _ = parsed.groups()
    profile, example = PROFILE[family]
    term = slug_words(profile)
    equivalent_terms = {
        "Knee brace": ["brace"], "Outlooker": ["outlook"], "Bracket": ["corbel"] if family in {"BKTW", "BKT"} else [],
    }
    if not has_slug_term(title, [term, *equivalent_terms.get(profile, [])]):
        return False
    if has_slug_term(title, ["sample", "replacement", "kit", "gable-bracket", "rafter-tail"]):
        return False
    facts = material_facts(family, title, model)
    dimensions = title_dimensions(title)
    if not facts or not dimensions:
        return False
    if family in {"BKTW", "BKT"} and has_slug_term(title, ["corbel"]):
        profile = "Corbel"
    possibilities = assignments(dimensions)
    reference_rows = stock_poster_rows(poster, model, facts)
    published = [(row, address) for row, address in reference_rows if row in possibilities]
    if reference_rows:
        variants = {row for row, _ in published}
        if len(variants) != 1:
            return False
        measured = next(iter(variants))
        sources = [("Ekena bracket and corbel dimensions", sorted(address for _, address in published)[0])]
        method = "poster"
    else:
        precision = family in DECIMAL_WIDTH_FAMILIES and len(code_width) >= 3
        if precision and len(code_width) != 3:
            return False
        if len(code_width) > 2 and not precision:
            return False
        width = Fraction(int(code_width), 10 if precision else 1)
        nominal = width, Fraction(int(code_height)), Fraction(int(code_depth))
        tolerance = (Fraction(0) if precision else Fraction(7, 8), Fraction(7, 8), Fraction(7, 8))
        eligible = {measured for measured in possibilities
                    if all(abs(value - code) <= limit for value, code, limit in zip(measured, nominal, tolerance))}
        if len(eligible) != 1:
            return False
        measured = next(iter(eligible))
        sources = role_sources(profile, facts, family)
        sources.append(("Home Depot model-family dimensional example", f"https://www.homedepot.com/p/{example}"))
        method = "model-and-title"
    details = {"Millwork profile": profile, **facts}
    if (method == "model-and-title" and facts.get("Wood species") in {"Douglas fir", "Western red cedar"}
            and any(value.denominator != 1 for value in measured)):
        groups = {"Retailer title dimensions": dict(zip(("Width", "Height", "Projection"), map(inches, measured))),
                  "Details": details}
        return groups, sources, profile, "timbercraft-title-dimensions"
    width, height, projection = measured
    groups = {"Millwork clearance": {"Listed width": inches(width), "Listed height": inches(height),
                                     "Listed projection": inches(projection)},
              "Details": details}
    return groups, sources, profile, method


def checked_crown(title, model, poster):
    if model not in poster or not has_slug_term(title, ["crown-moulding", "crown-molding"]):
        return None
    if has_slug_term(title, ["sample", "kit", "maple", "oak", "wood"]):
        return False
    title_values = [fraction(match[1]) for match in TITLE_INCH.finditer(title)]
    height_projection_face_length = {
        values for values, _ in poster[model]
        if len(title_values) >= 2 and None not in title_values and not (Counter(title_values) - Counter(values))
    }
    if len(height_projection_face_length) != 1:
        return False
    measurements = next(iter(height_projection_face_length))
    source = sorted(address for values, address in poster[model] if values == measurements)[0]
    return ({"Crown moulding sizing": dict(zip(("Installed height", "Projection", "Face width", "Stock length"),
                                               map(inches, measurements))),
             "Details": {"Millwork profile": "Crown moulding"}},
            [("Ekena crown moulding dimensions", source)], "Crown moulding", "poster")


def match(database, source_directory, manifest):
    counts, kinds = Counter(), Counter()
    sources = {
        "brackets": source_directory / "poster-brackets-corbels.pdf",
        "crown": source_directory / "poster-crown.pdf",
    }
    stock = extract_poster(sources["brackets"], STOCK_SKU, 3, BRACKET_POSTER)
    crown = extract_poster(sources["crown"], CROWN_SKU, 4, CROWN_POSTER)
    if not stock or not crown:
        raise ValueError("Could not read dimensions from the Ekena posters")
    counts["bracketAndCorbelPosterModels"] = len(stock)
    counts["crownPosterModels"] = len(crown)
    payload = manifest.with_suffix(".products.jsonl.gz")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    reviewed = {"model-and-title": [], "poster": []}
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, \
            gzip.open(payload, "wt", encoding="utf-8") as output:
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        for number, original, stored in sitemap_matches(db, ["ekena-millwork-"]):
            slug = slug_words(original)
            if not slug.startswith("ekena-millwork-"):
                continue
            title, _, model = slug.rpartition("-")
            model = model.upper()
            if not (TRIM_MODEL.fullmatch(model) or model in crown):
                continue
            prior = json.loads(stored) if stored else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            if (slug_words(prior.get("brand") or "Ekena Millwork") != "ekena-millwork"
                    or slug_words(prior.get("model") or model) != model.lower()):
                counts["priorIdentityConflict"] += 1
                continue
            conflict = KNOWN_TITLE_CONFLICTS.get(str(number))
            if conflict and conflict[0] == model:
                _, profile, title_measurements, table_measurements = conflict
                labels = ("Width", "Height", "Projection")
                fields = {"Details": {"Millwork profile": profile, "Material": "Wood", "Wood species": "Western red cedar"},
                          "Retailer title dimensions": dict(zip(labels, map(inches, title_measurements))),
                          "Retailer specification table": dict(zip(labels, map(inches, table_measurements)))}
                result = fields, [], profile, "conflicting-retailer-dimensions"
            elif TRIM_MODEL.fullmatch(model):
                result = checked_profile(title, model, stock)
            else:
                result = checked_crown(title, model, crown)
            if not result:
                counts["ambiguousOrMissingDimensionalEvidence"] += 1
                continue
            fields, references, kind, method = result
            url = f"https://www.homedepot.com/p/{original}/{number}"
            specs = [{"group": group, "name": name, "value": value}
                     for group, pairs in fields.items() for name, value in pairs.items()]
            references.insert(0, ("Home Depot Ekena millwork model", url))
            evidence = [{"url": address, "provider": provider, "observedAt": now} for provider, address in references]
            item = {"name": original.rsplit("-", 1)[0].replace("-", " "), "url": url, "brand": "Ekena Millwork",
                    "department": "Millwork", **prior, "internetNumber": str(number), "model": model,
                    "specifications": specs, "sources": (evidence + prior.get("sources", []))[:20]}
            output.write(json.dumps(item) + "\n")
            counts["matched"] += 1
            counts["fields"] += len(specs)
            counts[method] += 1
            kinds[kind] += 1
            examples = reviewed.setdefault(method, [])
            if len(examples) < 10:
                examples.append({"internetNumber": str(number), "model": model, "type": kind})
    if not counts["matched"]:
        raise ValueError("No Ekena millwork listings matched the reviewed dimensional sources")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    receipt = {"counts": counts, "types": kinds, "examples": reviewed, "posters": {
        name: {"path": path.name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
        for name, path in sources.items()
    }}
    manifest.with_suffix(".match-receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    return receipt


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("source_directory", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.source_directory, args.manifest), indent=2))
