import { Worker } from "node:worker_threads";
import type { RequestHandler } from "express";
import { z } from "zod";
import { homeDepotInternetNumber, homeDepotListingId, type HomeDepotCatalogCoverage, type HomeDepotCatalogPage, type HomeDepotStoreComparisonPage, type HomeDepotStoreCoverage } from "../src/homeDepotCatalogSchema";

const storeNumber = z.string().regex(/^\d{1,10}$/);
const storeZip = z.string().regex(/^\d{5}$/);
const productCursor = z.string().regex(/^\d{1,9}$/).transform(Number).optional();
const requestSchema = z.union([z.object({
  view: z.undefined().optional(),
  q: z.string().trim().max(2048).optional(),
  specificationsOnly: z.literal("1").optional(),
  after: productCursor,
  store: storeNumber.optional(),
  zip: storeZip.optional(),
}).refine((row) => !!row.q || row.specificationsOnly === "1", "Enter a search term or browse imported specifications."), z.object({
  view: z.literal("store"),
  after: productCursor,
  afterStoreSku: z.string().regex(/^\d{1,16}$/).optional(),
  recentStock: z.literal("1").optional().transform(Boolean),
  specificationsOnly: z.literal("1").optional().transform(Boolean),
  store: storeNumber,
  zip: storeZip,
}), z.object({
  view: z.literal("in-store-purchase"),
  after: productCursor,
  store: storeNumber.optional(),
  zip: storeZip.optional(),
}).refine((row) => !!row.store === !!row.zip, "Store coverage requires both a store number and ZIP."), z.object({
  view: z.literal("comparison"),
  internetNumber: homeDepotInternetNumber,
  q: z.string().trim().max(100).optional(),
  afterStore: storeNumber.optional(),
  afterZip: storeZip.optional(),
}).refine((row) => !!row.afterStore === !!row.afterZip, "The store cursor requires both a store number and ZIP."), z.object({
  view: z.literal("store-coverage"),
  store: storeNumber,
  zip: storeZip,
}), z.object({
  view: z.literal("coverage"),
  store: storeNumber.optional(),
  zip: storeZip.optional(),
}).refine((row) => !!row.store === !!row.zip, "Store coverage requires both a store number and ZIP.")]);
type CatalogResponse = HomeDepotCatalogCoverage | HomeDepotCatalogPage | HomeDepotStoreComparisonPage | HomeDepotStoreCoverage;
type CatalogQuery = z.infer<typeof requestSchema>;
type CatalogWorkerQuery = CatalogQuery | { query: string; after: number; store?: string; zip?: string; specificationsOnly: boolean };

function catalogReader(filename: string) {
  let worker: Worker | undefined;
  let id = 0;
  const requests = new Map<number, {
    resolve: (result: CatalogResponse) => void;
    reject: (error: Error) => void;
  }>();

  function startWorker() {
    const current = new Worker(new URL("./homeDepotCatalogWorker.mjs", import.meta.url), {
      workerData: filename,
      execArgv: [],
    });
    current.on("message", ({ id, page, error }: { id: number; page?: CatalogResponse; error?: string }) => {
      const request = requests.get(id);
      requests.delete(id);
      if (page) request?.resolve(page);
      else request?.reject(Error(error ?? "Catalog lookup failed."));
    });
    function failed(error: Error) {
      if (worker !== current) return;
      worker = undefined;
      for (const request of requests.values()) request.reject(error);
      requests.clear();
    }
    current.on("error", failed);
    current.on("exit", () => failed(Error("The catalog reader stopped.")));
    return current;
  }

  return {
    isBusy: () => requests.size >= 12,
    read: (query: CatalogWorkerQuery) => {
      const requestId = ++id;
      const reader = worker ??= startWorker();
      return new Promise<CatalogResponse>((resolve, reject) => {
        requests.set(requestId, { resolve, reject });
        reader.postMessage({ id: requestId, query });
      });
    },
  };
}

export function homeDepotCatalogRoute(filename: string): RequestHandler {
  const searchReader = catalogReader(filename);
  const coverageReader = catalogReader(filename);

  return async (req, res) => {
    const request = requestSchema.parse(req.query);
    const query = request.view === "comparison" || request.view === "coverage" || request.view === "store-coverage" ? request
      : request.view === "store" || request.view === "in-store-purchase" ? { ...request, after: request.after ?? 0 }
      : { query: request.q ? homeDepotListingId(request.q) ?? request.q : "", after: request.after ?? 0,
        store: request.store, zip: request.zip, specificationsOnly: request.specificationsOnly === "1" };
    const reader = request.view === "coverage" ? coverageReader : searchReader;
    if (reader.isBusy()) {
      res.status(503).json({ error: "Catalog search is busy. Try again shortly." });
      return;
    }
    res.json(await reader.read(query));
  };
}
