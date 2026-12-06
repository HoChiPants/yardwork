#!/usr/bin/env python3
"""Attach explicitly labeled order and finished dimensions to retailer blind and shade models."""

import argparse
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
from decimal import Decimal
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words
from home_depot_chicology import (
    BLACKOUT, DAY_NIGHT, FAUX_WOOD, FAUX_WOOD_WIDE, LIGHT_FILTERING, ROLLER, ROMAN, ZEBRA, reviewed_chicology_series,
)


HOME_DECORATORS = "Home Decorators Collection"
PERFECT_LIFT = "Perfect Lift Window Treatment"
CHICOLOGY = "Chicology"
PROVIDER = "Home Depot window treatment specifications"
BLIND_2 = "2 in. faux wood blinds"
BLIND_25 = "2.5 in. faux wood blinds"
VINYL = "1 in. vinyl mini blinds"
FAMILY_REFERENCES = {
    BLIND_2: "313019836",
    BLIND_25: "301179569",
    LIGHT_FILTERING: "202587000",
    BLACKOUT: "302695584",
    DAY_NIGHT: "205935413",
}
TOP_DOWN_REFERENCES = {LIGHT_FILTERING: "204500035", BLACKOUT: "320697082"}
SIZE = r"(\d{1,3}(?:-\d{1,3})?)"
MODEL = r"((?:10793478|10197747)\d{6})"
DIMENSIONS = re.compile(
    rf"(?<!\d)-{SIZE}-in-w-x-{SIZE}-in-l-actual(?:-size)?-{SIZE}(?:-in-w)?-x-{SIZE}(?:-in-l)?-{MODEL}$"
)
LIFT_DIMENSIONS = re.compile(rf"(?<!\d)-{SIZE}-in-w-x-{SIZE}-in-l-(q[nmpqf][a-z]{{2}})(\d{{2}})([0-7])(\d{{2}})0$")
LIFT_SERIES = {
    "qn": (LIGHT_FILTERING, False, "318874948"), "qm": (BLACKOUT, False, "319038036"),
    "qq": (LIGHT_FILTERING, True, "318952585"), "qp": (BLACKOUT, True, "319145188"),
    "qf": (BLACKOUT, True, "309058209"),
}
CHIC_DIMENSIONS = re.compile(
    rf"(?<!\d)-{SIZE}-in-w-x-{SIZE}-in-l-(cstdht-im-(?:lf|bo)-[a-z]{{2,3}}|cstdph-im-lf-[a-z]{{2,3}}|ccsmf-i)-{SIZE}(?:x|-){SIZE}$"
)
CHIC_SERIES = {
    "cstdht-im-lf": (LIGHT_FILTERING, True, "323507451"),
    "cstdht-im-bo": (BLACKOUT, True, "321712156"),
    "cstdph-im-lf": (LIGHT_FILTERING, True, "322021324"),
    "ccsmf-i": (LIGHT_FILTERING, False, "336918071"),
}
ROMAN_DIMENSIONS = re.compile(
    rf"(?<!\d)-{SIZE}-in-w-x-{SIZE}-in-l-[a-z-]+?-(brsp2|brs-tdbu-p2)-([a-z]{{1,3}})-{SIZE}x{SIZE}$"
)
VINYL_DIMENSIONS = re.compile(rf"(?<!\d)-{SIZE}-in-w-x-{SIZE}-in-l-(vnb[a-z]{{2}}(?:-im)?|vmbmw)-?([0-9x-]+)$")


def data_class(title):
    if not has_slug_term(title, ["cordless"]) or has_slug_term(title, ["kit", "sample", "replacement", "swatch", "bundle"]):
        return None
    if has_slug_term(title, ["faux-wood"]):
        suffix = re.search(r"-(2|2-5)-in-slats?$", title)
        if not suffix or not has_slug_term(title, ["blind", "blinds"]):
            return None
        return BLIND_25 if suffix[1] == "2-5" else BLIND_2
    if not has_slug_term(title, ["cellular"]) or not re.search(r"-(?:shade|shades)(?:-for-windows)?$", title):
        return None
    if has_slug_term(title, ["day-and-night"]):
        return DAY_NIGHT
    if has_slug_term(title, ["light-filtering"]):
        return LIGHT_FILTERING
    if has_slug_term(title, ["blackout"]):
        return BLACKOUT
    return None


def inches(value):
    return Decimal(value.replace("-", "."))


