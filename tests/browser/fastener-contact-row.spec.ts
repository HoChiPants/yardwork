import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createBuildStudy } from "../../src/buildFixtures";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { part, type Project } from "../../src/model";
import { partLabel } from "../../src/partLabels";
import { reviewPanelBearing } from "../../src/panelBearing";
import { previewShelfDivider } from "../../src/shelfDivider";
import { saveShelfSagPlan, shelfSagGeometry } from "../../src/shelfSag";
import { sdwsStrengthFixture } from "../fixtures/sdwsStrength";

test("fitted divider joints place screw rows, catch receiver pilot breakout and export the assembly sequence", async ({
  page,
}, info) => {
  const project = createBuildStudy("shelves").project;
  project.name = "Synthetic divider screw rows";
  const [{ piece: shelf }] = reviewPanelBearing(project);
  const [width, thickness, depth] = shelf.size;
  for (const direction of [-1, 1])
    project.pieces.push(
      part(
        "Shelf side cleat",
        "stud",
        [1.5, 1.5, depth],
        [
          shelf.position[0] + direction * (width / 2 - 0.75),
          shelf.position[1] - thickness / 2 - 0.75,
          shelf.position[2],
        ],
        shelf.stepId,
        shelf.assembly,
      ),
    );
  const row = reviewPanelBearing(project).find(
    ({ piece }) => piece.id === shelf.id,
  )!;
  const planned = saveShelfSagPlan(project, shelf.id, {
    ...shelfSagGeometry(row)!.identity,
    weight: 120,
    stiffness: 200000,
    target: 0.125,
    basis: "Synthetic browser QA sheet reference",
  });
  const fit = previewShelfDivider(planned, shelf.id, "plytanium-703", false);
  const { divider, baseId } = fit;
  if (!baseId) throw Error("The divider fixture needs a lower bearing part.");
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Import a plan", exact: true })
    .click();
  await dialog
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "divider-row.yardwork.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(fit.project)),
    });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const openPair = async (headId: string, receiverId: string) => {
    await chat
      .getByRole("textbox", { name: "Message workshop chat" })
      .fill(
        `Review connection between ${partLabel(fit.project, headId)} and ${partLabel(fit.project, receiverId)}`,
      );
    await chat.getByRole("button", { name: "Send workshop message" }).click();
    await chat
      .getByRole("button", { name: "Compare screw entry sides", exact: true })
      .click();
  };
  await openPair(shelf.id, divider.id);
  const panel = page.getByRole("region", {
    name: "Wood fastener plans",
    exact: true,
  });
  const selectProduct = () =>
    panel
      .getByRole("combobox", { name: "New screw product", exact: true })
      .selectOption("grk-cabinet-114069");
  const openRow = async () => {
    await panel
      .getByText("Lay out a row along the joint", { exact: true })
      .click();
    await panel
      .getByRole("spinbutton", { name: "Number of row marks", exact: true })
      .fill("3");
    await panel
      .getByRole("spinbutton", {
        name: "Inset from each contact end",
        exact: true,
      })
      .fill("2");
  };
  const preview = panel.getByRole("button", {
    name: "Preview screw row",
    exact: true,
  });
  const use = panel.getByRole("button", { name: "Use screw row", exact: true });
  await selectProduct();
  await openRow();
  await preview.click();
  const markers = page.getByTestId("fastener-contact-row-marker");
  await expect(markers).toHaveCount(3);
  await expect(
    panel.getByRole("region", { name: "Screw row preview", exact: true }),
  ).toContainText("5.5 in on center");
  await page.screenshot({
    path: info.outputPath("divider-contact-row.png"),
    animations: "disabled",
  });
  await use.click();
  await expect(markers).toHaveCount(0);
  const purchase = panel.locator(
    '[data-fastener-product-id="grk-cabinet-114069"]',
  );
  await expect(purchase).toContainText("3 included screw locations");
  const editor = panel.locator(".fastener-plan-editor");
  const measurements = editor.getByText(
    "User measurements · unknown values stay blank",
    { exact: true },
  );
  await measurements.click();
  const dimension = (name: string) =>
    editor.getByRole("spinbutton", { name, exact: true });
  await dimension("Surface-to-tip depth after seating").fill("1.25");
  await dimension("Deepest pilot drill-tip depth").fill("1");
  await dimension("User pilot diameter").fill("0.75");
  await editor
    .getByRole("textbox", { name: "Fastener measurement basis", exact: true })
    .fill("Synthetic browser QA measurement");
  await editor
    .getByLabel("Fastener measurement date", { exact: true })
    .fill("2026-11-19T10:00");
  const save = editor.getByRole("button", {
    name: "Save fastener plan",
    exact: true,
  });
  await save.click();
  const upperPlan = panel.locator("[data-fastener-plan-id]").first();
  await expect(upperPlan).toContainText(
    "The entered pilot envelope reaches a retained edge",
  );
  await expect(purchase).toContainText("3 locations excluded");
  if (
    !(await measurements.evaluate(
      (node) => (node.parentElement as HTMLDetailsElement).open,
    ))
  )
    await measurements.click();
  await dimension("User pilot diameter").fill("0.125");
  await save.click();
  await expect(purchase).toContainText("3 included screw locations");
  await expect(purchase).toContainText("0 locations excluded");

  await panel
    .getByRole("button", { name: "Back to connections", exact: true })
    .click();
  await openPair(divider.id, baseId);
  await panel
    .getByRole("button", { name: "Swap entry and receiver", exact: true })
    .click();
  await selectProduct();
  await openRow();
  await preview.click();
  await expect(panel.getByRole("alert")).toContainText(
    "The modeled floor blocks access",
  );
  await expect(markers).toHaveCount(0);
  await panel
    .getByRole("combobox", { name: "Entry access", exact: true })
    .selectOption("before");
  await preview.click();
  await expect(markers).toHaveCount(3);
  await use.click();
  await expect(purchase).toContainText("6 included screw locations");
  await purchase.getByRole("button", { name: /^Add missing packs/ }).click();
  await expect(purchase).toContainText("Selected boxes: 1");

  await page.getByRole("button", { name: "Save project", exact: true }).click();
  await expect(
    page.getByText("Saved to library", { exact: true }),
  ).toBeVisible();
  const id = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).project.id as string,
    CURRENT_DRAFT_KEY,
  );
  const response = await page.request.get(`/api/projects/${id}`);
  expect(response.ok()).toBe(true);
  const { project: saved } = await response.json();
  expect(
    saved.fastenerPlans.map(
      ({ locations }: { locations: unknown[] }) => locations.length,
    ),
  ).toEqual([3, 3]);
  expect(saved.fastenerPlans[0].measurements.pilotDiameter).toBe(0.125);
  expect(saved.fastenerPlans[1].notes).toContain("Floor-side access");
  expect(saved.supplies).toHaveLength(1);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: /^Build guide Markdown/ }).click();
  const guide = await readFile((await (await download).path())!, "utf8");
  expect(guide).toContain("Contact row mark 3");
  expect(guide).toContain(
    "Plan these entries before setting the assembly down",
  );
  expect(guide).toContain("6 provisional screws; 100/pack");
  await dialog
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page
    .getByText("Cut lists, pricing and shopping", { exact: true })
    .click();
  await page
    .getByRole("button", { name: "Prepare Home Depot list", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Home Depot paste list" }),
  ).toHaveValue(/1 .*#203556408/);
});

