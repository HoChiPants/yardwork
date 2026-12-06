import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export { homeDepotProductSitemap } from "../src/homeDepotTitleDetails";
const shardUrl = /^https:\/\/www\.homedepot\.com\/sitemap\/P\/PIPs\/PIP\/PIP-\d+\.xml$/;

function locations(xml: string, root: "sitemapindex" | "urlset") {
  if (!xml.includes(`<${root}`) || !xml.trimEnd().endsWith(`</${root}>`)) {
    throw Error(`Expected a complete ${root} document.`);
  }
  const entries = [...xml.matchAll(/<loc>\s*([^<>]+?)\s*<\/loc>/g)];
  const itemClose = root === "urlset" ? "</url>" : "</sitemap>";
  if (xml.split(itemClose).length - 1 !== entries.length) throw Error("A sitemap entry is missing a valid location.");
  return entries;
}

export function productSitemapShards(xml: string) {
  const urls = [...new Set(locations(xml, "sitemapindex").map((entry) => entry[1]))];
  if (!urls.length || urls.some((url) => !shardUrl.test(url))) throw Error("Unexpected Home Depot product sitemap paths.");
  return urls;
}

export function productSitemapRows(xml: string) {
  const entries = locations(xml, "urlset");
  if (!entries.length) throw Error("The Home Depot product sitemap file is empty.");
  return entries.map((entry) => {
    const url = entry[1].replaceAll("&amp;", "&");
    const match = /^https:\/\/www\.homedepot\.com\/p\/(?:([^/?#]+)\/)?([1-9]\d{8})$/.exec(url);
    if (!match) throw Error(`Invalid Home Depot listing in sitemap at entry ${entry.index}.`);
    const end = xml.indexOf("</url>", entry.index + entry[0].length);
    const modified = xml.slice(entry.index + entry[0].length, end).match(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/)?.[1] ?? null;
    const slug = match[1] ?? "";
    return { id: Number(match[2]), slug, modified };
  });
}

export function openSitemapRun(db: DatabaseSync, urls: string[]) {
  const manifest = createHash("sha256").update(urls.join("\n")).digest("hex");
  const active = db.prepare("SELECT id, manifest FROM sitemap_run WHERE completed_at IS NULL ORDER BY id DESC LIMIT 1")
    .get() as { id: number; manifest: string } | undefined;
  if (active?.manifest === manifest) return active.id;
  // A changed manifest gets its own run. A partial run is never mistaken for a complete one.
  return Number(db.prepare("INSERT INTO sitemap_run (manifest, started_at, expected_files) VALUES (?, ?, ?)")
    .run(manifest, new Date().toISOString(), urls.length).lastInsertRowid);
}

export function importSitemapShard(db: DatabaseSync, run: number, url: string, xml: string) {
  const rows = productSitemapRows(xml).sort((a, b) => a.id - b.id);
  const append = db.prepare("INSERT INTO sitemap_entry (slug, sitemap_modified, sitemap_run) VALUES (?, ?, ?)");
  // Keep long listing names in append order. Only the compact Internet-number lookup is updated in place.
  const assign = db.prepare(`INSERT INTO sitemap_latest (id, seq) VALUES (?, ?)
    ON CONFLICT(id) DO UPDATE SET seq = excluded.seq
    WHERE (SELECT sitemap_run FROM sitemap_entry WHERE seq = sitemap_latest.seq) <= ?`);
  db.exec("BEGIN IMMEDIATE");
  try {
    const previous = db.prepare("SELECT entries FROM sitemap_file WHERE run = ? AND url = ?").get(run, url);
    if (previous) {
      db.exec("COMMIT");
      return Number(previous.entries);
    }
    for (const { id, slug, modified } of rows) assign.run(id, append.run(slug, modified, run).lastInsertRowid, run);
    db.prepare("INSERT INTO sitemap_file (run, url, entries) VALUES (?, ?, ?)").run(run, url, rows.length);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return rows.length;
}
