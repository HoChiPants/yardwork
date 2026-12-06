import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { RequestHandler } from "express";
import { z } from "zod";
import type { HomeDepotStoreDirectoryPage, HomeDepotStoreLocation } from "../src/homeDepotCatalogSchema";

export function searchableWords(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function homeDepotStoreLocationWriter(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS store_location (
    store TEXT PRIMARY KEY,
    zip TEXT NOT NULL,
    search_text TEXT NOT NULL,
    recorded_at INTEGER NOT NULL,
    location TEXT NOT NULL
  ) WITHOUT ROWID`);
  const write = db.prepare(`INSERT INTO store_location VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(store) DO UPDATE SET zip=excluded.zip, search_text=excluded.search_text,
      recorded_at=excluded.recorded_at, location=excluded.location
    WHERE excluded.recorded_at >= store_location.recorded_at`);
  const previous = db.prepare("SELECT location FROM store_location WHERE store = ?");
  return (row: HomeDepotStoreLocation) => {
    if (!row.label) {
      const stored = previous.get(row.store);
      const location = stored ? JSON.parse(String(stored.location)) as HomeDepotStoreLocation : undefined;
      if (location?.label && location.zip === row.zip && location.state === row.state
          && searchableWords(location.city).join(" ") === searchableWords(row.city).join(" ")
          && searchableWords(location.address).join(" ") === searchableWords(row.address).join(" ")) {
        row = { ...row, label: location.label, labelSource: location.labelSource ?? location.source };
      }
    }
    const search = ` ${searchableWords([row.label, row.city, row.state, row.address].filter(Boolean).join(" ")).join(" ")}`;
    return Number(write.run(row.store, row.zip, search, Date.parse(row.source.observedAt), JSON.stringify(row)).changes);
  };
}

export function searchHomeDepotStores(db: DatabaseSync, query: string): HomeDepotStoreDirectoryPage {
  const noDirectory = { stores: [], directoryAvailable: false };
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'store_location'").get()
    || !db.prepare("SELECT 1 FROM store_location LIMIT 1").get()) return noDirectory;

  if (/^https?:\/\//i.test(query)) {
    const noMatch = { stores: [], directoryAvailable: true };
    const url = URL.parse(query);
    if (!url || url.protocol !== "https:" || !["www.homedepot.com", "homedepot.com"].includes(url.hostname)
      || url.username || url.password || url.port) return noMatch;
    const identity = /^\/l\/[^/]+\/([A-Z]{2})\/[^/]+\/(\d{5})\/(\d{1,4})\/?$/.exec(url.pathname);
    if (!identity) return noMatch;
    const [, state, zip, number] = identity;
    const record = db.prepare("SELECT location FROM store_location WHERE store = ? AND zip = ?").get(number.padStart(4, "0"), zip);
    if (!record) return noMatch;
    const location = JSON.parse(String(record.location)) as HomeDepotStoreLocation;
    return location.state === state ? { stores: [location], directoryAvailable: true } : noMatch;
  }

  const number = /^#?(\d{1,4})$/.exec(query)?.[1];
  const tokens = searchableWords(query);
  const rows = number !== undefined
    ? db.prepare("SELECT location FROM store_location WHERE store = ?").all(number.padStart(4, "0"))
    : /^\d{5}$/.test(query)
      ? db.prepare("SELECT location FROM store_location WHERE zip = ? ORDER BY store LIMIT 12").all(query)
      : tokens.length === 0 ? [] : db.prepare(`SELECT location FROM store_location
          WHERE ${tokens.map(() => "instr(search_text, ?) > 0").join(" AND ")}
          ORDER BY store LIMIT 12`).all(...tokens.map((token) => ` ${token}`));
  return { stores: rows.map((row) => JSON.parse(String(row.location)) as HomeDepotStoreLocation), directoryAvailable: true };
}

const querySchema = z.object({ q: z.string().trim().min(1).max(2048) });

export function homeDepotStoreDirectoryRoute(filename: string): RequestHandler {
  return (req, res) => {
    const { q } = querySchema.parse(req.query);
    if (!existsSync(filename)) {
      res.json({ stores: [], directoryAvailable: false });
      return;
    }
    const db = new DatabaseSync(filename, { readOnly: true });
    try {
      res.json(searchHomeDepotStores(db, q));
    } finally {
      db.close();
    }
  };
}
