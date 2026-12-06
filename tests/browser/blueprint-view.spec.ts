import { expect, test, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { blank, part, projectSchema } from "../../src/model";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";

function drawingPoint(drawing: Locator, x: number, y: number) {
  return drawing.evaluate((svg: SVGSVGElement, [x, y]) => {
    const point = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!);
    return { x: point.x, y: point.y };
  }, [x, y]);
}

test("Blueprint opens dimensioned elevations and a plan for proposals and saved builds", async ({ page }, testInfo) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const blueprint = page.getByRole("button", { name: "Blueprint", exact: true });
  const sheet = page.getByRole("region", { name: "Blueprint drawings" });
  const canvas = page.locator(".canvas-wrap canvas");

  await blueprint.click();
  await expect(sheet).toContainText("Add parts to see their drawings.");
  await expect(canvas).toBeHidden();

  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(
    "Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in. Bin width 16 in, bin depth 12 in, bin height 12 in, bin clearance 1 in.",
  );
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(sheet.getByRole("status")).toHaveText("Proposal preview");
  const front = sheet.getByRole("img", { name: "Front elevation" });
  const top = sheet.getByRole("img", { name: "Top plan" });
  await expect(front).toHaveAccessibleDescription("Width 48 in, Height 60 in");
  await expect(top).toHaveAccessibleDescription("Width 48 in, Depth 19 in");
  const left = sheet.getByRole("img", { name: "Left elevation" });
  const right = sheet.getByRole("img", { name: "Right elevation" });
  await expect(left).toHaveAccessibleDescription("Depth 19 in, Height 60 in");
  await expect(right).toHaveAccessibleDescription("Depth 19 in, Height 60 in");
  await expect(front.locator(".blueprint-object-lines").first()).toBeVisible();

  await sheet.getByRole("checkbox", { name: "Hidden edges" }).check();
  await expect(front.locator(".blueprint-hidden-lines").first()).toBeAttached();
  await sheet.getByRole("button", { name: "Back", exact: true }).click();
  await expect(sheet.getByRole("img")).toHaveCount(1);
  await expect(sheet.getByRole("img", { name: "Back elevation" })).toBeVisible();

  await sheet.getByRole("button", { name: "Top", exact: true }).click();
  const ruler = sheet.getByRole("button", { name: "Draw dimension" });
  await ruler.click();
  await sheet.getByLabel("Direction", { exact: true }).selectOption("horizontal");
  const first = await drawingPoint(top, 37, 65);
  await page.mouse.click(first.x, first.y);
  const second = await drawingPoint(top, 275, 138);
  await page.mouse.click(second.x, second.y);
  await expect(sheet.getByRole("status", { name: "Measured distance" })).toHaveText("48 in");
  await sheet.getByRole("textbox", { name: "Label", exact: true }).fill("Top panel width");
  await sheet.getByRole("button", { name: "Save dimension", exact: true }).click();
  await expect(top.locator(".blueprint-measurement text")).toHaveText("Top panel width · 48 in");
  await ruler.click();
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").proposal?.value.project.blueprintDimensions?.[0]?.name, CURRENT_DRAFT_KEY)).toBe("Top panel width");
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await expect(sheet.getByRole("status")).toHaveCount(0);
  await expect(blueprint).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(front).toHaveAccessibleDescription("Width 48 in, Height 60 in");
  await expect(top.locator(".blueprint-measurement text")).toHaveText("Top panel width · 48 in");
  await sheet.getByRole("checkbox", { name: "Hidden edges" }).uncheck();
  await expect.poll(() => sheet.locator(".blueprint-sheet-scroll").evaluate((node) =>
    node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
  await sheet.screenshot({ path: testInfo.outputPath("blueprint.png") });

  await blueprint.click();
  await expect(sheet).toHaveCount(0);
  await expect(canvas).toBeVisible();
  await page.getByRole("button", { name: "Front", exact: true }).click();
  const readCamera = async () => JSON.parse(await canvas.getAttribute("data-workshop-camera") ?? "{}");
  await expect.poll(async () => {
    const camera = await readCamera();
    return camera.settled && Math.abs(camera.position[0]) < 0.0001;
  }).toBe(true);
  await page.mouse.move(0, 0);
  const frontCamera = await readCamera();
  await blueprint.click();
  await expect(sheet).toBeVisible();
  await blueprint.click();
  await expect.poll(readCamera).toMatchObject({ position: frontCamera.position, settled: true });
});

test("a snapped shelf gap is saved on its view, exported, restored, and removable", async ({ page }, testInfo) => {
  const project = blank("Blueprint shelf gap");
  project.pieces = [
    part("Lower shelf", "plywood", [24, 1, 16], [0, 0.5, 0], project.steps[0].id, "Shelves"),
    part("Upper shelf", "plywood", [24, 1, 16], [0, 10.5, 0], project.steps[0].id, "Shelves"),
  ];
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Import a plan", exact: true }).click();
  await page.getByRole("dialog").locator('input[type="file"][accept=".json,.zip"]').setInputFiles({
    name: "gap.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.getByRole("heading", { name: "Blueprint shelf gap · imported", exact: true })).toBeVisible();
  const blueprint = page.getByRole("button", { name: "Blueprint", exact: true });
  const sheet = page.getByRole("region", { name: "Blueprint drawings" });
  const drawing = sheet.getByRole("img", { name: "Front elevation" });
  await blueprint.click();
  await sheet.getByRole("button", { name: "Front", exact: true }).click();
  await sheet.getByRole("button", { name: "Draw dimension", exact: true }).click();
  await sheet.getByLabel("Direction", { exact: true }).selectOption("vertical");
  const start = await drawingPoint(drawing, 36, 139);
  await page.mouse.click(start.x, start.y);
  await expect(sheet.getByText("Pick the end point in Front.")).toBeVisible();
  const finish = await drawingPoint(drawing, 276, 47);
  await page.mouse.move(finish.x, finish.y);
  await expect(drawing.locator(".blueprint-measurement[data-preview] text")).toHaveText("9 in");
  await page.mouse.click(finish.x, finish.y);
  await expect(sheet.getByRole("status", { name: "Measured distance" })).toHaveText("9 in");
  await sheet.getByRole("textbox", { name: "Label", exact: true }).fill("Clear shelf gap");
  await sheet.getByRole("button", { name: "Save dimension", exact: true }).click();
  await expect(drawing.locator(".blueprint-measurement text")).toHaveText("Clear shelf gap · 9 in");
  await sheet.screenshot({ path: testInfo.outputPath("saved-shelf-gap.png") });

  await sheet.getByText("Export drawing", { exact: true }).click();
  const sheetDownload = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Download SVG" }).click();
  const vector = await sheetDownload;
  expect(vector.suggestedFilename()).toMatch(/-blueprint\.svg$/);
  const svg = await readFile((await vector.path())!, "utf8");
  expect(svg).toContain('width="11in" height="8.5in"');
  expect(svg).toContain("Front elevation");
  expect(svg).toContain("Clear shelf gap · 9 in");
  expect(svg).toContain("Print scale at 100%");
  expect(svg).not.toContain('class="blueprint-part-hit"');

  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Editable project/ }).click();
  const stream = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const exported = projectSchema.parse(JSON.parse(Buffer.concat(chunks).toString()));
  expect(exported.blueprintDimensions).toEqual([{
    id: expect.any(String), name: "Clear shelf gap", view: "front", direction: "vertical", a: [-12, -1], b: [12, -10],
  }]);

  await page.reload({ waitUntil: "domcontentloaded" });
  await blueprint.click();
  await expect(drawing.locator(".blueprint-measurement text")).toHaveText("Clear shelf gap · 9 in");
  await expect(sheet.getByRole("img", { name: "Top plan" }).locator(".blueprint-measurement")).toHaveCount(0);
  await sheet.getByText("Saved dimensions (1)", { exact: true }).click();
  await sheet.getByRole("button", { name: "Edit Clear shelf gap", exact: true }).click();
  await sheet.getByRole("textbox", { name: "Label", exact: true }).fill("Bin clearance");
  await sheet.getByRole("button", { name: "Update dimension", exact: true }).click();
  await expect(drawing.locator(".blueprint-measurement text")).toHaveText("Bin clearance · 9 in");
  await sheet.getByText("Saved dimensions (1)", { exact: true }).click();
  await sheet.getByRole("button", { name: "Remove Bin clearance from Front", exact: true }).click();
  await expect(drawing.locator(".blueprint-measurement")).toHaveCount(0);
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").project?.blueprintDimensions, CURRENT_DRAFT_KEY)).toEqual([]);
});

test("Blueprint can isolate a labeled part, inspect its underside, and print the drawing", async ({ page }, testInfo) => {
  const project = blank("Workshop cabinet");
  const bottom = part("Bottom panel", "plywood", [23, 0.75, 17], [0, 1, 0], project.steps[0].id, "Cabinet");
  const right = part("Right side", "plywood", [0.75, 30, 17], [11.875, 16, 0], project.steps[0].id, "Cabinet");
  project.pieces = [bottom, right];
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Import a plan", exact: true }).click();
  await page.getByRole("dialog").locator('input[type="file"][accept=".json,.zip"]').setInputFiles({
    name: "cabinet.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.getByRole("heading", { name: "Workshop cabinet · imported", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Blueprint", exact: true }).click();
  const sheet = page.getByRole("region", { name: "Blueprint drawings" });
  await sheet.getByRole("combobox", { name: "Locate part" }).selectOption({ label: "P001 · Bottom panel" });
  await sheet.getByRole("button", { name: "Isolate selection" }).click();
  await sheet.getByRole("checkbox", { name: "Part labels" }).check();
  await sheet.getByRole("button", { name: "Bottom", exact: true }).click();
  const underside = sheet.getByRole("img", { name: "Bottom plan" });
  await expect(underside).toHaveAccessibleDescription("Width 23 in, Depth 17 in");
  await expect(underside.locator(".blueprint-part-tag text")).toHaveText("P001");
  await sheet.getByRole("button", { name: "Zoom in" }).click();
  await sheet.getByRole("button", { name: "Zoom in" }).click();
  await expect(sheet.getByRole("button", { name: "Fit drawing" })).toHaveText("150%");
  const scroll = sheet.locator(".blueprint-sheet-scroll");
  await expect.poll(() => scroll.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
  await sheet.getByRole("button", { name: "Fit drawing" }).click();

  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow")!;
    Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
      ...descriptor,
      get(this: HTMLIFrameElement) {
        const target = descriptor.get!.call(this) as Window | null;
        if (target && this.id === "yardwork-blueprint-print") target.print = () => this.dataset.printRequested = "true";
        return target;
      },
    });
  });
  await sheet.getByText("Export drawing", { exact: true }).click();
  await sheet.getByRole("button", { name: "Print / Save PDF" }).click();
  await expect(page.locator("#yardwork-blueprint-print")).toHaveAttribute("data-print-requested", "true");
  const paper = page.frameLocator("#yardwork-blueprint-print");
  await expect(paper.locator("svg").first()).toContainText("Bottom plan");
  await expect(paper.locator("svg").first()).toContainText("Selected parts · 1");
  const printDocument = await page.locator("#yardwork-blueprint-print").evaluate((frame: HTMLIFrameElement) =>
    frame.contentDocument!.documentElement.outerHTML);
  const printable = await page.context().newPage();
  await printable.setContent(printDocument);
  await printable.pdf({ path: testInfo.outputPath("underside-blueprint.pdf"), preferCSSPageSize: true });
  await printable.close();
  await page.locator("#yardwork-blueprint-print").evaluate((frame: HTMLIFrameElement) =>
    frame.contentWindow!.dispatchEvent(new Event("afterprint")));
  await expect(page.locator("#yardwork-blueprint-print")).toHaveCount(0);

  await sheet.getByRole("button", { name: "Isolate selection" }).click();
  const otherEdge = underside.locator(`.blueprint-part-hit`).last();
  await otherEdge.evaluate((node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await expect(sheet.getByRole("combobox", { name: "Locate part" })).toHaveValue(right.id);
});

test.describe("touch viewport", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("Blueprint can scroll and focus a view", async ({ page }) => {
    await page.goto("/");
    const chat = page.getByRole("complementary", { name: "Workshop chat" });
    await page.getByRole("button", { name: "Design in chat", exact: true }).click();
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(
      "Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in. Bin width 16 in, bin depth 12 in, bin height 12 in, bin clearance 1 in.",
    );
    await chat.getByRole("button", { name: "Send workshop message" }).click();
    await expect(page.getByText("Proposal preview", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Hide chat" }).click();
    const blueprint = page.getByRole("button", { name: "Blueprint", exact: true });
    await blueprint.tap();

    const sheet = page.getByRole("region", { name: "Blueprint drawings" });
    const scroll = sheet.locator(".blueprint-sheet-scroll");
    await expect.poll(() => scroll.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
    await sheet.getByRole("img", { name: "Right elevation" }).scrollIntoViewIfNeeded();
    await expect.poll(() => scroll.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
    await sheet.getByRole("button", { name: "Right", exact: true }).tap();
    await expect(sheet.getByRole("img")).toHaveCount(1);
    await expect(sheet.getByRole("img", { name: "Right elevation" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
