#!/usr/bin/env python3
"""Record Belldinni listing dimensions and reviewed exact-model measurements."""

import argparse
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
from decimal import Decimal
import gzip
import hashlib
from itertools import chain
import json
from pathlib import Path
import re
import sqlite3

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


BRAND = "Belldinni"
INSTALLATION_GUIDES = "https://belldinni.com/info/installation-instructions"
MODEL = re.compile(r"-(us\d{9}|usa\d{8}|\d{6,7})$")
WIDTH = r"(?:1[2-9]|[2-9]\d|1[0-4]\d)(?:-\d{1,3})?"
HEIGHT = r"(?:[6-9]\d|1[01]\d|120)(?:-\d{1,3})?"
SIZE = re.compile(rf"(?<!\d)({WIDTH})-?in(?:-w)?-(?:x-?)?({HEIGHT})-?in(?:-h)?(?=-|$)")
BARE_SIZE = re.compile(r"(?<!\d)(\d{2})-x-(\d{2})(?=-|$)")
SLAB_THICKNESS = re.compile(r"-x-(1-3-4|1-3-8|1-5-8|1-1-2)-in-d-")
DOOR_TYPES = {
    "single-prehung-interior-door": ("Prehung interior", "Single door"),
    "double-prehung-interior-door": ("Prehung interior", "Double door"),
    "double-prehung-french-door": ("Prehung interior", "Double French door"),
    "double-prehungfrenchdoor": ("Prehung interior", "Double French door"),
    "prehung-interior-french-door": ("Prehung interior", "French door"),
    "interior-prehung-door": ("Prehung interior", None),
    "prehung-interior-door": ("Prehung interior", None),
    "interior-door-slab": ("Slab", None),
    "interior-slab-door": ("Slab", None),
    "pocket-door": ("Pocket door", None),
    "bypass-sliding-door": ("Bypass sliding door", None),
    "bi-fold-door": ("Bifold door", None),
    "bifold-door": ("Bifold door", None),
}
SERIES = (
    "Alba", "Arvika", "Avon", "Della", "Gina", "Kina", "Leora", "Lester", "Leti",
    "Louver", "Lucia", "Mirella", "Optima", "Palazzo", "Palladio", "Paola", "Rita", "Romi",
    "Shaker", "Smart Pro", "Vona",
)
FINISHES = (
    "Bianco Noble", "Black Matte", "Gray Matte", "Gray Oak", "Loire Ash",
    "Pecan Nutwood", "Polar White", "Ribeira Ash", "Shambor", "Snow White",
    "Veralinga Oak",
)


def inches(value):
    return f"{value} in."


def listed_value(title, choices):
    matches = [value for value, terms in choices if has_slug_term(title, terms)]
    return matches[0] if len(matches) == 1 else None


def variant(slug):
    title = slug_words(slug)
    model = MODEL.search(title)
    if not title.startswith("belldinni-") or not model:
        return None
    title = title[:model.start()]
    installation, configuration = next(
        (kind for term, kind in DOOR_TYPES.items() if has_slug_term(title, [term])),
        (None, None),
    )
    if not installation and has_slug_term(title, ["barn-door"]):
        installation = "Sliding barn door"
        if has_slug_term(title, ["hidden", "concealed", "magic"]):
            installation = "Concealed-track barn door"
        if has_slug_term(title, ["double", "bypass", "bi-parting"]):
            configuration = "Multiple leaves"
    sizes = SIZE.findall(title) or BARE_SIZE.findall(title)
    if not installation or len(sizes) != 1:
        return None
    width, height = (Decimal(axis.replace("-", ".")) for axis in sizes[0])
    if not 12 <= width <= 144 or not 60 <= height <= 120:
        return None

    dimensions = {
        "Listed nominal width": inches(width),
        "Listed nominal height": inches(height),
    }
    thickness = SLAB_THICKNESS.search(title)
    if thickness:
        whole, numerator, denominator = map(Decimal, thickness[1].split("-"))
        dimensions["Listed nominal thickness"] = inches(whole + numerator / denominator)
    details = {"Door installation": installation}
    handing = listed_value(title, [
        ("Both active", ["both-active"]), ("Left active", ["left-hand-active"]),
        ("Right active", ["right-hand-active"]),
    ]) or listed_value(title, [("Left", ["left-hand", "left-handed"]), ("Right", ["right-hand", "right-handed"])])
    choices = {
        "Door configuration": configuration,
        "Series": listed_value(title, [(name, [slug_words(name)]) for name in SERIES]),
        "Listed finish": listed_value(title, [(name, [slug_words(name)]) for name in FINISHES]),
        "Listed core": listed_value(title, [
            ("Solid core", ["solid-core", "solid-composite-core", "solid-wood-core"]),
            ("Hollow core", ["hollow-core", "hollow-composite-core"]),
        ]),
        "Listed bore": listed_value(title, [("No bore", ["no-bore"]), ("Single bore", ["single-bore"])]),
        "Listed handing": handing,
        "Listed glazing": listed_value(title, [
            ("Frosted glass", ["frosted-glass"]), ("Clear glass", ["clear-glass"]),
        ]),
    }
    details.update({name: value for name, value in choices.items() if value})
    return model[1], {"Details": details, "Dimensions": dimensions}


