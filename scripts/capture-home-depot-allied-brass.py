#!/usr/bin/env python3
"""Capture the public Allied Brass storefront and verify its pagination."""

import argparse
from pathlib import Path
from home_depot_storefront_capture import capture


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="Choose a new directory for a fresh storefront snapshot.")
    print(capture(parser.parse_args().manifest, "https://www.alliedbrass.com", "allied", page_size=150))
