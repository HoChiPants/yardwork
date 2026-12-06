import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { homeDepotProductDetails } from "../src/homeDepotCatalogSchema";
import { savedInsulationRatings } from "../src/insulationCatalog";

const products = readFileSync(new URL("../scripts/home-depot-reviewed-fiberglass-pickup-specs.jsonl", import.meta.url), "utf8")
  .trim().split("\n").map((line) => homeDepotProductDetails.parse(JSON.parse(line)));

test("saved exact insulation listings provide R-values with their rated thicknesses", () => {
  const references = products.map((product) => ({
    internetNumber: product.internetNumber, name: product.name, url: product.url, product,
  }));
  const ratings = savedInsulationRatings(references);
  assert.equal(ratings.length, 12);
  const smallRoll = ratings.find(({ key }) => key === "100320315")!;
  assert.deepEqual([smallRoll.rValue, smallRoll.thickness], [6.7, 2]);
  const roll = ratings.find(({ key }) => key === "205687672")!;
  assert.deepEqual([roll.rValue, roll.thickness], [15, 3.5]);
  assert.equal(roll.source.url, "https://www.homedepot.com/p/205687672");
});

test("comparison excludes unscoped and conflicting specifications", () => {
  const input = products.find(({ internetNumber }) => internetNumber === "205687672")!;
  const reference = { internetNumber: input.internetNumber, name: input.name, url: input.url };
  const otherListing = { ...input, sources: [{ ...input.sources[0], url: "https://www.homedepot.com/p/100320315" }] };
  assert.deepEqual(savedInsulationRatings([{ ...reference, product: otherListing }]), []);
  const conflict = { ...input, specifications: [...input.specifications,
    { group: "Home Depot specifications table", name: "Insulation R-Value", value: "R14" },
  ] };
  assert.deepEqual(savedInsulationRatings([{ ...reference, product: conflict }]), []);
});
