#!/usr/bin/env python3
"""Attach Stupell's documented format specifications to exact retailer variants."""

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

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


FAQ = "https://www.stupell.com/pages/frequently-asked-questions"
FORMAT_GUIDE = "https://www.stupell.com/products/wall-art-prints-wooden-kitchen-items-bf-659"
PROVIDER = "Stupell product format documentation"
GICLEE = {"fr", "gff", "wfr"}
FLOATER = {"ffg", "ffb", "ffl", "ffe"}
UNDER_GLASS = {"mft", "mfg", "mfb", "mfw"}
OUTDOOR_PILLOW = {"osq", "orc"}
INDOOR_PILLOW = {"sqw", "rcw"}
MODEL = re.compile(r"-([a-z][a-z0-9]{0,5})-(\d{1,6})-([a-z]{2,4})(?:-(\d{1,2})pc)?-(\d{1,3})x(\d{1,3})$", re.I)
SIZE = re.compile(r"(?<![0-9])(?:^|-)(\d{1,3})-?in-x-(\d{1,3})-?in(?=-|$)")
PIECES = re.compile(r"(?:^|-)(\d{1,2})-(?:piece|pack)(?=-|$)")


def artwork_format(code, title):
    art = has_slug_term(title, ["art-print", "wall-art", "wall-plaque", "canvas-art", "graphic-print", "poster"])
    framed = has_slug_term(title, ["framed", "floater-frame", "floating-frame", "floater-framed"])
    if art and code == "cn" and not framed and not has_slug_term(title, ["floating", "under-glass"]):
        return "Stretched canvas", {"Print surface": "Polyester canvas", "Support frame": "Wood", "Stretcher depth": "1.5 in."}
    if art and code in GICLEE and framed and not has_slug_term(title, ["under-glass", "floater", "floating"]):
        return "Framed giclée", {"Frame": "Wood", "Frame depth": "1.5 in."}
    if art and code in FLOATER and has_slug_term(title, ["floater", "floating"]):
        return "Floating-frame canvas", {"Print surface": "Polyester canvas", "Support frame": "Wood"}
    if art and code in UNDER_GLASS and framed and not has_slug_term(title, ["giclee", "floater", "floating"]):
        return "Matted framed print", {"Print surface": "Paper", "Frame": "Wood", "Cover": "PET-G plastic",
                                        "Mat": "Paper pulp board", "Hanger": "Sawtooth"}
    if art and code == "wd" and not framed and not has_slug_term(title, ["under-glass"]):
        return "MDF wall plaque", {"Print process": "Lithograph", "Backing": "MDF", "Plaque thickness": "0.5 in.",
                                    "Hanger": "Keyhole"}
    return None


def textile_format(code, title):
    if has_slug_term(title, ["pillow"]) and not has_slug_term(title, ["pillow-cover", "cover-only"]):
        facts = {"Cover material": "Polyester", "Insert material": "Polyester"}
        if code in OUTDOOR_PILLOW and has_slug_term(title, ["outdoor"]):
            return "Outdoor throw pillow", facts
        if code in INDOOR_PILLOW and not has_slug_term(title, ["outdoor"]):
            return "Indoor throw pillow", facts
    if code == "iba" and has_slug_term(title, ["bath-mat", "bathroom-floor-mat"]):
        return "Plush bathroom mat", {"Top material": "Polyester", "Fill material": "Recycled polyester",
                                       "Backing": "Styrene-butadiene rubber"}
    if code == "iaf" and has_slug_term(title, ["anti-fatigue"]):
        return "Anti-fatigue mat", {"Top material": "Polyester", "Fill material": "Recycled polyester",
                                    "Backing": "Styrene-butadiene rubber"}
    return None


def listed_facts(title, code, count, size):
    dimensions = {tuple(sorted((int(match[1]), int(match[2])))) for match in SIZE.finditer(title)}
    expected = tuple(dimension + (1 if code in FLOATER else 0) for dimension in size)
    facts = {}
    if dimensions == {expected}:
        facts["Listed outside dimensions"] = f"{expected[0]} × {expected[1]} in."
        if code in FLOATER:
            facts["Canvas dimensions before framing"] = f"{size[0]} × {size[1]} in."
    elif code not in FLOATER and dimensions and dimensions != {expected}:
        return None
    quantities = {int(value) for value in PIECES.findall(title)}
    if len(quantities) > 1 or (count and quantities and quantities != {int(count)}):
        return None
    if count and quantities == {int(count)}:
        facts["Pieces in listed set"] = count
    elif quantities == {1}:
        facts["Pieces in listed set"] = "1"
    return facts


def match(database, manifest):
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    counts = Counter()
    formats = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        db.execute("PRAGMA query_only = ON")
        for number, original, existing in sitemap_matches(db, ["stupell-industries-"]):
            slug = slug_words(original)
            identity = MODEL.search(slug)
            if not slug.startswith("stupell-industries-") or not identity:
                continue
            series, design, code, count, x, y = identity.groups()
            title = slug[:identity.start()]
            if has_slug_term(title, ["sample", "replacement", "cover-only"]):
                continue
            artwork = artwork_format(code, title)
            matched = artwork or textile_format(code, title)
            if not matched:
                counts["unverifiedFormat"] += 1
                continue
            label, factory_facts = matched
            size = tuple(sorted((int(x), int(y))))
            if not all(size):
                continue
            facts = listed_facts(title, code, count, size)
            if facts is None:
                counts["titleModelConflict"] += 1
                continue
            model = "_".join([f"{series}-{design}", code, *([f"{count}pc"] if count else []), f"{x}x{y}"])
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecs"] += 1
                continue
            if (slug_words(prior.get("brand") or "Stupell Industries") not in {"stupell", "stupell-industries", "stupell-home-decor"}
                    or slug_words(prior.get("model") or model) != slug_words(model)):
                counts["retailerRecordConflict"] += 1
                continue
            listing = f"https://www.homedepot.com/p/{original}/{number}"
            sources = [{"provider": PROVIDER, "url": FAQ, "observedAt": now}]
            if artwork:
                sources.append({"provider": "Stupell wall art construction guide", "url": FORMAT_GUIDE, "observedAt": now})
            sources.append({"provider": "Home Depot product sitemap", "url": listing, "observedAt": now})
            specifications = [{"group": "Manufacturer format", "name": name, "value": value}
                              for name, value in {"Product format": label, **factory_facts}.items()]
            specifications.extend({"group": "Retailer variant", "name": name, "value": value} for name, value in facts.items())
            name = re.sub(r"-+[a-z][a-z0-9]{0,5}-\d{1,6}-[a-z]{2,4}(?:-\d{1,2}pc)?-\d{1,3}x\d{1,3}$", "", original, flags=re.I)
            result = {"name": name.replace("-", " "), "url": listing, "brand": "Stupell Industries", "department": "Home Decor",
                      **prior, "internetNumber": str(number), "model": prior.get("model") or model,
                      "sources": (sources + prior.get("sources", []))[:20], "specifications": specifications}
            out.write(json.dumps(result, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["specificationFields"] += len(specifications)
            counts["withListedDimensions"] += "Listed outside dimensions" in facts
            formats[label] += 1
    if not counts["matched"]:
        raise ValueError("No uncovered Stupell products matched a documented format.")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "formats": formats, "manifest": str(manifest)}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.manifest), indent=2))