async function openSdwsRowWorkshop(page: Page, request: string, action: string) {
  const { project: fixture, head, receiver, plan } = sdwsStrengthFixture();
  const project = { ...fixture, fastenerPlans: [], fastenerPlanLabels: [] };
  await page.clock.setFixedTime(new Date("2026-11-24T16:00:00Z"));
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Import a plan", exact: true })
    .click();
  await dialog
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "sdws-row.yardwork.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(project)),
    });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat
    .getByRole("textbox", { name: "Message workshop chat" })
    .fill(
      `${request} between ${partLabel(project, head.id)} and ${partLabel(project, receiver.id)}`,
    );
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await chat
    .getByRole("button", { name: action, exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "Wood fastener plans",
    exact: true,
  });
  await panel
    .getByRole("combobox", { name: "New screw product", exact: true })
    .selectOption(plan.productId);
  return panel;
}

test("Workshop fits an SDWS row and checks placement as repeat candidates are selected", async ({ page }) => {
  const panel = await openSdwsRowWorkshop(page, "Lay out a screw row", "Lay out screw row");
  const preview = panel.getByRole("button", {
    name: "Preview screw row",
    exact: true,
  });
  await expect(preview).toBeVisible();
  await panel
    .getByRole("checkbox", { name: "Fit to ER-192 placement limits" })
    .check();
  const count = panel.getByRole("spinbutton", { name: "Number of row marks" });
  await count.fill("10");
  await preview.click();
  await expect(panel.getByRole("alert")).toContainText("fit 9 marks");
  await expect(page.getByTestId("fastener-contact-row-marker")).toHaveCount(0);
  await count.fill("4");
  await preview.click();
  await expect(page.getByTestId("fastener-contact-row-marker")).toHaveCount(4);
  await expect(
    panel.getByRole("region", { name: "Screw row preview" }),
  ).toContainText("4 in start inset · 4 in end inset");
  await expect(
    panel.getByRole("region", { name: "SDWS placement check" }),
  ).toContainText("Meets the selected ER-192 placement limits");
  await panel
    .getByRole("button", { name: "Use screw row", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate((key) => {
        const draft = JSON.parse(localStorage.getItem(key)!) as {
          project: Project;
        };
        const saved = draft.project.fastenerPlans[0];
        if (!saved) return null;
        return {
          ends: [
            saved.locations[0].entranceLocal?.[0],
            saved.locations.at(-1)?.entranceLocal?.[0],
          ],
          depth: saved.measurements.surfaceToTipDepth,
          note: saved.notes,
        };
      }, CURRENT_DRAFT_KEY),
    )
    .toEqual({
      ends: [-8, 8],
      depth: null,
      note: expect.stringContaining("ER-192 fitted placement"),
    });

  await panel
    .getByRole("button", { name: "Repeat from F001", exact: true })
    .click();
  const layout = panel.locator(".fastener-layout-panel");
  await layout
    .getByRole("combobox", { name: "Layout face direction" })
    .selectOption("0");
  await layout
    .getByRole("spinbutton", { name: "Layout row count including seed" })
    .fill("3");
  await layout
    .getByRole("spinbutton", { name: "Layout row spacing" })
    .fill("1.5");
  await layout
    .getByRole("textbox", { name: "Layout basis or note" })
    .fill("Synthetic repeat spacing check");
  await layout
    .getByRole("button", { name: "Preview repeated locations" })
    .click();
  const placement = layout.getByRole("region", {
    name: "SDWS placement check",
  });
  await expect(placement).toContainText(
    "Checking existing and all previewed locations",
  );
  await expect(placement).toContainText("spacing along grain is 1.5 in");
  await layout.getByRole("checkbox", { name: "Select New 2" }).check();
  await expect(placement).toContainText(
    "Checking existing and selected locations",
  );
  await expect(placement).toContainText(
    "Meets the selected ER-192 placement limits",
  );
});

test("Workshop previews two fitted staggered rows in 3D and saves only the selected marks", async ({ page }) => {
  const panel = await openSdwsRowWorkshop(page, "Lay out staggered screw rows", "Lay out staggered rows");
  const pattern = panel.getByRole("combobox", { name: "Screw row pattern" });
  await expect(pattern).toHaveValue("staggered");
  await panel.getByRole("combobox", { name: "SDWS placement case" }).selectOption("parallel");
  await panel.getByRole("spinbutton", { name: "Total marks in both rows" }).fill("12");
  await panel.getByRole("button", { name: "Preview staggered rows" }).click();
  const preview = panel.getByRole("region", { name: "Screw row preview" });
  await expect(preview).toContainText("3.5 in between rows");
  await expect(preview).toContainText("19 marks fit this placement case");
  await expect(preview).toContainText("Meets the selected ER-192 placement limits");
  await expect(page.getByTestId("fastener-contact-row-marker")).toHaveCount(12);
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).project.fastenerPlans.length, CURRENT_DRAFT_KEY)).toBe(0);
  await panel.getByRole("button", { name: "Use staggered rows" }).click();
  await expect(panel.getByRole("status")).toContainText("Added the staggered rows");
  await expect.poll(() => page.evaluate((key) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    const saved = project.fastenerPlans[0];
    return saved && { count: saved.locations.length, depth: saved.measurements.surfaceToTipDepth,
      rows: [...new Set(saved.locations.map(({ entranceLocal }) => entranceLocal?.[1]))].sort() };
  }, CURRENT_DRAFT_KEY)).toEqual({ count: 12, depth: null, rows: [-1.75, 1.75] });
});

