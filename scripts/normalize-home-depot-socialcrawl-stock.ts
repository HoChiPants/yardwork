import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { homeDepotInternetNumber, homeDepotListingId, homeDepotStockObservation, homeDepotStoreLocation } from "../src/homeDepotCatalogSchema";

const endpoint = "https://www.socialcrawl.dev/v1/home_depot/product";
const storeId = z.string().regex(/^\d{4}$/);
const inventoryRow = z.object({
  store_id: z.string(),
  store_name: z.string().nullish(),
  state: z.string().nullish(),
  in_stock: z.boolean().nullish(),
  quantity: z.number().int().nonnegative().nullish(),
  fulfillment: z.string().nullish(),
  service: z.string().nullish(),
  location_type: z.string().nullish(),
  is_selected_store: z.boolean().nullish(),
});
const capture = z.strictObject({
  request: z.strictObject({ internetNumber: homeDepotInternetNumber, store: storeId }),
  response: z.object({
    success: z.literal(true),
    platform: z.literal("home_depot"),
    endpoint: z.literal("/v1/home_depot/product"),
    captured_at: z.iso.datetime(),
    redacted: z.literal(false).optional(),
    request_id: z.string().refine((id) => !id.startsWith("req_example")).optional(),
    data: z.object({ product: z.object({
      id: homeDepotInternetNumber,
      url: z.url(),
      ext: z.object({ store_inventory: z.array(inventoryRow) }),
    }) }),
  }),
});

const args = process.argv.slice(2);
if (args.length !== 3) {
  throw Error("Usage: tsx scripts/normalize-home-depot-socialcrawl-stock.ts CATALOG.sqlite CAPTURE.jsonl OUTPUT.jsonl");
}
const [database, input, output] = args.map((argument) => resolve(argument));
if (input === output || database === output) throw Error("Provide a separate output file.");
const db = new DatabaseSync(database, { readOnly: true });
const counts = { captures: 0, records: 0, withoutPickupQuantity: 0 };

async function* observations() {
  const storeLookup = db.prepare("SELECT location FROM store_location WHERE store = ?");
  const source = createReadStream(input, { encoding: "utf8" });
  const lines = createInterface({ input: source, crlfDelay: Infinity });
  let lineNumber = 0;
  try {
    for await (const line of lines) {
      lineNumber++;
      if (!line.trim()) continue;
      const { request, response } = capture.parse(JSON.parse(line));
      const product = response.data.product;
      if (product.id !== request.internetNumber || homeDepotListingId(product.url) !== request.internetNumber) {
        throw Error("The requested Internet number, product ID and Home Depot URL must agree.");
      }
      const checkTime = Date.parse(response.captured_at);
      if (checkTime > Date.now()) throw Error("Capture time is in the future.");
      const record = storeLookup.get(request.store);
      if (!record) throw Error(`Store ${request.store} is missing from the catalog directory.`);
      const location = homeDepotStoreLocation.parse(JSON.parse(String(record.location)));
      const inventory = product.ext.store_inventory;
      const marked = inventory.filter((row) => row.is_selected_store === true);
      if (marked.length > 1 || (marked.length === 1 && marked[0].store_id !== request.store)) {
        throw Error("The selected inventory row does not identify the requested store.");
      }
      const noSelection = inventory.every((row) => row.is_selected_store == null);
      const eligible = inventory.filter((row) => row.store_id === request.store && row.fulfillment === "pickup"
        && row.service === "bopis" && row.location_type === "store" && (noSelection || row.is_selected_store === true));
      if (eligible.length > 1) throw Error("The response has multiple pickup stock rows for the selected store.");
      counts.captures++;
      const shelf = eligible[0];
      if (!shelf || shelf.quantity == null) {
        counts.withoutPickupQuantity++;
        continue;
      }
      if (shelf.state && shelf.state !== location.state) throw Error("The selected inventory row has a different state.");
      const available = shelf.quantity > 0;
      if (shelf.in_stock != null && shelf.in_stock !== available) throw Error("The shelf quantity conflicts with the stock flag.");
      const url = new URL(endpoint);
      url.searchParams.set("item_id", request.internetNumber);
      url.searchParams.set("store_id", request.store);
      const normalized = homeDepotStockObservation.parse({
        internetNumber: request.internetNumber, store: location.store, zip: location.zip, channel: "pickup",
        availability: available ? "in-stock" : "out-of-stock", quantity: shelf.quantity,
        source: { provider: "SocialCrawl Home Depot product API", url: url.href, observedAt: response.captured_at,
          storeName: shelf.store_name || location.label },
      });
      counts.records++;
      yield JSON.stringify(normalized) + "\n";
    }
  } catch (error) {
    throw Error(`Invalid stock capture at line ${lineNumber}.`, { cause: error });
  } finally {
    lines.close();
    source.destroy();
  }
}

try {
  const temporaryDirectory = await mkdtemp(join(dirname(output), ".yardwork-socialcrawl-"));
  try {
    const temporaryFile = join(temporaryDirectory, "stock.jsonl");
    await pipeline(Readable.from(observations()), createWriteStream(temporaryFile));
    if (!counts.records) throw Error("The captures contain no verified pickup quantities.");
    await rename(temporaryFile, output);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
  console.log(JSON.stringify(counts));
} finally {
  db.close();
}
