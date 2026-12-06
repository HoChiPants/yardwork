"""Read both forms of the Home Depot sitemap index used by Yardwork."""

import re


def sitemap_matches(db, terms):
    terms = sorted(set(terms))
    filters = " OR ".join("l.slug LIKE ?" for _ in terms)
    return db.execute(f"""
        WITH sitemap AS (
            SELECT l.id, e.slug FROM sitemap_entry e CROSS JOIN sitemap_latest l ON l.seq = e.seq
            UNION ALL
            SELECT l.id, l.slug FROM listing l WHERE l.sitemap_run > 0
              AND NOT EXISTS (SELECT 1 FROM sitemap_latest current WHERE current.id = l.id)
        )
        SELECT l.id, l.slug, d.product FROM sitemap l LEFT JOIN product_details d ON d.id = l.id
        WHERE {filters}
    """, [f"%{term}%" for term in terms])


def slug_words(value):
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def has_slug_term(slug, terms):
    return any(f"-{term}-" in f"-{slug}-" for term in terms)


def gtin(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{8}|[0-9]{12,14}", value.strip()):
        return ""
    digits = value.strip()
    total = sum(int(digit) * (3 if i % 2 == 0 else 1) for i, digit in enumerate(reversed(digits[:-1])))
    return digits if int(digits[-1]) == (-total % 10) else ""
