#!/usr/bin/env python3
"""Convert a downloaded SerpApi US store directory to Yardwork store-locations JSONL."""

import argparse
import datetime as dt
import json
import re
from pathlib import Path

SOURCE_URL = "https://serpapi.com/home-depot-stores-us.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--observed-at", required=True, help="Time the source was downloaded, in UTC ISO format")
    args = parser.parse_args()
    observed = dt.datetime.fromisoformat(args.observed_at.replace("Z", "+00:00"))
    if observed.utcoffset() != dt.timedelta(0):
        parser.error("--observed-at must include a UTC timezone")

    seen = set()
    result = []
    for row in json.loads(args.source.read_text(encoding="utf-8")):
        store = row["store_id"].strip()
        zip_code = row["postal_code"].strip()
        address, city, state = (part.strip() for part in row["address"].rsplit(",", 2))
        if not (re.fullmatch(r"[0-9]{1,4}", store) and re.fullmatch(r"[0-9]{5}", zip_code)
                and re.fullmatch(r"[A-Z]{2}", state) and address and city):
            raise ValueError(f"Invalid store directory record: {row}")
        store = store.zfill(4)
        if store in seen:
            raise ValueError(f"Duplicate store number: {store}")
        seen.add(store)
        result.append({
            "store": store, "zip": zip_code, "address": address, "city": city, "state": state,
            "source": {"provider": "SerpApi store directory", "url": SOURCE_URL,
                       "observedAt": observed.isoformat().replace("+00:00", "Z")},
        })
    if not result:
        raise ValueError("Store directory is empty")
    with args.output.open("w", encoding="utf-8") as output:
        for row in result:
            output.write(json.dumps(row, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
