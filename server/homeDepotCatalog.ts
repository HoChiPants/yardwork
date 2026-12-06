import type { DatabaseSync } from "node:sqlite";
import type {
  HomeDepotCatalogCoverage, HomeDepotCatalogListing, HomeDepotCatalogPage, HomeDepotProductDetails, HomeDepotStockObservation,
  HomeDepotPurchasePolicy, HomeDepotStoreComparisonPage, HomeDepotStoreLocation, HomeDepotStoreProduct,
} from "../src/homeDepotCatalogSchema";
import { homeDepotProductDetails } from "../src/homeDepotCatalogSchema";
import { homeDepotTitleDetails } from "../src/homeDepotTitleDetails";
import { storeCheckLifetimeMs } from "../src/storeSnapshotTime";
import { searchableWords } from "./homeDepotStoreDirectory";

function ensureStockTable(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS store_observation (
    id INTEGER NOT NULL REFERENCES listing(id),
    store TEXT NOT NULL,
    zip TEXT NOT NULL,
    channel TEXT NOT NULL,
    recorded_at INTEGER NOT NULL,
    observation TEXT NOT NULL,
    PRIMARY KEY (id, store, zip, channel)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS store_observation_scope ON store_observation(store, zip, id);`);
  if (tableExists(db, "store_observation_history")) return;
  db.exec("SAVEPOINT migrate_store_checks");
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS store_observation_history (
        id INTEGER NOT NULL REFERENCES listing(id),
        store TEXT NOT NULL,
        zip TEXT NOT NULL,
        channel TEXT NOT NULL,
        recorded_at INTEGER NOT NULL,
        observation TEXT NOT NULL,
        PRIMARY KEY (id, store, zip, channel, recorded_at)
      ) WITHOUT ROWID;
      INSERT OR IGNORE INTO store_observation_history SELECT * FROM store_observation;
      CREATE TRIGGER IF NOT EXISTS store_check_latest AFTER INSERT ON store_observation_history
      BEGIN
        INSERT INTO store_observation (id, store, zip, channel, recorded_at, observation)
        VALUES (NEW.id, NEW.store, NEW.zip, NEW.channel, NEW.recorded_at, NEW.observation)
        ON CONFLICT(id, store, zip, channel) DO UPDATE SET recorded_at=excluded.recorded_at, observation=excluded.observation
        WHERE excluded.recorded_at >= store_observation.recorded_at;
      END;
      RELEASE migrate_store_checks;
    `);
  } catch (error) {
    db.exec("ROLLBACK TO migrate_store_checks; RELEASE migrate_store_checks");
    throw error;
  }
}

