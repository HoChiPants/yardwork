#!/usr/bin/env node
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import JSON5 from "json5";

const productUrl = /^https:\/\/www\.se\.com\/us\/en\/product\/([A-Za-z0-9-]+)\/[A-Za-z0-9-]+\/$/;
const brands = new Set(["square d", "schneider electric"]);
const entities = { amp: "&", apos: "'", gt: ">", lt: "<", nbsp: " ", quot: '"' };

function clean(value) {
  if (typeof value !== "string") return "";
  return value.replace(/<br\s*\/?>/gi, " · ").replace(/<[^>]*>/g, "")
    .replace(/&([a-z]+|#\d+|#x[\da-f]+);/gi, (entity, code) => {
      if (!code.startsWith("#")) return Object.hasOwn(entities, code) ? entities[code] : entity;
      const hex = code[1].toLowerCase() === "x";
      const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      return point <= 0x10ffff ? String.fromCodePoint(point) : entity;
    }).replace(/\s+/g, " ").trim();
}

function arrayLiteral(text, start) {
  let depth = 0;
  let quote = "";
  for (let index = start; index < text.length; index++) {
    const character = text[index];
    if (quote) {
      if (character === "\\") index++;
      else if (character === quote) quote = "";
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === "[") {
      depth++;
    } else if (character === "]" && --depth === 0) {
      return text.slice(start, index + 1);
    }
  }
  return "";
}

function publishedSpecifications(html) {
  const marker = /\bspecifications\s*:\s*\{\s*characteristicTables\s*:\s*\[/;
  const match = marker.exec(html);
  if (!match) return [];
  const literal = arrayLiteral(html, match.index + match[0].length - 1);
  if (!literal) return [];
  const fields = new Map();
  for (const table of JSON5.parse(literal)) {
    const group = clean(table.tableName);
    if (!group || group.length > 100 || !Array.isArray(table.rows)) continue;
    for (const row of table.rows) {
      const name = clean(row.characteristicName);
      if (!name || name.length > 200 || !Array.isArray(row.characteristicValues)) continue;
      const key = JSON.stringify([group, name]);
      const field = fields.get(key) ?? { group, name, values: new Set() };
      for (const item of row.characteristicValues) {
        const label = clean(item.labelText);
        if (label) field.values.add([clean(item.beforeText), label, clean(item.afterText)].filter(Boolean).join(" "));
      }
      fields.set(key, field);
    }
  }
  return Array.from(fields.values(), ({ group, name, values }) => ({ group, name, value: [...values].join(" · ") }))
    .filter(({ value }) => value && value.length <= 4000).slice(0, 1000);
}

export function parseSchneiderProduct(html, item, finalUrl, observedAt) {
  if (productUrl.exec(finalUrl)?.[1].toLowerCase() !== item.model) throw new Error("unexpected-product-url");
  const products = [];
  for (const [, payload] of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const entry = JSON.parse(payload);
      if (entry?.["@type"] === "Product") products.push(entry);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  const [product] = products;
  const brand = clean(product?.brand?.name);
  const model = clean(product?.sku);
  const name = clean(product?.name);
  if (products.length !== 1 || product.offers?.url !== finalUrl || !brands.has(brand.toLowerCase())
      || model.toLowerCase() !== item.model || model.length > 120 || !name) {
    throw new Error("manufacturer-identity-mismatch");
  }
  if (!/^[1-9]\d{8}$/.test(item.internetNumber) || !/^[A-Za-z0-9%_.~-]+$/.test(item.slug)) {
    throw new Error("invalid-retailer-identity");
  }
  const specifications = publishedSpecifications(html);
  if (specifications.length < 2) throw new Error("no-specifications");
  const { internetNumber, slug, previous = {} } = item;
  const source = { provider: "Schneider Electric product page", url: finalUrl, observedAt };
  const sources = [source, ...(previous.sources ?? []).filter(({ url }) => url !== finalUrl)];
  return {
    name: name.slice(0, 500), url: `https://www.homedepot.com/p/${slug}/${internetNumber}`, brand,
    ...previous, internetNumber, model, specifications, sources: sources.slice(0, 20),
  };
}

function readRows(path) {
  if (!existsSync(path)) return [];
  const contents = readFileSync(path, "utf8");
  if (contents && !contents.endsWith("\n")) throw new Error(`Incomplete last line in ${path}`);
  return contents.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

async function capture(plan, output, limit) {
  const receipts = `${output}.receipts.jsonl`;
  const completed = new Set([
    ...readRows(output).map(({ internetNumber }) => internetNumber),
    ...readRows(receipts).filter(({ status }) => !/^(request-error|http-(401|403|429|5\d\d))$/.test(status))
      .map(({ internetNumber }) => internetNumber),
  ]);
  const queue = readRows(plan).filter(({ internetNumber }) => !completed.has(internetNumber)).slice(0, limit);
  if (!existsSync(output)) appendFileSync(output, "");
  const counts = {};
  let attempt = 0;
  for (const item of queue) {
    const { internetNumber, model, sourceUrl } = item;
    if (productUrl.exec(sourceUrl)?.[1].toLowerCase() !== model) throw new Error("invalid-plan-url");
    let status = "request-error";
    let fields = 0;
    let deferred = false;
    let html;
    let finalUrl;
    try {
      const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(20000), redirect: "manual" });
      status = `http-${response.status}`;
      deferred = [401, 403, 429].includes(response.status);
      if (response.ok) {
        html = await response.text();
        finalUrl = response.url;
      } else {
        await response.body?.cancel();
      }
    } catch {
      if (!deferred) status = "request-error";
    }
    if (html !== undefined) {
      let product;
      try {
        product = parseSchneiderProduct(html, item, finalUrl, new Date().toISOString());
      } catch (error) {
        status = error instanceof SyntaxError ? "unreadable-specifications" : error.message;
      }
      if (product) {
        appendFileSync(output, JSON.stringify(product) + "\n");
        fields = product.specifications.length;
        status = "captured";
      }
    }
    appendFileSync(receipts, JSON.stringify({ internetNumber, model, sourceUrl, checkedAt: new Date().toISOString(), status, fields }) + "\n");
    counts[status] = (counts[status] ?? 0) + 1;
    if (deferred) {
      console.log(JSON.stringify({ deferredAt: internetNumber, status, completed: attempt, queued: queue.length, counts }));
      return;
    }
    if (++attempt % 25 === 0) console.log(JSON.stringify({ completed: attempt, queued: queue.length, counts }));
    await delay(1000);
  }
  console.log(JSON.stringify({ completed: attempt, queued: queue.length, counts, output, receipts }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [plan, output, rawLimit] = process.argv.slice(2);
  const limit = rawLimit ? Number(rawLimit) : Number.MAX_SAFE_INTEGER;
  if (!plan || !output || !Number.isSafeInteger(limit) || limit < 1) {
    throw new Error("Use match-home-depot-schneider.mjs PLAN.jsonl PRODUCTS.jsonl [LIMIT].");
  }
  await capture(plan, output, limit);
}
