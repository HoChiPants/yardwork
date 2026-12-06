import type { HomeDepotProjectReference } from "./homeDepotCatalogSchema";
import { z } from "zod";

const evidenceUrl = z.url().refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password && !url.port;
}, "Use a public HTTPS source.");

export const wallProductEvidence = z.strictObject({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(200),
  manufacturer: z.string().min(1).max(120),
  model: z.string().min(1).max(120),
  role: z.enum(["drywall-sheet", "joint-compound", "electrical-box", "electrical-device", "electrical-plate", "electrical-cable", "siding-panel", "siding-starter", "siding-trim"]),
  listing: z.strictObject({
    internetNumber: z.string().regex(/^[1-9]\d{8}$/),
    retailerModel: z.string().min(1).max(120).optional(),
    storeSku: z.string().regex(/^\d{1,16}$/).optional(),
    url: evidenceUrl,
    observedAt: z.iso.datetime(),
  }).optional(),
  facts: z.array(z.strictObject({
    label: z.string().min(1).max(120),
    original: z.string().min(1).max(240),
    provider: z.string().min(1).max(120),
    url: evidenceUrl,
    observedAt: z.iso.datetime(),
  })).min(1).max(24),
  discrepancies: z.array(z.string().min(1).max(240)).max(12),
}).refine(({ listing }) => !listing || (() => {
  if (!URL.canParse(listing.url)) return false;
  const url = new URL(listing.url);
  return url.hostname === "www.homedepot.com" && url.pathname.startsWith("/p/") &&
    url.pathname.replace(/\/$/, "").split("/").at(-1) === listing.internetNumber;
})(), "The listing link must match the Home Depot Internet number.");

export type WallProductEvidence = z.infer<typeof wallProductEvidence>;

export const wallProductBatch = z.array(wallProductEvidence).superRefine((products, context) => {
  const listings = new Set<string>();
  const identities = new Set<string>();
  const ids = new Set<string>();
  for (const [index, { id, manufacturer, model, listing }] of products.entries()) {
    const identity = JSON.stringify([manufacturer.toLowerCase(), model.toLowerCase()]);
    if (ids.has(id) || identities.has(identity) || (listing && listings.has(listing.internetNumber))) {
      context.addIssue({ code: "custom", path: [index], message: "Duplicate product ID, manufacturer model, or retailer listing." });
    }
    ids.add(id);
    identities.add(identity);
    if (listing) listings.add(listing.internetNumber);
  }
});

export function productEvidenceLines(product: WallProductEvidence) {
  return [
    `${product.name} · ${product.manufacturer} model ${product.model}${product.listing ? ` · Home Depot #${product.listing.internetNumber}` : ""}`,
    ...product.discrepancies,
  ];
}

export function reviewedWallListing(
  product: Pick<WallProductEvidence, "id" | "name" | "manufacturer" | "model" | "role">,
  details: { internetNumber: string; storeSku?: string; retailerModel?: string },
  sources: { url: string; facts: Record<string, string> }[],
  retailFacts: Record<string, string>,
  observedAt = "2026-12-03T19:16:00.000Z",
) {
  const url = `https://www.homedepot.com/p/${details.internetNumber}`;
  const retail = { url, facts: retailFacts };
  return wallProductEvidence.parse({
    ...product,
    listing: { ...details, url, observedAt },
    facts: [...sources, retail].flatMap((source) => Object.entries(source.facts).map(([label, original]) => ({
      label, original, url: source.url, provider: source === retail ? "Home Depot" : product.manufacturer, observedAt,
    }))),
    discrepancies: [],
  });
}

export function wallProductMatches(saved: WallProductEvidence | undefined, reviewed: WallProductEvidence) {
  return saved?.id === reviewed.id && saved.role === reviewed.role && saved.model === reviewed.model &&
    saved.manufacturer === reviewed.manufacturer && saved.listing?.internetNumber === reviewed.listing?.internetNumber;
}

type Dimension = "width" | "length" | "height" | "thickness" | "depth" | "exposure" | "exposure per lap";

function lengthInches(value: string, label: string) {
  const text = value.trim().toLowerCase()
    .replace(/(\d)([½¼¾⅛⅜⅝⅞])/g, "$1 $2")
    .replace(/[½¼¾⅛⅜⅝⅞]/g, (fraction) => ({ "½": "1/2", "¼": "1/4", "¾": "3/4", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8" }[fraction]!));
  const feetAndInches = /^(\d+)\s*(?:ft\.?|['′])\s*(\d+(?:\.\d+)?)\s*(?:in\.?|["″])$/.exec(text);
  if (feetAndInches) return { inches: Number(feetAndInches[1]) * 12 + Number(feetAndInches[2]), tolerance: 0.001 };
  const match = /^(?:(\d+)\s*[- ]\s*)?((?:\d*\.)?\d+)(?:\s*\/\s*([1-9]\d*))?\s*(in(?:ches)?\.?|ft\.?|feet|mm|["″'′])?$/.exec(text);
  if (!match) return;
  const amount = Number(match[1] ?? 0) + Number(match[2]) / Number(match[3] ?? 1);
  const unit = match[4] ?? label.toLowerCase().match(/\((ft\.?|feet|mm|in\.?)\)/)?.[1] ?? "in";
  if (unit === "mm") return { inches: amount / 25.4, tolerance: 0.025 };
  return { inches: amount * (/^(?:f|['′])/.test(unit) ? 12 : 1), tolerance: 0.001 };
}

function originalLength(value: string, label: string) {
  const dual = /^(.+?)\s+\(((?:\d*\.)?\d+)\s*mm\)$/i.exec(value.trim());
  if (!dual) return lengthInches(value, label);
  const primary = lengthInches(dual[1], label);
  if (primary && Math.abs(primary.inches - Number(dual[2]) / 25.4) <= 0.025) return primary;
}

/** Cross-check observed listing dimensions against the exact reviewed item. */
export function wallListingIssue(
  reference: HomeDepotProjectReference,
  product: WallProductEvidence,
  dimensions: Partial<Record<Dimension, number>>,
) {
  if (!("internetNumber" in reference) || reference.internetNumber !== product.listing?.internetNumber) return "Reference only. This listing has no reviewed fit.";
  const reported = reference.product;
  const model = product.listing.retailerModel ?? product.model;
  if (reported?.model && reported.model.trim().toLowerCase() !== model.toLowerCase()) {
    return `Model conflict · ${reported.model} vs ${model}.`;
  }
  for (const { name, value } of reported?.specifications ?? []) {
    const label = name.trim().toLowerCase();
    const dimension = /^(?:(?:actual|nominal|drywall|product|panel|box|installed|assembled)\s+)*(width|length|height|thickness|depth|exposure per lap|exposure)\b/.exec(label)?.[1] as Dimension | undefined;
    if (!dimension || dimensions[dimension] === undefined) continue;
    const expected = dimensions[dimension];
    const measured = originalLength(value, label);
    if (!measured || Math.abs(measured.inches - expected) > measured.tolerance) {
      return `Review the listing dimension · ${name} ${value} vs ${expected} in reviewed.`;
    }
  }
}

export function savedWallListingIssue(
  references: readonly HomeDepotProjectReference[] | undefined, product: WallProductEvidence,
  dimensions: Parameters<typeof wallListingIssue>[2],
) {
  const reference = references?.find((row) => "internetNumber" in row && row.internetNumber === product.listing?.internetNumber);
  return reference && wallListingIssue(reference, product, dimensions);
}
