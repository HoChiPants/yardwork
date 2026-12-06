"""Read and validate captured public storefront collection pages."""

from datetime import datetime, timezone
import gzip
import hashlib
import json


def option_values(product, variant):
    return {option["name"].lower(): (variant.get(f"option{option['position']}") or "").strip()
            for option in product["options"]}


def captured_pages(directory, collection):
    paths = sorted(directory.glob("page-*.json.gz"))
    if not paths:
        raise ValueError(f"No captured rug pages in {directory}")
    seen_products = set()
    for page, path in enumerate(paths, start=1):
        compressed = path.read_bytes()
        document = json.loads(gzip.decompress(compressed))
        if document["page"] != page or document["query"] != f"{collection}?limit=125&page={page}":
            raise ValueError(f"Unexpected collection page in {path}")
        products = document["entries"]
        ids = {product["id"] for product in products}
        if len(ids) != len(products) or ids & seen_products or len(products) > 125:
            raise ValueError(f"Unexpected or duplicate products in {path}")
        if len(products) < 125 and page < len(paths):
            raise ValueError(f"Capture has more pages after the final page in {path}")
        seen_products.update(ids)
        timestamp = datetime.fromisoformat(document["observedAt"])
        if timestamp.tzinfo is None:
            raise ValueError(f"Missing UTC offset in {path}")
        observed = timestamp.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
        yield products, {"page": page, "observedAt": observed, "products": len(products),
                         "rawResponseSha256": document["rawResponseSha256"],
                         "captureSha256": hashlib.sha256(compressed).hexdigest()}
