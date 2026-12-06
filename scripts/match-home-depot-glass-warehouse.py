#!/usr/bin/env python3
"""Match Glass Warehouse glass enclosure models and published installation dimensions."""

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
from typing import NamedTuple

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


BRAND = "Glass Warehouse"
PROVIDER = "Glass Warehouse enclosure specifications"
SITE = "https://glasswarehouse.us"
MANUALS = SITE + "/pages/installation-manual"
MEASUREMENT_GUIDE = "https://showerdesigner.glasswarehouse.us/steps/enclosure_type"
ECLIPSE_GUIDE = SITE + "/wp-content/uploads/2022/01/GW-SLD-round-slider-user-guide_D.pdf#page=5"
ASTRO_GUIDE = SITE + "/wp-content/uploads/2022/04/Astro_SQSLD_SquareSlider_InstallGuide_D.pdf#page=5"
FINISHES = {
    "bb": ("Brushed Bronze", ("brushed-bronze",)),
    "bn": ("Brushed Nickel", ("brushed-nickel",)),
    "ch": ("Chrome", ("chrome",)),
    "mb": ("Matte Black", ("matte-black",)),
    "orb": ("Oil Rubbed Bronze", ("oil-rubbed-bronze",)),
    "pb": ("Polished Brass", ("polished-brass", "poilished-brass")),
    "pn": ("Polished Nickel", ("polished-nickel",)),
    "sb": ("Satin Brass", ("satin-brass",)),
}


class Family(NamedTuple):
    name: str
    product: str
    layout: str
    action: str
    bathtub: bool = False


SERIES = {
    "wh": Family("Illume", "illume-shower-wall-hinge-door", "Alcove", "Wall hinged"),
    "gh": Family("Halo", "halo-shower-glass-hinge-door", "Alcove", "Glass hinged"),
    "90-wh": Family("Illume", "illume-shower-90-wall-hinge-door", "90-degree corner", "Wall hinged"),
    "90-gh": Family("Halo", "halo-shower-90-glass-hinge-door", "90-degree corner", "Glass hinged"),
    "ghf": Family("Stellar", "stellar-shower-3-panel-inline-glass-hinge-door", "Three-panel inline", "Glass hinged"),
    "tbwh": Family("Umbra", "umbra-shower-towel-bar-wall-hinge-door", "Alcove", "Wall hinged"),
    "tbgh": Family("Mimas", "mimas-shower-towel-bar-glass-hinge-door", "Alcove", "Glass hinged"),
    "sfp": Family("Vela", "vela-shower-single-fixed-panel", "Single fixed panel", "Fixed"),
    "bf": Family("Vela", "vela-bathtub-single-fixed-panel", "Single fixed panel", "Fixed", True),
    "b-wh": Family("Illume", "illume-bathtub-wall-hinge-door", "Alcove", "Wall hinged", True),
    "b-gh": Family("Halo", "halo-bathtub-glass-hinge-door", "Alcove", "Glass hinged", True),
    "sld": Family("Eclipse", "eclipse-shower-round-slider-door", "Alcove", "Sliding"),
    "sqsld": Family("Astro", "astro-shower-square-slider-door", "Alcove", "Sliding"),
}
MEASURE = r"\d{2,3}(?:-\d{1,2})?"
DIMENSIONS = re.compile(
    rf"(?<!\d)-({MEASURE})-in(?:-w)?-x-(?:({MEASURE})-in-d-x-)?({MEASURE})-in(?:-h)?-"
)
RANGED_SIZE = re.compile(rf"(?<!\d)-({MEASURE})-in(?:-x|-to)?-({MEASURE})-in(?:-w)?-x-({MEASURE})-in(?:-h)?-")
MODEL = re.compile(rf"-((?:gw-)?({'|'.join(sorted(SERIES, key=len, reverse=True))})-([0-9-]+)-({'|'.join(FINISHES)}))$")
SLIDER_LIMITS = {48: 44, 52: 48, 56: 52, 60: 56, 64: 60, 68: 64, 72: 68}
EXACT_RETAIL_MODELS = {
    "301655194": "GW-WH-60-CH", "310570243": "GW-GH-60-PB", "308177985": "GW-SFP-60-SB",
    "318020321": "TBGH-31-75-MB", "312661034": "GW-SLD-64-MB", "317369843": "SQSLD-52-SB",
    "339655992": "WH-60-46.5-PN", "341884385": "GH-60-34-PN",
}


