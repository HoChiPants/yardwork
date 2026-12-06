"""Capture a public manufacturer storefront and verify its pagination."""

from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def fetch(url):
    request = Request(url, headers={"User-Agent": "Yardwork catalog research/1.0 (public product specifications)"})
    for retry in range(4):
        try:
            with urlopen(request, timeout=25) as response:
                return response.read()
        except HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or retry == 3:
                raise
            delay = error.headers.get("Retry-After", "")
            time.sleep(int(delay) if delay.isdecimal() else 15 * (retry + 1))
        except URLError:
            if retry == 3:
                raise
            time.sleep(2 ** retry)


def save(path: Path, data: bytes):
    pending = path.with_suffix(path.suffix + ".partial")
    pending.write_bytes(data)
    pending.replace(path)


def capture(manifest: Path, origin: str, prefix: str, page_size: int = 250) -> int:
    directory = manifest.parent
    directory.mkdir(parents=True, exist_ok=True)
    pages, known = [], set()
    for page in range(1, 101):
        url = f"{origin}/products.json?limit={page_size}&page={page}"
        file = directory / f"{prefix}-storefront-{page:03}.json.gz"
        downloaded = not file.exists()
        raw = gzip.compress(fetch(url), mtime=0) if downloaded else file.read_bytes()
        products = json.loads(gzip.decompress(raw))["products"]
        ids = {row["id"] for row in products}
        if len(ids) != len(products) or ids & known:
            raise ValueError(f"The storefront repeated a product on page {page}.")
        if downloaded:
            save(file, raw)
            time.sleep(1)
        known.update(ids)
        pages.append({"url": url, "file": file.name, "sha256": hashlib.sha256(raw).hexdigest(), "products": len(products)})
        if len(products) < page_size:
            break
    else:
        raise ValueError("The storefront reached the capture's public pagination limit.")
    observed_at = max((directory / page["file"]).stat().st_mtime for page in pages)
    source = {"observedAt": datetime.fromtimestamp(observed_at, timezone.utc).isoformat(),
              "products": len(known), "pages": pages}
    save(manifest, (json.dumps(source, indent=2) + "\n").encode())
    return source["products"]