test("Workshop compares three SDWS layouts at the same count and opens the chosen aligned preview", async ({ page }) => {
  const panel = await openSdwsRowWorkshop(page, "Compare screw layouts", "Compare screw layouts");
  await panel.getByRole("combobox", { name: "SDWS placement case" }).selectOption("parallel");
  const compare = panel.getByRole("button", { name: "Compare fitted screw layouts" });
  await panel.getByRole("spinbutton", { name: "Number of row marks" }).fill("12");
  await compare.click();
  const results = panel.getByRole("region", { name: "Fitted screw layout comparison" });
  await expect(results.getByRole("listitem").filter({ hasText: "Single row" })).toContainText("fit 10 marks");
  await expect(results.getByRole("listitem").filter({ hasText: "Two aligned rows" })).toContainText("20 maximum by spacing");
  await expect(results.getByRole("listitem").filter({ hasText: "Two staggered rows" })).toContainText("19 maximum by spacing");
  await expect(page.getByTestId("fastener-contact-row-marker")).toHaveCount(0);
  await results.getByRole("button", { name: "Preview two aligned rows" }).click();
  await expect(page.getByTestId("fastener-contact-row-marker")).toHaveCount(12);
  await panel.getByRole("button", { name: "Use aligned rows" }).click();
  await expect(panel.getByRole("status")).toContainText("Added the aligned rows");
});