export function productDetailsWriter(db: DatabaseSync, { identityOnly = false }: { identityOnly?: boolean } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS product_details (
    id INTEGER PRIMARY KEY REFERENCES listing(id),
    store_sku TEXT,
    model TEXT COLLATE NOCASE,
    search_name TEXT NOT NULL,
    observed_at INTEGER NOT NULL,
    product TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS product_store_sku ON product_details(store_sku) WHERE store_sku IS NOT NULL;
  CREATE INDEX IF NOT EXISTS product_model ON product_details(model) WHERE model IS NOT NULL;
  CREATE INDEX IF NOT EXISTS product_upc ON product_details(ltrim(json_extract(product, '$.upc'), '0'));`);
  const ensureListing = db.prepare("INSERT OR IGNORE INTO listing (id) VALUES (?)");
  const prior = db.prepare("SELECT product, observed_at, store_sku FROM product_details WHERE id = ?");
  const addStoreSku = db.prepare("UPDATE product_details SET store_sku = ?, product = ? WHERE id = ? AND store_sku IS NULL");
  const write = db.prepare(`INSERT INTO product_details (id, store_sku, model, search_name, observed_at, product) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET store_sku=excluded.store_sku, model=excluded.model,
      search_name=excluded.search_name, observed_at=excluded.observed_at, product=excluded.product
    WHERE excluded.observed_at >= product_details.observed_at`);
  return (row: HomeDepotProductDetails) => {
    const id = Number(row.internetNumber);
    const observedAt = Math.max(...row.sources.map((source) => Date.parse(source.observedAt)));
    const existing = prior.get(id);
    if (existing && identityOnly) {
      if (!row.storeSku || existing.store_sku) return 0;
      const previous = JSON.parse(String(existing.product)) as HomeDepotProductDetails;
      if (row.model && previous.model && row.model.toLowerCase() !== previous.model.toLowerCase()) return 0;
      const sources = [...new Map([...previous.sources, ...row.sources]
        .map((source) => [JSON.stringify([source.provider, source.url, source.observedAt]), source])).values()];
      if (sources.length > 20) return 0;
      const updated = homeDepotProductDetails.parse({ ...previous, storeSku: row.storeSku, sources });
      return Number(addStoreSku.run(row.storeSku, JSON.stringify(updated), id).changes);
    }
    if (existing && observedAt < Number(existing.observed_at)) return 0;
    if (existing) {
      const previous = JSON.parse(String(existing.product)) as HomeDepotProductDetails;
      const sameModel = !row.model || row.model.toLowerCase() === previous.model?.toLowerCase();
      const onFeed = new Set(row.specifications.map(({ group, name }) => JSON.stringify([group, name])));
      const retained = previous.specifications.filter(({ group, name }) => !onFeed.has(JSON.stringify([group, name]))
        && (sameModel || !previous.bagYield || group !== "Concrete bag"));
      const retainsArchivedSku = !row.storeSku && Boolean(previous.storeSku) && Number(existing.observed_at) === 0;
      const sources = retained.length > 0 || retainsArchivedSku
        ? [...new Map([...previous.sources, ...row.sources].map((source) => [source.url, source])).values()]
        : row.sources;
      const documents = row.documents === undefined ? previous.documents
        : [...new Map([...(previous.documents ?? []), ...row.documents].map((document) => [document.url, document])).values()];
      const mount = row.fixtureMounting ?? (sameModel ? previous.fixtureMounting : undefined);
      const bagYield = row.bagYield ?? (sameModel ? previous.bagYield : undefined);
      const requiredUrls = new Set([mount?.documentUrl, bagYield?.documentUrl]);
      const retainedEvidence = previous.sources.filter(({ url }) => requiredUrls.has(url) && !sources.some((source) => source.url === url));
      const records = [...sources, ...retainedEvidence];
      row = homeDepotProductDetails.parse({ ...previous, ...row, fixtureMounting: mount, bagYield,
        specifications: [...row.specifications, ...retained], sources: records, documents });
    }
    ensureListing.run(id);
    const searchName = [row.name, row.brand, row.department, ...(row.categoryPath ?? []), row.upc].filter(Boolean).join(" ");
    // The identity source retains its date. It does not set the version floor for a later spec import.
    const versionTime = identityOnly ? 0 : observedAt;
    return Number(write.run(id, row.storeSku ?? null, row.model ?? null, searchName, versionTime, JSON.stringify(row)).changes);
  };
}

export function storeObservationWriter(db: DatabaseSync) {
  ensureStockTable(db);
  const ensureListing = db.prepare("INSERT OR IGNORE INTO listing (id) VALUES (?)");
  const write = db.prepare(`INSERT OR REPLACE INTO store_observation_history (id, store, zip, channel, recorded_at, observation)
    SELECT :id, :store, :zip, :channel, :recordedAt, :observation
    WHERE NOT EXISTS (SELECT 1 FROM store_observation_history
      WHERE id = :id AND store = :store AND zip = :zip AND channel = :channel
        AND recorded_at = :recordedAt AND observation = :observation)`);
  const isLatest = db.prepare(`SELECT 1 FROM store_observation
    WHERE id = ? AND store = ? AND zip = ? AND channel = ? AND recorded_at = ?`);
  return (row: HomeDepotStockObservation) => {
    const id = Number(row.internetNumber);
    const recordedAt = Date.parse(row.source.observedAt);
    ensureListing.run(id);
    const result = write.run({ id, store: row.store, zip: row.zip, channel: row.channel, recordedAt, observation: JSON.stringify(row) });
    return result.changes && isLatest.get(id, row.store, row.zip, row.channel, recordedAt) ? 1 : 0;
  };
}

export function storeProductWriter(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS store_product (
    store TEXT NOT NULL,
    zip TEXT NOT NULL,
    sku TEXT NOT NULL,
    search_name TEXT NOT NULL,
    observed_at INTEGER NOT NULL,
    detail TEXT NOT NULL,
    PRIMARY KEY (store, zip, sku)
  ) WITHOUT ROWID`);
  const write = db.prepare(`INSERT INTO store_product (store, zip, sku, search_name, observed_at, detail)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(store, zip, sku) DO UPDATE SET search_name=excluded.search_name,
    observed_at=excluded.observed_at, detail=excluded.detail WHERE excluded.observed_at >= store_product.observed_at`);
  return (row: HomeDepotStoreProduct) => Number(write.run(row.store, row.zip, row.storeSku,
    [row.name, row.brand, row.model].filter(Boolean).join(" "), Date.parse(row.source.observedAt), JSON.stringify(row)).changes);
}

