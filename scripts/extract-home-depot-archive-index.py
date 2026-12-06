#!/usr/bin/env python3
"""Read Home Depot products, category pages, or state directories from the public ZipNum index."""

import argparse
from contextlib import ExitStack
import gzip
import io
import json
import re
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = "https://data.commoncrawl.org/cc-index/collections/"
PREFIX = b"com,homedepot)/p/"
DIRECTORY_PREFIX = b"com,homedepot)/l/"
CATEGORY_PREFIX = b"com,homedepot)/b/"
STATE_DIRECTORY = re.compile(rb"com,homedepot\)/l/[a-z]{2}/?")
SHARD = re.compile(rb"cdx-[0-9]{5}\.gz")
MAX_RANGE = 2 * 1024 * 1024


def index_path(path):
    compressed = path.with_suffix(path.suffix + ".gz")
    return compressed if path.suffix != ".gz" and not path.exists() and compressed.is_file() else path


def matching_blocks(cluster, prefix=PREFIX):
    previous = None
    started = False
    for line in cluster:
        columns = line.rstrip().split(b"\t")
        if len(columns) < 4:
            raise ValueError("Unexpected ZipNum index row")
        key = columns[0].split(b" ", 1)[0]
        if key < prefix:
            previous = columns
            continue
        if not started:
            started = True
            if previous:
                yield previous
        if not key.startswith(prefix):
            break
        yield columns
    else:
        if not started and previous:
            yield previous


def archive_ranges(blocks):
    current = None
    for shard, start, size in sorted({(row[1], int(row[2]), int(row[3])) for row in blocks}):
        if not SHARD.fullmatch(shard) or start < 0 or not 0 < size <= MAX_RANGE:
            raise ValueError("Invalid ZipNum shard or member range")
        end = start + size
        if current and shard == current[0] and start == current[2] and end - current[1] <= MAX_RANGE:
            current = (shard, current[1], end)
        else:
            if current:
                yield current
            current = (shard, start, end)
    if current:
        yield current


def recover_range(root, byte_range, prefixes):
    shard, start, next_offset = byte_range
    end, size = next_offset - 1, next_offset - start
    request = Request(root + shard.decode("ascii"), headers={"Range": f"bytes={start}-{end}"})
    with urlopen(request, timeout=40) as response:
        if response.status != 206 or not response.headers.get("Content-Range", "").startswith(f"bytes {start}-{end}/"):
            raise ValueError("Invalid archive index range response")
        compressed = response.read(size + 1)
    if len(compressed) != size:
        raise ValueError("Truncated archive index range")
    with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as archive:
        for line in archive:
            prefix = next((prefix for prefix in prefixes if line.startswith(prefix)), None)
            if not prefix:
                continue
            key, stamp, payload = line.split(b" ", 2)
            if prefix == DIRECTORY_PREFIX and not STATE_DIRECTORY.fullmatch(key):
                continue
            row = json.loads(payload)
            if row.get("status") == "200" and row.get("mime-detected") == "text/html":
                yield prefix, {**row, "urlkey": key.decode("ascii"), "timestamp": stamp.decode("ascii")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("collection", help="Crawl collection, such as CC-MAIN-2026-43")
    parser.add_argument("cluster", type=Path, help="Local .idx or .idx.gz copy of the collection's indexes/cluster.idx")
    parser.add_argument("output", type=Path)
    directory_mode = parser.add_mutually_exclusive_group()
    directory_mode.add_argument("--state-directories", action="store_true",
                                help="Return exact state-directory pages instead of product pages")
    directory_mode.add_argument("--category-pages", action="store_true",
                                help="Return retailer category pages instead of product pages")
    directory_mode.add_argument("--also-state-directories", type=Path,
                                help="Save exact state-directory pages to a separate JSONL file")
    args = parser.parse_args()
    if not re.fullmatch(r"CC-MAIN-[0-9]{4}-[0-9]{2}", args.collection):
        parser.error("Supply a Common Crawl collection ID")
    root = ROOT + args.collection + "/indexes/"
    primary = PREFIX
    if args.state_directories:
        primary = DIRECTORY_PREFIX
    elif args.category_pages:
        primary = CATEGORY_PREFIX
    destinations = {primary: args.output}
    if args.also_state_directories:
        destinations[DIRECTORY_PREFIX] = args.also_state_directories
    temporary = {prefix: path.with_suffix(path.suffix + ".partial") for prefix, path in destinations.items()}
    source = index_path(args.cluster)
    paths = [path.resolve() for path in (*destinations.values(), *temporary.values())]
    input_paths = {args.cluster.resolve(), source.resolve()}
    if len(set(paths)) != len(paths) or input_paths.intersection(paths):
        parser.error("Use separate paths for the index and each output")
    blocks = []
    open_index = gzip.open if source.suffix == ".gz" else open
    with open_index(source, "rb") as cluster:
        for prefix in destinations:
            cluster.seek(0)
            blocks.extend(matching_blocks(cluster, prefix))
    ranges = list(archive_ranges(blocks))
    counts = {prefix: 0 for prefix in destinations}
    with ExitStack() as stack:
        outputs = {prefix: stack.enter_context(path.open("w", encoding="utf-8")) for prefix, path in temporary.items()}
        for byte_range in ranges:
            for prefix, row in recover_range(root, byte_range, destinations):
                outputs[prefix].write(json.dumps(row, ensure_ascii=False) + "\n")
                counts[prefix] += 1
    for prefix, path in temporary.items():
        path.replace(destinations[prefix])
    print(json.dumps({"collection": args.collection, "blocks": len({tuple(block) for block in blocks}),
                      "requests": len(ranges), "htmlRecords": sum(counts.values()),
                      "productRecords": counts.get(PREFIX, 0), "categoryRecords": counts.get(CATEGORY_PREFIX, 0),
                      "stateDirectoryRecords": counts.get(DIRECTORY_PREFIX, 0)}))


if __name__ == "__main__":
    main()
