import { z } from "zod";

export const homeDepotInternetNumber = z.string().regex(/^[1-9]\d{8}$/);

export function homeDepotListingId(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !["www.homedepot.com", "homedepot.com"].includes(url.hostname)
      || url.port || url.username || url.password) return undefined;
    return /^\/p\/(?:[^/]+\/)?([1-9]\d{8})\/?$/.exec(url.pathname)?.[1];
  } catch {
    return undefined;
  }
}

const httpsUrl = z.url().max(2048).refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
}, "Use an HTTPS source URL without credentials.");
const text = (max: number) => z.string().trim().min(1).max(max);
const specification = z.strictObject({
  group: text(100),
  name: text(200),
  value: text(4000),
});
export const homeDepotObservationEvidence = z.strictObject({
  provider: text(120),
  url: httpsUrl,
  observedAt: z.iso.datetime(),
});
export const homeDepotStockEvidence = homeDepotObservationEvidence.extend({
  searchZip: z.string().regex(/^\d{5}$/).optional(),
  storeName: text(160).optional(),
});
const productEvidence = homeDepotObservationEvidence.extend({
  timeBasis: z.literal("published").optional(),
});
const productDocument = z.strictObject({ name: text(200), url: httpsUrl });
const fixtureMounting = z.strictObject({
  documentUrl: httpsUrl,
  deckThicknessMax: z.number().finite().positive().max(24),
  holeDiameterMin: z.number().finite().positive().max(24),
  holeCounts: z.array(z.number().int().min(1).max(12)).min(1).max(12),
  supplyConnection: text(160),
});
const bagYield = z.strictObject({
  documentUrl: httpsUrl,
  dryWeightLb: z.number().finite().positive(),
  cubicFeetPerBag: z.number().finite().positive(),
});
export const homeDepotProductDetails = z.strictObject({
  internetNumber: homeDepotInternetNumber,
  name: text(500),
  url: httpsUrl,
  storeSku: z.string().regex(/^\d{1,16}$/).optional(),
  model: text(120).optional(),
  brand: text(160).optional(),
  department: text(160).optional(),
  categoryPath: z.array(text(160)).max(20).optional(),
  upc: z.string().regex(/^\d{8,14}$/).optional(),
  specifications: z.array(specification).max(1000).default([]),
  sources: z.array(productEvidence).min(1).max(20),
  documents: z.array(productDocument).max(50).optional(),
  fixtureMounting: fixtureMounting.optional(),
  bagYield: bagYield.optional(),
}).superRefine((row, ctx) => {
  if (homeDepotListingId(row.url) !== row.internetNumber) {
    ctx.addIssue({ code: "custom", path: ["url"], message: "Product URL must match the Home Depot Internet number." });
  }
  if (row.fixtureMounting && (!row.model || !row.sources.some(({ url }) => url === row.fixtureMounting?.documentUrl))) {
    ctx.addIssue({ code: "custom", path: ["fixtureMounting"], message: "Fixture dimensions require a model and the source drawing." });
  }
  if (row.bagYield && (!row.model || !row.sources.some(({ url }) => url === row.bagYield?.documentUrl))) {
    ctx.addIssue({ code: "custom", path: ["bagYield"], message: "Concrete bag yield requires a model and the source data sheet." });
  }
});

export const homeDepotStockObservation = z.strictObject({
  internetNumber: homeDepotInternetNumber,
  store: z.string().trim().regex(/^\d{1,10}$/),
  zip: z.string().trim().regex(/^\d{5}$/),
  channel: z.enum(["in-store", "pickup", "delivery", "ship-to-store"]),
  availability: z.enum(["in-stock", "out-of-stock", "unknown"]),
  quantity: z.number().int().nonnegative().optional(),
  price: z.number().nonnegative().optional(),
  currency: z.literal("USD").optional(),
  aisle: text(20).optional(),
  bay: text(20).optional(),
  readyFrom: z.iso.date().optional(),
  readyThrough: z.iso.date().optional(),
  source: homeDepotStockEvidence,
}).superRefine((row, ctx) => {
  const sourceProduct = homeDepotListingId(row.source.url);
  if (sourceProduct && sourceProduct !== row.internetNumber) {
    ctx.addIssue({ code: "custom", path: ["source", "url"], message: "The store observation links to a different product." });
  }
  if ((row.quantity === 0 && row.availability === "in-stock") ||
      (row.quantity !== undefined && row.quantity > 0 && row.availability === "out-of-stock")) {
    ctx.addIssue({ code: "custom", path: ["quantity"], message: "Quantity conflicts with availability." });
  }
  if (row.price !== undefined && !row.currency) {
    ctx.addIssue({ code: "custom", path: ["currency"], message: "A price requires its currency." });
  }
  if (row.readyThrough && (!row.readyFrom || row.readyThrough < row.readyFrom)) {
    ctx.addIssue({ code: "custom", path: ["readyThrough"], message: "Use a valid start and end date for the fulfillment estimate." });
  }
});

export type HomeDepotProductDetails = z.infer<typeof homeDepotProductDetails>;
export type HomeDepotStockObservation = z.infer<typeof homeDepotStockObservation>;
export const homeDepotPurchasePolicy = z.strictObject({
  internetNumber: homeDepotInternetNumber,
  method: z.enum(["in-store-only", "online-orderable"]),
  source: homeDepotObservationEvidence,
}).refine((row) => homeDepotListingId(row.source.url) === row.internetNumber,
  { path: ["source", "url"], message: "Use the Home Depot product page for this Internet number." });
