#!/usr/bin/env python3
"""Read corroborated SartoDoors sizes and installation types from complete retailer models."""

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


PROVIDER = "Home Depot SartoDoors model cross-reference"
UNITED_PORTE = "https://unitedporte.us/"
LINE_PAGES = {
    "planum0010": "barn-door-42-x-96-inches-planum-0010-gloss-white-8ft-silver-rail-track-hardware-set-solid-panel-interior-doors",
    "planum0011": "modern-solid-interior-door-with-handle-planum-0011-white-silk-and-aluminum-strips-single-regural-panel-frame-trims-bathroom-bedroom-sturdy-doors-42-x-80",
    "planum0016": "sliding-closet-bi-fold-doors-planum-0016-white-silk-and-aluminum-strips-sturdy-tracks-moldings-trims-hardware-set-wood-solid-bedroom-wardrobe-doors",
    "planum2102": "sturdy-barn-door-frosted-tempered-glass-planum-2102-matte-black-6-6ft-silver-rail-hangers-heavy-hardware-set-modern-solid-panel-interior-doors-24-x-84",
    "quadro4002": "sturdy-barn-door-quadro-4002-black-matte-6-6ft-rail-hangers-heavy-hardware-set-solid-panel-interior-doors-32-x-96-1",
    "quadro4088": "sliding-closet-frosted-glass-bypass-doors-quadro-4088-nordic-white-sturdy-rails-moldings-trims-hardware-set-wood-solid-bedroom-wardrobe-doors-72-x-80-2-36x80",
    "quadro4111": "sliding-closet-bi-fold-doors-quadro-4111-white-silk-sturdy-tracks-moldings-trims-hardware-set-wood-solid-bedroom-wardrobe-doors-1",
    "felicia3309": "solid-french-door-slab-9-lites-felicia-3309-matte-white-with-frosted-glass-can-be-installed-as-barn-door-pocket-door-closet-door",
    "felicia3312": "slab-barn-door-panel-frosted-glass-12-lites-felicia-3312-white-silk-sturdy-finished-doors-pocket-closet-sliding-42-x-80",
    "lucia2552": "solid-french-double-doors-frosted-glass-lucia-2552-ginger-ash-wood-solid-panel-frame-trims-closet-bedroom-sturdy-doors-60-x-84-2-30x84",
    "veregio7339": "interior-solid-french-door-veregio-7339-antracite-with-frosted-glass-single-regular-panel-frame-trims-handle-bathroom-bedroom-sturdy-doors",
}

# Each kit code is tied to reviewed retailer listing language and its specification table.
KITS = {
    "bd": ("Single sliding barn door kit", "325663374", ["barn"]),
    "db": ("Double sliding barn door kit", "333993608", ["barn"]),
    "bbb": ("Bypass barn door kit", "333999059", ["barn", "bypass"]),
    "dbd": ("Double sliding door kit", "317555593", ["bypass", "sliding"]),
    "hb": ("Hidden door hardware variant", "338717561", ["hidden", "barn"]),
    "pd": ("Single pocket door kit", "325645198", ["pocket", "sliding", "interior-door-kit"]),
    "dp": ("Double pocket door kit", "317555705", ["pocket", "sliding", "interior-door-kit"]),
    "bf": ("Bi-fold door kit", "333033800", ["bi-fold", "bifold"]),
    "dbf": ("Double bi-fold door kit", "325663109", ["bi-fold", "bifold"]),
    "s": ("Door slab", "334006919", ["slab"]),
    "id": ("Interior door variant", "317563894", ["door", "doors"]),
    "dd": ("Double interior door variant", "333614175", ["door", "doors"]),
    "idpr": ("Prehung interior", "329191536", ["single-prehung-interior-door"]),
    "hf": ("Flush-mount hidden door", "333435770", ["hidden"]),
    "hfb": ("Flush-mount hidden door", "333148622", ["hidden"]),
    "dhf": ("Double flush-mount hidden door", "329188175", ["double-hidden"]),
    "dhfb": ("Double flush-mount hidden door", "329188214", ["double-hidden"]),
}
ASSEMBLY_CODES = {"db", "bbb", "dbd", "dp", "bf", "dbf", "dd", "dhf", "dhfb"}
STANDARD_SLAB_CODES = {"bd", "db", "bbb", "dbd", "pd", "dp", "bf", "dbf", "s", "id", "dd", "idpr"}
LINE_NAME = r"planum|quadro|felicia|lucia|veregio|base|ego|lux|sete|mela"
MODEL = re.compile(rf"-(?P<model>(?P<family>{LINE_NAME})(?P<design>\d{{2,5}})"
                   rf"(?P<kit>{'|'.join(KITS)})-(?P<suffix>[a-z0-9-]+))$")
