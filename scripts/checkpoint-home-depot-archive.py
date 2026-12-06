#!/usr/bin/env python3
"""Prepare an import manifest from Home Depot product or stock captures."""

import argparse
from collections import Counter
from contextlib import closing
import datetime as dt
import gzip
import hashlib
import json
from pathlib import Path
import sqlite3


def checkpoint(database, capture, directory, provider="Common Crawl"):
    complete, _, unfinished = capture.read_bytes().rpartition(b"\n")
    counts = Counter()
    candidates = {}
    for line in complete.splitlines():
        counts["completeRows"] += 1
        product = json.loads(line)
        if not product["specifications"]:
            counts["withoutSpecifications"] += 1
            continue
        number = product["internetNumber"]
        observed_at = max(dt.datetime.fromisoformat(source["observedAt"]) for source in product["sources"])
        if number in candidates:
            counts["duplicateRows"] += 1
            if candidates[number][0] >= observed_at:
                continue
        candidates[number] = (observed_at, product, line)

    selected = []
    months = Counter()
    departments = Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("BEGIN")
        for number, (observed_at, product, line) in candidates.items():
            record = db.execute(
                "SELECT observed_at, json_array_length(product, '$.specifications') FROM product_details WHERE id = ?",
                (int(number),),
            ).fetchone()
            if record and record[1]:
                counts["alreadyHasSpecifications"] += 1
            elif record and record[0] > int(observed_at.timestamp() * 1000):
                counts["newerCatalogRecord"] += 1
            else:
                selected.append(line)
                counts["specificationFields"] += len(product["specifications"])
                counts["documentLinks"] += len(product.get("documents", []))
                departments[product.get("department") or "Unknown"] += 1
                months[observed_at.strftime("%Y-%m")] += 1

    return {
        "manifest": package(selected, directory, provider, "products"),
        "products": len(selected),
        "unfinishedBytes": len(unfinished),
        **counts,
        "captureMonths": dict(sorted(months.items())),
        "departments": dict(sorted(departments.items())),
    }


def package(rows, directory, provider, kind):
    if not rows:
        return None
    now = dt.datetime.now(dt.timezone.utc)
    stamp = now.strftime("%Y-%m-%d-%H%M%S-%f")
    directory.mkdir(parents=True, exist_ok=True)
    prefix = "archive-checkpoint" if provider == "Common Crawl" else "catalog-checkpoint"
    output = directory / f"{prefix}-{kind}-{stamp}.jsonl.gz"
    payload = gzip.compress(b"\n".join(rows) + b"\n", mtime=0)
    output.write_bytes(payload)
    manifest = directory / f"{prefix}-import-{stamp}.json"
    manifest.write_text(json.dumps({
        "provider": provider,
        "deliveredAt": now.isoformat(timespec="seconds").replace("+00:00", "Z"),
        "files": [{"kind": kind, "path": output.name, "sha256": hashlib.sha256(payload).hexdigest()}],
    }, indent=2) + "\n", encoding="utf-8")
    return str(manifest)


def identity_checkpoint(database, captures, directory, provider):
    counts = Counter()
    candidates = {}
    known_skus = {}
    for capture in captures:
        complete, _, unfinished = capture.read_bytes().rpartition(b"\n")
        counts["unfinishedBytes"] += len(unfinished)
        for line in complete.splitlines():
            product = json.loads(line)
            if product["specifications"] or product.get("documents") or product.get("fixtureMounting") or product.get("bagYield"):
                raise ValueError(f"Technical product record found in identity capture {capture}")
            number, sku = product["internetNumber"], product.get("storeSku")
            if sku:
                known_skus.setdefault(number, set()).add(sku)
            observed_at = max(dt.datetime.fromisoformat(source["observedAt"]) for source in product["sources"])
            priority = bool(sku), observed_at
            if number not in candidates or priority > candidates[number][0]:
                candidates[number] = (priority, product, line)

    selected = []
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("BEGIN")
        has_details = db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'product_details'").fetchone()
        for number, (_, product, line) in candidates.items():
            if len(known_skus.get(number, ())) > 1:
                counts["conflictingStoreSkus"] += 1
                continue
            prior = db.execute("SELECT store_sku, model FROM product_details WHERE id = ?", (int(number),)).fetchone() if has_details else None
            if prior and (prior[0] or not product.get("storeSku")):
                counts["alreadyKnown"] += 1
                continue
            if prior and prior[1] and product.get("model") and prior[1].casefold() != product["model"].casefold():
                counts["conflictingModels"] += 1
                continue
            selected.append(line)
            counts["missingStoreSku" if prior else "missingDetails"] += 1
            counts["withStoreSku"] += bool(product.get("storeSku"))
    return {"manifest": package(selected, directory, provider, "product-identities"),
            "candidates": len(candidates), "products": len(selected), **counts}


def stock_checkpoint(database, captures, directory, provider):
    candidates = {}
    conflicts = set()
    counts = Counter()
    for capture in captures:
        complete, _, unfinished = capture.read_bytes().rpartition(b"\n")
        counts["unfinishedBytes"] += len(unfinished)
        for line in complete.splitlines():
            row = json.loads(line)
            observed_at = dt.datetime.fromisoformat(row["source"]["observedAt"])
            key = int(row["internetNumber"]), row["store"], row["zip"], row["channel"], int(observed_at.timestamp() * 1000)
            value = row.get("quantity"), row["availability"]
            if key in candidates:
                if candidates[key][0] != value:
                    conflicts.add(key)
                continue
            candidates[key] = value, line

    selected = []
    stores = set()
    listings = set()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("BEGIN")
        has_history = db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'store_observation_history'").fetchone()
        for key, (value, line) in candidates.items():
            if key in conflicts:
                continue
            if has_history:
                prior = db.execute("""SELECT observation FROM store_observation_history
                    WHERE id = ? AND store = ? AND zip = ? AND channel = ? AND recorded_at = ?""", key).fetchone()
                if prior:
                    existing = json.loads(prior[0])
                    counts["existing"] += 1
                    counts["existingConflicts"] += value != (existing.get("quantity"), existing["availability"])
                    continue
            selected.append(line)
            counts["positiveCounts"] += (value[0] or 0) > 0
            listings.add(key[0])
            stores.add(key[1])
    return {"manifest": package(selected, directory, provider, "stores"), "stockChecks": len(selected),
            "listings": len(listings), "stores": len(stores), "captureConflicts": len(conflicts), **counts}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("captures", nargs="+", type=Path)
    kind = parser.add_mutually_exclusive_group()
    kind.add_argument("--identities", action="store_true", help="Package only verified product identities and Store SKUs")
    kind.add_argument("--stores", action="store_true", help="Package exact dated store checks and skip conflicts")
    parser.add_argument("--output-directory", type=Path)
    parser.add_argument("--provider", default="Common Crawl", help="Provider to record on the batch delivery")
    args = parser.parse_args()
    directory = args.output_directory or args.captures[0].parent
    if args.identities:
        result = identity_checkpoint(args.database, args.captures, directory, args.provider)
    elif args.stores:
        result = stock_checkpoint(args.database, args.captures, directory, args.provider)
    else:
        if len(args.captures) != 1:
            parser.error("Use --identities or --stores when checkpointing more than one capture file")
        result = checkpoint(args.database, args.captures[0], directory, args.provider)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
