import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { homeDepotProductDetails } from "../src/homeDepotCatalogSchema";
import { roomCleanAirChanges, savedRoomAirCleanerRatings } from "../src/roomAirCleanerCatalog";

const products = readFileSync(new URL("../scripts/home-depot-reviewed-air-purifier-specs.jsonl", import.meta.url), "utf8")
  .trim().split("\n").map((line) => homeDepotProductDetails.parse(JSON.parse(line)));

test("only a published particle-specific rating enters the room estimate", () => {
  const winix = products.find(({ internetNumber }) => internetNumber === "315963585")!;
  const levoit = products.find(({ internetNumber }) => internetNumber === "317951088")!;
  const saved = [winix, levoit].map((product) => ({
    internetNumber: product.internetNumber, name: product.name, url: product.url, product,
  }));
  const ratings = savedRoomAirCleanerRatings(saved);
  assert.deepEqual(ratings.map(({ particle, rate }) => [particle, rate]), [["Smoke", 233], ["Dust", 230], ["Pollen", 235]]);
  assert.equal(ratings[0].source.provider, "EPA ENERGY STAR room air cleaner analysis");
  assert.equal(roomCleanAirChanges(ratings[0].rate, 360, 8)?.toFixed(2), "4.85");
  assert.equal(roomCleanAirChanges(ratings[0].rate, 360, 10)?.toFixed(2), "3.88");
  assert.equal(roomCleanAirChanges(ratings[0].rate, 360, 0), undefined);
});

test("an active EPA rating needs the room-air-cleaner record for its certification ID", () => {
  const product = products.find(({ internetNumber }) => internetNumber === "317951088")!;
  const reference = { internetNumber: product.internetNumber, name: product.name, url: product.url, product };
  const group = "EPA ENERGY STAR";
  product.specifications = [
    { group, name: "ENERGY STAR Unique ID", value: "1001" },
    { group, name: "Smoke-Free Clean Air Delivery Rate (cfm)", value: "125.2" },
  ];
  product.sources = [{ provider: group, url: "https://data.energystar.gov/resource/8dv7-nngq.json?pd_id=1001", observedAt: "2026-12-02T17:10:19Z" }];
  assert.deepEqual(savedRoomAirCleanerRatings([reference]), []);
  product.sources[0].url = "https://data.energystar.gov/resource/gaa3-swy6.json?pd_id=1001";
  assert.equal(savedRoomAirCleanerRatings([reference])[0].rate, 125.2);
});
