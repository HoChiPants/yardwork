import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { generateBuildGuide } from "../../src/guide";
import { saveMotionPlan } from "../../src/mechanismMotion";
import { blank, part } from "../../src/model";
import { savePaintPlan } from "../../src/painting";

test("use the same editable outdoor model for weather, airflow, heat, water, paint, and Easter eggs", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  const draft = blank("Outdoor roof test");
  const roof = part("Roof panel", "plywood", [48, 0.75, 36], [0, 36, 0], draft.steps[0].id, "Roof");
  const { project: hinged, plan } = saveMotionPlan({ ...draft, pieces: [roof] }, {
    label: "Roof vent", memberIds: [roof.id], mechanism: { kind: "hinge", axis: [0, 0, 1], pivot: [-24, 36, 0], travel: 78 },
  });
  const project = generateBuildGuide(savePaintPlan(hinged, {
    name: "Roof finish", surface: { kind: "modeled", partIds: [roof.id], faces: ["+Y"] },
    excluded: 0, allowance: 0, notes: "", topcoat: { product: "Test exterior paint", coats: 2, coverage: 300, canGallons: 1 },
  }));
  await page.goto("/");
  await page.getByRole("button", { name: "Import a plan", exact: true }).click();
  await page.getByRole("dialog", { name: "Import a plan" }).locator("input[type=file]").first().setInputFiles({
    name: "outdoor-roof.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await page.getByRole("button", { name: "Design Tests", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Design Tests" });
  const canvas = dialog.locator("canvas");
  await expect(canvas).toBeVisible();
  await expect(dialog.locator("[data-scenario]")).toHaveAttribute("data-scenario", "rain");
  const reading = dialog.locator(".design-tests-reading");
  const closed = await reading.textContent();
  await dialog.getByRole("combobox", { name: "Test an opening" }).selectOption(plan.id);
  await expect(dialog.getByText("78° open · 78° saved travel")).toBeVisible();
  await expect(reading).not.toHaveText(closed!);
  await expect(dialog.getByText(/^Saved position · \d+ of 144 paths hit/)).toBeVisible();
  await dialog.getByRole("slider", { name: /Opening travel/ }).press("Home");
  await expect(reading).toHaveText(closed!);
  await dialog.screenshot({ path: test.info().outputPath("rain.png") });

  await dialog.getByRole("button", { name: "Airflow", exact: true }).click();
  await expect(dialog.getByRole("combobox", { name: "Air from" })).toBeVisible();
  await dialog.getByRole("combobox", { name: "Air from" }).selectOption("90");
  await expect(reading).toContainText("sampled paths");
  await dialog.getByRole("button", { name: "Heat exchange", exact: true }).click();
  await expect(dialog.getByText("140 BTU/hr", { exact: true })).toBeVisible();
  await expect(dialog.getByText("32.3 BTU/hr", { exact: true })).toBeVisible();
  await dialog.getByRole("combobox", { name: "Heat transfer", exact: true }).selectOption("air");
  await expect(dialog.getByText("2,835 BTU/hr", { exact: true })).toBeVisible();
  await dialog.getByRole("combobox", { name: "Heat transfer", exact: true }).selectOption("face");
  await dialog.getByRole("slider", { name: /Outside temperature/ }).press("End");
  await expect(dialog.getByText("Heat gain · R-3", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Water splash", exact: true }).click();
  await expect(dialog.getByText(/Center of pour hits .*Roof panel/)).toBeVisible();
  await dialog.getByRole("slider", { name: /Aim left/ }).press("End");
  await expect(dialog.getByText(/Center of pour hits .*Roof panel/)).toBeVisible();
  await dialog.getByRole("button", { name: "Play preview" }).click();
  await expect.poll(() => dialog.getByRole("slider", { name: "Preview time" }).inputValue()).not.toBe("0");
  await dialog.getByRole("button", { name: "Pause preview" }).click();
  const paused = await dialog.getByRole("slider", { name: "Preview time" }).inputValue();
  await expect(dialog.getByRole("slider", { name: "Preview time" })).toHaveValue(paused);

  await dialog.getByRole("button", { name: "Painting", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Paint coverage" }).selectOption({ label: "Roof finish" });
  await expect(dialog.getByText("Test exterior paint · 2 topcoat passes.")).toBeVisible();
  await dialog.getByRole("button", { name: "Top", exact: true }).click();
  const paintedPixels = () => canvas.evaluate((element: HTMLCanvasElement) => {
    const sample = document.createElement("canvas");
    sample.width = 96;
    sample.height = 64;
    const context = sample.getContext("2d")!;
    context.drawImage(element, 0, 0, sample.width, sample.height);
    const { data } = context.getImageData(0, 0, sample.width, sample.height);
    let colored = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 1] > data[i] + 20 && data[i + 2] > data[i] + 20) colored++;
    }
    return colored;
  });
  const beforePaint = await paintedPixels();
  await dialog.getByRole("slider", { name: "Preview time" }).press("End");
  await expect.poll(paintedPixels).toBeGreaterThan(beforePaint + 100);
  await dialog.screenshot({ path: test.info().outputPath("paint.png") });

  await dialog.getByText("Surprise me", { exact: true }).click();
  for (const name of ["Tornado", "Hurricane", "Earthquake"]) {
    await dialog.getByRole("button", { name, exact: true }).click();
    await expect(dialog.locator("[data-scenario]")).toHaveAttribute("data-scenario", name.toLowerCase());
    await expect(canvas).toBeVisible();
  }
  await dialog.getByRole("button", { name: "Build timeline", exact: true }).click();
  const timeline = page.getByRole("dialog", { name: "Build timeline" });
  await expect(timeline).toBeVisible();
  const paintStep = await timeline.getByRole("option", { name: /Paint the planned surfaces/ }).getAttribute("value");
  await timeline.getByRole("combobox", { name: "Guide step" }).selectOption(paintStep!);
  await timeline.getByRole("button", { name: /Paint · Roof finish/ }).click();
  await expect(timeline.getByRole("img", { name: "Paint pass across saved faces" }).locator("canvas")).toBeVisible();
  await timeline.getByRole("button", { name: "Close build timeline" }).click();

  await page.getByRole("button", { name: "Export", exact: true }).click();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("dialog", { name: "Export project" }).getByRole("button", { name: /^Editable project/ }).click();
  const download = await downloadEvent;
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported.pieces).toEqual(project.pieces);
  expect(exported.motionPlans).toEqual(project.motionPlans);
  expect(exported.paintPlans).toEqual(project.paintPlans);
  expect(errors).toEqual([]);
});
