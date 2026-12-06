import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const script = fileURLToPath(new URL("../scripts/import-home-depot-feed.ts", import.meta.url));
const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");

test("catalog batches verify the file before commit and resume after a failed component", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "yardwork-feed-batch-"));
  const database = path.join(folder, "catalog.sqlite");
  const manifest = path.join(folder, "feed.json");
  const url = "https://www.homedepot.com/p/123456789";
  const source = { provider: "Listing fixture", url, observedAt: "2026-11-25T12:00:00Z" };
  const products = gzipSync(JSON.stringify({ internetNumber: "123456789", name: "Example panel", url, sources: [source] }) + "\n");
  const stock = JSON.stringify({ internetNumber: "123456789", store: "4402", zip: "84121", channel: "pickup",
    availability: "in-stock", quantity: 7, source }) + "\n";

  function writeDelivery(sha256: string) {
    writeFileSync(manifest, JSON.stringify({ provider: "Export fixture", deliveredAt: "2026-11-26T12:00:00Z", files: [
      { path: "products.jsonl.gz", kind: "products", sha256: hash(products) },
      { path: "stock.jsonl", kind: "stores", sha256 },
    ] }));
  }
  function batch() {
    return spawnSync(process.execPath, ["--import", "tsx", script, "batch", manifest],
      { env: { ...process.env, HOME_DEPOT_CATALOG_DB: database }, encoding: "utf8", timeout: 30000 });
  }
  function counts() {
    const db = new DatabaseSync(database);
    try {
      return ["product_details", "store_observation", "catalog_feed_delivery"].map((table) =>
        db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n);
    } finally {
      db.close();
    }
  }

  try {
    writeFileSync(path.join(folder, "products.jsonl.gz"), products);
    writeFileSync(path.join(folder, "stock.jsonl"), stock + "{ malformed\n");
    writeDelivery(hash(stock + "{ malformed\n"));
    const invalid = batch();
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /near line 2/);
    assert.deepEqual(counts(), [1, 0, 1]);

    writeFileSync(path.join(folder, "stock.jsonl"), stock);
    writeDelivery("0".repeat(64));
    const wrongDigest = batch();
    assert.equal(wrongDigest.status, 1);
    assert.match(wrongDigest.stdout, /"replayed":true/);
    assert.match(wrongDigest.stderr, /SHA-256 mismatch/);
    assert.deepEqual(counts(), [1, 0, 1]);

    writeDelivery(hash(stock));
    const resumed = batch();
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.deepEqual(counts(), [1, 1, 2]);
    const repeated = batch();
    assert.equal(repeated.status, 0, repeated.stderr);
    assert.equal(repeated.stdout.trim().split("\n").filter((line) => JSON.parse(line).replayed).length, 2);

    writeFileSync(path.join(folder, "stock.jsonl"), stock + "\n");
    const changedReplay = batch();
    assert.equal(changedReplay.status, 1);
    assert.match(changedReplay.stderr, /SHA-256 mismatch/);
    assert.deepEqual(counts(), [1, 1, 2]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("archived identities can be found by SKU and neither replace nor block technical specs", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "yardwork-feed-identities-"));
  const database = path.join(folder, "catalog.sqlite");
  const input = path.join(folder, "product.jsonl");
  const internetNumber = "123456789";
  const url = `https://www.homedepot.com/p/${internetNumber}`;
  const categoryUrl = "https://www.homedepot.com/b/Lumber-Composites/N-5yc1vZbqpg";
  const identity = {
    internetNumber, name: "Archived panel", storeSku: "0004167183", model: "PANEL-12", url,
    specifications: [], sources: [{ provider: "Archived category", url: categoryUrl, observedAt: "2026-11-19T12:00:00Z" }],
  };
  const product = {
    ...identity, name: "Sourced panel", storeSku: undefined,
    specifications: [{ group: "Dimensions", name: "Width", value: "12 in." }],
    sources: [{ provider: "Earlier product page", url, observedAt: "2026-04-20T12:00:00Z" }],
  };

  function load(kind: string, row: typeof identity | typeof product) {
    writeFileSync(input, JSON.stringify(row) + "\n");
    return spawnSync(process.execPath, ["--import", "tsx", script, kind, input],
      { env: { ...process.env, HOME_DEPOT_CATALOG_DB: database }, encoding: "utf8", timeout: 30000 });
  }
  function findBySku() {
    const db = new DatabaseSync(database);
    try {
      const row = db.prepare("SELECT product FROM product_details WHERE store_sku = ?").get(identity.storeSku);
      assert.ok(row);
      return JSON.parse(String(row.product));
    } finally {
      db.close();
    }
  }
  const detailedProduct = { ...product, storeSku: identity.storeSku, sources: [...identity.sources, ...product.sources] };
  try {
    const inserted = load("product-identities", identity);
    assert.equal(inserted.status, 0, inserted.stderr);
    assert.equal(JSON.parse(inserted.stdout).updated, 1);
    assert.deepEqual(findBySku(), identity);

    const detailed = load("products", product);
    assert.equal(detailed.status, 0, detailed.stderr);
    assert.equal(JSON.parse(detailed.stdout).updated, 1);
    assert.deepEqual(findBySku(), detailedProduct);

    const repeated = load("product-identities", identity);
    assert.equal(repeated.status, 0, repeated.stderr);
    assert.equal(JSON.parse(repeated.stdout).updated, 0);
    assert.deepEqual(findBySku(), detailedProduct);

    const otherNumber = "234567890";
    const otherUrl = `https://www.homedepot.com/p/${otherNumber}`;
    const otherProduct = { ...product, internetNumber: otherNumber, url: otherUrl };
    const otherIdentity = { ...identity, internetNumber: otherNumber, url: otherUrl, storeSku: "1234567890" };
    assert.equal(load("products", otherProduct).status, 0);
    assert.equal(JSON.parse(load("product-identities", { ...otherIdentity, model: "PANEL-15" }).stdout).updated, 0);
    assert.equal(JSON.parse(load("product-identities", otherIdentity).stdout).updated, 1);
    assert.equal(JSON.parse(load("product-identities", otherIdentity).stdout).updated, 0);
    const db = new DatabaseSync(database);
    try {
      const row = db.prepare("SELECT product, observed_at FROM product_details WHERE store_sku = ?").get(otherIdentity.storeSku);
      assert.ok(row);
      assert.equal(row.observed_at, Date.parse(product.sources[0].observedAt));
      assert.deepEqual(JSON.parse(String(row.product)), {
        ...otherProduct, storeSku: otherIdentity.storeSku, sources: [...product.sources, ...identity.sources],
      });
    } finally {
      db.close();
    }

    const wrongKind = load("product-identities", product);
    assert.equal(wrongKind.status, 1);
    assert.match(wrongKind.stderr, /without technical specifications/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
