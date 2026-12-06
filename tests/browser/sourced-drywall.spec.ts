import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HomeDepotProductDetails } from "../../src/homeDepotCatalogSchema";
import { projectSchema, type Project } from "../../src/model";
import { openAssemblies } from "./workshopNavigation";
import { previewWallDrywall } from "../../src/wallDrywall";
import { measuredMaterialWall, measuredWindowWall } from "../fixtures/measuredMaterialWall";

test.beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), "yardwork-wall-products-"));
  const env = { ...process.env,
    HOME_DEPOT_CATALOG_DB: join(process.env.YARDWORK_E2E_DATA_DIR ?? join(process.cwd(), "test-results/server-data"), "home-depot-catalog.sqlite"),
  };
  const tsx = "./node_modules/tsx/dist/cli.mjs";
  const path = join(dir, "manifest.json");
  const examples = join(dir, "listing-references.jsonl");
  const stock = join(dir, "store-checks.jsonl");
  try {
    execFileSync(process.execPath, [tsx, "scripts/export-reviewed-wall-products.ts", dir], { env });
    const run = () => execFileSync(process.execPath, [tsx, "scripts/import-home-depot-feed.ts", "batch", path], { env, encoding: "utf8" });
    run();
    expect(run()).toContain('"replayed":true');
    execFileSync(process.execPath, [tsx, "scripts/import-home-depot-feed.ts", "products", "scripts/home-depot-reviewed-drywall-pickup-specs.jsonl"], { env });
    const references: HomeDepotProductDetails[] = [
      ["100404027", "Carlon B114RB old-work electrical outlet box", "B114RB"],
      ["303866775", "Ply Gem Transformations double 4 siding sample", "TR4SAMPLNS"],
    ].map(([internetNumber, name, model]) => {
      const url = `https://www.homedepot.com/p/${internetNumber}`;
      return { internetNumber, name, model, url, specifications: [], sources: [
        { url, provider: "Home Depot", observedAt: "2026-12-03T19:16:00.000Z" },
      ] };
    });
    const conflictUrl = "https://www.homedepot.com/p/202530243";
    references.push({ internetNumber: "202530243", name: "USG UltraLight drywall dimension fixture", model: "14113411708",
      url: conflictUrl, specifications: [{ group: "QA fixture", name: "Actual Thickness", value: "5/8 in." }],
      sources: [{ url: conflictUrl, provider: "QA fixture", observedAt: new Date().toISOString() }],
    });
    writeFileSync(examples, references.map((reference) => JSON.stringify(reference)).join("\n"));
    execFileSync(process.execPath, [tsx, "scripts/import-home-depot-feed.ts", "products", examples], { env });
    const observed = Date.now() - 60000;
    const checks = [
      { internetNumber: "202530304", availability: "in-stock", quantity: 4, when: observed - 25 * 3600000 },
      { internetNumber: "202530306", availability: "out-of-stock", quantity: 0, when: observed },
      { internetNumber: "202530243", availability: "unknown", when: observed },
      { internetNumber: "202666289", availability: "in-stock", quantity: 1, when: observed },
    ].map(({ when, ...row }) => ({ ...row, zip: "84121", store: "4409", channel: "pickup", price: 15, currency: "USD",
      source: { provider: "QA fixture", url: `https://www.homedepot.com/p/${row.internetNumber}`, observedAt: new Date(when).toISOString() },
    }));
    writeFileSync(stock, checks.map((row) => JSON.stringify(row)).join("\n"));
    execFileSync(process.execPath, [tsx, "scripts/import-home-depot-feed.ts", "stores", stock], { env });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const dialog = (page: Page) => page.getByRole("dialog");
async function importProject(page: Page, project: Project) {
  const surface = await dialog(page).isVisible() ? dialog(page) : page;
  await surface.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog(page).locator("input[type=file]").first().setInputFiles({
    name: "measured-material-wall.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(dialog(page)).toHaveCount(0);
}
async function openDrywall(page: Page) {
  await openAssemblies(page);
  await page.getByRole("button", { name: "Plan wall drywall", exact: true }).click();
}
async function exportProject(page: Page) {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await dialog(page).getByRole("button", { name: /^Editable project/ }).click();
  const result = projectSchema.parse(JSON.parse(readFileSync((await (await download).path())!, "utf8")));
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();
  return result;
}
async function saveCatalogReferences(page: Page, pairs: readonly (readonly [string, string])[]) {
  const catalog = dialog(page);
  await catalog.getByRole("button", { name: "Search Home Depot", exact: true }).click();
  for (const [id, name] of pairs) {
    await catalog.getByRole("textbox", { name: "Find a Home Depot listing" }).fill(id);
    await catalog.getByRole("button", { name: "Search listings", exact: true }).click();
    const result = catalog.locator("article").filter({ has: page.getByRole("heading", { name: new RegExp(name, "i") }) }).last();
    await result.getByRole("button", { name: "Save to project", exact: true }).click();
  }
  await catalog.getByRole("button", { name: "Close dialog", exact: true }).click();
}

async function openPurchaseReview(page: Page) {
  const prepare = page.getByRole("button", { name: "Prepare Home Depot list", exact: true });
  if (!await prepare.isVisible()) await page.getByText("Cut lists, pricing and shopping", { exact: true }).click();
  await prepare.click();
}

async function verifyShopping(page: Page, tubs: number, sheets: number) {
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByRole("button", { name: "Shopping checklist", exact: true }).click();
  const checklist = dialog(page).getByRole("list", { name: "Home Depot shopping checklist" });
  await expect(checklist).toContainText(`${tubs} 3.5-qt tub`);
  await expect(checklist).toContainText(`${sheets} sheets · ½ in drywall`);
  await expect(checklist).toContainText("1 1-lb box · Grip-Rite");
  await expect(checklist).toContainText("1 roll · USG Sheetrock 250 ft paper joint tape");
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();
}

test("search and compare reviewed panels, revise a measured opening, then reopen the drawings and quantities", async ({ page }) => {
  test.setTimeout(300000);
  const initial = { ...measuredMaterialWall(), name: `Reviewed wall stock ${Date.now()}`, store: "4409" };
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await importProject(page, initial);
  await openDrywall(page);
  await dialog(page).getByText("Compare drywall products", { exact: true }).click();
  await dialog(page).getByRole("button", { name: "Search Home Depot catalog", exact: true }).click();
  await saveCatalogReferences(page, [["202530304", "UltraLight"], ["100321591", "Firecode X"], ["202530243", "dimension fixture"]]);

  await openDrywall(page);
  await dialog(page).getByText("Compare drywall products", { exact: true }).click();
  const compared = dialog(page).getByRole("list", { name: "Saved drywall product comparisons" });
  await expect(compared).toContainText(/Firecode X.*Reference only/);
  await expect(compared).toContainText(/dimension fixture.*5\/8 in.*0.5 in reviewed/);
  await expect(dialog(page).locator('option[value="hd-usg-drywall-half-8"]')).toBeDisabled();
  await compared.getByRole("button", { name: "Choose saved sheet", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Preview drywall layout", exact: true }).click();
  await expect(dialog(page)).toContainText("80.04 sq ft of installed gypsum");
  await expect(dialog(page)).toContainText("15.46 sq ft deducted for rough openings");
  await expect(dialog(page)).toContainText("2 × 3.5-qt tubs");
  await dialog(page).getByRole("button", { name: "Add drywall to wall", exact: true }).click();
  await verifyShopping(page, 2, 3);

  await openDrywall(page);
  const stock = dialog(page).getByRole("combobox", { name: "Sheet size" });
  await expect(stock).toHaveValue("hd-usg-drywall-half-10");
  await stock.selectOption("hd-usg-drywall-half-12");
  await dialog(page).getByRole("button", { name: "Preview replacement layout", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Replace drywall layout", exact: true }).click();
  await verifyShopping(page, 2, 2);

  await openDrywall(page);
  await dialog(page).getByText("Compare drywall products", { exact: true }).click();
  await dialog(page).getByRole("button", { name: "Search Home Depot catalog" }).click();
  await dialog(page).getByRole("button", { name: "Search Home Depot", exact: true }).click();
  const search = async (id: string) => {
    await dialog(page).getByRole("textbox", { name: "Find a Home Depot listing" }).fill(id);
    await dialog(page).getByRole("button", { name: "Search listings", exact: true }).click();
    return dialog(page).locator("article.reference-card").filter({ hasText: `Internet #${id}` });
  };
  const historical = await search("202530304");
  await historical.getByText(/Store 4409 checks.*historical only/).click();
  await expect(historical).toContainText("Historical check");
  await expect(historical.getByRole("button", { name: "Use in purchase list" })).toHaveCount(0);
  const unavailable = await search("202530306");
  await unavailable.getByText("Store 4409 availability", { exact: true }).click();
  await expect(unavailable).toContainText("pickup · out of stock · 0 purchase units");
  await unavailable.getByRole("button", { name: "Use in purchase list" }).click();
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();

  await page.getByRole("button", { name: "List", exact: true }).click();
  await openPurchaseReview(page);
  await dialog(page).getByRole("button", { name: /Add 2 3.5-qt tubs of USG/ }).click();
  await expect(dialog(page).getByRole("list", { name: "Home Depot purchase review" })).toContainText("Short by 2 in snapshot");
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();

  await openAssemblies(page);
  await page.getByRole("button", { name: "Plan an interior doorway", exact: true }).click();
  await dialog(page).getByRole("spinbutton", { name: "Rough opening width", exact: true }).fill("40");
  await dialog(page).getByRole("spinbutton", { name: "Offset from wall center", exact: true }).fill("8");
  await dialog(page).getByRole("button", { name: "Preview doorway", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Apply doorway", exact: true }).click();
  await verifyShopping(page, 1, 2);
  await page.getByRole("button", { name: "Shopping checklist", exact: true }).click();
  await expect(dialog(page).getByRole("list", { name: "Home Depot shopping checklist" })).toContainText(/Out of stock.*4409/);
  await dialog(page).getByText("Quantities to review", { exact: true }).click();
  await expect(dialog(page)).toContainText("Review 1 previously selected 3.5-qt tub");
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();

  const saved = await exportProject(page);
  const lining = saved.sections.find(({ wallDrywall }) => wallDrywall)?.wallDrywall;
  expect(lining?.sheet?.listing?.internetNumber).toBe("202530306");
  expect(lining?.compound?.model).toBe("385140");
  expect(saved.sections[0].generator?.doorOpening).toMatchObject({ width: 40, offset: 8 });
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved to your self-hosted project library" })).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  await dialog(page).locator(".project-list > button").filter({ hasText: saved.name }).click();
  await openDrywall(page);
  await expect(dialog(page).getByRole("combobox", { name: "Sheet size" })).toHaveValue("hd-usg-drywall-half-12");
  await expect(dialog(page)).toContainText("73.42 sq ft of installed gypsum");
  await expect(dialog(page)).toContainText("1 × 3.5-qt tub");
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();
  await verifyShopping(page, 1, 2);

  await page.getByRole("button", { name: /^(Generate build guide|Regenerate guide)$/ }).first().click();
  await page.getByRole("button", { name: "Open booklet", exact: true }).click();
  const booklet = page.getByRole("dialog", { name: "Build booklet" });
  await booklet.getByRole("button", { name: /Hang Drywall · front/ }).click();
  await expect(booklet.getByRole("img", { name: "front drywall joint and opening map" })).toBeVisible();
  await expect(booklet).toContainText("73.42 sq ft of installed gypsum");
  await expect(booklet).toContainText("model 385140");
  await expect(booklet.getByRole("link", { name: /model 14113411712/ })).toHaveAttribute("href", "https://www.homedepot.com/p/202530306");
  const proof = test.info().outputPath("sourced-drywall-illustrated-booklet.png");
  await page.screenshot({ path: proof });
  await test.info().attach("sourced-drywall-illustrated-booklet", { path: proof, contentType: "image/png" });
});

test("a sourced wall keeps its scenario, shopping quantities, and booklet through a project reopen", async ({ page }) => {
  test.setTimeout(300000);
  const frame = { ...measuredMaterialWall(), name: `Combined measured wall ${Date.now()}` };
  const wall = frame.sections[0];
  const lined = previewWallDrywall(frame, { wallId: wall.id, side: "front", floorGap: 0.5,
    stockId: "hd-usg-drywall-half-12", sourceProducts: true }).project;
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await importProject(page, lined);
  await openAssemblies(page);
  await page.getByRole("button", { name: "Plan wall siding", exact: true }).click();
  await dialog(page).getByText("Compare siding products", { exact: true }).click();
  await dialog(page).getByRole("button", { name: "Search Home Depot catalog", exact: true }).click();
  await saveCatalogReferences(page, [["301837334", "Transformations Double 4 white"], ["303866775", "siding sample"],
    ["321828222", "B120A-UPC"], ["100404027", "B114RB"], ["202546989", "B122A-UPC"]]);

  await openAssemblies(page);
  await page.getByRole("button", { name: "Plan wall siding", exact: true }).click();
  await dialog(page).getByText("Compare siding products", { exact: true }).click();
  await expect(dialog(page).getByRole("list", { name: "Saved siding product comparisons" })).toContainText(/siding sample.*Reference only/);
  await dialog(page).getByRole("button", { name: "Choose saved carton" }).click();
  await dialog(page).getByRole("button", { name: "Preview siding layout" }).click();
  await expect(dialog(page)).toContainText("80.44 sq ft net coverage");
  await expect(dialog(page).getByRole("img", { name: /siding course map/ })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Save siding plan", exact: true }).click();

  await openAssemblies(page);
  await page.getByRole("button", { name: "Plan wall siding", exact: true }).click();
  await dialog(page).getByRole("combobox", { name: "Siding carton" }).selectOption("ply-gem-pcd4504h");
  await dialog(page).getByRole("button", { name: "Preview siding layout" }).click();
  await expect(dialog(page)).toContainText("9 in exposure per panel");
  await dialog(page).getByRole("button", { name: "Replace siding plan", exact: true }).click();

  await page.getByRole("button", { name: /^Checks\b/ }).click();
  await page.getByRole("button", { name: "Open Rough-in", exact: true }).click();
  const electrical = page.getByRole("region", { name: "Electrical layout", exact: true });
  const findings = page.getByRole("region", { name: "Rough-in findings", exact: true });
  await electrical.getByRole("button", { name: "Add device", exact: true }).click();
  await electrical.getByRole("combobox", { name: "Device anchor", exact: true }).selectOption(`section:${wall.id}`);
  await electrical.getByRole("spinbutton", { name: "Device position Y", exact: true }).fill("30");
  await electrical.getByRole("combobox", { name: "Sourced outlet box", exact: true }).selectOption("carlon-wall-b118a");
  await electrical.getByText("Compare reviewed outlet box dimensions", { exact: true }).click();
  await expect(electrical).toContainText(/B114RB.*Reference only/);
  await electrical.getByRole("button", { name: "Preview electrical layout", exact: true }).click();
  await expect(findings.getByRole("button", { name: /doorway/i })).toBeVisible();
  await electrical.getByRole("button", { name: "Apply electrical layout", exact: true }).click();
  await electrical.getByRole("spinbutton", { name: "Device position X", exact: true }).fill("47");
  await electrical.getByRole("combobox", { name: "Sourced outlet box", exact: true }).selectOption("carlon-wall-b120a");
  await electrical.getByRole("button", { name: "Preview electrical layout", exact: true }).click();
  await expect(findings.getByRole("button", { name: /Plan the drywall box cutout/ })).toBeVisible();
  await electrical.getByRole("button", { name: "Apply electrical layout", exact: true }).click();
  await electrical.getByRole("button", { name: "Add device", exact: true }).click();
  await electrical.getByRole("spinbutton", { name: "Device position X", exact: true }).fill("55");
  await electrical.getByRole("spinbutton", { name: "Device position Y", exact: true }).fill("30");
  await electrical.getByRole("button", { name: "Add circuit", exact: true }).click();
  await electrical.getByRole("button", { name: "Add cable route", exact: true }).click();
  await electrical.getByRole("combobox", { name: "Sourced cable stock" }).selectOption("southwire-wall-28827455");
  await electrical.getByRole("spinbutton", { name: "Length allowance (in)", exact: true }).fill("12");
  await electrical.getByRole("spinbutton", { name: "Measured maximum outside cable width (in)" }).fill("0.4");
  await electrical.getByRole("button", { name: "Preview electrical layout", exact: true }).click();
  await electrical.getByRole("button", { name: "Apply electrical layout", exact: true }).click();

  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByRole("button", { name: "Shopping checklist", exact: true }).click();
  const checklist = dialog(page).getByRole("list", { name: "Home Depot shopping checklist" });
  await expect(checklist).toContainText("1 100-box case · Carlon B120A-UPC new-work box");
  await expect(checklist).toContainText("1 250-ft roll · Southwire 14/2 NM-B with ground");
  await expect(checklist).toContainText("1 carton · Ply Gem Transformations Double 4½ Dutch Lap white");
  await expect(checklist).toContainText("2 3.5-qt tubs");
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();
  await openPurchaseReview(page);
  await dialog(page).getByRole("button", { name: /Add 1 100-box case of Carlon B120A/ }).click();
  await dialog(page).getByRole("button", { name: /Add 1 carton of Ply Gem Transformations/ }).click();
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();

  await openAssemblies(page);
  await page.getByRole("button", { name: "Plan an interior doorway", exact: true }).click();
  await dialog(page).getByRole("spinbutton", { name: "Rough opening width", exact: true }).fill("40");
  await dialog(page).getByRole("spinbutton", { name: "Offset from wall center", exact: true }).fill("8");
  await dialog(page).getByRole("button", { name: "Preview doorway", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Apply doorway", exact: true }).click();

  await page.getByRole("button", { name: /^Checks\b/ }).click();
  await page.getByRole("button", { name: "Open Rough-in", exact: true }).click();
  await electrical.getByRole("combobox", { name: "Device marker" }).selectOption({ label: "Device 1" });
  await electrical.getByRole("button", { name: "Re-anchor here" }).click();
  await electrical.getByRole("combobox", { name: "Sourced outlet box" }).selectOption("carlon-wall-b122a");
  await electrical.getByRole("button", { name: "Preview electrical layout", exact: true }).click();
  await electrical.getByRole("button", { name: "Apply electrical layout", exact: true }).click();

  const designTests = page.getByRole("button", { name: "Design Tests", exact: true });
  const scenario = page.getByRole("dialog", { name: "Design Tests" });
  const paint = scenario.getByRole("button", { name: "Painting", exact: true });
  const paintPart = scenario.getByRole("combobox", { name: "Part", exact: true });
  const paintFace = scenario.getByRole("combobox", { name: "Local face", exact: true });
  const paintTime = scenario.getByRole("slider", { name: "Preview time" });
  const closeScenario = scenario.getByRole("button", { name: "Close design tests", exact: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await designTests.click();
  await paint.click();
  const panelId = await paintPart.getByRole("option", { name: /Drywall row 1 panel 1$/ }).getAttribute("value");
  expect(panelId).toBeTruthy();
  await paintPart.selectOption(panelId!);
  await paintFace.selectOption("-Y");
  await expect(scenario.getByText("This part has no modeled face of that type.")).toHaveCount(0);
  await paintTime.press("End");
  await expect(paintTime).toHaveValue("8");
  await scenario.getByRole("button", { name: "Keep settings", exact: true }).click();
  await expect(scenario.getByRole("status")).toContainText("Kept in this project");
  await closeScenario.click();

  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByRole("button", { name: "Shopping checklist", exact: true }).click();
  await expect(checklist).toContainText("1 each · Carlon B122A-UPC new-work box");
  await expect(checklist).not.toContainText("100-box case");
  await expect(checklist).toContainText("1 3.5-qt tub");
  await expect(checklist).toContainText("1 250-ft roll");
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();

  const saved = await exportProject(page);
  expect(saved.electricalRoughIn?.devices[0].products?.box.model).toBe("B122A-UPC");
  expect(saved.sections[0].wallSiding?.panel.model).toBe("PCD4504H");
  expect(saved.designTestSettings).toMatchObject({ mode: "paint", chosenPart: panelId, face: "-Y" });
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved to your self-hosted project library" })).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  await dialog(page).locator(".project-list > button").filter({ hasText: saved.name }).click();
  await designTests.click();
  await expect(paint).toHaveAttribute("aria-pressed", "true");
  await expect(paintPart).toHaveValue(panelId!);
  await expect(paintFace).toHaveValue("-Y");
  await expect(paintTime).toHaveValue("0");
  await scenario.screenshot({ path: test.info().outputPath("reviewed-wall-saved-paint-scenario.png") });
  await closeScenario.click();
  await verifyShopping(page, 1, 2);
  await page.getByRole("button", { name: /^(Generate build guide|Regenerate guide)$/ }).first().click();
  await page.getByRole("button", { name: "Open booklet", exact: true }).click();
  const booklet = page.getByRole("dialog", { name: "Build booklet" });
  await booklet.getByRole("navigation", { name: "Booklet contents" }).getByRole("button", { name: "Overview", exact: true }).click();
  const map = booklet.getByRole("img", { name: /back siding course map/ });
  await expect(map).toBeVisible();
  await expect(booklet.getByRole("region", { name: "Sourced electrical parts" })).toContainText("B122A-UPC");
  await expect(booklet.getByRole("region", { name: "Illustrated siding plans" })).toContainText("73.78 sq ft net coverage");
  await expect(booklet.getByRole("region", { name: "Drywall finishing quantities" })).toContainText("1 × 3.5-qt tub");
  await map.scrollIntoViewIfNeeded();
  const proof = test.info().outputPath("sourced-siding-and-electrical-booklet.png");
  await page.screenshot({ path: proof });
  await booklet.getByRole("button", { name: "Close booklet" }).click();
  await page.evaluate(() => { window.print = () => document.body.setAttribute("data-printed-booklet", "true"); });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await dialog(page).getByRole("button", { name: /^Print \/ save booklet as PDF/ }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed-booklet", "true");
  const print = page.locator(".manual-print");
  await expect(print).toContainText("73.78 sq ft net coverage");
  await expect(print).toContainText("B122A-UPC");
  await expect(print).toContainText("1 × 3.5-qt tub");
  await expect(print).toContainText("2 sheet purchase units");
  await page.pdf({ path: test.info().outputPath("reviewed-measured-wall.pdf"), format: "Letter", printBackground: true });
  writeFileSync(test.info().outputPath("reviewed-measured-wall.yardwork.json"), JSON.stringify(saved, null, 2) + "\n");
  await test.info().attach("sourced-siding-and-electrical-booklet", { path: proof, contentType: "image/png" });
});

test("a measured window carries its exact siding and opening trim through store review and print", async ({ page }) => {
  test.setTimeout(300000);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await importProject(page, { ...measuredWindowWall(), store: "4409" });
  const openSiding = async () => {
    await openAssemblies(page);
    await page.getByRole("button", { name: "Plan wall siding", exact: true }).click();
  };
  const openCatalog = async () => {
    await dialog(page).getByText("Compare siding products", { exact: true }).click();
    await dialog(page).getByRole("button", { name: "Search Home Depot catalog" }).click();
  };
  await openSiding();
  await openCatalog();
  await saveCatalogReferences(page, [["301837334", "Transformations Double 4 white"], ["202666289", "White ⅝ in J-channel"]]);
  await openSiding();
  await dialog(page).getByText("Compare siding products", { exact: true }).click();
  await dialog(page).getByRole("button", { name: "Choose saved carton", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Preview siding layout" }).click();
  await expect(dialog(page)).toContainText("68 sq ft net coverage · 28 sq ft opening deduction");
  await expect(dialog(page)).toContainText(/1 × Ply Gem Transformations Double 4 white.*24 panels \/ 200 sq ft per carton/);
  await expect(dialog(page)).toContainText("4 × Ply Gem white ⅝ in J-channel · 6 modeled cuts · 38 ft total · 150 in per piece");
  await dialog(page).getByRole("button", { name: "Save siding plan", exact: true }).click();

  await page.getByRole("button", { name: "List", exact: true }).click();
  await openPurchaseReview(page);
  await dialog(page).getByRole("button", { name: /Add .* of Ply Gem white ⅝ in J-channel/ }).click();
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();

  await openSiding();
  await openCatalog();
  await dialog(page).getByRole("button", { name: "Search Home Depot", exact: true }).click();
  await dialog(page).getByRole("textbox", { name: "Find a Home Depot listing" }).fill("202666289");
  await dialog(page).getByRole("button", { name: "Search listings", exact: true }).click();
  const exactTrim = dialog(page).locator("article.reference-card").filter({ hasText: "Internet #202666289" });
  await expect(exactTrim).toContainText("Model VJC58104H");
  await exactTrim.getByText("Store 4409 availability", { exact: true }).click();
  await expect(exactTrim).toContainText("pickup · in stock · 1 purchase units");
  await exactTrim.getByRole("button", { name: "Use in purchase list" }).click();
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();

  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByRole("button", { name: "Shopping checklist", exact: true }).click();
  const shopping = dialog(page).getByRole("list", { name: "Home Depot shopping checklist" });
  const trim = shopping.getByRole("listitem").filter({ hasText: "Ply Gem white ⅝ in J-channel" });
  await expect(trim).toContainText("4 pieces · Ply Gem white ⅝ in J-channel");
  await expect(trim).toContainText("Store 4409 reported 1 of 4 purchase units.");
  await expect(trim.getByRole("link", { name: "Product reference" })).toHaveAttribute("href", /\/202666289$/);
  await expect(shopping).toContainText("1 carton · Ply Gem Transformations Double 4 white");
  await expect(shopping).toContainText("2 pieces · Ply Gem white vinyl finish trim");
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();
  await openPurchaseReview(page);
  const purchase = dialog(page).getByRole("list", { name: "Home Depot purchase review" })
    .getByRole("listitem").filter({ hasText: "#202666289" });
  await expect(purchase).toContainText("4 pieces · #202666289");
  await expect(purchase).toContainText("Short by 3 in snapshot");
  await dialog(page).getByRole("button", { name: "Close dialog", exact: true }).click();

  const saved = await exportProject(page);
  expect(saved.sections[0].wallSiding?.panel.model).toBe("PC4004H");
  expect(saved.sections[0].wallSiding?.jChannel.model).toBe("VJC58104H");
  expect(saved.supplyInventory.find(({ retailerProductId }) => retailerProductId === "202666289")?.available).toBe(1);
  await importProject(page, saved);
  const reopened = await exportProject(page);
  expect(reopened.id).not.toBe(saved.id);
  expect(reopened.name).toBe(saved.name);
  expect(reopened.sections[0].wallSiding).toEqual(saved.sections[0].wallSiding);
  expect(reopened.supplyInventory).toEqual(saved.supplyInventory);
  writeFileSync(test.info().outputPath("measured-window-siding.yardwork.json"), JSON.stringify(reopened, null, 2) + "\n");
  await page.evaluate(() => { window.print = () => document.body.setAttribute("data-printed-booklet", "true"); });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await dialog(page).getByRole("button", { name: /^Print \/ save booklet as PDF/ }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed-booklet", "true");
  const printed = page.locator(".manual-print");
  await expect(printed).toContainText("68 sq ft net coverage · 28 sq ft opening deduction");
  await expect(printed).toContainText("4 × Ply Gem white ⅝ in J-channel · 6 modeled cuts · 38 ft total · 150 in per piece");
  const map = printed.locator('svg[aria-label$="back siding course map"]');
  const sill = 'line[x1="24"][x2="108"][y1="64"][y2="64"]';
  await expect(map.locator(`g[stroke="#244d71"] ${sill}`)).toBeAttached();
  await expect(map.locator(`g[stroke-dasharray="2 2"] ${sill}`)).toBeAttached();
  await page.pdf({ path: test.info().outputPath("measured-window-siding.pdf"), format: "Letter", printBackground: true });
});
