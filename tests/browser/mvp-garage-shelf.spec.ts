import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { bom, bounds, validate } from "../../src/engine";
import { guideIsCurrent } from "../../src/guide";
import type { Project } from "../../src/model";
import { partLabel } from "../../src/partLabels";

test("moving a selected bottom shelf by chat raises its supports and keeps them fitted", async ({ page }) => {
  await page.goto("/");
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const send = async (text: string) => {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(text);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  };
  const apply = () => chat.getByRole("button", { name: /^(Apply proposal|Apply reviewed changes)$/ }).click();
  const draft = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").project as Project | undefined, CURRENT_DRAFT_KEY);
  await send("Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in. Bin width 16 in, bin depth 12 in, bin height 12 in, bin clearance 1 in.");
  await apply();
  await expect.poll(async () => (await draft())?.pieces.length).toBe(25);
  const initial = (await draft())!;
  const bottom = initial.pieces.find(({ designRole }) => designRole === "shelf-1")!;
  await chat.locator(".workshop-chat-targets summary").click();
  await chat.getByRole("button", { name: new RegExp(partLabel(initial, bottom.id)) }).click();

  await send("move this up 4 inches");
  await expect(chat.getByText(/Moved the selected shelf up 4 in/)).toBeVisible();
  await expect(chat.getByText(/moves both rails and resizes the bearing blocks/)).toBeVisible();
  await apply();
  await send("we need to raise up the supports for that shelf too.");
  await expect(chat.getByText("Both rails and their bearing blocks already fit the selected shelf.")).toBeVisible();
  await expect.poll(async () => (await draft())?.sections[0].recipe?.shelfElevations?.[1]).toBe(10);

  await page.reload();
  const fitted = (await draft())!;
  const deck = fitted.pieces.find(({ designRole, offcut }) => designRole === "shelf-1" && !offcut)!;
  const rails = fitted.pieces.filter(({ designRole }) => designRole === "shelf-rail-1");
  expect(bounds(deck).min[1]).toBe(10);
  expect(rails.map((rail) => bounds(rail).max[1])).toEqual([10, 10]);
  expect(fitted.pieces.filter(({ designRole }) => designRole === "shelf-bearing-block-1")
    .map((block) => bounds(block).max[1])).toEqual([8.5, 8.5, 8.5, 8.5]);
  expect(validate(fitted).filter(({ id }) => id === "collision" || id.startsWith("support-bin-shelf-"))).toEqual([]);
  expect(guideIsCurrent(fitted)).toBe(true);
});

test("an AI post move reviews fit, connections and quantities before changing the saved shelf", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const send = async (text: string) => {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(text);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  };
  const apply = () => chat.getByRole("button", { name: /^(Apply proposal|Apply reviewed changes)$/ }).click();
  const draft = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").project as Project | undefined, CURRENT_DRAFT_KEY);
  await send("Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in. Bin width 16 in, bin depth 12 in, bin height 12 in, bin clearance 1 in.");
  await apply();
  await expect.poll(async () => (await draft())?.fastenerPlans.length).toBe(30);
  const saved = (await draft())!;
  const post = saved.pieces.find(({ designRole }) => designRole === "leg")!;
  await chat.locator(".workshop-chat-targets summary").click();
  await chat.getByRole("button", { name: new RegExp(partLabel(saved, post.id)) }).click();

  await send("Move the selected part 12 inches right");
  const review = chat.getByRole("region", { name: "Whole-build review" });
  await expect(review).toBeVisible();
  await expect(chat).toContainText("Checked the full proposal for fit, support, connections, stock and assembly.");
  expect((await draft())?.pieces.find(({ id }) => id === post.id)?.position).toEqual(post.position);

  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: /^Checks/ }).first().click();
  await expect(inspector).toContainText("Smallest modeled opening: 29 in");
  await inspector.getByRole("button", { name: "List", exact: true }).click();
  await expect(inspector.getByRole("table")).toContainText("18 screws");
  await expect(inspector.getByRole("table")).toContainText("6 locations excluded");
  await apply();
  await expect.poll(async () => {
    const applied = await draft();
    return applied?.pieces.find(({ id }) => id === post.id)?.position[0] === post.position[0] + 12 && guideIsCurrent(applied);
  }).toBe(true);
});