export function purchasePolicyWriter(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS product_purchase_policy (
    id INTEGER PRIMARY KEY REFERENCES listing(id),
    method TEXT NOT NULL,
    recorded_at INTEGER NOT NULL,
    policy TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS in_store_purchase_listings ON product_purchase_policy(id) WHERE method = 'in-store-only';`);
  const ensureListing = db.prepare("INSERT OR IGNORE INTO listing (id) VALUES (?)");
  const write = db.prepare(`INSERT INTO product_purchase_policy (id, method, recorded_at, policy) VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET method=excluded.method, recorded_at=excluded.recorded_at, policy=excluded.policy
    WHERE excluded.recorded_at > product_purchase_policy.recorded_at`);
  return (row: HomeDepotPurchasePolicy) => {
    const id = Number(row.internetNumber);
    ensureListing.run(id);
    return Number(write.run(id, row.method, Date.parse(row.source.observedAt), JSON.stringify(row)).changes);
  };
}

type ListingRow = { id: number; slug: string; sitemap_modified: string | null; product?: string | null };
const pageSize = 24;

function tableExists(db: DatabaseSync, table: string) {
  return !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(table);
}

export function readHomeDepotCatalogCoverage(db?: DatabaseSync, scope?: { store: string; zip: string }): HomeDepotCatalogCoverage {
  const selectedStore = scope && readHomeDepotStoreCoverage(db, scope);
  if (!db) return { indexedListings: 0, indexedWithSpecifications: 0, otherListingsWithSpecifications: 0,
    productRecordsWithoutSpecifications: 0, directoryStores: 0, storesWithRecords: 0,
    datedStockChecks: 0, inStorePurchaseListings: 0, storeOnlyItems: 0, selectedStore };

  const sitemap = tableExists(db, "sitemap_latest");
  const products = tableExists(db, "product_details");
  const currentStock = tableExists(db, "store_observation");
  const history = tableExists(db, "store_observation_history");
  const storeOnly = tableExists(db, "store_product");
  const purchasePolicies = tableExists(db, "product_purchase_policy");
  const directory = tableExists(db, "store_location");
  const indexedId = sitemap ? "EXISTS (SELECT 1 FROM sitemap_latest s WHERE s.id = d.id)" : "0";
  const withSpecifications = products ? `SELECT d.id, (
    ${indexedId} OR EXISTS (SELECT 1 FROM listing l WHERE l.id = d.id AND l.sitemap_run > 0)
  ) AS indexed FROM product_details d WHERE json_array_length(d.product, '$.specifications') > 0` : "SELECT 0 AS indexed WHERE 0";
  const recordedStores = [currentStock ? "SELECT store FROM store_observation" : "",
    storeOnly ? "SELECT store FROM store_product" : ""].filter(Boolean).join(" UNION ALL ");
  const totals = db.prepare(`WITH specified AS (${withSpecifications})
    SELECT
      (${sitemap ? "SELECT count(*) FROM sitemap_latest" : "SELECT 0"}) +
        (SELECT count(*) FROM listing l WHERE l.sitemap_run > 0
          ${sitemap ? "AND NOT EXISTS (SELECT 1 FROM sitemap_latest s WHERE s.id = l.id)" : ""}) AS indexedListings,
      (SELECT count(*) FROM specified WHERE indexed) AS indexedWithSpecifications,
      (SELECT count(*) FROM specified WHERE NOT indexed) AS otherListingsWithSpecifications,
      (${products ? "SELECT count(*) FROM product_details" : "SELECT 0"}) - (SELECT count(*) FROM specified) AS productRecordsWithoutSpecifications,
      (${directory ? "SELECT count(*) FROM store_location" : "SELECT 0"}) AS directoryStores,
      (${recordedStores ? `SELECT count(DISTINCT store) FROM (${recordedStores})` : "SELECT 0"}) AS storesWithRecords,
      (${history ? "SELECT count(*) FROM store_observation_history" : currentStock ? "SELECT count(*) FROM store_observation" : "SELECT 0"}) AS datedStockChecks,
      (${purchasePolicies ? "SELECT count(*) FROM product_purchase_policy WHERE method = 'in-store-only'" : "SELECT 0"}) AS inStorePurchaseListings,
      (${storeOnly ? "SELECT count(*) FROM store_product" : "SELECT 0"}) AS storeOnlyItems`).get() as
    Omit<HomeDepotCatalogCoverage, "selectedStore">;
  return { ...totals, selectedStore };
}

export function readHomeDepotStoreCoverage(db: DatabaseSync | undefined, { store, zip }: { store: string; zip: string }) {
  const withDetails = db && tableExists(db, "product_details");
  const listings = db && tableExists(db, "store_observation") ? db.prepare(`SELECT count(*) AS total,
    ${withDetails ? "count(*) FILTER (WHERE json_array_length(d.product, '$.specifications') > 0)" : "0"} AS specified
    FROM (SELECT DISTINCT id FROM store_observation WHERE store = ? AND zip = ?) observed
    ${withDetails ? "LEFT JOIN product_details d ON d.id = observed.id" : ""}`).get(store, zip) : undefined;
  const storeOnly = db && tableExists(db, "store_product") ? db.prepare(`SELECT count(*) AS total,
    count(*) FILTER (WHERE json_array_length(detail, '$.specifications') > 0) AS specified
    FROM store_product WHERE store = ? AND zip = ?`).get(store, zip) : undefined;
  return {
    store, zip,
    listingsWithChecks: Number(listings?.total ?? 0),
    storeOnlyItems: Number(storeOnly?.total ?? 0),
    itemsWithSpecifications: Number(listings?.specified ?? 0) + Number(storeOnly?.specified ?? 0),
  };
}

function matchModels(db: DatabaseSync, query: string, after: number) {
  return db.prepare(`SELECT l.id, l.slug, l.sitemap_modified, d.product
    FROM product_details d JOIN listing l ON l.id = d.id
    WHERE d.model = ? AND d.id > ? ORDER BY d.id LIMIT ?`).all(query, after, pageSize + 1) as ListingRow[];
}

function matchRows(db: DatabaseSync, query: string, after: number, withDetails: boolean, indexed?: number[]) {
  const columns = `listing.id, listing.slug, listing.sitemap_modified${withDetails ? ", d.product" : ""}`;
  const joined = withDetails ? "LEFT JOIN product_details d ON d.id = listing.id" : "";
  const words = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 10) ?? [];
  if (!words.length) return [];
  if (/^\d+$/.test(query)) {
    const skuMatches = withDetails
      ? " UNION SELECT id FROM product_details WHERE store_sku = ? UNION SELECT id FROM product_details WHERE model = ?"
      : "";
    const matchUpc = withDetails && /^\d{8,14}$/.test(query);
    const upcMatches = matchUpc ? " UNION SELECT id FROM product_details WHERE ltrim(json_extract(product, '$.upc'), '0') = ?" : "";
    return db.prepare(`SELECT ${columns} FROM listing ${joined}
      WHERE listing.id IN (SELECT id FROM listing WHERE id = ?${skuMatches}${upcMatches}) AND listing.id > ?
      ORDER BY listing.id LIMIT ?`)
      .all(/^[1-9]\d{8}$/.test(query) ? Number(query) : 0, ...(withDetails ? [query, query] : []),
        ...(matchUpc ? [query.replace(/^0+/, "")] : []), after, pageSize + 1) as ListingRow[];
  }

  if (indexed) {
    const indexedIDs = indexed.length ? `SELECT id FROM listing WHERE id IN (${indexed.map(() => "?").join(",")})` : "";
    const detailsMatch = withDetails ? `SELECT id FROM product_details WHERE ${words.map(() => "search_name LIKE ?").join(" AND ")}` : "";
    const matches = [indexedIDs, detailsMatch].filter(Boolean).join(" UNION ");
    if (!matches) return [];
    return db.prepare(`SELECT ${columns} FROM listing ${joined}
      WHERE listing.id IN (${matches}) AND listing.id > ? ORDER BY listing.id LIMIT ?`)
      .all(...indexed, ...(withDetails ? words.map((word) => `%${word}%`) : []), after, pageSize + 1) as ListingRow[];
  }

  const terms = words.map(() => withDetails ? "(listing.slug LIKE ? OR d.search_name LIKE ?)" : "listing.slug LIKE ?").join(" AND ");
  const args = words.flatMap((word) => withDetails ? [`%${word}%`, `%${word}%`] : [`%${word}%`]);
  return db.prepare(`SELECT ${columns} FROM listing ${joined}
    WHERE listing.id > ? AND ${terms} ORDER BY listing.id LIMIT ?`)
    .all(after, ...args, pageSize + 1) as ListingRow[];
}

function matchSitemapRows(db: DatabaseSync, query: string, after: number, withDetails: boolean, indexed?: number[]) {
  if (!tableExists(db, "sitemap_latest")) return [];
  const exact = /^\d+$/.test(query);
  const words = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 10) ?? [];
  if (!words.length || (exact && !/^[1-9]\d{8}$/.test(query)) || indexed?.length === 0) return [];
  const details = withDetails ? "LEFT JOIN product_details d ON d.id = l.id" : "";
  const where = indexed ? `l.id IN (${indexed.map(() => "?").join(",")})`
    : exact ? "l.id = ?" : words.map(() => "e.slug LIKE ?").join(" AND ");
  // Scan listing names in stored order for a text query, then resolve identity for matching names.
  const lookup = exact || indexed
    ? "sitemap_latest l JOIN sitemap_entry e ON e.seq = l.seq"
    : "sitemap_entry e CROSS JOIN sitemap_latest l ON l.seq = e.seq";
  return db.prepare(`SELECT l.id, e.slug, e.sitemap_modified${withDetails ? ", d.product" : ""}
    FROM ${lookup} ${details}
    WHERE l.id > ? AND (${where}) ORDER BY l.id LIMIT ?`)
    .all(after, ...(indexed ?? (exact ? [Number(query)] : words.map((word) => `%${word}%`))), pageSize + 1) as ListingRow[];
}

function matchSpecificationListings(db: DatabaseSync, query: string, after: number) {
  const withSitemap = tableExists(db, "sitemap_latest");
  const slug = withSitemap ? "COALESCE(e.slug, l.slug)" : "l.slug";
  const modified = withSitemap ? "COALESCE(e.sitemap_modified, l.sitemap_modified)" : "l.sitemap_modified";
  const hasSpecifications = "json_array_length(d.product, '$.specifications') > 0";
  const base = `SELECT d.id, ${slug} AS slug, ${modified} AS sitemap_modified, d.product
    FROM product_details d JOIN listing l ON l.id = d.id
    ${withSitemap ? "LEFT JOIN sitemap_latest s ON s.id = d.id LEFT JOIN sitemap_entry e ON e.seq = s.seq" : ""}
    WHERE d.id > ? AND ${hasSpecifications}`;
  if (!query) {
    return db.prepare(`${base} ORDER BY d.id LIMIT ?`).all(after, pageSize + 1) as ListingRow[];
  }
  if (/^\d+$/.test(query)) {
    const isUpc = /^\d{8,14}$/.test(query);
    const id = /^[1-9]\d{8}$/.test(query) ? Number(query) : 0;
    return db.prepare(`${base} AND (d.id = ? OR d.store_sku = ? OR d.model = ?
      ${isUpc ? "OR ltrim(json_extract(d.product, '$.upc'), '0') = ?" : ""})
      ORDER BY d.id LIMIT ?`)
      .all(after, id, query, query, ...(isUpc ? [query.replace(/^0+/, "")] : []), pageSize + 1) as ListingRow[];
  }
  if (db.prepare(`SELECT 1 FROM product_details d WHERE d.model = ? AND ${hasSpecifications} LIMIT 1`).get(query)) {
    return db.prepare(`${base} AND d.model = ? ORDER BY d.id LIMIT ?`).all(after, query, pageSize + 1) as ListingRow[];
  }
  const words = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 10) ?? [];
  if (!words.length) return [];
  const terms = words.map(() => `(d.search_name LIKE ? OR ${slug} LIKE ? OR EXISTS (
    SELECT 1 FROM json_each(d.product, '$.specifications') spec
    WHERE json_extract(spec.value, '$.name') LIKE ? OR json_extract(spec.value, '$.value') LIKE ?
  ))`).join(" AND ");
  return db.prepare(`${base} AND ${terms} ORDER BY d.id LIMIT ?`)
    .all(after, ...words.flatMap((word) => Array<string>(4).fill(`%${word}%`)), pageSize + 1) as ListingRow[];
}

export function searchHomeDepotCatalog(
  db: DatabaseSync,
  { query, after, store, zip, specificationsOnly }: {
    query: string; after: number; store?: string; zip?: string; specificationsOnly?: boolean;
  },
  keywordIndex?: (query: string, after: number, limit: number, completedAt: string) => number[] | undefined,
): HomeDepotCatalogPage {
  const run = db.prepare(`SELECT id, expected_files AS expectedFiles, completed_at AS completedAt
    FROM sitemap_run ORDER BY id DESC LIMIT 1`).get() as
    { id: number; expectedFiles: number; completedAt: string | null } | undefined;
  const discovery = run && {
    expectedFiles: run.expectedFiles, completedAt: run.completedAt,
    files: Number(db.prepare("SELECT count(*) AS files FROM sitemap_file WHERE run = ?").get(run.id)?.files),
  };
  const withDetails = tableExists(db, "product_details");
  if (specificationsOnly) {
    const rows = withDetails ? matchSpecificationListings(db, query, after) : [];
    return { listings: formatListings(db, rows, store, zip), discovery,
      ...(rows.length > pageSize ? { next: rows[pageSize - 1].id } : {}) };
  }
  const numeric = /^\d+$/.test(query);
  const exactModel = withDetails && !numeric ? matchModels(db, query, after) : [];
  const indexed = !numeric && !exactModel.length && run?.completedAt
    ? keywordIndex?.(query, after, pageSize + 1, run.completedAt) : undefined;
  const rows = exactModel.length ? exactModel : [...new Map([
    ...matchRows(db, query, after, withDetails, indexed), ...matchSitemapRows(db, query, after, withDetails, indexed),
  ].map((row) => [row.id, row])).values()].sort((a, b) => a.id - b.id);
  const storeProducts = store && zip && !after && tableExists(db, "store_product")
    ? matchStoreProducts(db, query, store, zip)
    : [];
  return { listings: formatListings(db, rows, store, zip), discovery, ...(storeProducts.length ? { storeProducts } : {}),
    ...(rows.length > pageSize ? { next: rows[pageSize - 1].id } : {}) };
}

export function browseHomeDepotStore(
  db: DatabaseSync,
  { store, zip, after, afterStoreSku, recentStock = false, specificationsOnly = false, now = Date.now() }: {
    store: string; zip: string; after: number; afterStoreSku?: string; recentStock?: boolean;
    specificationsOnly?: boolean; now?: number;
  },
): HomeDepotCatalogPage {
  const withSitemap = tableExists(db, "sitemap_latest");
  const withDetails = tableExists(db, "product_details");
  const cutoff: Record<string, number> = recentStock ? { now, since: now - storeCheckLifetimeMs } : {};
  const recent = recentStock ? "AND recorded_at > :since AND recorded_at <= :now" : "";
  const rows = !afterStoreSku && (!specificationsOnly || withDetails) && tableExists(db, "store_observation")
    ? db.prepare(`
        WITH observed AS (
          SELECT id FROM store_observation WHERE store = :store AND zip = :zip AND id > :after
          ${specificationsOnly ? `AND EXISTS (SELECT 1 FROM product_details d
            WHERE d.id = store_observation.id AND json_array_length(d.product, '$.specifications') > 0)` : ""}
          ${recent}
          ${recentStock ? `AND channel IN ('pickup', 'in-store')
            AND json_extract(observation, '$.availability') = 'in-stock'
            AND json_extract(observation, '$.quantity') > 0` : ""}
          GROUP BY id ORDER BY id LIMIT :limit
        )
        SELECT observed.id,
          ${withSitemap ? "COALESCE(e.slug, listing.slug, '')" : "COALESCE(listing.slug, '')"} AS slug,
          ${withSitemap ? "COALESCE(e.sitemap_modified, listing.sitemap_modified)" : "listing.sitemap_modified"} AS sitemap_modified
          ${withDetails ? ", d.product" : ""}
        FROM observed LEFT JOIN listing ON listing.id = observed.id
        ${withSitemap ? "LEFT JOIN sitemap_latest s ON s.id = observed.id LEFT JOIN sitemap_entry e ON s.seq = e.seq" : ""}
        ${withDetails ? "LEFT JOIN product_details d ON d.id = observed.id" : ""}
        ORDER BY observed.id`).all({ store, zip, after, limit: pageSize + 1, ...cutoff }) as ListingRow[]
    : [];
  const storeProducts = after === 0 && tableExists(db, "store_product")
    ? db.prepare(`SELECT detail FROM store_product WHERE store = :store AND zip = :zip AND sku > :afterStoreSku
        ${specificationsOnly ? "AND json_array_length(detail, '$.specifications') > 0" : ""}
        ${recentStock ? "AND observed_at > :since AND observed_at <= :now AND json_extract(detail, '$.quantity') > 0" : ""}
        ORDER BY sku LIMIT :limit`)
      .all({ store, zip, afterStoreSku: afterStoreSku ?? "", limit: pageSize + 1, ...cutoff })
      .map(({ detail }) => JSON.parse(String(detail)) as HomeDepotStoreProduct)
    : [];
  return {
    listings: formatListings(db, rows, store, zip),
    ...(rows.length > pageSize ? { next: rows[pageSize - 1].id } : {}),
    ...(storeProducts.length ? { storeProducts: storeProducts.slice(0, pageSize) } : {}),
    ...(storeProducts.length > pageSize ? { nextStoreSku: storeProducts[pageSize - 1].storeSku } : {}),
  };
}

export function browseHomeDepotInStorePurchases(
  db: DatabaseSync, { after, store, zip }: { after: number; store?: string; zip?: string },
): HomeDepotCatalogPage {
  if (!tableExists(db, "product_purchase_policy")) return { listings: [] };
  const withDetails = tableExists(db, "product_details");
  const withSitemap = tableExists(db, "sitemap_latest");
  const rows = db.prepare(`SELECT p.id,
    ${withSitemap ? "COALESCE(e.slug, l.slug)" : "l.slug"} AS slug,
    ${withSitemap ? "COALESCE(e.sitemap_modified, l.sitemap_modified)" : "l.sitemap_modified"} AS sitemap_modified
    ${withDetails ? ", d.product" : ""}
    FROM product_purchase_policy p JOIN listing l ON l.id = p.id
    ${withSitemap ? "LEFT JOIN sitemap_latest s ON s.id = p.id LEFT JOIN sitemap_entry e ON e.seq = s.seq" : ""}
    ${withDetails ? "LEFT JOIN product_details d ON d.id = p.id" : ""}
    WHERE p.method = 'in-store-only' AND p.id > ? ORDER BY p.id LIMIT ?`).all(after, pageSize + 1) as ListingRow[];
  return { listings: formatListings(db, rows, store, zip),
    ...(rows.length > pageSize ? { next: rows[pageSize - 1].id } : {}) };
}

export function compareHomeDepotStoreChecks(db: DatabaseSync, input: {
  internetNumber: string;
  q?: string;
  afterStore?: string;
  afterZip?: string;
}): HomeDepotStoreComparisonPage {
  if (!tableExists(db, "store_observation")) return { stores: [] };
  const directory = tableExists(db, "store_location");
  const query = input.q ?? "";
  const storeNumber = /^#?(\d{1,10})$/.exec(query)?.[1];
  const lookupByZip = /^\d{5}$/.test(query);
  const tokens = searchableWords(query);
  const numberFilter = storeNumber && !lookupByZip;
  const stateFilter = directory && /^[a-z]{2}$/i.test(query);
  const labelSearch = "' ' || lower(coalesce(json_extract(o.observation, '$.source.storeName'), ''))";
  const nameSearch = directory ? `coalesce(loc.search_text, '') || ${labelSearch}` : labelSearch;
  const conditions = lookupByZip ? "AND o.zip = ?" : numberFilter ? "AND (o.store = ? OR o.store = ?)"
    : stateFilter ? "AND json_extract(loc.location, '$.state') = ?"
    : tokens.length ? `AND ${tokens.map(() => `instr(${nameSearch}, ?) > 0`).join(" AND ")}`
      : query ? "AND 0" : "";
  const params = lookupByZip ? [query] : numberFilter ? [storeNumber, storeNumber.padStart(4, "0")]
    : stateFilter ? [query.toUpperCase()]
    : tokens.map((word) => ` ${word}`);
  const join = directory ? "LEFT JOIN store_location loc ON loc.store = o.store" : "";
  const rows = db.prepare(`WITH visible AS (
      SELECT o.store, o.zip${directory ? ", loc.location" : ""} FROM store_observation o ${join}
      WHERE o.id = ? AND (o.store, o.zip) > (?, ?) ${conditions}
      GROUP BY o.store, o.zip ORDER BY o.store, o.zip LIMIT ?
    )
    SELECT visible.*, source.channel, source.observation FROM visible
    JOIN store_observation source ON source.id = ? AND source.store = visible.store AND source.zip = visible.zip
    ORDER BY visible.store, visible.zip, source.channel`)
    .all(Number(input.internetNumber), input.afterStore ?? "", input.afterZip ?? "", ...params, pageSize + 1, Number(input.internetNumber));

  const scopes = new Map<string, HomeDepotStoreComparisonPage["stores"][number]>();
  for (const row of rows) {
    const store = String(row.store), zip = String(row.zip);
    const key = `${store}/${zip}`;
    const entry = scopes.get(key) ?? {
      store, zip, checks: [], location: row.location ? JSON.parse(String(row.location)) as HomeDepotStoreLocation : undefined,
    };
    entry.checks.push(JSON.parse(String(row.observation)) as HomeDepotStockObservation);
    scopes.set(key, entry);
  }
  const stores = [...scopes.values()].slice(0, pageSize);
  if (tableExists(db, "store_observation_history")) {
    const history = db.prepare(`SELECT observation FROM store_observation_history
      WHERE id = ? AND store = ? AND zip = ? AND channel = ? AND recorded_at < ?
      ORDER BY recorded_at DESC LIMIT 3`);
    for (const scope of stores) {
      const prior = scope.checks.flatMap((row) => history.all(
        Number(row.internetNumber), scope.store, scope.zip, row.channel, Date.parse(row.source.observedAt),
      ).map(({ observation }) => JSON.parse(String(observation)) as HomeDepotStockObservation));
      if (prior.length) {
        scope.priorChecks = prior.sort((a, b) => Date.parse(b.source.observedAt) - Date.parse(a.source.observedAt));
      }
    }
  }
  const cursor = stores.at(-1);
  return { stores, ...(scopes.size > pageSize && cursor ? { next: { store: cursor.store, zip: cursor.zip } } : {}) };
}

function formatListings(db: DatabaseSync, rows: ListingRow[], store?: string, zip?: string) {
  const hasStockTable = tableExists(db, "store_observation");
  const stock = store && zip && hasStockTable
    ? db.prepare("SELECT observation FROM store_observation WHERE id = ? AND store = ? AND zip = ? ORDER BY channel")
    : undefined;
  const checked = hasStockTable ? db.prepare("SELECT 1 FROM store_observation WHERE id = ? LIMIT 1") : undefined;
  const policy = tableExists(db, "product_purchase_policy")
    ? db.prepare("SELECT policy FROM product_purchase_policy WHERE id = ?") : undefined;
  return rows.slice(0, pageSize).map((row): HomeDepotCatalogListing => {
    const product = row.product ? JSON.parse(row.product) as HomeDepotProductDetails : undefined;
    const policyRecord = policy?.get(row.id)?.policy;
    const titleDetails = product?.specifications.length ? undefined : homeDepotTitleDetails(row.slug);
    let name = row.slug;
    try { name = decodeURIComponent(name); } catch { /* Keep malformed escape sequences readable. */ }
    return {
      internetNumber: String(row.id),
      name: product?.name ?? (name.replaceAll("-", " ") || `Home Depot ${row.id}`),
      url: product?.url ?? `https://www.homedepot.com/p/${row.id}`,
      sitemapModified: row.sitemap_modified,
      product,
      ...(titleDetails ? { titleDetails } : {}),
      ...(policyRecord ? { purchasePolicy: JSON.parse(String(policyRecord)) as HomeDepotPurchasePolicy } : {}),
      ...(checked?.get(row.id) ? { hasStoreChecks: true } : {}),
      storeObservations: stock && store && zip
        ? stock.all(row.id, store, zip).map(({ observation }) => JSON.parse(String(observation)) as HomeDepotStockObservation)
        : [],
    };
  });
}

function matchStoreProducts(db: DatabaseSync, query: string, store: string, zip: string) {
  const words = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 10) ?? [];
  if (!words.length) return [];
  const exact = /^\d+$/.test(query);
  const filter = exact ? "sku = ?" : words.map(() => "search_name LIKE ?").join(" AND ");
  return db.prepare(`SELECT detail FROM store_product WHERE store = ? AND zip = ? AND ${filter}
    ORDER BY sku LIMIT ?`).all(store, zip, ...(exact ? [query] : words.map((word) => `%${word}%`)), pageSize)
    .map(({ detail }) => JSON.parse(String(detail)) as HomeDepotStoreProduct);
}
