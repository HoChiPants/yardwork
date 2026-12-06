import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { homeDepotInternetNumber, homeDepotListingId, homeDepotStockObservation, homeDepotStoreLocation } from "../src/homeDepotCatalogSchema";

const capture = z.strictObject({
  sourceUrl: z.url(),
  row: z.object({
    status: z.enum(["SUCCESS", "FAILED"]),
    productId: homeDepotInternetNumber.nullish(),
    productUrl: z.url().nullish(),
    storeId: z.string().nullish(),
    storeName: z.string().trim().min(1).max(160).nullish(),
    storeAddress: z.string().trim().nullish(),
    zipCodeRequested: z.string().regex(/^\d{5}$/).nullish(),
    stockQuantity: z.number().int().nonnegative().nullish(),
    inStock: z.boolean().nullish(),
    price: z.number().nonnegative().nullish(),
    checkedAt: z.iso.datetime(),
  }),
});

const args = process.argv.slice(2);
if (args.length !== 3) {
  throw Error("Usage: tsx scripts/normalize-home-depot-apify-stock.ts CATALOG.sqlite CAPTURES.jsonl STORES.jsonl");
}
const [database, input, output] = args.map((value) => resolve(value));
if (input === output || database === output) throw Error("Provide a separate output file.");
const db = new DatabaseSync(database, { readOnly: true });
const counts = { captures: 0, records: 0, failed: 0, withoutQuantity: 0 };

async function* observations() {
  const lookup = db.prepare("SELECT location FROM store_location WHERE store = ?");
  const source = createReadStream(input, { encoding: "utf8" });
  const lines = createInterface({ input: source, crlfDelay: Infinity });
  let lineNumber = 0;
  try {
    for await (const line of lines) {
      lineNumber++;
      if (!line.trim()) continue;
      const { sourceUrl, row } = capture.parse(JSON.parse(line));
      counts.captures++;
      if (row.status === "FAILED") {
        counts.failed++;
        continue;
      }
      if (row.stockQuantity == null) {
        counts.withoutQuantity++;
        continue;
      }
      if (!row.productId || !row.productUrl || homeDepotListingId(row.productUrl) !== row.productId) {
        throw Error("The reported Home Depot listing must match its Internet number.");
      }
      if (!row.storeId || !/^\d{4}$/.test(row.storeId)) throw Error("Use the four-digit store number from the export.");
      const result = lookup.get(row.storeId);
      if (!result) throw Error(`Store ${row.storeId} is missing from the catalog directory.`);
      const location = homeDepotStoreLocation.parse(JSON.parse(String(result.location)));
      const address = row.storeAddress ?? "";
      const region = /,\s*([A-Z]{2})[,\s]+(\d{5})(?:-\d{4})?$/i.exec(address);
      const streetNumber = /^\d+/.exec(address)?.[0];
      if (!region || region[1].toUpperCase() !== location.state || region[2] !== location.zip
        || !streetNumber || streetNumber !== /^\d+/.exec(location.address)?.[0]) {
        throw Error(`The reported address does not match store ${row.storeId} in the catalog directory.`);
      }
      if (Date.parse(row.checkedAt) > Date.now()) throw Error("Capture time is in the future.");
      const available = row.stockQuantity > 0;
      if (row.inStock != null && row.inStock !== available) throw Error("The reported stock flag conflicts with the quantity.");
      const normalized = homeDepotStockObservation.parse({
        internetNumber: row.productId, store: location.store, zip: location.zip,
        channel: "in-store", availability: available ? "in-stock" : "out-of-stock", quantity: row.stockQuantity,
        ...(row.price == null ? {} : { price: row.price, currency: "USD" }),
        source: { provider: "Home Depot digital storefront via Apify", url: sourceUrl, observedAt: row.checkedAt,
          searchZip: row.zipCodeRequested ?? undefined, storeName: row.storeName ?? location.label },
      });
      counts.records++;
      yield JSON.stringify(normalized) + "\n";
    }
  } catch (error) {
    throw Error(`Invalid ZIP inventory capture at line ${lineNumber}.`, { cause: error });
  } finally {
    lines.close();
    source.destroy();
  }
}

try {
  const temporaryDirectory = await mkdtemp(join(dirname(output), ".yardwork-apify-stock-"));
  try {
    const temporaryFile = join(temporaryDirectory, "stock.jsonl");
    await pipeline(Readable.from(observations()), createWriteStream(temporaryFile));
    if (!counts.records) throw Error("The captures contain no verified store quantities.");
    await rename(temporaryFile, output);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
  console.log(JSON.stringify(counts));
} finally {
  db.close();
}
