#!/usr/bin/env python3
"""Match BEHR technical data sheets to exact paint models and container sizes."""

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

import fitz

from home_depot_catalog_match import has_slug_term, sitemap_matches, slug_words


CDN = "https://s7d9.scene7.com/is/content/behr/"
AEM = "https://delivery-p144709-e1489061.adobeaemcloud.com/adobe/assets/urn:aaid:aem:"
SHEET_URLS = {
    "2050": AEM + "59fe967d-9df6-49cd-9320-e20e5911034c/original/as/2050_tds_us.pdf",
    "3050": AEM + "674ab1c8-8955-4ddf-9677-099b6f807b7a/original/as/3050_tds_us.pdf",
    "4050": AEM + "b712dc13-d472-483d-88c9-6678f60c93f6/original/as/4050_tds_us_1.pdf",
    "5050": AEM + "fe50d369-9335-48d0-a096-5ea067e53771/original/as/5050_tds_us_1.pdf",
    "E3000": CDN + "e3003_tds_uspdf",
}
PROVIDER = "BEHR technical data sheet"
GROUP = "Paint technical data"
PREMIUM = "premium-plus"
ULTRA = "ultra"
MARQUEE = "marquee"
DYNASTY = "dynasty"
PRO = {"i100", "i300", "e500", "e600"}
ECOMIX = "ecomix"
SHEETS = {
    "1050": (PREMIUM, "interior", "flat"), "2050": (PREMIUM, "interior", "eggshell"),
    "7050": (PREMIUM, "interior", "satin"), "3050": (PREMIUM, "interior", "semi-gloss"),
    "4050": (PREMIUM, "exterior", "flat"), "9050": (PREMIUM, "exterior", "satin"),
    "5050": (PREMIUM, "exterior", "semi-gloss"), "8150": (PREMIUM, "interior-exterior", "hi-gloss"),
    "1720": (ULTRA, "interior", "flat"), "1750": (ULTRA, "interior", "flat"),
    "2750": (ULTRA, "interior", "eggshell"), "7750": (ULTRA, "interior", "satin"),
    "3750": (ULTRA, "interior", "semi-gloss"), "4850": (ULTRA, "exterior", "flat"),
    "9850": (ULTRA, "exterior", "satin"), "5850": (ULTRA, "exterior", "semi-gloss"),
    "1450": (MARQUEE, "interior", "matte"), "2450": (MARQUEE, "interior", "eggshell"),
    "7450": (MARQUEE, "interior", "satin"), "3450": (MARQUEE, "interior", "semi-gloss"),
    "4450": (MARQUEE, "exterior", "flat"), "9450": (MARQUEE, "exterior", "satin"),
    "5450": (MARQUEE, "exterior", "semi-gloss"), "1650": (DYNASTY, "interior", "matte"),
    "2650": (DYNASTY, "interior", "eggshell"), "7650": (DYNASTY, "interior", "satin"),
    "3650": (DYNASTY, "interior", "semi-gloss"), "4650": (DYNASTY, "exterior", "flat"),
    "9650": (DYNASTY, "exterior", "satin"), "5650": (DYNASTY, "exterior", "semi-gloss"),
    "PR105": ("i100", "interior", "dead-flat"), "PR130": ("i100", "interior", "eggshell"),
    "PR170": ("i100", "interior", "semi-gloss"),
    "PR310": ("i300", "interior", "dead-flat"), "PR330": ("i300", "interior", "eggshell"),
    "PR370": ("i300", "interior", "semi-gloss"),
    "PR510": ("e500", "exterior", "flat"), "PR540": ("e500", "exterior", "satin"),
    "PR610": ("e600", "exterior", "flat"), "PR620": ("e600", "exterior", "low-lustre"),
    "PR640": ("e600", "exterior", "satin"), "PR670": ("e600", "exterior", "semi-gloss"),
    "E1000": (ECOMIX, "interior", "flat"), "E2000": (ECOMIX, "interior", "eggshell"),
    "E3000": (ECOMIX, "interior", "semi-gloss"),
}
PACKAGES = {"01": ("1-gal", "1 gal"), "04": ("1-qt", "1 qt"), "05": ("5-gal", "5 gal")}
BASE_NUMBER = r"(PR\d{3}|E?\d{4})"
BASE_TYPE = r"(Ultra Pure White|White Base|Medium Base|Deep Base)"
NUMBER_FIRST = re.compile(rf"^[ \t]*No\.[ \t]*{BASE_NUMBER}[ \t]+{BASE_TYPE}\b", re.I | re.M)
TYPE_FIRST = re.compile(rf"^[ \t]*{BASE_TYPE}®?[ \t]+No\.[ \t]*{BASE_NUMBER}\b", re.I | re.M)
COVERAGE = re.compile(r"^\s*Coverage:\s*(?:(Up to)\s+)?(\d{2,4})(?:\s*[–−-]\s*(\d{2,4}))?\s+sq\.?\s+ft\.?\s*/\s*gal\b", re.I | re.M)
DRY_CONDITION = re.compile(r"Dry\s+Time:\s*@?\s*77\s*[°º]\s*F?\s*(?:\(25\s*[°º]\s*C\)\s*)?(?:&|and|,)\s*50%\s*RH", re.I)
DRY = re.compile(r"^\s*To Touch:\s*(\d+(?:\.\d+)?)\s*hours?\s*$", re.I | re.M)
RECOAT = re.compile(r"^\s*To Recoat:\s*(\d+(?:\.\d+)?)\s*hours?(?:\s*\((\d+(?:\.\d+)?)\s+hours?\s+for deep base\))?\s*$", re.I | re.M)
CURE = re.compile(r"^\s*Full Cure:\s*(\d+)\s*(days?|weeks?)\s*$", re.I | re.M)
MODEL = re.compile(r"-(pr\d{3}|e?\d{4})(01|04|05)$", re.I)
FORMAT = re.compile(r"\b(?:sample|pack|bundle|kit|aerosol)\b", re.I)
SHEEN_ALIAS = {
    "hi-gloss": ["hi-gloss", "high-gloss"], "semi-gloss": ["semi-gloss", "semigloss"],
    "low-lustre": ["low-lustre", "low-luster"],
}
EXTERIOR_GLOSS_EXAMPLES = {
    "PR670": "206073812", "PR673": "206073816",
}


