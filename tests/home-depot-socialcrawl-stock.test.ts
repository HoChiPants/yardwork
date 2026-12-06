import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openHomeDepotCatalog } from "../server/homeDepotCatalogDb";
import { homeDepotStoreLocationWriter } from "../server/homeDepotStoreDirectory";

const internetNumber = "317987592";
const store = "0256";
const capturedAt = "2026-10-02T13:09:00.233Z";
const price = { current: 49.97, currency: "USD" };
const stock = { store_id: store, store_name: "Stadium", state: "FL", quantity: 34, in_stock: true,
  fulfillment: "pickup", service: "bopis", location_type: "store", is_selected_store: true };
const delivery = { ...stock, store_name: null, quantity: 79, fulfillment: "delivery", service: "express delivery", is_selected_store: false };
const shipToStore = { ...stock, quantity: 400, service: "boss", location_type: "online", is_selected_store: false };

function example(rows: Record<string, unknown>[] = [stock, delivery, shipToStore], time = capturedAt) {
  return { request: { internetNumber, store }, response: {
    success: true, platform: "home_depot", endpoint: "/v1/home_depot/product", request_id: "req_test_capture", captured_at: time,
    cached: true, data: { product: { id: internetNumber, url: `https://www.homedepot.com/p/${internetNumber}`,
      price, ext: { store_inventory: rows } } },
  } };
}

function files() {
  const directory = mkdtempSync(join(tmpdir(), "yardwork-socialcrawl-test-"));
  const database = join(directory, "catalog.sqlite");
  const input = join(directory, "capture.jsonl");
  const output = join(directory, "stock.jsonl");
  const db = openHomeDepotCatalog(database);
  try {
    homeDepotStoreLocationWriter(db)({ store, zip: "33607", label: "Stadium", city: "Tampa", state: "FL",
      address: "1712 N Dale Mabry Hwy", source: { provider: "Test directory", observedAt: capturedAt,
        url: "https://www.homedepot.com/l/Stadium/FL/Tampa/33607/256" } });
  } finally {
    db.close();
  }
  const normalize = () => spawnSync(process.execPath,
    ["--import", "tsx", "scripts/normalize-home-depot-socialcrawl-stock.ts", database, input, output], { encoding: "utf8" });
  return { directory, database, input, output, normalize };
}

test("a captured SocialCrawl response imports only selected shelf stock and keeps its original timestamp", () => {
  const { directory, database, input, output, normalize } = files();
  try {
    const zero = example([{ ...stock, quantity: 0, in_stock: false, is_selected_store: null }], "2026-10-02T13:10:00.000Z");
    writeFileSync(input, [example(), example([delivery, shipToStore]), zero].map((row) => JSON.stringify(row) + "\n").join(""));
    const result = normalize();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { captures: 3, records: 2, withoutPickupQuantity: 1 });
    const [available, unavailable] = readFileSync(output, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(available.channel, "pickup");
    assert.equal(available.store, "0256");
    assert.equal(available.zip, "33607");
    assert.equal(available.source.observedAt, capturedAt);
    assert.equal(available.quantity, 34);
    assert.equal(available.price, undefined);
    assert.equal(unavailable.availability, "out-of-stock");
    assert.equal(unavailable.quantity, 0);
    const imported = spawnSync(process.execPath, ["--import", "tsx", "scripts/import-home-depot-feed.ts", "stores", output], {
      env: { ...process.env, HOME_DEPOT_CATALOG_DB: database }, encoding: "utf8",
    });
    assert.equal(imported.status, 0, imported.stderr);
    const db = openHomeDepotCatalog(database);
    try {
      assert.equal(db.prepare("SELECT count(*) AS total FROM store_observation_history").get()?.total, 2);
      const latest = db.prepare("SELECT observation FROM store_observation").get();
      assert.equal(JSON.parse(String(latest?.observation)).quantity, 0);
    } finally {
      db.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("an unpadded selected store or a redacted example cannot replace an existing stock export", () => {
  const { directory, input, output, normalize } = files();
  try {
    writeFileSync(output, "previous stock export\n");
    const wrongStore = example([{ ...stock, store_id: "256" }]);
    const demo = example();
    const redacted = { ...demo, response: { ...demo.response, redacted: true } };
    for (const invalid of [wrongStore, redacted]) {
      writeFileSync(input, [example(), invalid].map((row) => JSON.stringify(row) + "\n").join(""));
      const result = normalize();
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Invalid stock capture at line 2/);
      assert.equal(readFileSync(output, "utf8"), "previous stock export\n");
      assert.equal(readdirSync(directory).some((path) => path.startsWith(".yardwork-socialcrawl-")), false);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