def number(text):
    return Decimal(text.replace("-", "."))


def inches(value):
    return f"{Decimal(value).normalize():f} in."


def identify(slug):
    if not slug.startswith("glass-warehouse-"):
        return None
    model = MODEL.search(slug)
    if not model:
        return None
    title = slug[:model.start()]
    identifier, family_code, model_dimensions, finish = model.groups()
    ranged = RANGED_SIZE.search(title)
    size = DIMENSIONS.search(title)
    if ranged and family_code in {"sld", "sqsld"}:
        low, width, height = map(number, ranged.groups())
        depth = None
        width_code, depth_code = ranged[2], None
        if SLIDER_LIMITS.get(width) != low:
            return None
    elif size:
        width_code, depth_code, height_code = size.groups()
        width, height = number(width_code), number(height_code)
        depth = number(depth_code) if depth_code else None
    else:
        return None
    # Some retailer corner model aliases omit the 90 prefix. Require both listed sides.
    if depth is not None and family_code in {"wh", "gh"}:
        family_code = "90-" + family_code
    series = SERIES[family_code]
    if model_dimensions != "-".join(code for code in (width_code, depth_code) if code):
        return None
    if not (10 <= width <= 125 and height == (Decimal("58.25") if series.bathtub else 78)):
        return None
    if not has_slug_term(title, ["frameless"]) or not has_slug_term(title, ["shower", "tub", "bathtub"]):
        return None
    if series.bathtub != has_slug_term(title, ["tub", "bathtub"]):
        return None
    corner = series.layout == "90-degree corner"
    if corner != has_slug_term(title, ["corner"]) or (corner and not (24 <= (depth or 0) <= 80)):
        return None
    if series.action == "Fixed" and (depth is not None or not has_slug_term(title, ["fixed"])):
        return None
    if series.action == "Sliding" and (depth is not None or not has_slug_term(title, ["sliding"]) or width not in SLIDER_LIMITS):
        return None
    if series.layout == "Three-panel inline" and not has_slug_term(title, ["inline", "in-line"]):
        return None
    if family_code in {"tbgh", "tbwh"} and not has_slug_term(title, ["towel-bar"]):
        return None
    known_series = {row.name for row in SERIES.values()}
    other_series = [name.lower() for name in known_series if name != series.name]
    if has_slug_term(title, other_series):
        return None
    finish_name, finish_aliases = FINISHES[finish]
    named_finishes = {key for key, (_, names) in FINISHES.items() if has_slug_term(title, names)}
    if named_finishes and named_finishes != {finish}:
        return None
    return series, identifier, width, height, depth, finish_name, bool(finish_aliases and finish in named_finishes)


