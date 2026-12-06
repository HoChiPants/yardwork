import { chromium } from "@playwright/test";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const [listPath, outputPath] = process.argv.slice(2);
if (!listPath || !outputPath) throw Error("Usage: node scripts/browser/capture-simpson-product-tables.mjs URLS.json CAPTURE.jsonl");

const urls = [...new Set(JSON.parse(readFileSync(listPath, "utf8")))];
const productUrl = /^https:\/\/www\.strongtie\.com\/[a-z0-9_.-]+\/[a-z0-9_.-]+\/p\/[a-z0-9_.-]+$/i;
if (!urls.length || urls.some((url) => !productUrl.test(url))) throw Error("Expected published Simpson Strong-Tie product URLs");

const terminal = new Set(existsSync(outputPath) ? readFileSync(outputPath, "utf8").trim().split("\n").filter(Boolean)
  .map((line) => JSON.parse(line)).filter(({ status }) => status === "captured" || status === "no-table")
  .map(({ url }) => url) : []);
const pending = urls.filter((url) => !terminal.has(url));
if (!pending.length) process.exit(0);

function modelTables() {
  const text = (element) => (element?.innerText ?? "").replace(/\s+/g, " ").trim();
  return [...document.querySelectorAll("table")].flatMap((table) => {
    const header = table.tHead?.rows[0];
    if (table.tHead?.rows.length !== 1 || !header) return [];
    const columns = [...header.cells].map(text);
    if (!columns.includes("Model No.") || !columns.some((name) => /^(?:Coating\/Material|Packaging Qty\.|Ga\.|Drive Type)$/i.test(name))) return [];
    const rows = [...table.tBodies].flatMap((body) => [...body.rows]).filter((row) => row.cells.length === columns.length &&
      [...row.cells].every((cell) => cell.colSpan === 1 && cell.rowSpan === 1)).map((row) => [...row.cells].map(text));
    return rows.length ? [{ columns, rows }] : [];
  });
}

const browser = await chromium.launch({ headless: true, channel: "chrome" });
const context = await browser.newContext({ locale: "en-US" });
await context.route("**/*", (route) => ["image", "media", "font"].includes(route.request().resourceType())
  ? route.abort() : route.continue());
let attempted = 0;
let captured = 0;
let requestStopped = false;

async function capture(page, url) {
  let status = "error";
  let tables;
  let detail;
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 18000 });
    if (!response?.ok() || !productUrl.test(page.url())) {
      const code = response?.status();
      if (code === 429 || code === 403) requestStopped = true;
      detail = `HTTP ${code ?? "unavailable"}`;
    } else {
      await page.locator("table thead").first().waitFor({ timeout: 12000 });
      tables = await page.evaluate(modelTables);
      status = tables.length ? "captured" : "no-table";
    }
  } catch (error) {
    detail = String(error.message).split("\n")[0];
  }
  appendFileSync(outputPath, `${JSON.stringify({ url, status, observedAt: new Date().toISOString(),
    ...(tables?.length ? { tables } : {}), ...(detail ? { detail } : {}) })}\n`);
  attempted += 1;
  if (status === "captured") captured += 1;
  if (attempted % 25 === 0 || attempted === pending.length) console.log({ attempted, captured, total: pending.length });
}

try {
  // Keep the crawl bounded and make each finished page available if the session stops.
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, pending.length) }, async () => {
    const page = await context.newPage();
    while (!requestStopped && next < pending.length) {
      await capture(page, pending[next++]);
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    await page.close();
  }));
} finally {
  await browser.close();
}
if (requestStopped) {
  console.error("The manufacturer returned a rate limit or access denial. Saved completed pages.");
  process.exitCode = 2;
}