test("shelf edits, previews, selection and dimensions survive refresh and a shelf rebuild", async ({ page }) => {
  await page.goto("/");
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const send = async (text: string) => {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(text);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  };
  const apply = () => chat.getByRole("button", { name: /^(Apply proposal|Apply reviewed changes)$/ }).click();
  const draft = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").project as Project | undefined, CURRENT_DRAFT_KEY);
  await send("Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in. Bin width 16 in, bin depth 12 in, bin height 12 in, bin clearance 1 in.");
  await apply();
  await expect.poll(async () => (await draft())?.pieces.length).toBe(25);
  const initial = (await draft())!;
  const shelf = initial.pieces.find(({ designRole }) => designRole === "shelf-2")!;
  await page.getByRole("button", { name: "Show measurements" }).click();
  const measurements = page.getByRole("complementary", { name: "Model measurements" });
  await expect(measurements).toHaveAttribute("data-scope", "overall");
  await expect(measurements).toContainText("Height (Y) · 60 in");
  await expect(measurements).toContainText("Gap between shelves");
  await expect(page.getByTestId("model-dimension-width")).toContainText("48 in");
  await chat.locator(".workshop-chat-targets summary").click();
  await chat.getByRole("button", { name: new RegExp(partLabel(initial, shelf.id)) }).click();
  await expect(measurements).toHaveAttribute("data-scope", "selection");
  await expect(measurements).toContainText("Height (Y) · 0.75 in");
  await expect(measurements).not.toContainText("Height (Y) · 60 in");
  await expect(measurements).not.toContainText("Gap between shelves");
  await send("Can you move this shelf up a little? maybe put it half way between the top and the bottom");
  await expect(chat.getByText(/shelf center is 33 in above the floor/)).toBeVisible();
  await expect(measurements).toContainText("Gap to shelf above · 25.875 in");
  await expect(measurements).toContainText("Gap to shelf below · 25.875 in");
  await page.reload();
  await expect(chat.getByText(/shelf center is 33 in above the floor/)).toBeVisible();
  await expect(page.getByText("Proposal preview", { exact: true })).toBeVisible();
  await expect(measurements).toHaveAttribute("data-scope", "selection");
  await expect(measurements).toContainText("Gap to shelf above · 25.875 in");
  await apply();
  await expect(page.getByText("Proposal preview", { exact: true })).toBeHidden();
  await page.reload();
  await expect(page.getByText("Proposal preview", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Show measurements" })).toHaveAttribute("aria-pressed", "true");
  await expect(measurements).toContainText("Gap to shelf below · 25.875 in");
  await expect.poll(async () => (await draft())?.pieces.find(({ designRole, offcut }) => !offcut && designRole === "shelf-2")?.position[1]).toBe(33);
  const revised = (await draft())!;
  const lower = bounds(revised.pieces.find(({ designRole }) => designRole === "shelf-1")!);
  const upper = bounds(revised.pieces.find(({ designRole }) => designRole === "top")!);
  const middle = bounds(revised.pieces.find(({ designRole }) => designRole === "shelf-2")!);
  expect(middle.min[1] - lower.max[1]).toBe(upper.min[1] - middle.max[1]);
  expect(validate(revised).filter(({ id }) => id === "collision" || id.startsWith("support-bin-shelf-"))).toEqual([]);
  expect(revised.pieces.filter(({ designRole }) => designRole === "leg").map(({ id }) => id))
    .toEqual(initial.pieces.filter(({ designRole }) => designRole === "leg").map(({ id }) => id));
  expect(guideIsCurrent(revised)).toBe(true);
  await expect(measurements).toHaveAttribute("data-scope", "selection");
  await chat.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(measurements).toHaveAttribute("data-scope", "overall");
  await send("Set the shelf width to 50 inches.");
  await apply();
  await expect.poll(async () => (await draft())?.sections.find(({ recipe }) => recipe?.bins)?.recipe?.width).toBe(50);
  await page.reload();
  await expect(measurements).toContainText("Width (X) · 50 in");
  const rebuilt = (await draft())!;
  expect(rebuilt.id).toBe(initial.id);
  expect(rebuilt.pieces.find(({ designRole, offcut }) => !offcut && designRole === "shelf-2")?.position[1]).toBe(33);
  expect(guideIsCurrent(rebuilt)).toBe(true);
});

test("garage shelving carries bin revisions, support, assembly and purchases through the workshop", async ({ page }) => {
  await page.goto("/");
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const dialog = page.getByRole("dialog");
  const send = async (text: string) => {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(text);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  };
  const draft = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).project as Project, CURRENT_DRAFT_KEY);
  const apply = () => chat.getByRole("button", { name: /^(Apply proposal|Apply reviewed changes)$/ }).click();
  const checks = () => inspector.getByRole("button", { name: /^Checks/ }).first().click();

  await send("Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in.");
  await expect(chat.getByText(/What are the bin width/)).toBeVisible();
  await send("Bin width 16 in, bin depth 12 in, bin height 12 in, bin clearance 1 in.");
  await expect(chat.getByText(/41 in × 13 in × 13 in/)).toBeVisible();
  await apply();
  await expect.poll(async () => guideIsCurrent(await draft())).toBe(true);
  const first = await draft();
  expect(first.fastenerPlans).toHaveLength(30);
  expect(bom(first).find(({ id }) => id === "plywood")?.quantity).toBe(1);

  await checks();
  await inspector.getByText(/Edit bin measurements/).click();
  await inspector.getByLabel("Bin height (in)").fill("15");
  await inspector.getByLabel("Bin depth (in)").fill("35");
  await inspector.getByRole("button", { name: "Preview bin changes" }).click();
  await expect(chat.getByText(/41 in × 16 in × 36 in/)).toBeVisible();
  await apply();
  await expect.poll(async () => (await draft()).sections.find(({ recipe }) => recipe?.bins)?.recipe?.depth).toBe(42);
  const revised = await draft();
  expect(revised.pieces.find(({ designRole }) => designRole === "shelf-1")?.size).toEqual([48, 0.75, 36]);
  expect(bom(revised).find(({ id }) => id === "plywood")?.quantity).toBe(3);

  const block = revised.pieces.find(({ designRole }) => designRole === "shelf-bearing-block-1")!;
  await chat.locator(".workshop-chat-targets summary").click();
  await chat.getByRole("button", { name: new RegExp(partLabel(revised, block.id)) }).click();
  await page.getByRole("toolbar", { name: "Selected part tools" }).getByRole("button", { name: "Part details" }).click();
  await inspector.getByRole("button", { name: "Remove", exact: true }).click();
  await checks();
  const unsupported = inspector.getByRole("button", { name: /Shelf support missing/ });
  await expect(unsupported.first()).toBeVisible();
  await expect(inspector.getByText(/Restore contact with both rails/).first()).toBeVisible();
  await unsupported.first().click();
  await expect(inspector.getByRole("heading", { name: /Garage bin shelving · shelf 1/ })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await checks();
  await expect(unsupported).toHaveCount(0);

  await send("Set the shelf width to 50 inches.");
  await apply();
  await expect.poll(async () => (await draft()).sections.find(({ recipe }) => recipe?.bins)?.recipe?.width).toBe(50);
  await checks();
  await expect(inspector.getByText(/planned rail span between blocks is 43 in/).first()).toBeVisible();

  await page.getByRole("button", { name: "Build timeline", exact: true }).click();
  const timeline = page.getByRole("dialog", { name: "Build timeline" });
  const guide = await draft();
  const shelfStep = guide.steps.find(({ title }) => title.includes("Lower shelf 1"))!;
  const railStep = guide.steps.find(({ title }) => title.includes("bearing blocks for level 2"))!;
  expect(guide.steps.indexOf(shelfStep)).toBeLessThan(guide.steps.indexOf(railStep));
  await timeline.getByRole("combobox", { name: "Guide step" }).selectOption(shelfStep.id);
  const deck = guide.pieces.find(({ designRole }) => designRole === "shelf-1")!;
  const label = partLabel(guide, deck.id);
  await timeline.getByRole("button", { name: new RegExp(`Place ${label}`) }).click();
  await expect(timeline.getByRole("img", { name: `3D placement of ${label}` })).toBeVisible();
  await timeline.getByRole("button", { name: "Replay action" }).click();
  await expect(timeline.getByRole("img", { name: `3D placement of ${label}` })).toHaveAttribute("data-placement-progress", "1.000", { timeout: 12000 });
  await timeline.getByRole("button", { name: "Close build timeline" }).click();
  await expect(page.locator(".print-guide")).toContainText("Clear in front", { ignoreCase: true });
  await expect(page.locator(".print-guide")).toContainText("Shelf load needs review");

  await inspector.getByRole("button", { name: "Tools", exact: true }).click();
  const tools = inspector.getByRole("region", { name: "Tools for this build" });
  await expect(tools).toContainText("Needed");
  const operation = tools.locator("details.workshop-tool").filter({ hasText: "Measure and mark dimensions" });
  const operationSummary = operation.locator("summary");
  await expect(operationSummary).toBeVisible();
  await operationSummary.click();
  await operation.getByRole("checkbox", { name: /^I own a tool for/ }).check();
  await expect(operation).toContainText("Owned");

  await page.setViewportSize({ width: 390, height: 844 });
  const showInspector = page.getByRole("button", { name: "Show inspector", exact: true });
  if (await showInspector.isVisible()) await showInspector.click();
  await inspector.getByRole("button", { name: "List", exact: true }).click();
  await inspector.getByRole("button", { name: "Shopping checklist" }).click();
  const homeDepot = dialog.getByRole("list", { name: "Home Depot shopping checklist" });
  const quantityText = () => dialog.getByRole("checkbox").evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).labels?.[0].textContent));
  await expect(homeDepot).toBeVisible();
  const quantities = await quantityText();
  expect(quantities.some((row) => row?.includes("100-screw box"))).toBe(true);
  await homeDepot.getByRole("checkbox").first().check();
  await dialog.getByLabel("Shopping retailer").selectOption("lowes");
  const lowes = dialog.getByRole("list", { name: "Lowe's shopping checklist" });
  await expect(lowes).toBeVisible();
  expect(await quantityText()).toEqual(quantities);
  await expect(lowes.getByRole("link", { name: "Search Lowe's" }).first()).toHaveAttribute("href", /^https:\/\/www\.lowes\.com\//);
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Close dialog" }).click();

  await page.getByRole("button", { name: "Export", exact: true }).click();
  const exportDownload = page.waitForEvent("download");
  await dialog.getByRole("button", { name: /^Editable project/ }).click();
  const exported = await readFile((await (await exportDownload).path())!);
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({ name: "garage-shelving.yardwork.json", mimeType: "application/json", buffer: exported });
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await draft()).retailer).toBe("lowes");
  if (await showInspector.isVisible()) await showInspector.click();
  await inspector.getByRole("button", { name: "Guide", exact: true }).click();
  await inspector.getByRole("button", { name: "Read booklet" }).click();
  const booklet = page.getByRole("dialog", { name: "Build booklet" });
  await expect(booklet).toBeVisible();
  const reopened = await draft();
  const reopenedStep = reopened.steps.find(({ title }) => title.includes("Lower shelf 1"))!;
  await booklet.getByRole("combobox", { name: "Booklet page" }).selectOption(reopenedStep.id);
  await expect(booklet.getByRole("img", { name: `Labeled part positions for this guide step · ${label} ${deck.name}` })).toBeVisible();
  await expect(booklet.getByRole("heading", { name: "Tools for this step" })).toBeVisible();
  expect(await booklet.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await booklet.getByRole("button", { name: "Close booklet" }).click();
  await inspector.getByRole("button", { name: "Tools", exact: true }).click();
  await expect(tools.getByText("Owned", { exact: true })).toBeVisible();
});