LEGACY_MODEL = re.compile(r"-(?P<model>3309idbem(?P<suffix>\d{2,4}))$")
TITLE_SIZE = re.compile(r"-(\d{2,3})(?:-in(?:-w)?)?-x-(\d{2})(?:-in(?:-h)?)?(?=-|$)")
AXES = r"(\d{2,3})-?x-?(\d{2})"
EXPLICIT_LEAVES = re.compile(rf"-{AXES}-([24])-{AXES}$")
EXPLICIT_SIZE = re.compile(rf"-{AXES}$")
PACKED_SIZE = re.compile(r"-(\d{2,3})(\d{2})$")
WIDTH_ONLY = re.compile(r"-(\d{2})$")
HAND_SWING = re.compile(r"-(lh|rh)(?:-([io]))?$")
HANDS = {"lh": "Left", "rh": "Right"}
SWINGS = {"i": "Inswing", "o": "Outswing"}

# These fields are explicitly published for the exact retailer model. The prehung
# descriptions and tables give different opening dimensions for the reviewed variants.
EXACT_TABLES = {
    "325663374": ("planum0010bd-b-ws-2496", {"Listed track length": "6.6 ft.", "Door thickness": "1.6 in."}),
    "317555568": ("felicia3312bd-s-ga-24", {"Door thickness": "1.6 in."}),
    "333993608": ("lucia2552db-s-sss-7284", {"Door width shown in table": "36 in.", "Door thickness": "1.6 in."}),
    "333993999": ("lucia2555db-s-blk-36", {"Door width shown in table": "18 in.", "Door height shown in table": "84 in."}),
    "333993540": ("felicia3309db-s-bem-36-x-96-2-18x96", {"Door thickness": "1.6 in."}),
    "317566149": ("quadro4088db-ws-72", {"Door width shown in table": "72 in.", "Door thickness": "1.6 in."}),
    "333995412": ("quadro4117db-ws-3696", {"Door width shown in table": "72 in.", "Door thickness": "1.6 in."}),
    "325645198": ("planum0010pd-ws-3296", {"Door thickness": "1.6 in."}),
    "317555705": ("felicia3312dp-ga-5696", {"Door thickness": "1.6 in."}),
    "334006919": ("quadro4002s-blk-18", {"Door thickness": "1.6 in."}),
    "329188175": ("planum0010dhf-pr-64-x-80-rh-o", {"Door thickness": "1.5 in."}),
    "338718289": ("base3011dbf-dufr-96", {"Door thickness": "2 in."}),
    "325663109": ("planum0010dbf-ws-72", {"Door thickness": "1.6 in."}),
    "329173027": ("planum0010hf-pr-24-x-84-rh-i", {"Door width shown in table": "24 in.", "Door height shown in table": "84 in.", "Door handing": "Right-hand inswing"}),
    "329173114": ("planum0010hfb-pr-30-x-80-rh-i", {"Door width shown in table": "30 in.", "Door height shown in table": "80 in.", "Door handing": "Right-hand inswing"}),
}
OPENING_CONFLICTS = {
    "329191536": ("planum0040idpr-blk-3696-lh-i", (38.5, 98.5), (38.5, 98), ""),
    "329193142": ("quadro4002idpr-blk-3696-lh-i", (38.5, 98.5), (38, 97.5), "Exterior Prehung"),
    "329193395": ("quadro4088idpr-blk-4284-lh-i", (44.5, 86.5), (44.5, 86), "Exterior Prehung"),
    "329197619": ("lucia2266idpr-ws-18-rh-i", (20.5, 82.5), (20, 81.5), ""),
}


def axis_fields(width, height, prefix="Nominal door"):
    return {f"{prefix} width": f"{width:g} in.", f"{prefix} height": f"{height:g} in."}