def specifications(series, identifier, width, height, depth, finish, finish_confirmed):
    details = {
        "Series": series.name, "Enclosure layout": series.layout, "Door operation": series.action,
        "Installation location": "Bathtub" if series.bathtub else "Shower", "Frame type": "Frameless",
        "Glass material": "Tempered safety glass", "Glass treatment": "EnduroShield on both sides",
        "Hardware finish": finish,
    }
    if not finish_confirmed:
        details["Hardware finish basis"] = "Manufacturer finish code in retailer model"
    dimensions = {"Listed width": inches(width), "Listed height": inches(height), "Nominal glass thickness": inches("0.375")}
    if depth is not None:
        dimensions["Listed return depth"] = inches(depth)
    fields = {"Manufacturer family": details, "Retailer model dimensions": dimensions}
    if series.action == "Sliding":
        fields["Finished opening"] = {
            "Width check": "Sliding range", "Minimum opening width": inches(SLIDER_LIMITS[width]),
            "Maximum opening width": inches(width),
            "Product-page minimum threshold width": inches("2.125" if series.name == "Astro" else "2.75"),
            "Installation manual minimum threshold width": inches("2" if series.name == "Astro" else "2.75"),
        }
    elif series.layout == "Single fixed panel":
        fields["Finished opening"] = {
            "Width check": "Fixed panel clearance", "Nominal panel width": inches(width),
            "Recommended walkthrough width": inches(24),
        }
    elif series.layout == "Alcove" and not series.bathtub:
        fields["Finished opening"] = {"Width check": "Hinged order width", "Order width": inches(width)}
    if identifier:
        details["Model identifier in listing URL"] = identifier.upper()
    return fields


def run(database, manifest):
    payload = manifest.with_suffix(".products.jsonl.gz")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    stats, categories = Counter(), Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        for number_id, original, saved in sitemap_matches(db, ["glass-warehouse-"]):
            variant = identify(slug_words(original))
            if not variant:
                stats["unmatchedOrOutOfScope"] += 1
                continue
            prior = json.loads(saved) if saved else {}
            if prior.get("specifications"):
                stats["alreadyHasSpecifications"] += 1
                continue
            series, identifier, width, height, depth, finish, confirmed = variant
            if slug_words(prior.get("brand") or BRAND) != slug_words(BRAND) or slug_words(prior.get("model") or identifier) != identifier:
                stats["priorIdentityConflict"] += 1
                continue
            number_id = str(number_id)
            model = prior.get("model") or EXACT_RETAIL_MODELS.get(number_id)
            if model and slug_words(model) != identifier:
                stats["reviewedModelConflict"] += 1
                continue
            fields = specifications(series, None if model else identifier, width, height, depth, finish, confirmed)
            url = f"https://www.homedepot.com/p/{original}/{number_id}"
            guide = {"Eclipse": ECLIPSE_GUIDE, "Astro": ASTRO_GUIDE}.get(series.name, MANUALS)
            docs = [{"name": f"{series.name} installation guide" if guide != MANUALS else f"{series.name} installation guide directory",
                     "url": guide}]
            if "Finished opening" in fields:
                docs.append({"name": "Finished shower opening measurement guide", "url": MEASUREMENT_GUIDE})
                stats["usableWidthChecks"] += 1
            specs = [{"group": group, "name": label, "value": value}
                     for group, entries in fields.items() for label, value in entries.items()]
            sources = [
                {"url": url, "provider": "Home Depot exact enclosure listing", "observedAt": now},
                {"url": f"{SITE}/products/{series.product}", "provider": "Glass Warehouse family specifications", "observedAt": now},
            ]
            product = {
                "name": original[:-(len(identifier) + 1)].replace("-", " "), "url": url,
                "brand": BRAND, "department": "Bath", **prior, "internetNumber": number_id,
                **({"model": model} if model else {}), "specifications": specs,
                "documents": (docs + prior.get("documents", []))[:30], "sources": (sources + prior.get("sources", []))[:20],
            }
            out.write(json.dumps(product) + "\n")
            stats["matched"] += 1
            stats["fields"] += len(specs)
            categories[f"{series.name} · {series.layout} · {'Bathtub' if series.bathtub else 'Shower'}"] += 1

    if not stats["matched"]:
        raise ValueError("No uncovered Glass Warehouse enclosures matched the supported model families.")
    with payload.open("rb") as stream:
        sha = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": sha},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": stats, "categories": categories, "manifest": str(manifest)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    print(json.dumps(run(args.database, args.manifest), indent=2))
