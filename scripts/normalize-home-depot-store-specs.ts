import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import { z } from "zod";
import { homeDepotInternetNumber, homeDepotListingId, homeDepotProductDetails, type HomeDepotProductDetails } from "../src/homeDepotCatalogSchema";

const tableRow = z.strictObject({
  group: z.enum(["Dimensions", "Details", "Warranty / Certifications"]),
  name: z.string().trim().min(1).max(110),
  value: z.string().trim().min(1).max(150),
});
const capturedTable = z.strictObject({
  id: homeDepotInternetNumber,
  url: z.url().max(2048),
  sourceUrl: z.url().max(2048).optional(),
  model: z.string().trim().min(1).max(120),
  storeSku: z.string().regex(/^\d{1,16}$/).optional(),
  brand: z.string().trim().min(1).max(160).optional(),
  observedAt: z.iso.datetime(),
  sourceSection: z.literal("Product details").optional(),
  rows: z.array(tableRow).min(2).max(1000),
}).refine(({ id, url, sourceUrl }) => homeDepotListingId(url) === id
  && (!sourceUrl || homeDepotListingId(sourceUrl) === id), "The product and source pages must identify the captured Internet number.");

const identity = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const conflicts = (saved: string | undefined, captured: string | undefined) =>
  !!saved && !!captured && identity(saved) !== identity(captured);
const brandNavigationLabels = new Set(["brands", "allbrands", "shopbrands", "shopallbrands"]);
const provider = "Home Depot product specification table";

function listingName(url: string, model: string) {
  const slug = new URL(url).pathname.split("/").filter(Boolean)[1];
  if (!slug || /^\d+$/.test(slug)) return undefined;
  const parts = slug.split("-");
  const key = identity(model);
  let suffix = "";
  while (parts.length > 1 && suffix.length < key.length) suffix = identity(parts.pop()!) + suffix;
  return suffix === key ? parts.join(" ") : undefined;
}

const [database, manifest, ...captures] = process.argv.slice(2);
if (!database || !manifest || !captures.length) {
  throw Error("Usage: tsx scripts/normalize-home-depot-store-specs.ts CATALOG.sqlite MANIFEST.json CAPTURE.jsonl [...]");
}
const db = new DatabaseSync(database, { readOnly: true });
const products = new Map<string, HomeDepotProductDetails>();
const counts = { captured: 0, fields: 0, skippedNoStoreEvidence: 0, skippedPriorSpecs: 0,
  skippedIdentityConflict: 0, listingsWithRepeatedFields: 0, addedMissingIdentities: 0, skippedInvalidRecord: 0, duplicates: 0 };
const rejected: { id: string; reason: string }[] = [];

try {
  const lookup = db.prepare(`SELECT d.product, d.observed_at FROM listing l
    LEFT JOIN product_details d ON d.id = l.id WHERE l.id = ?
    AND EXISTS (SELECT 1 FROM store_observation_history h WHERE h.id = l.id)`);
  for (const file of captures) {
    for (const line of readFileSync(file, "utf8").split(/\r?\n/).filter((row) => row.trim())) {
      const table = capturedTable.parse(JSON.parse(line));
      counts.captured++;
      if (products.has(table.id)) {
        counts.duplicates++;
        continue;
      }
      const saved = lookup.get(Number(table.id));
      if (!saved) {
        counts.skippedNoStoreEvidence++;
        rejected.push({ id: table.id, reason: "No saved store observation" });
        continue;
      }
      const prior = saved.product ? homeDepotProductDetails.parse(JSON.parse(String(saved.product))) : undefined;
      if (prior?.specifications.length) {
        counts.skippedPriorSpecs++;
        continue;
      }
      const brand = table.brand && !brandNavigationLabels.has(identity(table.brand)) ? table.brand : undefined;
      if (conflicts(prior?.model, table.model) || conflicts(prior?.brand, brand) || conflicts(prior?.storeSku, table.storeSku)) {
        counts.skippedIdentityConflict++;
        rejected.push({ id: table.id, reason: "Brand, model or Store SKU conflict" });
        continue;
      }
      const specifications = new Map<string, typeof table.rows>();
      for (const row of table.rows) {
        const key = `${row.group}\n${row.name.toLowerCase()}`;
        const sameName = specifications.get(key) ?? [];
        if (!sameName.some(({ value }) => value === row.value)) sameName.push(row);
        specifications.set(key, sameName);
      }
      const groups = [...specifications.values()];
      const fields = groups.flatMap((values) => values.length === 1 ? values : values.map((row, index) => ({
        group: "Repeated retailer specifications", name: `${row.group} · ${row.name} (${index + 1})`, value: row.value,
      })));
      const sources = [{ url: table.sourceUrl ?? table.url, provider: table.sourceSection ? "Home Depot product details" : provider,
        observedAt: table.observedAt }, ...(prior?.sources ?? [])];
      const name = prior?.name ?? listingName(table.url, table.model);
      const result = homeDepotProductDetails.safeParse({ ...prior, internetNumber: table.id, name,
        model: table.model, brand: brand ?? prior?.brand, storeSku: table.storeSku ?? prior?.storeSku,
        url: table.url, specifications: fields, sources });
      if (!result.success || Date.parse(table.observedAt) < Number(saved.observed_at)) {
        counts.skippedInvalidRecord++;
        rejected.push({ id: table.id, reason: "Product schema or source chronology mismatch" });
        continue;
      }
      products.set(table.id, result.data);
      counts.fields += result.data.specifications.length;
      if (!prior) counts.addedMissingIdentities++;
      if (groups.some((values) => values.length > 1)) counts.listingsWithRepeatedFields++;
    }
  }
} finally {
  db.close();
}

if (!products.size) throw Error("No exact store-backed listing had importable specification rows.");
const rows = [...products.values()].sort((a, b) => Number(a.internetNumber) - Number(b.internetNumber));
const output = path.basename(manifest, ".json") + ".products.jsonl.gz";
const payload = gzipSync(rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
const sha256 = createHash("sha256").update(payload).digest("hex");
writeFileSync(path.join(path.dirname(manifest), output), payload);
writeFileSync(manifest, JSON.stringify({ provider, deliveredAt: new Date().toISOString(),
  files: [{ kind: "products", path: output, sha256 }] }, null, 2) + "\n");
const summary = { ...counts, products: rows.length, manifest, rejected };
writeFileSync(path.join(path.dirname(manifest), path.basename(manifest, ".json") + ".report.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify({ ...counts, products: rows.length, manifest }));