def sheet_options(code, page):
    labels = [(base.upper(), kind.title()) for base, kind in NUMBER_FIRST.findall(page)]
    labels.extend((base.upper(), kind.title()) for kind, base in TYPE_FIRST.findall(page))
    by_base = {}
    for base, kind in labels:
        by_base.setdefault(base, set()).add(kind)
    variants = {base: next(iter(kinds)) for base, kinds in by_base.items() if len(kinds) == 1}
    if code == "PR670":
        # The older U.S. sheet identifies the mixture numbers without the PR prefix.
        # Home Depot's exact white- and deep-base listings explicitly identify the matching model codes.
        for full_code, kind in [("PR670", "White Base"), ("PR673", "Deep Base")]:
            if re.search(rf"^\s*No\.\s*{full_code[2:]}\s+\d+\s*oz", page, re.I | re.M):
                variants[full_code] = kind
    return variants


def matching_title(title, family, application, sheen, size):
    if family in PRO:
        prefixes = [f"behr-pro-{size}-", f"behr-pro-{family}-{size}-"]
        stated_lines = {line for line in PRO if has_slug_term(title, [line])}
        if stated_lines and stated_lines != {family}:
            return False
    elif family == ECOMIX:
        prefixes = [f"behr-ecomix-{size}-", f"behr-ecomix-ecomix-{size}-", f"behr-premium-plus-ecomix-{size}-"]
    else:
        prefixes = [f"behr-{family}-{size}-"]
    finishes = ["dead-flat", "flat"] if sheen == "dead-flat" else SHEEN_ALIAS.get(sheen, [sheen])
    if not title.startswith(tuple(prefixes)) or not all(has_slug_term(title, [term]) for term in [application, "paint"]):
        return False
    if application != "interior-exterior":
        conflicting_use = "interior" if application == "exterior" else "exterior"
        if has_slug_term(title, [conflicting_use]):
            return False
    if family in PRO and has_slug_term(title, ["epoxy", "dryfall"]):
        return False
    return has_slug_term(title, finishes) and not FORMAT.search(title.replace("-", " "))