export type HomeDepotPurchasePolicy = z.infer<typeof homeDepotPurchasePolicy>;

export const homeDepotStoreProduct = z.strictObject({
  store: z.string().trim().regex(/^\d{1,10}$/),
  zip: z.string().trim().regex(/^\d{5}$/),
  storeSku: z.string().regex(/^\d{1,16}$/),
  name: text(500),
  brand: text(160).optional(),
  model: text(120).optional(),
  quantity: z.number().int().nonnegative().optional(),
  aisle: text(20).optional(),
  bay: text(20).optional(),
  specifications: z.array(specification).max(1000).default([]),
  source: homeDepotObservationEvidence,
});
export type HomeDepotStoreProduct = z.infer<typeof homeDepotStoreProduct>;
export const homeDepotStoreLocation = z.strictObject({
  store: z.string().regex(/^\d{4}$/),
  zip: z.string().regex(/^\d{5}$/),
  label: text(160).optional(),
  address: text(250),
  city: text(120),
  state: z.string().regex(/^[A-Z]{2}$/),
  source: homeDepotObservationEvidence,
  labelSource: homeDepotObservationEvidence.optional(),
}).refine((row) => !row.labelSource || !!row.label, { path: ["labelSource"], message: "A name source requires a store name." });
export type HomeDepotStoreLocation = z.infer<typeof homeDepotStoreLocation>;
export type HomeDepotStoreDirectoryPage = { stores: HomeDepotStoreLocation[]; directoryAvailable: boolean };
export type HomeDepotStoreComparisonPage = {
  stores: { store: string; zip: string; location?: HomeDepotStoreLocation; checks: HomeDepotStockObservation[];
    priorChecks?: HomeDepotStockObservation[] }[];
  next?: { store: string; zip: string };
};
const homeDepotTitleDetailsSchema = z.strictObject({
  dimensions: text(100).optional(),
  measurement: text(32).optional(),
  pack: text(32).optional(),
}).refine((row) => !!row.dimensions || !!row.measurement || !!row.pack, "Provide at least one listing title detail.");
export type HomeDepotTitleDetails = z.infer<typeof homeDepotTitleDetailsSchema>;

export type HomeDepotCatalogListing = {
  internetNumber: string;
  name: string;
  url: string;
  sitemapModified: string | null;
  product?: HomeDepotProductDetails;
  titleDetails?: HomeDepotTitleDetails;
  purchasePolicy?: HomeDepotPurchasePolicy;
  storeObservations: HomeDepotStockObservation[];
  hasStoreChecks?: true;
};
export type HomeDepotCatalogPage = {
  listings: HomeDepotCatalogListing[];
  storeProducts?: HomeDepotStoreProduct[];
  next?: number;
  nextStoreSku?: string;
  discovery?: { files: number; expectedFiles: number; completedAt: string | null };
};
export type HomeDepotStoreCoverage = {
  store: string;
  zip: string;
  listingsWithChecks: number;
  storeOnlyItems: number;
  itemsWithSpecifications: number;
};
export type HomeDepotCatalogCoverage = {
  indexedListings: number;
  indexedWithSpecifications: number;
  otherListingsWithSpecifications: number;
  productRecordsWithoutSpecifications: number;
  directoryStores: number;
  storesWithRecords: number;
  datedStockChecks: number;
  inStorePurchaseListings: number;
  storeOnlyItems: number;
  selectedStore?: HomeDepotStoreCoverage;
};

const homeDepotOnlineReference = z.strictObject({
  internetNumber: homeDepotInternetNumber,
  name: text(500),
  url: httpsUrl,
  product: homeDepotProductDetails.optional(),
  titleDetails: homeDepotTitleDetailsSchema.optional(),
  purchasePolicy: homeDepotPurchasePolicy.optional(),
}).superRefine((row, ctx) => {
  if (homeDepotListingId(row.url) !== row.internetNumber ||
    (row.product && row.product.internetNumber !== row.internetNumber) ||
    (row.purchasePolicy && row.purchasePolicy.internetNumber !== row.internetNumber)) {
    ctx.addIssue({ code: "custom", message: "The project reference must identify the same Home Depot listing." });
  }
});
const homeDepotStoreReference = homeDepotStoreProduct.omit({ quantity: true, aisle: true, bay: true });
const homeDepotProjectReference = z.union([homeDepotOnlineReference, homeDepotStoreReference]);
export type HomeDepotProjectReference = z.infer<typeof homeDepotProjectReference>;

export function homeDepotReferenceKey(row: HomeDepotProjectReference) {
  return "internetNumber" in row ? row.internetNumber : `${row.store}/${row.zip}/${row.storeSku}`;
}

export const homeDepotProjectReferences = z.array(homeDepotProjectReference)
  .max(100)
  .refine((rows) => new Set(rows.map(homeDepotReferenceKey)).size === rows.length,
    "Keep one reference per Home Depot product identity.")
  .refine((rows) => JSON.stringify(rows).length <= 180_000,
    "The saved product references exceed the project size limit.");
