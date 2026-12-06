import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { homeDepotCatalogFilename, openHomeDepotCatalog } from "../server/homeDepotCatalogDb";
import { homeDepotProductSitemap, importSitemapShard, openSitemapRun, productSitemapShards } from "../server/homeDepotSitemap";

async function readXml(url: string) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw Error(`HTTP ${response.status} from ${url}`);
  return response.text();
}

const dataDirectory = process.env.DATA_DIR ?? fileURLToPath(new URL("../data", import.meta.url));
const db = openHomeDepotCatalog(path.resolve(process.env.HOME_DEPOT_CATALOG_DB ?? homeDepotCatalogFilename(dataDirectory)));
db.exec("PRAGMA cache_size = -32768; PRAGMA wal_autocheckpoint = 16384");

try {
  const urls = productSitemapShards(await readXml(homeDepotProductSitemap));
  const run = openSitemapRun(db, urls);
  const done = new Set(db.prepare("SELECT url FROM sitemap_file WHERE run = ?").all(run).map(({ url }) => url));
  const missing = urls.filter((url) => !done.has(url));
  console.log(`Run ${run}. ${done.size}/${urls.length} published sitemap files already indexed.`);
  for (const [index, url] of missing.entries()) {
    try {
      const count = importSitemapShard(db, run, url, await readXml(url));
      console.log(`${done.size + index + 1}/${urls.length} ${path.basename(url)} ${count} listing URLs`);
    } catch (error) {
      console.error(`${path.basename(url)}: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
      if (error instanceof Error && /HTTP (403|429) /.test(error.message)) break;
    }
    if (index + 1 < missing.length) await delay(1200);
  }
  const progress = db.prepare("SELECT count(*) AS files, coalesce(sum(entries), 0) AS entries FROM sitemap_file WHERE run = ?").get(run)!;
  if (progress.files === urls.length) {
    db.prepare("UPDATE sitemap_run SET completed_at = ? WHERE id = ?").run(new Date().toISOString(), run);
  }
  console.log(JSON.stringify({
    run, ...progress, expectedFiles: urls.length,
    distinctListings: db.prepare(`SELECT count(*) AS items FROM (
      SELECT id FROM listing WHERE sitemap_run = ? UNION
      SELECT l.id FROM sitemap_latest l JOIN sitemap_entry e ON e.seq = l.seq WHERE e.sitemap_run = ?
    )`).get(run, run)?.items,
  }));
} finally {
  db.close();
}
