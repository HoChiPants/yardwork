import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { guideIsCurrent } from "../../src/guide";
import type { Project } from "../../src/model";
import { partLabel } from "../../src/partLabels";

function button(page: Page, name: string | RegExp) {
  return page.getByRole("button", { name, exact: typeof name === "string" });
}

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let step = 0; step < 100; step++) {
    if (await target.evaluate((element) => document.activeElement === element)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

async function activate(page: Page, target: Locator) {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

const applyName = /^Apply (proposal|reviewed changes)$/;
const readDraft = (page: Page) => page.evaluate((key) =>
  JSON.parse(localStorage.getItem(key) ?? "{}") as { project?: Project; saved?: boolean }, CURRENT_DRAFT_KEY);
const shelf = (project?: Project) => project?.sections.find(({ recipe }) => recipe?.bins)?.recipe;

test("the 320px measured shelf workflow carries a keyboard edit through cuts, print and the project library", async ({ page }, testInfo) => {
  test.setTimeout(480_000);
  await page.setViewportSize({ width: 320, height: 780 });
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.workshopPrinted = "true";
    };
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const start = button(page, "Start a measured shelf");
  await tabTo(page, start);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Start a measured shelf" })).toBeVisible();
  await expect(page.getByLabel("Shelf width (in)", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await activate(page, start);
  await activate(page, button(page, "Preview shelf"));
  const proposal = page.getByRole("region", { name: "Current proposal" });
  await expect(proposal).toContainText("Modeled bin fit");
  await expect(button(page, applyName)).toBeFocused();
  await page.keyboard.press("Enter");
  const edit = button(page, "Edit shelf dimensions");
  await expect(edit).toBeFocused();
  await expect.poll(async () => shelf((await readDraft(page)).project)?.width).toBe(48);

  const projectName = "Fictional garage bin shelf";
  await activate(page, button(page, "Rename project"));
  await page.getByLabel("Project name", { exact: true }).fill(projectName);
  await page.keyboard.press("Escape");
  const bookletButton = button(page, "Cuts & booklet");
  const booklet = page.getByRole("dialog", { name: "Build booklet" });
  const cuts = booklet.getByRole("region", { name: "Cut list" });
  const shelfRails = cuts.getByRole("row").filter({ hasText: "shelf rail" });
  const topCut = cuts.getByRole("row").filter({ hasText: "· top" });
  await activate(page, bookletButton);
  await expect(shelfRails).toHaveCount(6);
  await expect(shelfRails.first()).toContainText("4 ft × 3.5 in × 1.5 in");
  await expect(topCut).toContainText("4 ft × 19 in × 0.75 in");
  await page.keyboard.press("Escape");
  await expect(bookletButton).toBeFocused();

  await activate(page, button(page, "Show measurements"));
  await expect(page.getByRole("complementary", { name: "Model measurements" })).toContainText("Width (X) · 48 in");
  await activate(page, edit);
  await activate(page, button(page, "Preview shelf changes"));
  await expect(page.getByRole("alert")).toContainText("Change a shelf dimension");
  const width = page.getByLabel("Shelf width (in)", { exact: true });
  await tabTo(page, width);
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("50");
  await page.keyboard.press("Enter");
  await expect(proposal).toContainText(/Width: 48 in → 50 in/);
  await expect.poll(async () => shelf((await readDraft(page)).project)?.width).toBe(48);
  await activate(page, button(page, applyName));
  await expect(page.getByRole("status").filter({ hasText: /Width: 48 in → 50 in/ })).toBeVisible();
  await expect.poll(async () => shelf((await readDraft(page)).project)?.width).toBe(50);
  await expect(page.getByRole("complementary", { name: "Model measurements" })).toContainText("Width (X) · 50 in");

  const applied = page.getByRole("status").filter({ hasText: /Width: 48 in → 50 in/ });
  const workflow = page.getByRole("navigation", { name: "Build workflow" });
  const confirmationBox = (await applied.boundingBox())!;
  expect(confirmationBox.y + confirmationBox.height).toBeLessThanOrEqual((await workflow.boundingBox())!.y);
  await expect(bookletButton).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("phone-applied.png") });
  await activate(page, bookletButton);
  await expect(cuts).toBeVisible();
  await expect(shelfRails).toHaveText(Array(6).fill(/50 in × 3\.5 in × 1\.5 in/));
  await expect(topCut).toContainText("50 in × 19 in × 0.75 in");
  await shelfRails.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("phone-cut-list.png") });
  await activate(page, booklet.getByRole("button", { name: "Print / save PDF" }));
  await expect(page.locator("html")).toHaveAttribute("data-workshop-printed", "true");
  await expect(page.locator(".manual-print")).toContainText("50 in × 19 in × 0.75 in");
  await page.pdf({ path: testInfo.outputPath("measured-shelf.pdf"), preferCSSPageSize: true });
  await page.keyboard.press("Escape");
  await expect(bookletButton).toBeFocused();

  const checks = button(page, "Fit & assembly");
  await activate(page, checks);
  const inspector = page.getByRole("dialog", { name: "Inspector" });
  await expect(inspector).toBeVisible();
  await expect(inspector.getByRole("button", { name: "Back to workspace" })).toBeFocused();
  await expect(inspector.getByRole("button", { name: /Shelf load needs review/ }).first()).toBeVisible();
  await tabTo(page, inspector.getByRole("button", { name: /Shelf load needs review/ }).first());
  await page.keyboard.press("Escape");
  await expect(checks).toBeFocused();
  await activate(page, button(page, "Undo"));
  await expect.poll(async () => shelf((await readDraft(page)).project)?.width).toBe(48);
  await activate(page, button(page, "Redo"));
  await expect.poll(async () => shelf((await readDraft(page)).project)?.width).toBe(50);
  await expect(button(page, "Show measurements")).toHaveAttribute("aria-pressed", "true");

  await activate(page, button(page, "Shopping"));
  const shopping = page.getByRole("dialog").filter({ has: page.getByRole("list", { name: "Home Depot shopping checklist" }) });
  const shoppingList = shopping.getByRole("list", { name: "Home Depot shopping checklist" });
  await expect(shoppingList).toContainText("10 boards · 2 × 4 framing lumber");
  await expect(shoppingList).toContainText("1 sheet · ¾ in exterior plywood");
  await page.screenshot({ path: testInfo.outputPath("phone-materials.png") });
  await page.keyboard.press("Escape");
  await expect(button(page, "Shopping")).toBeFocused();
  await activate(page, button(page, "Export"));
  const exportPanel = page.getByRole("dialog", { name: "Export project" });
  const downloading = page.waitForEvent("download");
  await activate(page, exportPanel.getByRole("button", { name: /^Editable project/ }));
  const exported = await downloading;
  await exported.saveAs(testInfo.outputPath("measured-shelf.yardwork.json"));
  const json = JSON.parse(await readFile((await exported.path())!, "utf8")) as Project;
  expect(shelf(json)?.width).toBe(50);
  expect(guideIsCurrent(json)).toBe(true);
  await page.keyboard.press("Escape");

  await activate(page, button(page, "Save project"));
  await expect.poll(async () => (await readDraft(page)).saved).toBe(true);
  await activate(page, button(page, "Open project"));
  const library = page.getByRole("dialog", { name: "Projects" });
  await activate(page, library.getByRole("button", { name: "New project", exact: true }));
  await expect(start).toBeVisible();
  await activate(page, button(page, "Open project"));
  await activate(page, library.getByRole("button", { name: /^Fictional garage bin shelf 25 parts/ }).first());
  await expect.poll(async () => (await readDraft(page)).project?.id).toBe(json.id);
  await activate(page, edit);
  await expect(page.getByLabel("Shelf width (in)", { exact: true })).toHaveValue("50");
  await page.keyboard.press("Escape");
  await activate(page, bookletButton);
  await expect(topCut).toContainText("50 in × 19 in × 0.75 in");
  await shelfRails.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("phone-reopened.png") });
});


