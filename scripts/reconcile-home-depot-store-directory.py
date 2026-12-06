#!/usr/bin/env python3
"""Reconcile dated Home Depot directory cards against existing store identities."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from importlib.util import module_from_spec, spec_from_file_location


def address_normalizer():
    spec = spec_from_file_location("archive_labels", Path(__file__).with_name("normalize-home-depot-archive-store-labels.py"))
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.address_words


address_words = address_normalizer()


def address_key(state, row):
    return state, row["zip"], address_words(row["city"]), address_words(row["address"])


def reconcile(database, capture, manifest, report, confirm_existing=False):
    data = json.loads(capture.read_text(encoding="utf-8"))
    observed = datetime.fromisoformat(data["observedAt"].replace("Z", "+00:00"))
    if observed.utcoffset() != timezone.utc.utcoffset(None):
        raise ValueError("Use the capture time in UTC.")
    by_address = defaultdict(list)
    by_store = {}
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for (location,) in db.execute("SELECT location FROM store_location"):
            row = json.loads(location)
            by_address[address_key(row["state"], row)].append(row)
            by_store[row["store"]] = row

    updates, counts, unmatched_cards, missing_by_state = {}, {}, [], {}
    reviewed_changes = []
    seen_states = set()
    for group in data["directories"]:
        state = group["state"]
        url = group["url"]
        if state in seen_states or not re.fullmatch(r"[A-Z]{2}", state) or url != f"https://www.homedepot.com/l/{state}":
            raise ValueError(f"Invalid or duplicate Home Depot directory for {state}")
        seen_states.add(state)
        stats, visited, matched = Counter(), set(), set()
        for card in group["cards"]:
            key = address_key(state, card)
            if key in visited:
                raise ValueError(f"Duplicate directory address for {state}: {card['address']}")
            visited.add(key)
            stats["cards"] += 1
            matching = by_address.get(key, [])
            if not matching and card.get("storeUrl") and card.get("addressChangeSource"):
                store = card["store"]
                previous = by_store.get(store)
                url_pattern = rf"https://www\.homedepot\.com/l/[^/]+/{state}/[^/]+/{card['zip']}/{store}"
                if (not previous or not re.fullmatch(r"\d{4}", store)
                        or not re.fullmatch(r"\d{5}", card["zip"]) or not re.fullmatch(url_pattern, card["storeUrl"])
                        or not card["addressChangeSource"].startswith("https://")
                        or address_key(state, card)[:3] != address_key(previous["state"], previous)[:3]
                        or not key[3] or key[3][0] != address_words(previous["address"])[0] or not key[3][0].isdigit()):
                    raise ValueError(f"Reviewed address change does not identify the existing location for store {store}")
                reviewed_changes.append({"store": store, "previousAddress": previous["address"], "address": card["address"],
                                         "storeUrl": card["storeUrl"], "addressChangeSource": card["addressChangeSource"]})
                updates[store] = {**previous, "address": card["address"], "label": card["label"].strip(), "source": {
                    "provider": "Home Depot store page", "url": card["storeUrl"], "observedAt": data["observedAt"],
                }}
                updates[store].pop("labelSource", None)
                matched.add(store)
                stats["reviewedAddressChange"] += 1
                continue
            if len(matching) != 1:
                stats["ambiguousAddress" if matching else "newOrChangedAddress"] += 1
                unmatched_cards.append({"state": state, "url": url, **card})
                continue
            row = matching[0]
            matched.add(row["store"])
            retailer_sourced = any(row.get(field, {}).get("url", "").startswith("https://www.homedepot.com/l/")
                                   for field in ("source", "labelSource"))
            if row.get("label") and (not confirm_existing or retailer_sourced):
                stats["alreadyNamed"] += 1
                continue
            label = card["label"].strip()
            if not label or len(label) > 160:
                stats["invalidLabel"] += 1
                continue
            updates[row["store"]] = {**row, "label": label, "labelSource": {
                "provider": group.get("provider", "Home Depot state store directory"),
                "url": url, "observedAt": group.get("observedAt", data["observedAt"]),
            }}
            stats["namesConfirmed" if row.get("label") else "newNames"] += 1
        counts[state] = dict(stats)
        missing_by_state[state] = sorted(row["store"] for key, rows in by_address.items() if key[0] == state
                                         for row in rows if row["store"] not in matched and not row.get("label"))

    payload = manifest.with_suffix(".store-locations.jsonl")
    with payload.open("w", encoding="utf-8") as output:
        for store in sorted(updates):
            output.write(json.dumps(updates[store], ensure_ascii=False) + "\n")
    if not updates:
        raise ValueError("No store names matched an existing unnamed location.")
    with payload.open("rb") as output:
        sha256 = hashlib.file_digest(output, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "Home Depot state store directory", "deliveredAt": data["observedAt"], "files": [
        {"kind": "store-locations", "path": payload.name, "sha256": sha256},
    ]}, indent=2) + "\n", encoding="utf-8")
    names_confirmed = sum(group.get("namesConfirmed", 0) for group in counts.values())
    result = {"storesNamed": len(updates) - names_confirmed, "existingNamesConfirmed": names_confirmed,
              "updatedLocations": len(updates), "stateResults": counts, "unmatchedCards": unmatched_cards,
              "reviewedAddressUpdates": reviewed_changes,
              "unnamedStoresWithoutAddressMatch": missing_by_state}
    report.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"updatedLocations": len(updates), "existingNamesConfirmed": names_confirmed,
                      "states": len(counts), "unmatchedCards": len(unmatched_cards)}))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("capture", type=Path)
    cli.add_argument("manifest", type=Path)
    cli.add_argument("report", type=Path)
    cli.add_argument("--confirm-existing-names", action="store_true", help="Add retailer name evidence to third-party records")
    args = cli.parse_args()
    reconcile(args.database, args.capture, args.manifest, args.report, args.confirm_existing_names)
