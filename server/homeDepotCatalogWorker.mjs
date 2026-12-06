import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parentPort, workerData } from "node:worker_threads";
import { tsImport } from "tsx/esm/api";

const { browseHomeDepotInStorePurchases, browseHomeDepotStore, compareHomeDepotStoreChecks, readHomeDepotCatalogCoverage,
  readHomeDepotStoreCoverage, searchHomeDepotCatalog } = await tsImport("./homeDepotCatalog.ts", import.meta.url);
const { homeDepotKeywordFilename, searchHomeDepotKeywords } = await tsImport("./homeDepotKeywordSearch.ts", import.meta.url);
const keywords = homeDepotKeywordFilename(workerData);
let db;
let coverage;
parentPort.on("message", ({ id, query }) => {
  try {
    if (!db && existsSync(workerData)) {
      db = new DatabaseSync(workerData, { readOnly: true });
      db.exec("PRAGMA busy_timeout = 5000");
    }
    let page;
    if (query.view === "comparison") {
      page = db ? compareHomeDepotStoreChecks(db, query) : { stores: [] };
    } else if (query.view === "store-coverage") {
      page = readHomeDepotStoreCoverage(db, query);
    } else if (query.view === "coverage") {
      db?.exec("BEGIN");
      try {
        const version = db?.prepare("PRAGMA data_version").get().data_version;
        if (!coverage || coverage.version !== version) {
          coverage = { version, totals: readHomeDepotCatalogCoverage(db) };
        }
        const selectedStore = query.store && query.zip ? readHomeDepotStoreCoverage(db, query) : undefined;
        page = { ...coverage.totals, selectedStore };
      } finally {
        db?.exec("ROLLBACK");
      }
    } else if (db) {
      if (query.view === "store") page = browseHomeDepotStore(db, query);
      else if (query.view === "in-store-purchase") page = browseHomeDepotInStorePurchases(db, query);
      else page = searchHomeDepotCatalog(db, query, (term, after, limit, completedAt) =>
        searchHomeDepotKeywords(keywords, term, after, limit, completedAt));
    } else page = { listings: [] };
    parentPort.postMessage({ id, page });
  } catch (error) {
    parentPort.postMessage({ id, error: error.message });
  }
});