def installation_facts(kit, title):
    installation, _, patterns = KITS[kit]
    if not has_slug_term(title, patterns) or has_slug_term(title, ["replacement", "hardware-only", "sample"]):
        return None
    if kit == "bd" and has_slug_term(title, ["double-barn", "bypass", "bi-fold", "bifold", "hidden-track"]):
        return None
    if kit == "id" and has_slug_term(title, ["double-prehung", "double-pocket", "double-barn"]):
        return None
    if kit == "s" and has_slug_term(title, ["with-hardware", "hardware-kit", "prehung"]):
        return None
    if kit in {"dp", "pd"} and has_slug_term(title, ["barn", "bi-fold", "bifold"]):
        return None
    if kit == "hb":
        installation = "Flush-mount hidden door" if has_slug_term(title, ["hidden"]) else "Barn door hardware variant"
    if kit == "id" and has_slug_term(title, ["slab"]) and not has_slug_term(title, ["with-hardware"]):
        installation = "Door slab"
    fields = {"Door installation": installation}
    for group, phrases in (
        ("Retailer-listed panel material", [("MDF", ["solid-mdf", "mdf"]), ("Pine", ["pine"]),
                                           ("Solid wood", ["solid-wood"])]),
        ("Retailer-listed glass type", [("Frosted glass", ["frosted-glass", "lite-frosted"]),
                                       ("Clear glass", ["clear-glass"]), ("Mirrored glass", ["mirrored-glass"])]),
        ("Retailer-listed core", [("Wood and honeycomb", ["honeycomb"]), ("Solid core", ["solid-core"]),
                                ("Hollow core", ["hollow-core"])]),
    ):
        selected = next((name for name, words in phrases if has_slug_term(title, words)), "")
        if selected:
            fields[group] = selected
    return fields


def check_handing(title, suffix, details, table_verified=False):
    hand = HAND_SWING.search(suffix)
    if not hand:
        return suffix
    handed, swing = hand.groups()
    opposite_hand = "right" if handed == "lh" else "left"
    if has_slug_term(title, [f"{opposite_hand}-hand", f"{opposite_hand}-handed"]):
        return ""
    if not table_verified and not has_slug_term(title, [HANDS[handed].lower() + "-hand", HANDS[handed].lower() + "-handed"]):
        return ""
    details["Handing"] = HANDS[handed]
    if swing:
        opposite = "outswing" if swing == "i" else "inswing"
        if has_slug_term(title, [opposite]):
            return ""
        details["Swing encoded in model"] = SWINGS[swing]
    return suffix[:hand.start()]


def dimensions_from_title_and_model(kit, suffix, width, height, exact_height_verified=False):
    explicit_leaves = EXPLICIT_LEAVES.search(suffix)
    if explicit_leaves:
        total_width, total_height, count, leaf_width, leaf_height = map(int, explicit_leaves.groups())
        if (kit not in ASSEMBLY_CODES or total_width != count * leaf_width
                or total_height != leaf_height or height != total_height or width not in {total_width, leaf_width}
                or width == leaf_width and kit != "db"):
            return None
        return {**axis_fields(total_width, height, "Nominal assembly"),
                **axis_fields(leaf_width, height, "Nominal individual leaf"), "Encoded leaf count": str(count)}

    size = EXPLICIT_SIZE.search(suffix) or PACKED_SIZE.search(suffix)
    if size:
        code_width, code_height = map(int, size.groups())
    else:
        size = WIDTH_ONLY.search(suffix)
        if not size or height != 80 and not exact_height_verified:
            return None
        code_width, code_height = int(size[1]), height
    if height != code_height:
        return None
    if kit == "db" and width != code_width and (width == 2 * code_width or code_width == 2 * width):
        # Exact retailer examples publish both conventions for this two-leaf kit.
        full, leaf = max(width, code_width), min(width, code_width)
        if not 18 <= leaf <= 48:
            return None
        return {**axis_fields(full, height, "Nominal assembly"), **axis_fields(leaf, height, "Nominal individual leaf"),
                "Leaf count": "2"}
    if width != code_width:
        return None
    return axis_fields(width, height, "Nominal assembly" if kit in ASSEMBLY_CODES else "Nominal door")


