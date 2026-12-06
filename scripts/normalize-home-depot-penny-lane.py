#!/usr/bin/env python3
"""Prepare Yardwork imports from a pinned, public Penny Lane snapshot."""

import argparse
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
import gzip
import hashlib
from importlib import import_module
import json
import math
from pathlib import Path
import re
import sqlite3


archive = import_module("match-home-depot-common-crawl")
PROVIDER = "Home Depot store observations via Penny Lane"
POSITIVE_STOCK_STATUSES = {"ACTIVE", "IN_SEASON", "CLEARANCE"}
SNAPSHOT_URL = re.compile(
    r"https://raw\.githubusercontent\.com/BaesTheorem/penny-lane/[0-9a-f]{40}/data/site\.json"
)


def comparable(text):
    return " ".join(re.findall(r"[\w]+", archive.clean(text, 300).casefold()))


def store_directory(database, stores):
    locations = {}
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for row in stores:
            if row.get("retailer") != "homedepot":
                continue
            store = row.get("store_id")
            name = archive.clean(row.get("name"), 160)
            if not isinstance(store, str) or not re.fullmatch(r"[0-9]{4}", store) or not name:
                raise ValueError("A Home Depot store must have its original four-digit number and name")
            found = db.execute("SELECT location FROM store_location WHERE store = ?", (store,)).fetchone()
            if not found or store in locations:
                raise ValueError(f"Missing or duplicate directory entry for store {store}")
            location = json.loads(found[0])
            if any(not comparable(row.get(field)) or comparable(row.get(field)) != comparable(location.get(field))
                   for field in ("address", "city", "state")):
                raise ValueError(f"The published address does not match store {store} in the catalog")
            locations[store] = (location["zip"], name)
    if not locations:
        raise ValueError("The snapshot has no verified Home Depot stores")
    return locations


def valid_epoch(stamp):
    return type(stamp) in (int, float) and math.isfinite(stamp) and stamp > 0