test("a measured edit retains its selected part, dimensions and proposal when reloaded", async ({ page }) => {
  test.setTimeout(480_000);
  await page.setViewportSize({ width: 1080, height: 850 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await button(page, "Start a measured shelf").click();
  await button(page, "Preview shelf").click();
  await button(page, applyName).click();
  await expect.poll(async () => shelf((await readDraft(page)).project)?.width).toBe(48);
  await button(page, "Show measurements").click();

  const saved = (await readDraft(page)).project!;
  const post = saved.pieces.find(({ designRole }) => designRole === "leg")!;
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const parts = chat.locator("summary").filter({ hasText: "Parts" });
  await parts.click();
  await chat.getByRole("button", { name: new RegExp(partLabel(saved, post.id)) }).click();
  const edit = page.getByRole("toolbar", { name: "Selected part tools" }).getByRole("button", { name: "Edit shelf dimensions" });
  await edit.click();
  await page.getByLabel("Shelf width (in)", { exact: true }).fill("50");
  await button(page, "Preview shelf changes").click();
  await expect(chat).toContainText("Width: 48 in → 50 in");
  await expect(page.locator("#deck-guard-review")).toHaveCount(1);
  await expect.poll(async () => (await readDraft(page)).project?.id).toBe(saved.id);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(chat).toContainText("Width: 48 in → 50 in");
  await button(page, applyName).click();
  await expect(edit).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Model measurements" })).toHaveAttribute("data-scope", "selection");
  await expect.poll(async () => shelf((await readDraft(page)).project)?.width).toBe(50);
  await button(page, "Save project").click();
  await expect.poll(async () => (await readDraft(page)).saved).toBe(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(edit).toBeVisible();
  await expect.poll(async () => shelf((await readDraft(page)).project)?.width).toBe(50);
});