def home_decorators_variant(slug):
    labeled = DIMENSIONS.search(slug)
    if not labeled:
        return None
    title = slug[:labeled.start()]
    family = data_class(title)
    if not family:
        return None
    order_width, order_length, actual_width, actual_length = map(inches, labeled.groups()[:4])
    deduction = Decimal("0.5" if family in {BLIND_2, BLIND_25} else "0.25")
    # Some cellular titles claim a 3/8 in. difference while the table reports 1/4 in.
    if (not (5 <= actual_width < order_width <= 100) or actual_length not in {36, 48, 64, 72, 84}
            or actual_length != order_length or order_width - actual_width != deduction):
        return False
    top_down = family in TOP_DOWN_REFERENCES and has_slug_term(title, ["top-down-bottom-up"])
    reference = TOP_DOWN_REFERENCES[family] if top_down else FAMILY_REFERENCES[family]
    return HOME_DECORATORS, labeled[5], family, reference, top_down, order_width, order_length, deduction


def reviewed_cellular_variant(slug):
    is_perfect_lift = slug.startswith("perfect-lift-window-treatment-")
    labeled = (LIFT_DIMENSIONS if is_perfect_lift else CHIC_DIMENSIONS).search(slug)
    if not labeled:
        return None
    title = slug[:labeled.start()]
    width, length = map(inches, labeled.groups()[:2])
    prefix = labeled[3]
    if is_perfect_lift:
        family, top_down, reference = LIFT_SERIES[prefix[:2]]
        code_width = Decimal(labeled[4]) + Decimal(labeled[5]) / 8
        code_length = Decimal(labeled[6])
        model = f"{prefix}{labeled[4]}{labeled[5]}{labeled[6]}0".upper()
        brand, deduction = PERFECT_LIFT, Decimal(0)
    else:
        series = next(key for key in CHIC_SERIES if prefix == key or prefix.startswith(key + "-"))
        family, top_down, reference = CHIC_SERIES[series]
        code_width, code_length = map(inches, labeled.groups()[3:5])
        divider = "-" if series == "ccsmf-i" else "X"
        model = f"{prefix.upper()}-{code_width}{divider}{code_length}"
        brand, deduction = CHICOLOGY, Decimal("0.25")
    stated_family = data_class(title)
    if (not (10 <= width <= 100) or not (24 <= length <= 96) or (width, length) != (code_width, code_length)
            or (stated_family != family and not (brand == CHICOLOGY and stated_family is None
                and family == LIGHT_FILTERING and has_slug_term(title, ["cordless"]) and title.endswith("-cellular-shade")))
            or top_down != has_slug_term(title, ["top-down-bottom-up"])):
        return False
    return brand, model, family, reference, top_down, width, length, deduction


def reviewed_chicology_variant(slug):
    roman = ROMAN_DIMENSIONS.search(slug)
    if roman:
        title = slug[:roman.start()]
        if not (title.startswith("chicology-natural-woven-") and title.endswith("-bamboo-roman-shades-for-windows")
                and has_slug_term(title, ["cordless"])):
            return False
        width, length, code_width, code_length = map(inches, (*roman.groups()[:2], *roman.groups()[4:]))
        top_down = roman[3] == "brs-tdbu-p2"
        if (width, length) != (code_width, code_length) or top_down != has_slug_term(title, ["top-down-bottom-up"]):
            return False
        prefix = "BRS.TDBU-P2" if top_down else "BRSP2"
        model = f"{prefix}-{roman[4].upper()}-{code_width}X{code_length}"
        reference = "336745190" if top_down else "336404618"
        return CHICOLOGY, model, ROMAN, reference, top_down, width, length, Decimal("0.5")

    vinyl = VINYL_DIMENSIONS.search(slug)
    if vinyl:
        title = slug[:vinyl.start()]
        if not title.startswith("chicology-cordless-vinyl-mini-blinds-") or not has_slug_term(title, ["1-in-slats"]):
            return False
        width, length = map(inches, vinyl.groups()[:2])
        prefix = vinyl[3].upper()
        code = vinyl[4]
        layout = re.fullmatch(rf"{SIZE}x{SIZE}", code)
        if layout and (width, length) == tuple(map(inches, layout.groups())):
            model = f"{prefix}-{width}X{length}"
        elif code == f"{width:02.0f}{length:02.0f}" and width == int(width) and length == int(length) and not prefix.endswith("-IM"):
            model = prefix + code
        else:
            return False
        if not has_slug_term(title, ["light-filtering", "room-darkening"]):
            return False
        reference = "328280120" if has_slug_term(title, ["light-filtering"]) else "327867684"
        return CHICOLOGY, model, VINYL, reference, False, width, length, Decimal("0.5")
    return reviewed_cellular_variant(slug)