def variant(slug, number=""):
    model = MODEL.search(slug)
    if model:
        family, kit, suffix = model["family"], model["kit"], "-" + model["suffix"]
        design = family + model["design"]
    else:
        model = LEGACY_MODEL.search(slug)
        if not model:
            return None
        family, design, kit, suffix = "felicia", "felicia3309", "s", "-bem-" + model["suffix"]
    title = slug[:model.start()]
    sizes = list(TITLE_SIZE.finditer(title))
    if len(sizes) != 1:
        return False
    size = sizes[0]
    preceding = title[:size.start()].rsplit("-", 1)[-1]
    design_number = int(design[len(family):])
    if preceding.isdigit() and int(preceding) != design_number:
        return False
    width, height = map(int, size.groups())
    table = EXACT_TABLES.get(number)
    exact = table[1] if table and table[0] == model["model"] else {}
    if (exact.get("Door width shown in table") == f"{height} in."
            and exact.get("Door height shown in table") == f"{width} in."):
        width, height = height, width
    if not 12 <= width <= 120 or not 72 <= height <= 100:
        return False
    title_design = re.search(rf"-(?:{LINE_NAME})-\d{{2,5}}(?=-|$)", title)
    if title_design and title_design.end() <= size.start() and title_design[0].replace("-", "") != design:
        return False
    details = installation_facts(kit, title)
    if not details:
        return False
    suffix = check_handing(title, suffix, details, "Door handing" in exact)
    if not suffix or kit == "idpr" and "Handing" not in details:
        return False
    dimensions = dimensions_from_title_and_model(kit, suffix, width, height,
                                                 exact.get("Door height shown in table") == f"{height} in.")
    if not dimensions:
        return False
    details["Collection"] = family.title()
    details["Door design code"] = design.upper()
    return model["model"], design, kit, {"Dimensions": dimensions, "Details": details}


def match(database, manifest):
    counts = Counter()
    by_kit = Counter()
    pending = []
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = manifest.with_suffix(".products.jsonl.gz")
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, \
            gzip.open(payload, "wt", encoding="utf-8") as output:
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        for number, original, existing in sitemap_matches(db, ["sartodoors-"]):
            slug = slug_words(original)
            if not slug.startswith("sartodoors-"):
                continue
            prior = json.loads(existing) if existing else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecifications"] += 1
                continue
            parsed = variant(slug, str(number))
            if not parsed:
                counts["modelOrTitleNeedsReview"] += 1
                pending.append({"internetNumber": str(number), "slug": original})
                continue
            model, design, kit, groups = parsed
            if (slug_words(prior.get("brand") or "SartoDoors") != "sartodoors"
                    or slug_words(prior.get("model") or model) != model):
                counts["priorIdentityConflict"] += 1
                continue
            url = f"https://www.homedepot.com/p/{original}/{number}"
            source_records = [("Home Depot SartoDoors listing", url),
                              (PROVIDER, f"https://www.homedepot.com/p/{KITS[kit][1]}")]
            if design in LINE_PAGES and kit in STANDARD_SLAB_CODES:
                groups["Published slab design"] = {"Door slab thickness": "1 9/16 in. (40 mm)"}
                source_records.append(("United Porte published slab design", UNITED_PORTE + LINE_PAGES[design]))
                counts["withPublishedSlabThickness"] += 1
            table = EXACT_TABLES.get(str(number))
            if table and table[0] == model:
                groups["Retailer specification table"] = table[1]
                counts["withExactRetailerTable"] += 1
            conflict = OPENING_CONFLICTS.get(str(number))
            if conflict and conflict[0] == model:
                _, table_opening, text_opening, table_type = conflict
                groups["Retailer specification table"] = axis_fields(*table_opening, "Rough opening")
                groups["Retailer product description"] = axis_fields(*text_opening, "Calculated rough opening")
                if table_type:
                    groups["Retailer specification table"]["Door type"] = table_type
                counts["withConflictingOpeningEvidence"] += 1
            specs = [{"group": group, "name": name, "value": value}
                     for group, fields in groups.items() for name, value in fields.items()]
            previous_sources = prior.get("sources", [])
            sources = [{"provider": provider, "url": address, "observedAt": now} for provider, address in source_records]
            split = -len(model.split("-"))
            original_tokens = original.split("-")
            item = {"name": "-".join(original_tokens[:split]).replace("-", " "), "url": url, "brand": "SartoDoors",
                    "department": "Doors & Windows", **prior, "internetNumber": str(number),
                    "model": prior.get("model") or "-".join(original_tokens[split:]), "specifications": specs,
                    "sources": (sources + previous_sources)[:20]}
            output.write(json.dumps(item, ensure_ascii=False) + "\n")
            by_kit[groups["Details"]["Door installation"]] += 1
            counts["matched"] += 1
            counts["fields"] += len(specs)
    if not counts["matched"]:
        raise ValueError("No uncovered SartoDoors listings matched reviewed model specifications")
    with payload.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    result = {"counts": counts, "installationTypes": by_kit, "manufacturerDesignSources": LINE_PAGES}
    manifest.with_suffix(".match-receipt.json").write_text(json.dumps({**result, "needsReview": pending}, indent=2) + "\n")
    return result


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.manifest), indent=2))
