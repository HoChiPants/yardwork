import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { PassThrough, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";
import { z } from "zod";
import { homeDepotProductDetails, homeDepotPurchasePolicy, homeDepotStockObservation, homeDepotStoreLocation, homeDepotStoreProduct } from "../src/homeDepotCatalogSchema";
import { productDetailsWriter, purchasePolicyWriter, storeObservationWriter, storeProductWriter } from "../server/homeDepotCatalog";
import { homeDepotCatalogFilename, openHomeDepotCatalog } from "../server/homeDepotCatalogDb";
import { homeDepotStoreLocationWriter } from "../server/homeDepotStoreDirectory";

const fileKind = z.enum(["products", "product-identities", "stores", "store-products", "store-locations", "purchase-policies"]);
const productIdentity = homeDepotProductDetails.refine(
  (row) => row.specifications.length === 0 && !row.fixtureMounting && !row.bagYield && !row.documents?.length,
  "Identity imports accept product names and identifiers without technical specifications.",
);
type FileKind = z.infer<typeof fileKind>;

const manifestSchema = z.strictObject({
  provider: z.string().trim().min(1).max(160),
  deliveredAt: z.iso.datetime(),
  files: z.array(z.strictObject({
    path: z.string().min(1), kind: fileKind, sha256: z.string().regex(/^[a-fA-F0-9]{64}$/).transform((value) => value.toLowerCase()),
  })).min(1),
});
type Delivery = { provider: string; deliveredAt: string; sha256: string };
type ImportResult = { kind: FileKind; records: number; updated: number };

const [kind, filename] = process.argv.slice(2);
if (!filename || (kind !== "batch" && !fileKind.safeParse(kind).success)) {
  throw Error(`Usage: npm run catalog:import -- ${fileKind.options.join("|")} FILE.jsonl[.gz], or batch MANIFEST.json`);
}
const directory = process.env.DATA_DIR ?? fileURLToPath(new URL("../data", import.meta.url));
const db = openHomeDepotCatalog(process.env.HOME_DEPOT_CATALOG_DB ?? homeDepotCatalogFilename(directory));

function feedWriter(kind: FileKind) {
  if (kind === "products") {
    const write = productDetailsWriter(db);
    return (input: unknown) => write(homeDepotProductDetails.parse(input));
  }
  if (kind === "product-identities") {
    const write = productDetailsWriter(db, { identityOnly: true });
    return (input: unknown) => write(productIdentity.parse(input));
  }
  if (kind === "stores") {
    const write = storeObservationWriter(db);
    return (input: unknown) => write(homeDepotStockObservation.parse(input));
  }
  if (kind === "store-locations") {
    const write = homeDepotStoreLocationWriter(db);
    return (input: unknown) => write(homeDepotStoreLocation.parse(input));
  }
  if (kind === "purchase-policies") {
    const write = purchasePolicyWriter(db);
    return (input: unknown) => write(homeDepotPurchasePolicy.parse(input));
  }
  const write = storeProductWriter(db);
  return (input: unknown) => write(homeDepotStoreProduct.parse(input));
}

async function verifyExistingFile(filename: string, expected: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filename)) hash.update(chunk);
  if (hash.digest("hex") !== expected) throw Error(`SHA-256 mismatch for ${filename}.`);
}

async function importFile(kind: FileKind, filename: string, delivery?: Delivery): Promise<ImportResult & { replayed?: boolean }> {
  const storeLine = feedWriter(kind);
  db.exec("BEGIN IMMEDIATE");
  let open = true;
  let lineNumber = 0;
  let records = 0;
  let updated = 0;
  try {
    if (delivery) {
      const prior = db.prepare("SELECT records FROM catalog_feed_delivery WHERE kind = ? AND sha256 = ?").get(kind, delivery.sha256);
      if (prior) {
        db.exec("COMMIT");
        open = false;
        await verifyExistingFile(filename, delivery.sha256);
        return { kind, records: Number(prior.records), updated: 0, replayed: true };
      }
    }

    const source = createReadStream(filename);
    const digest = createHash("sha256");
    const measure = new Transform({
      transform(chunk, _encoding, callback) {
        digest.update(chunk);
        callback(null, chunk);
      },
    });
    const read = new PassThrough();
    const stream = pipeline([source, measure, ...(filename.endsWith(".gz") ? [createGunzip()] : []), read]);
    void stream.catch(() => {});
    const lines = createInterface({ input: read, crlfDelay: Infinity });
    try {
      for await (const line of lines) {
        lineNumber++;
        if (!line.trim()) continue;
        updated += storeLine(JSON.parse(line));
        records++;
      }
      await stream;
    } finally {
      lines.close();
      read.destroy();
      await stream.catch(() => {});
    }

    if (!records) throw Error("The feed contains no records.");
    if (delivery) {
      if (digest.digest("hex") !== delivery.sha256) throw Error("SHA-256 mismatch.");
      db.prepare(`INSERT INTO catalog_feed_delivery (kind, sha256, provider, delivered_at, imported_at, records, updated)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(kind, delivery.sha256, delivery.provider, delivery.deliveredAt, new Date().toISOString(), records, updated);
    }
    db.exec("COMMIT");
    open = false;
    return { kind, records, updated };
  } catch (error) {
    if (open) db.exec("ROLLBACK");
    throw Error(`${filename} near line ${lineNumber}: ${error instanceof Error ? error.message : error}`);
  }
}

try {
  if (kind === "batch") {
    const manifest = manifestSchema.parse(JSON.parse(await readFile(filename, "utf8")));
    db.exec(`CREATE TABLE IF NOT EXISTS catalog_feed_delivery (
      kind TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      provider TEXT NOT NULL,
      delivered_at TEXT NOT NULL,
      imported_at TEXT NOT NULL,
      records INTEGER NOT NULL,
      updated INTEGER NOT NULL,
      PRIMARY KEY (kind, sha256)
    ) WITHOUT ROWID`);
    for (const file of manifest.files) {
      const imported = await importFile(file.kind, path.resolve(path.dirname(filename), file.path), {
        provider: manifest.provider, deliveredAt: manifest.deliveredAt, sha256: file.sha256,
      });
      console.log(JSON.stringify({ ...imported, file: file.path, sha256: file.sha256 }));
    }
  } else {
    console.log(JSON.stringify(await importFile(fileKind.parse(kind), filename)));
  }
} finally {
  db.close();
}