def match(database, manifest, chicology_only=False):
    payload = manifest.with_suffix(".products.jsonl.gz")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    stats = Counter()
    classes = Counter()
    terms = ["chicology-"] if chicology_only else ["home-decorators-collection-", "perfect-lift-window-treatment-", "chicology-"]
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        for number, original, existing in sitemap_matches(db, terms):
            slug = slug_words(original)
            extra = {}
            if slug.startswith("home-decorators-collection-"):
                variant = home_decorators_variant(slug)
            elif slug.startswith("perfect-lift-window-treatment-"):
                variant = reviewed_cellular_variant(slug)
            elif slug.startswith("chicology-"):
                reviewed = reviewed_chicology_series(slug)
                if reviewed:
                    variant, extra = reviewed
                elif chicology_only:
                    variant = reviewed
                else:
                    legacy = reviewed_chicology_variant(slug)
                    variant = reviewed if legacy is None else legacy
            else:
                continue
            if not variant:
                stats["sizeOrModelNeedsReview"] += variant is False
                continue
            brand, model, family, reference, top_down, order_width, order_length, deduction = variant
            if not (5 <= order_width <= 100 and 24 <= order_length <= 96):
                stats["sizeOrModelNeedsReview"] += 1
                continue
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                stats["alreadyHasSpecifications"] += 1
                continue
            if slug_words(prior.get("brand") or brand) != slug_words(brand) or slug_words(prior.get("model") or model) != slug_words(model):
                stats["priorIdentityConflict"] += 1
                continue
            treatment_type, material = {
                BLIND_2: ("Blind", "Faux wood"), BLIND_25: ("Blind", "Faux wood"),
                VINYL: ("Blind", "Vinyl"), ROMAN: ("Roman shade", "Bamboo"),
                FAUX_WOOD: ("Blind", "Faux wood"), FAUX_WOOD_WIDE: ("Blind", "Faux wood"),
                ROLLER: ("Roller shade", "Vinyl"), ZEBRA: ("Roller shade", "Polyester"),
            }.get(family, ("Cellular shade", "Polyester"))
            facts = {
                "Dimensions": {
                    "Order width": f"{order_width} in.", "Order length": f"{order_length} in.",
                    "Finished treatment width": f"{(order_width - deduction).normalize():f} in.",
                    "Finished treatment length": f"{order_length} in.",
                    "Listed width deduction": f"{deduction} in.",
                },
                "Details": {
                    "Window treatment type": treatment_type, "Lift": "Cordless", "Material": material,
                },
            }
            slats = {BLIND_2: "2 in.", BLIND_25: "2.5 in.", VINYL: "1 in."}.get(family)
            if slats:
                facts["Dimensions"]["Slat width"] = slats
            light_control = {LIGHT_FILTERING: "Light filtering", BLACKOUT: "Blackout", DAY_NIGHT: "Day and night"}.get(family)
            if light_control:
                facts["Details"]["Light control"] = light_control
            if top_down:
                facts["Details"]["Opening direction"] = "Top down and bottom up"
            for group, fields in extra.items():
                facts[group].update(fields)
            url = f"https://www.homedepot.com/p/{original}/{number}"
            sources = [{"url": url, "provider": "Home Depot window treatment listing", "observedAt": now},
                       {"url": f"https://www.homedepot.com/p/{reference}", "provider": PROVIDER, "observedAt": now}]
            specs = [{"group": group, "name": label, "value": value}
                     for group, fact_group in facts.items() for label, value in fact_group.items()]
            product = {
                "name": original[:-(len(slug_words(model)) + 1)].replace("-", " "), "url": url, "brand": brand,
                "department": "Window Treatments", **prior, "internetNumber": str(number), "model": prior.get("model") or model,
                "sources": (sources + prior.get("sources", []))[:20], "specifications": specs,
            }
            out.write(json.dumps(product) + "\n")
            stats["matched"] += 1
            stats["fields"] += len(specs)
            classes[f"{brand} · {family}"] += 1

    if not stats["matched"]:
        raise ValueError("No uncovered blind or shade matched the documented dimensions.")
    with payload.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": stats, "types": classes, "manifest": str(manifest)}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("manifest", type=Path)
    cli.add_argument("--chicology-only", action="store_true", help="Apply the expanded Chicology series rules")
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.manifest, args.chicology_only), indent=2))
