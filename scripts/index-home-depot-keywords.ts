import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rename, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { homeDepotCatalogFilename } from "../server/homeDepotCatalogDb";
import { homeDepotKeywordFilename } from "../server/homeDepotKeywordSearch";

const directory = process.env.DATA_DIR ?? fileURLToPath(new URL("../data", import.meta.url));
const products = resolve(process.env.HOME_DEPOT_CATALOG_DB ?? homeDepotCatalogFilename(directory));
const destination = homeDepotKeywordFilename(products);
const temporary = `${destination}.${randomUUID()}.tmp`;
const sql = `
  PRAGMA journal_mode = DELETE;
  PRAGMA cache_size = -32768;
  ATTACH DATABASE '${pathToFileURL(products).href.replaceAll("'", "''")}?mode=ro' AS source;
  BEGIN;
  CREATE TEMP TABLE complete (ready INTEGER CHECK (ready = 1));
  INSERT INTO complete(ready) SELECT coalesce((
    SELECT completed_at IS NOT NULL FROM source.sitemap_run ORDER BY id DESC LIMIT 1
  ), 0);
  CREATE VIRTUAL TABLE keywords USING fts5(terms, content='', tokenize='unicode61');
  INSERT INTO keywords(rowid, terms)
    SELECT l.id, replace(l.slug, '-', ' ') FROM source.listing l
    LEFT JOIN source.sitemap_latest s ON s.id = l.id
    WHERE l.slug <> '' AND s.id IS NULL;
  INSERT INTO keywords(rowid, terms)
    SELECT s.id, replace(e.slug, '-', ' ') FROM source.sitemap_entry e
    CROSS JOIN source.sitemap_latest s ON s.seq = e.seq;
  INSERT INTO keywords(keywords) VALUES ('optimize');
  COMMIT;
  SELECT count(*) AS indexed FROM keywords;
`;

try {
  const child = spawn("sqlite3", ["-batch", "-bail", temporary], { stdio: ["pipe", "inherit", "inherit"] });
  child.stdin.end(sql);
  await new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.once("close", (exit) => exit === 0 ? resolve() : reject(Error("SQLite keyword indexing did not finish.")));
    child.stdin.on("error", reject);
  });
  await rename(temporary, destination);
  console.log(`Home Depot keyword index saved to ${destination}`);
} finally {
  await rm(temporary, { force: true });
}
