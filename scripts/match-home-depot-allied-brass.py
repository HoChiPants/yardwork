#!/usr/bin/env python3
"""Match Allied Brass accessory variants and reviewed drawings to Home Depot listings."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
from decimal import Decimal
from fractions import Fraction
import gzip
import hashlib
from itertools import chain
import json
from pathlib import Path
import re
import sqlite3
from urllib.parse import urlsplit

from bs4 import BeautifulSoup

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


BRAND = "Allied Brass"
SITE = "https://www.alliedbrass.com/products/"
SHOPIFY_DOCS = {"cdn.shopify.com", "assets.alliedbrass.com", "www.alliedbrass.com"}
DIMENSION = r"\d{1,3}(?:-\d{1,2}-(?:2|4|8|16|32)|-\d{1,4})?"
TITLE_SIZE = re.compile(rf"(?<!\d)({DIMENSION})-?in(?:-([lwhd]))?(?=-|$)")
SIZE_OPTION = re.compile(r"(\d+(?:\.\d+)?)\s*(?:in\.?|inch|inches|\")", re.I)
NUMERIC = re.compile(r"^\d+(?:\.\d+)?$")
DIMENSION_HEADER = re.compile(r"^(length|width|height|depth|weight)[ -]+(?:in|inch|inches|lbs?)$")
CLASS_TERMS = {
    "Glass Shelves": ("shelf", "shelves"), "Wood Shelves": ("shelf", "shelves"),
    "Wall Mirrors": ("mirror",), "Ceiling Hung Mirrors": ("mirror",), "Make-Up Mirrors": ("mirror",),
    "Toilet Paper Holders": ("toilet-paper", "toilet-tissue", "toilet-roll", "tissue-holder"),
    "Freestanding Toilet Tissue Stands": ("toilet", "tissue", "paper-holder"),
    "Robe Hooks": ("hook", "robe", "utility-peg"), "Multi Hooks": ("hook", "hooks", "robe"),
    "Retractable Wall Hooks": ("hook", "hooks", "clothes-hook"),
    "Towel Rings": ("towel-ring", "guest-towel"),
    "Guest Towel Holders": ("towel-holder", "towel-stand", "towel-ring", "towel-valet"),
    "Tumbler Toothbrush Holders": ("toothbrush", "tumbler"),
    "Soap Dishes": ("soap-dish", "soap-holder", "soap-and"),
    "Soap Dispensers": ("dispenser",),
    "Ladder Towel Bars": ("ladder", "towel-rack", "towel-bar"),
    "Towel Bars": ("towel-bar",), "Double Towel Bars": ("towel-bar",),
    "Towel Shelves": ("towel-shelf", "towel-rack", "shelf", "shelves"),
    "Shower Door Pulls": ("shower-door", "door-pull"), "Shower Door Towel Bars": ("shower-door",),
    "Grab Bars": ("grab-bar",), "Paper Towel Holders": ("paper-towel",),
    "Cabinet Knobs": ("cabinet-knob", "drawer-knob", "knob"), "Organizers": ("organizer", "shelf", "niche"),
    "Vanity Top Accessories": ("vanity", "soap-dish", "tumbler", "tray", "toothbrush"),
    "Shower Curtain Brackets and Rods": ("curtain-rod", "curtain-bracket", "shower-rod"),
    "Refrigerator Pulls": ("refrigerator-pull",),
}
OPTION_FIELDS = {"finish": "Manufacturer finish", "size": "Manufacturer size option",
                 "accent": "Manufacturer accent", "accents": "Manufacturer accent",
                 "shape": "Manufacturer shape"}
RETAILER_REVIEW = {
    "311476220": {"Listed bar length": "28 in.", "Listed product depth": "5 in.", "Listed height": "35.2 in."},
    "311461361": {"Listed bar length": "22 in.", "Listed product depth": "5 in.", "Listed height": "35.2 in."},
    "303124642": {"Listed bar length": "22 in.", "Listed product depth": "5 in.", "Listed height": "34 in."},
}
TANGO_VARIANTS = {
    "206717923": ("Polished-Brass", "PB"),
    "206717925": ("Oil-Rubbed-Bronze", "ORB"),
    "206717931": ("Polished-Nickel", "PNI"),
}
TANGO_RETAILER_TABLE = {"Listed bar length": "16 in.", "Listed product depth": "20.5 in.", "Listed height": "5 in."}


def inches(value):
    return f"{Decimal(value).normalize():f} in."


def title_measurement(value):
    parts = value.split("-")
    if len(parts) == 3:
        return float(Fraction(parts[0]) + Fraction(int(parts[1]), int(parts[2])))
    return Decimal(value.replace("-", "."))


def listed_dimensions(title):
    fields = defaultdict(set)
    measurement = []
    for match in TITLE_SIZE.finditer(title):
        value = inches(title_measurement(match[1]))
        label = {"l": "Title length", "w": "Title width", "h": "Title height", "d": "Title depth"}.get(match[2])
        if label:
            fields[label].add(value)
        else:
            measurement.append(value)
    if measurement:
        fields["Size stated in the title"].add(" × ".join(measurement))
    return {label: next(iter(values)) for label, values in fields.items() if len(values) == 1}


def maker_index(directory, capture_file):
    capture = json.loads(capture_file.read_text(encoding="utf-8"))
    models, seen = defaultdict(list), set()
    for page in capture["pages"]:
        archive = (directory / page["file"]).read_bytes()
        if hashlib.sha256(archive).hexdigest() != page["sha256"]:
            raise ValueError(f"Allied Brass checksum differs for {page['file']}.")
        products = json.loads(gzip.decompress(archive))["products"]
        if len(products) != page["products"]:
            raise ValueError(f"Allied Brass count differs for {page['file']}.")
        for product in products:
            if product["id"] in seen:
                raise ValueError(f"Duplicate Allied Brass storefront item {product['id']}.")
            seen.add(product["id"])
            if slug_words(product["vendor"]) not in {"allied-brass", "alliedbrass"}:
                continue
            if product["product_type"] not in CLASS_TERMS:
                continue
            for variant in product["variants"]:
                code = variant.get("sku") or ""
                if re.fullmatch(r"[A-Za-z0-9]+(?:[-./][A-Za-z0-9]+)*", code) and re.search(r"\d", code):
                    models[slug_words(code)].append((product, variant))
    if len(seen) != capture["products"]:
        raise ValueError("Allied Brass storefront capture total differs from its manifest.")
    return {code: options[0] for code, options in models.items() if len(options) == 1}, capture


def maker_details(product):
    soup = BeautifulSoup(product["body_html"] or "", "html.parser")
    lines = [slug_words(li.get_text(" ", strip=True)) for li in soup.find_all("li")]
    facts = {}
    if any(has_slug_term(line, ("solid-brass",)) for line in lines):
        facts["Manufacturer listed material"] = "Solid brass"
    if any(has_slug_term(line, ("concealed-screw", "concealed-mounting")) for line in lines):
        facts["Mounting hardware style"] = "Concealed screws"
    if any(has_slug_term(line, ("mounting-hardware-included", "included-mounting-hardware")) for line in lines):
        facts["Mounting hardware"] = "Included"
    if any(has_slug_term(line, ("tempered-glass",)) for line in lines):
        facts["Manufacturer listed glass"] = "Tempered"
    if any(has_slug_term(line, ("acrylic-components",)) for line in lines):
        facts["Manufacturer listed accents"] = "Acrylic"
    if any(has_slug_term(line, ("four-towel-bars",)) for line in lines):
        facts["Number of towel bars"] = "4"
    title = slug_words(product["title"])
    kind = product["product_type"]
    if kind == "Ceiling Hung Mirrors":
        facts["Manufacturer mounting surface"] = "Ceiling"
    elif kind in ("Shower Door Pulls", "Shower Door Towel Bars"):
        facts["Manufacturer mounting surface"] = "Shower door"
    elif has_slug_term(title, ("freestanding", "free-standing")) or kind == "Freestanding Toilet Tissue Stands":
        facts["Manufacturer mounting surface"] = "Freestanding"
    elif kind == "Wall Mirrors" or any(has_slug_term(line, ("wall-mounted", "wall-mount")) for line in lines):
        facts["Manufacturer mounting surface"] = "Wall"
    tables = []
    for table in soup.find_all("table"):
        matrix = [[cell.get_text(" ", strip=True) for cell in tr.find_all(["th", "td"], recursive=False)]
                  for tr in table.find_all("tr", recursive=True)]
        for index, row in enumerate(matrix):
            headers = [DIMENSION_HEADER.fullmatch(slug_words(cell)) for cell in row]
            if sum(bool(header) for header in headers) < 2:
                continue
            labels = [header[1] if header else None for header in headers]
            for values in matrix[index + 1:]:
                if len(values) != len(labels):
                    continue
                table_size = next((SIZE_OPTION.fullmatch(value) for label, value in zip(labels, values)
                                   if label is None and SIZE_OPTION.fullmatch(value)), None)
                fields = {}
                for label, value in zip(labels, values):
                    if label and NUMERIC.fullmatch(value) and Decimal(value) > 0:
                        fields[f"Table {label}"] = f"{value} lb." if label == "weight" else inches(value)
                if fields:
                    tables.append((Decimal(table_size[1]) if table_size else None, fields))
            break
    hrefs = [(a.get_text(" ", strip=True), a["href"]) for a in soup.find_all("a", href=True)]
    return facts, tables, hrefs


def source_options(product, variant):
    values = {}
    for choice in product["options"]:
        label = OPTION_FIELDS.get(choice["name"].strip().lower())
        if not label:
            continue
        value = variant.get(f"option{choice['position']}")
        if value and value.lower() != "default title":
            values[label] = value
    return values


def variant_table(tables, size):
    exact = [fields for option, fields in tables if option == size]
    if exact and all(fields == exact[0] for fields in exact):
        return exact[0]
    return {}


def verified_geometry(drawings, product, sku, size):
    mapping = drawings.get(product["handle"])
    if not mapping:
        return None, {}
    code = slug_words(mapping["model"])
    suffix = sku.removeprefix(code + "-")
    if suffix == sku:
        return None, {}
    if sizes := mapping.get("sizes"):
        if size not in sizes or not suffix.startswith(f"{size:g}-"):
            return None, {}
    elif "-" in suffix:
        return None, {}
    names = {
        "width": "Accessory overall width", "height": "Accessory overall height",
        "projection": "Accessory wall projection", "verticalCenters": "Vertical accessory mounting centers",
        "uprightProjection": "Upright mirror projection",
        "horizontalCenters": "Horizontal accessory mounting centers",
        "upperBarCenterOffset": "Upper bar center offset from wall",
    }
    fields = {name: inches(mapping[key]) for key, name in names.items() if key in mapping}
    if mapping.get("lengthIsMountingCenters"):
        fields["Horizontal accessory mounting centers"] = inches(size)
    return mapping["url"], fields


def maker_document(candidate, sku):
    parsed = urlsplit(candidate)
    if parsed.scheme != "https" or parsed.hostname not in SHOPIFY_DOCS or parsed.username or parsed.password:
        return None
    stem = parsed.path.rsplit("/", 1)[-1]
    match = re.fullmatch(r"(.+?)[-_](specification|installation)\.pdf", stem, re.I)
    if not match:
        return None
    code = slug_words(match[1]).replace("-", "")
    if not sku.replace("-", "").startswith(code):
        return None
    return ("Manufacturer specification drawing" if match[2].lower() == "specification"
            else "Manufacturer installation instructions")


def match_catalog(database, capture_file, drawings_file, document_file, manifest):
    index, capture = maker_index(capture_file.parent, capture_file)
    drawings = json.loads(drawings_file.read_text(encoding="utf-8"))
    extra_documents = json.loads(document_file.read_text(encoding="utf-8"))["documents"] if document_file else {}
    stamp = capture["observedAt"].replace("+00:00", "Z")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    cached, counts, types = {}, Counter(), Counter()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        supplemental = []
        for number, (finish, code) in TANGO_VARIANTS.items():
            slug = f"Allied-Brass-Tango-Collection-18-in-Double-Towel-Bar-in-{finish}-TA-72-18-{code}"
            existing = db.execute("SELECT product FROM product_details WHERE id = ?", (number,)).fetchone()
            supplemental.append((int(number), slug, existing[0] if existing else None))
        pending = chain(sitemap_matches(db, ("allied-brass-",)), supplemental)
        seen = set()
        for number, slug, existing in pending:
            key = slug_words(slug)
            if not key.startswith("allied-brass-") or number in seen:
                continue
            seen.add(number)
            counts["brandListings"] += 1
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["existingSpecifications"] += 1
                continue
            matches = [(split.start(), key[split.end():]) for split in re.finditer("-", key) if key[split.end():] in index]
            if len(matches) != 1:
                counts["unconfirmedModel"] += 1
                continue
            offset, sku = matches[0]
            product, variant = index[sku]
            title = key[:offset]
            if not has_slug_term(title, CLASS_TERMS[product["product_type"]]):
                counts["categoryConflict"] += 1
                continue
            if slug_words(prior.get("brand") or BRAND) != "allied-brass" or slug_words(prior.get("model") or sku) != sku:
                counts["existingIdentityConflict"] += 1
                continue
            options = source_options(product, variant)
            size_match = SIZE_OPTION.fullmatch(options.get("Manufacturer size option", ""))
            size = Decimal(size_match[1]) if size_match else None
            if product["id"] not in cached:
                cached[product["id"]] = maker_details(product)
            facts, tables, body_docs = cached[product["id"]]
            title_dimensions = listed_dimensions(title)
            drawing_url, geometry = verified_geometry(drawings, product, sku, size)
            if not facts and not size and not title_dimensions and not geometry:
                counts["withoutTechnicalFacts"] += 1
                continue
            number = str(number)
            documents = {row["url"]: row["name"] for row in prior.get("documents", [])}
            if drawing_url:
                documents[drawing_url] = "Manufacturer drawing for the published dimensions"
            for url in [href for _, href in body_docs] + list(extra_documents.get(product["handle"], {}).values()):
                if (label := maker_document(url, sku)) and product["handle"] != "pg-72":
                    documents.setdefault(url, label)
            url = f"https://www.homedepot.com/p/{slug}/{number}"
            groups = {
                "Details": {"Product type": product["product_type"], **options, **facts},
                "Retailer title dimensions": title_dimensions,
                "Manufacturer dimensions table": variant_table(tables, size),
                "Verified wall accessory dimensions": geometry,
                "Reviewed retailer specifications": TANGO_RETAILER_TABLE if number in TANGO_VARIANTS else RETAILER_REVIEW.get(number, {}),
            }
            sources = [
                {"url": f"{SITE}{product['handle']}?variant={variant['id']}", "provider": "Allied Brass exact variant", "observedAt": stamp},
                {"url": url, "provider": "Home Depot exact listing", "observedAt": now},
            ]
            if drawing_url:
                sources.append({"url": drawing_url, "provider": "Reviewed Allied Brass drawing", "observedAt": now})
            specs = [{"group": group, "name": name, "value": value}
                     for group, fields in groups.items() for name, value in fields.items()]
            row = {
                "name": slug[:-(len(sku) + 1)].replace("-", " "), "url": url, "brand": BRAND, "department": "Bath",
                **prior, "internetNumber": number,
                "model": f"TA-72/18-{TANGO_VARIANTS[number][1]}" if number in TANGO_VARIANTS else variant["sku"],
                "specifications": specs, "sources": (sources + prior.get("sources", []))[:20],
            }
            if documents:
                row["documents"] = [{"url": link, "name": label} for link, label in documents.items()][:50]
            out.write(json.dumps(row) + "\n")
            counts["matched"] += 1
            counts["reviewedTangoVariants"] += number in TANGO_VARIANTS
            counts["fields"] += len(specs)
            counts["withDocuments"] += bool(documents)
            counts["matchingTables"] += bool(groups["Manufacturer dimensions table"])
            counts["withVerifiedClearance"] += bool(geometry)
            counts["withVerifiedMountingCenters"] += "Horizontal accessory mounting centers" in geometry
            types[product["product_type"]] += 1
    if not counts["matched"]:
        raise ValueError("No uncovered Allied Brass listings matched with technical facts.")
    with payload.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "Allied Brass accessory specifications", "deliveredAt": now,
        "files": [{"kind": "products", "path": payload.name, "sha256": digest}]
    }, indent=2) + "\n")
    return {"counts": counts, "productTypes": types, "storefrontProducts": capture["products"], "manifest": str(manifest)}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("capture", type=Path)
    cli.add_argument("manifest", type=Path)
    cli.add_argument("--documents", type=Path)
    cli.add_argument("--drawings", type=Path, default=Path(__file__).with_name("home-depot-reviewed-allied-brass.json"))
    args = cli.parse_args()
    print(json.dumps(match_catalog(args.database, args.capture, args.drawings, args.documents, args.manifest), indent=2))
