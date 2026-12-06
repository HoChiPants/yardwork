import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openHomeDepotCatalog } from "../server/homeDepotCatalogDb";
import { homeDepotStoreLocationWriter } from "../server/homeDepotStoreDirectory";

test("ZIP inventory imports dated store quantities without treating failures as zero stock", () => {
  const directory = mkdtempSync(join(tmpdir(), "yardwork-apify-stock-test-"));
  const database = join(directory, "catalog.sqlite");
  const input = join(directory, "captures.jsonl");
  const output = join(directory, "stocks.jsonl");
  const sourceUrl = "https://example.com/datasets/home-depot-zip-stock.json";
  const checkedAt = "2026-10-02T10:05:27.735Z";
  const row = { status: "SUCCESS", productId: "206577650", productUrl: "https://www.homedepot.com/p/206577650",
    storeId: "0640", storeName: "Kifer Rd", storeAddress: "680 Kifer Rd, Sunnyvale, CA, 94086",
    zipCodeRequested: "95050", stockQuantity: 32, inStock: true, price: 114, checkedAt };
  const writeCaptures = (captures: Record<string, unknown>[]) => writeFileSync(input,
    captures.map((item) => JSON.stringify({ sourceUrl, row: item })).join("\n") + "\n");
  const normalize = () => spawnSync(process.execPath,
    ["--import", "tsx", "scripts/normalize-home-depot-apify-stock.ts", database, input, output], { encoding: "utf8" });
  const db = openHomeDepotCatalog(database);
  try {
    homeDepotStoreLocationWriter(db)({ store: "0640", zip: "94086", label: "Kifer Rd", city: "Sunnyvale",
      state: "CA", address: "680 Kifer Rd", source: { provider: "Test directory", observedAt: checkedAt,
        url: "https://www.homedepot.com/l/Kifer-Rd/CA/Sunnyvale/94086/640" } });
    writeCaptures([row, { ...row, status: "FAILED", stockQuantity: null }, { ...row, stockQuantity: null },
      { ...row, stockQuantity: 0, inStock: false, checkedAt: "2026-10-02T10:07:00.000Z" }]);
    const result = normalize();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { captures: 4, records: 2, failed: 1, withoutQuantity: 1 });
    const previous = readFileSync(output, "utf8");
    const [available, unavailable] = previous.trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(available.zip, "94086");
    assert.equal(available.source.searchZip, "95050");
    assert.equal(available.source.observedAt, checkedAt);
    assert.equal(available.source.url, sourceUrl);
    assert.equal(available.channel, "in-store");
    assert.equal(available.quantity, 32);
    assert.equal(unavailable.quantity, 0);
    assert.equal(unavailable.availability, "out-of-stock");

    writeCaptures([row, { ...row, storeAddress: "680 Kifer Rd, Sunnyvale, CA, 95050" }]);
    const mismatch = normalize();
    assert.notEqual(mismatch.status, 0);
    assert.match(mismatch.stderr, /reported address does not match store 0640/i);
    assert.equal(readFileSync(output, "utf8"), previous);
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