def utc(stamp):
    return datetime.fromtimestamp(stamp, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def normalize(snapshot, database, source_url):
    published = snapshot["meta"]["generated_at"]
    if not valid_epoch(published):
        raise ValueError("The snapshot must include its publication timestamp")
    locations = store_directory(database, snapshot["stores"])
    identities = []
    checks = []
    counts = Counter()
    for key, item in snapshot["items"].items():
        if not key.startswith("homedepot/"):
            continue
        counts["sourceItems"] += 1
        url = archive.public_url(item.get("url"))
        number = archive.listing_id(url)
        name = archive.clean(item.get("name"), 500)
        if (item.get("retailer") != "homedepot" or not number or item.get("item_id") != number
                or key != f"homedepot/{number}" or not name):
            counts["unverifiedProducts"] += 1
            continue
        identity = {"internetNumber": number, "url": url, "name": name, "specifications": [],
                    "sources": [{"provider": PROVIDER, "url": source_url,
                                 "observedAt": utc(published), "timeBasis": "published"}]}
        brand = archive.clean(item.get("brand"), 160)
        model = archive.clean(item.get("model"), 120)
        sku = archive.clean(item.get("sku"), 32)
        upc = archive.clean(item.get("upc"), 32)
        for field, value in (("brand", brand), ("model", model)):
            if value and value.casefold() not in {"n/a", "null", "none"}:
                identity[field] = value
        if re.fullmatch(r"[0-9]{1,16}", sku) and sku.strip("0"):
            identity["storeSku"] = sku
        if re.fullmatch(r"[0-9]{8,14}", upc) and upc.strip("0"):
            identity["upc"] = upc
        identities.append(identity)

        observations = {}
        for store, stamp, _, _, quantity, status in item["history"]:
            if (store not in locations or not valid_epoch(stamp) or stamp > math.ceil(published)
                    or type(stamp) is not int):
                raise ValueError(f"Invalid published history scope or time for product {number}")
            if (store, stamp) in observations and observations[(store, stamp)] != (stamp, quantity, status):
                # History rounds to a second. A disagreement within that second leaves the count unknown.
                observations[(store, stamp)] = (stamp, None, None)
                counts["roundedConflicts"] += 1
            else:
                observations[(store, stamp)] = (stamp, quantity, status)
        for store, latest in item["stores"].items():
            stamp = latest["ts"]
            if store not in locations or not valid_epoch(stamp) or stamp > published:
                raise ValueError(f"Invalid latest observation scope or time for product {number}")
            observations[(store, round(stamp))] = (stamp, latest.get("qty"), latest.get("store_status"))

        for (store, _), (stamp, quantity, status) in observations.items():
            zip_code, name = locations[store]
            # The publisher also emits zero when the retailer omits a quantity.
            positive = type(quantity) is int and quantity > 0 and status in POSITIVE_STOCK_STATUSES
            check = {"internetNumber": number, "store": store, "zip": zip_code, "channel": "in-store",
                     "availability": "in-stock" if positive else "unknown",
                     "source": {"provider": PROVIDER, "url": source_url, "observedAt": utc(stamp), "storeName": name}}
            if positive:
                check["quantity"] = quantity
            counts["positiveChecks" if positive else "unknownChecks"] += 1
            checks.append(check)
    return identities, checks, counts


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("snapshot", type=Path)
    cli.add_argument("source_url", help="Immutable public GitHub snapshot URL")
    cli.add_argument("output_directory", type=Path)
    cli.add_argument("--after-snapshot", type=Path, help="Keep checks after a previously imported snapshot's publication second")
    args = cli.parse_args()
    if not SNAPSHOT_URL.fullmatch(args.source_url):
        cli.error("Supply the public site's data/site.json URL with a full GitHub commit SHA")
    snapshot = json.loads(args.snapshot.read_bytes())
    identities, checks, counts = normalize(snapshot, args.database, args.source_url)
    revision = args.source_url.split("/")[-3][:12]
    if args.after_snapshot:
        previous = json.loads(args.after_snapshot.read_bytes())["meta"]["generated_at"]
        if not valid_epoch(previous) or previous >= snapshot["meta"]["generated_at"]:
            cli.error("The previous snapshot must have an earlier publication timestamp")
        cutoff = math.ceil(previous)
        total = len(checks)
        # History rounds timestamps to seconds. Leave the prior publication second in its original snapshot.
        checks = [row for row in checks if datetime.fromisoformat(row["source"]["observedAt"]).timestamp() > cutoff]
        checked = {row["internetNumber"] for row in checks}
        identities = [row for row in identities if row["internetNumber"] in checked]
        counts["discardedPriorChecks"] = total - len(checks)
        counts["positiveChecks"] = sum(row.get("quantity", 0) > 0 for row in checks)
        counts["unknownChecks"] = len(checks) - counts["positiveChecks"]
        revision += f"-after-{cutoff}"
    if not checks:
        cli.error("The snapshot contains no verified observations")
    output = args.output_directory
    output.mkdir(parents=True, exist_ok=True)
    files = []
    for kind, rows in (("product-identities", identities), ("stores", checks)):
        target = output / f"penny-lane-{revision}-{kind}.jsonl.gz"
        lines = (json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows)
        payload = gzip.compress(("\n".join(lines) + "\n").encode("utf-8"), mtime=0)
        target.write_bytes(payload)
        files.append({"kind": kind, "path": target.name, "sha256": hashlib.sha256(payload).hexdigest()})
    manifest = output / f"penny-lane-{revision}-import.json"
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": utc(snapshot["meta"]["generated_at"]),
                                    "files": files}, indent=2) + "\n")
    print(json.dumps({"manifest": str(manifest), "stores": len({row["store"] for row in checks}),
                      "products": len(identities), "checks": len(checks), **counts}))


if __name__ == "__main__":
    main()