def attach_review(fields, review):
    exact_labels = {
        "Door Width (in.)": "Door slab width",
        "Door Height (in.)": "Door slab height",
        "Door Thickness (in.)": "Door slab thickness",
    }
    details = fields["Details"]
    installation = details["Door installation"]
    double = details.get("Door configuration", "").startswith("Double")
    if double:
        exact_labels["Door Width (in.)"] = "Listed door assembly width"
        exact_labels["Door Height (in.)"] = "Listed door assembly height"
    elif installation == "Sliding barn door":
        details["Door installation"] = "Single sliding barn door kit"
    specs = review["specs"]
    fields["Dimensions"].update({
        label: inches(specs[key].removesuffix(" in")) for key, label in exact_labels.items()
    })
    if installation == "Prehung interior" and all(
        key in specs for key in ("Rough Opening Width (in.)", "Rough Opening Height (in.)")
    ):
        fields["Verified retailer dimensions"] = {
            "Rough opening width": inches(specs["Rough Opening Width (in.)"].removesuffix(" in")),
            "Rough opening height": inches(specs["Rough Opening Height (in.)"].removesuffix(" in")),
            "Rough opening shape": "Rectangular",
        }
    retained = {
        "Jamb Size (in.)": "Published jamb size", "Bore Backset (in.)": "Published bore backset",
        "Product Weight (lb.)": "Product weight", "Track Height (in.)": "Published track height",
        "Track Length (ft.)": "Published track length",
    }
    fields["Retailer specifications"] = {
        retained.get(key, key): value for key, value in specs.items()
        if key not in exact_labels and not key.startswith("Rough Opening ")
    }


def match_catalog(database, manifest, review_file):
    payload = manifest.with_suffix(".products.jsonl.gz")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    reviews = {}
    for line in review_file.read_text(encoding="utf-8").splitlines():
        review = json.loads(line)
        number = review["internetNumber"]
        if number in reviews:
            raise ValueError(f"Duplicate exact-model review for {number}.")
        reviews[number] = review

    counts, types = Counter(), Counter()
    verified = set()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as out:
        outside_sitemap = [
            (number, review["slug"], db.execute("SELECT product FROM product_details WHERE id = ?", (number,)).fetchone())
            for number, review in reviews.items() if review.get("slug")
        ]
        indexed = ((str(number), slug, existing, True)
                   for number, slug, existing in sitemap_matches(db, ("belldinni-",)))
        supplemental = ((number, slug, prior[0] if prior else None, False) for number, slug, prior in outside_sitemap)
        seen = set()
        for number, slug, existing, from_sitemap in chain(indexed, supplemental):
            if not slug_words(slug).startswith("belldinni-"):
                continue
            if number in seen:
                continue
            seen.add(number)
            if from_sitemap:
                counts["indexedBrandListings"] += 1
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            review = reviews.get(number)
            item = variant(slug)
            if not item:
                counts["unmatchedVariants"] += 1
                continue
            model_key, fields = item
            if slug_words(prior.get("brand") or BRAND) != "belldinni" or slug_words(prior.get("model") or model_key) != model_key:
                counts["priorIdentityConflict"] += 1
                continue
            url = f"https://www.homedepot.com/p/{slug}/{number}"
            sources = [{"url": url, "provider": "Home Depot door listing", "observedAt": now}]
            documents = prior.get("documents", [])
            product = {
                "name": slug[:-(len(model_key) + 1)].replace("-", " "),
                "url": url, "brand": BRAND, "department": "Doors & Windows", **prior,
                "internetNumber": str(number),
            }
            if review:
                if slug_words(review["model"]) != model_key:
                    raise ValueError(f"Reviewed Belldinni model does not match retailer listing {number}.")
                attach_review(fields, review)
                verified.add(str(number))
                product["model"] = review["model"]
                sources.append({"url": INSTALLATION_GUIDES, "provider": "Belldinni installation resources", "observedAt": now})
                if guide := review.get("installationGuide"):
                    if not any(document["url"] == guide for document in documents):
                        documents = list(documents) + [{"name": "Belldinni installation guide", "url": guide}]
            else:
                fields["Details"]["Model identifier in listing URL"] = model_key
            specs = [{"group": group, "name": name, "value": value}
                     for group, entries in fields.items() for name, value in entries.items()]
            product.update({"sources": (sources + prior.get("sources", []))[:20], "specifications": specs})
            if documents:
                product["documents"] = documents[:50]
            out.write(json.dumps(product) + "\n")
            counts["matched"] += 1
            counts["fields"] += len(specs)
            counts["verifiedOpenings"] += "Verified retailer dimensions" in fields
            types[fields["Details"]["Door installation"]] += 1

    counts["newExactReviews"] = len(verified)
    if not counts["matched"]:
        raise ValueError("No uncovered Belldinni door listings matched.")
    with payload.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": "Home Depot Belldinni door specifications", "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"counts": counts, "installations": types, "exactInternetNumbers": sorted(verified), "manifest": str(manifest)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--reviewed", type=Path, default=Path(__file__).with_name("home-depot-reviewed-belldinni.jsonl"))
    args = parser.parse_args()
    print(json.dumps(match_catalog(args.database, args.manifest, args.reviewed), indent=2))
