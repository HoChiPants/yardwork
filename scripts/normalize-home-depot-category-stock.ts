import { readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { homeDepotInternetNumber, homeDepotStockObservation, homeDepotStoreLocation } from "../src/homeDepotCatalogSchema";

const capture = z.strictObject({
  store: z.string().regex(/^\d{4}$/),
  header: z.string().trim().min(1),
  searchZip: z.string().regex(/^\d{5}$/),
  sourceUrl: z.url().max(2048).refine((value) => {
    const url = new URL(value);
    return url.origin === "https://www.homedepot.com" && !url.username && !url.password
      && url.pathname.startsWith("/b/") && url.pathname.includes("/Pick-Up-Today/");
  }),
  observedAt: z.iso.datetime(),
  rows: z.array(z.tuple([
    homeDepotInternetNumber, z.number().int().positive(), z.string().trim().min(1),
    z.number().nonnegative().nullable(), z.string().trim().min(1).nullable(),
  ])).min(1),
});
const normalize = (name: string) => name.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
const [database, input, output] = process.argv.slice(2);
if (!database || !input || !output) {
  throw Error("Usage: tsx scripts/normalize-home-depot-category-stock.ts CATALOG.sqlite CAPTURE.jsonl OUTPUT.jsonl");
}

const db = new DatabaseSync(database, { readOnly: true });
try {
  const find = db.prepare("SELECT location FROM store_location WHERE store = ?");
  const seen = new Set<string>();
  const records = [];
  for (const line of readFileSync(input, "utf8").split(/\r?\n/).filter((text) => text.trim())) {
    const page = capture.parse(JSON.parse(line));
    const store = find.get(page.store);
    const location = store && homeDepotStoreLocation.parse(JSON.parse(String(store.location)));
    if (!location?.label || location.zip !== page.searchZip
      || normalize(page.header.split(/\r?\n/, 1)[0]) !== normalize(location.label)) {
      throw Error(`The selected store and ZIP do not match the directory for store ${page.store}.`);
    }
    for (const [internetNumber, quantity, storeName, price] of page.rows) {
      if (normalize(storeName) !== normalize(location.label)) {
        throw Error(`Listing ${internetNumber} names ${storeName} for pickup, expected ${location.label}.`);
      }
      const key = JSON.stringify([internetNumber, page.store, page.searchZip, page.observedAt]);
      if (seen.has(key)) throw Error(`Duplicate capture for listing ${internetNumber} at store ${page.store}.`);
      seen.add(key);
      records.push(homeDepotStockObservation.parse({
        internetNumber, store: page.store, zip: page.searchZip, channel: "pickup", availability: "in-stock", quantity,
        ...(price === null ? {} : { price, currency: "USD" }),
        source: { provider: "Home Depot category listing", url: page.sourceUrl, observedAt: page.observedAt, storeName },
      }));
    }
  }
  if (!records.length) throw Error("The capture contains no validated pickup observations.");
  writeFileSync(output, records.map((row) => JSON.stringify(row)).join("\n") + "\n");
  console.log(JSON.stringify({ records: records.length, stores: new Set(records.map(({ store }) => store)).size }));
} finally {
  db.close();
}
