import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";

export function homeDepotCatalogFilename(directory: string) {
  return path.join(directory, "home-depot-catalog.sqlite");
}

export function openHomeDepotCatalog(filename: string) {
  mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA busy_timeout = 60000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS listing (
      id INTEGER PRIMARY KEY,
      slug TEXT NOT NULL DEFAULT '',
      sitemap_modified TEXT,
      sitemap_run INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS listing_legacy_sitemap_ids ON listing(id) WHERE sitemap_run > 0;
    CREATE TABLE IF NOT EXISTS sitemap_run (
      id INTEGER PRIMARY KEY,
      manifest TEXT NOT NULL,
      started_at TEXT NOT NULL,
      expected_files INTEGER NOT NULL,
      completed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS sitemap_file (
      run INTEGER NOT NULL REFERENCES sitemap_run(id),
      url TEXT NOT NULL,
      entries INTEGER NOT NULL,
      PRIMARY KEY (run, url)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS sitemap_entry (
      seq INTEGER PRIMARY KEY,
      slug TEXT NOT NULL,
      sitemap_modified TEXT,
      sitemap_run INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sitemap_latest (
      id INTEGER PRIMARY KEY,
      seq INTEGER NOT NULL REFERENCES sitemap_entry(seq)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS sitemap_latest_seq ON sitemap_latest(seq);
  `);
  return db;
}
