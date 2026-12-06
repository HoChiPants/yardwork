#!/usr/bin/env python3
"""Join reviewed BEHR specialty paint specifications to exact retail variants."""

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


MODEL = re.compile(r"-(\d{3,4})(01|04|05)$")
CONTAINERS = {"01": ("1-gal", "1 gal"), "04": ("1-qt", "1 qt"), "05": ("5-gal", "5 gal")}
NON_PAINT_SIZES = ["sample", "pack", "bundle", "kit", "aerosol"]


def reviewed_profiles(filename):
    profiles = {}
    for profile in json.loads(filename.read_text(encoding="utf-8")):
        for base, tint in profile["bases"].items():
            if base in profiles or not re.fullmatch(r"\d{3,4}", base):
                raise ValueError(f"Invalid or repeated BEHR tint base {base}")
            profiles[base] = (profile, tint)
    if not profiles:
        raise ValueError("No reviewed BEHR profiles were supplied")
    return profiles


def title_matches(label, size, profile):
    prefixes = [f"behr-{prefix}-{size}-" if prefix else f"behr-{size}-" for prefix in profile["prefixes"]]
    return (
        label.startswith(tuple(prefixes))
        and all(has_slug_term(label, alternatives) for alternatives in profile["terms"])
        and not has_slug_term(label, NON_PAINT_SIZES + profile.get("exclude", []))
    )


def assemble_product(number, original, prior, model, base, tint, container, profile, observed):
    url = f"https://www.homedepot.com/p/{original}/{number}"
    sources = [
        {"provider": evidence["name"], "url": evidence["url"], "observedAt": observed}
        for evidence in profile["evidence"]
    ]
    sources.append({"provider": "Home Depot paint variant", "url": url, "observedAt": observed})
    sources_by_url = {source["url"]: source for source in sources}
    for source in prior.get("sources", []):
        sources_by_url.setdefault(source["url"], source)
    documents_by_url = {document["url"]: document for document in prior.get("documents", [])}
    for evidence in profile["evidence"]:
        documents_by_url.setdefault(evidence["url"], {"name": evidence["name"], "url": evidence["url"]})
    facts = {"Paint line": profile["line"], "Tint base": f"{base} · {tint}", **profile["specifications"]}
    specifications = [{"group": "Paint technical data", "name": name, "value": value} for name, value in facts.items()]
    specifications.append({"group": "Retailer container", "name": "Nominal container size", "value": container})
    return {
        "name": original.rsplit("-", 1)[0].replace("-", " "), "brand": "BEHR", "department": "Paint", **prior,
        "internetNumber": str(number), "model": model, "url": url, "specifications": specifications,
        "sources": list(sources_by_url.values())[:20], "documents": list(documents_by_url.values())[:50],
    }


def match(database, review, manifest):
    profiles = reviewed_profiles(review)
    statistics = Counter()
    by_line = Counter()
    by_base = Counter()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, gzip.open(
        payload, "wt", encoding="utf-8"
    ) as output:
        db.executescript("PRAGMA query_only = ON; PRAGMA temp_store = MEMORY;")
        for number, original, recorded in sitemap_matches(db, ["behr-"]):
            slug = slug_words(original)
            identity = MODEL.search(slug)
            if not identity or identity[1] not in profiles or not slug.startswith("behr-"):
                continue
            base, package = identity.groups()
            profile, tint = profiles[base]
            size, container = CONTAINERS[package]
            if not title_matches(slug[:identity.start()], size, profile):
                statistics["titleMismatch"] += 1
                continue
            prior = json.loads(recorded) if recorded else {}
            if prior.get("specifications"):
                statistics["alreadyHasSpecs"] += 1
                continue
            model = base + package
            brand = slug_words(prior.get("brand") or "BEHR")
            if (brand != "behr" and not brand.startswith("behr-")) or (prior.get("model") or model) != model:
                statistics["identityConflict"] += 1
                continue
            product = assemble_product(number, original, prior, model, base, tint, container, profile, now)
            output.write(json.dumps(product, ensure_ascii=False) + "\n")
            statistics["products"] += 1
            statistics["specificationFields"] += len(product["specifications"])
            by_line[profile["line"]] += 1
            by_base[base] += 1
    if not statistics["products"]:
        raise ValueError("No exact, uncovered BEHR listings matched these profiles.")
    with payload.open("rb") as data:
        digest = hashlib.file_digest(data, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "BEHR specialty paint specifications", "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": statistics, "byLine": by_line, "byBase": by_base, "manifest": str(manifest)}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("reviewed_profiles", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.reviewed_profiles, args.manifest), indent=2))