def read_sheets(folder):
    bases = {}
    duplicates = set()
    for code, scope in SHEETS.items():
        path = folder / f"{code}-tds.pdf"
        if not path.exists():
            continue
        with fitz.open(path) as pdf:
            page_one = pdf[0].get_text()
            full_text = "\n".join(page.get_text() for page in pdf)
        family, application, sheen = scope
        heading = slug_words(" ".join(page_one.split()[:180 if family in PRO else 110]))
        if not (has_slug_term(heading, [family]) and has_slug_term(heading, [application.split("-")[0]])
                and has_slug_term(heading, SHEEN_ALIAS.get(sheen, [sheen]))):
            continue
        variants = sheet_options(code, page_one)
        coverage = COVERAGE.search(page_one)
        if code not in variants or not coverage or bool(coverage[1]) == bool(coverage[3]):
            continue
        value = f"Up to {coverage[2]} sq ft/gal" if coverage[1] else f"{coverage[2]}–{coverage[3]} sq ft/gal"
        has_test_conditions = bool(DRY_CONDITION.search(full_text))
        dry = DRY.search(full_text) if has_test_conditions else None
        recoat = RECOAT.search(full_text) if has_test_conditions else None
        cure = CURE.search(full_text) if has_test_conditions and (family in PRO or family == ECOMIX) else None
        for base, base_type in variants.items():
            # Three-digit Premium Plus distinctions appear explicitly on its sheets.
            # Other families share the first three digits with the formula's white base.
            if family != PREMIUM and base[:3] != code[:3]:
                continue
            facts = {"Application": application.replace("-", "/").capitalize(), "Sheen": sheen.replace("hi-", "high-").capitalize(),
                     "Tint base": f"{base} · {base_type.title()}", "Published coverage per gallon": value}
            if dry:
                facts["Dry to touch"] = f"{dry[1]} hr at 77°F and 50% RH"
            if recoat:
                interval = recoat[2] if recoat[2] and base_type.lower() == "deep base" else recoat[1]
                facts["Recoat interval"] = f"{interval} hr at 77°F and 50% RH"
            if family in PRO:
                facts["Paint line"] = f"BEHR PRO {family}"
            elif family == ECOMIX:
                facts["Paint line"] = "BEHR ECOMIX"
            if cure:
                facts["Full cure"] = f"{cure[1]} {cure[2].lower()} at 77°F and 50% RH"
            if base in bases:
                duplicates.add(base)
            bases[base] = (code, scope, facts)
    return {base: details for base, details in bases.items() if base not in duplicates}


def match(database, folder, destination):
    choices = read_sheets(folder)
    counts = Counter()
    by_sheet = Counter()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    payload = destination.with_suffix(".products.jsonl.gz")
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=rw", uri=True)) as db, gzip.open(payload, "wt", encoding="utf-8") as output:
        db.execute("PRAGMA query_only = ON")
        for number, original_slug, record in sitemap_matches(db, ["behr-"]):
            slug = slug_words(original_slug)
            model = MODEL.search(slug)
            if not model or not slug.startswith("behr-") or model[1].upper() not in choices:
                continue
            base = model[1].upper()
            code, (family, application, sheen), facts = choices[base]
            size, container = PACKAGES[model[2]]
            label = slug[:model.start()]
            if not matching_title(label, family, application, sheen, size):
                counts["unconfirmedTitle"] += 1
                continue
            prior = json.loads(record) if record else {}
            if prior.get("specifications"):
                counts["alreadyHasSpecs"] += 1
                continue
            full_model = base + model[2]
            brand = slug_words(prior.get("brand") or "BEHR")
            if (brand != "behr" and not brand.startswith("behr-")) or (prior.get("model") or full_model) != full_model:
                counts["retailRecordConflict"] += 1
                continue
            url = f"https://www.homedepot.com/p/{original_slug}/{number}"
            source = SHEET_URLS.get(code, f"{CDN}{code.lower()}_tds_uspdf")
            sources = [{"provider": PROVIDER, "url": source, "observedAt": now},
                       {"provider": "Home Depot paint variant", "url": url, "observedAt": now}]
            if base in EXTERIOR_GLOSS_EXAMPLES:
                sources.append({"provider": "Home Depot BEHR PRO e600 tint base",
                                "url": f"https://www.homedepot.com/p/{EXTERIOR_GLOSS_EXAMPLES[base]}", "observedAt": now})
            paint = {"name": original_slug.rsplit("-", 1)[0].replace("-", " "), "url": url, "brand": "BEHR", "department": "Paint",
                     **prior, "internetNumber": str(number), "model": full_model,
                     "sources": (sources + prior.get("sources", []))[:20],
                     "documents": [{"name": "BEHR technical data sheet", "url": source}],
                     "specifications": [{"group": GROUP, "name": name, "value": value} for name, value in facts.items()]
                                       + [{"group": "Retailer container", "name": "Nominal container size", "value": container}]}
            output.write(json.dumps(paint, ensure_ascii=False) + "\n")
            counts["matched"] += 1
            counts["specificationFields"] += len(paint["specifications"])
            by_sheet[code] += 1
    if not counts["matched"]:
        raise ValueError("No uncovered Home Depot paint variants matched the supplied sheets.")
    with payload.open("rb") as data:
        digest = hashlib.file_digest(data, "sha256").hexdigest()
    destination.write_text(json.dumps({"provider": PROVIDER, "deliveredAt": now, "files": [
        {"kind": "products", "path": payload.name, "sha256": digest},
    ]}, indent=2) + "\n", encoding="utf-8")
    return {"matchedBases": len(choices), "counts": counts, "bySheet": by_sheet, "manifest": str(destination)}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("database", type=Path)
    cli.add_argument("technical_sheet_directory", type=Path)
    cli.add_argument("manifest", type=Path)
    args = cli.parse_args()
    print(json.dumps(match(args.database, args.technical_sheet_directory, args.manifest), indent=2))
