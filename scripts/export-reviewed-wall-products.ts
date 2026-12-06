import { electricalWallProductBatch } from "../src/electricalProductEvidence";
import { sidingWallProductBatch } from "../src/sidingProductEvidence";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { drywallProductBatch } from "../src/drywallProductEvidence";
import { homeDepotProductDetails } from "../src/homeDepotCatalogSchema";
import { wallProductBatch } from "../src/wallProductEvidence";

const directory = process.argv[2];
if (!directory) throw Error("Give the output directory for the reviewed wall product batch.");
const target = resolve(directory);
const products = wallProductBatch.parse([...drywallProductBatch, ...electricalWallProductBatch, ...sidingWallProductBatch]).flatMap(({ name, manufacturer, model, role, listing, facts, discrepancies }) => {
  if (!listing) return [];
  const sources = [...new Map(facts.map(({ url, provider, observedAt }) => [url, { url, provider, observedAt }])).values()];
  return [homeDepotProductDetails.parse({
    internetNumber: listing.internetNumber, name, url: listing.url, storeSku: listing.storeSku, brand: manufacturer, model: listing.retailerModel ?? model,
    department: role.startsWith("electrical-") ? "Electrical" : "Building Materials",
    sources,
    specifications: [
      ...facts.map(({ label, original, provider }) => ({ group: provider, name: label, value: original })),
      ...discrepancies.map((value, i) => ({ group: "Yardwork source review", name: `Discrepancy ${i + 1}`, value })),
    ],
  })];
});
const filename = "reviewed-wall-products.jsonl";
const data = products.map((product) => JSON.stringify(product)).join("\n") + "\n";
const sha256 = createHash("sha256").update(data).digest("hex");
const deliveredAt = products.flatMap(({ sources }) => sources.map(({ observedAt }) => observedAt)).sort().at(-1);
const manifest = { provider: "Yardwork manufacturer and Home Depot source review", deliveredAt,
  files: [{ path: filename, kind: "products", sha256 }] };
mkdirSync(target, { recursive: true });
writeFileSync(join(target, filename), data);
writeFileSync(join(target, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
