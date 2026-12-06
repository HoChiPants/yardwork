import { expect, test } from "@playwright/test";
import { generateBuildGuide } from "../../src/guide";
import { addFastenerLocation, makeFastenerPlan, saveFastenerPlan } from "../../src/fastenings";
import { blank, part } from "../../src/model";

test("build playback shows the stock cut and animates the same part into its saved position", async ({ page }) => {
  const draft = blank("Playback rail");
  const rail = part("Wall rail", "stud", [1.5, 3.5, 48], [1, 20, 0], draft.steps[0].id, "Rails");
  const project = generateBuildGuide({ ...draft, pieces: [rail] });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const library = page.getByRole("dialog");
  await library.getByRole("button", { name: "Import a plan", exact: true }).click();
  await library.locator("input[type=file]").first().setInputFiles({
    name: "timeline-rail.yardwork.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await page.getByRole("button", { name: "Build timeline", exact: true }).click();
  const timeline = page.getByRole("dialog", { name: "Build timeline" });
  await expect(timeline).toBeVisible();
  const actions = timeline.getByRole("list", { name: "Actions in this guide step" });
  const firstUse = project.pieces.find(({ id }) => id === rail.id)!.stepId;
  await timeline.getByRole("combobox", { name: "Guide step" }).selectOption(firstUse);
  await expect(timeline.getByRole("heading", { name: /Crosscut 4 ft.*Wall rail/ })).toBeVisible();
  await expect(timeline.getByRole("img", { name: "Stock layout with the current cut line marked" })).toBeVisible();
  await timeline.getByRole("button", { name: "Replay action" }).click();
  await expect(timeline.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await actions.getByRole("button", { name: /Place P001.*Wall rail/ }).click();

  const placement = timeline.getByRole("img", { name: "3D placement of P001" });
  await expect(placement.locator("canvas")).toBeVisible();
  await expect(placement).toHaveAttribute("data-placement-part", rail.id);
  await expect(placement).toHaveAttribute("data-placement-target", JSON.stringify(rail.position));
  await expect(timeline.getByText("1 in, 20 in, 0 in", { exact: true })).toBeVisible();
  await placement.evaluate((element) => {
    const observer = new MutationObserver(() => {
      const progress = Number(element.getAttribute("data-placement-progress"));
      if (progress > 0 && progress < 1) {
        element.setAttribute("data-animated-placement", "true");
        observer.disconnect();
      }
    });
    observer.observe(element, { attributes: true, attributeFilter: ["data-placement-progress"] });
  });
  await timeline.getByRole("button", { name: "Replay action" }).click();
  await expect(placement).toHaveAttribute("data-animated-placement", "true", { timeout: 10000 });
  await expect(placement).toHaveAttribute("data-placement-progress", "1.000", { timeout: 12000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(timeline.getByRole("button", { name: "Close build timeline" })).toBeVisible();
  expect(await timeline.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await timeline.getByRole("button", { name: "Close build timeline" }).click();
  await expect(timeline).toHaveCount(0);
});

test("the booklet shows the step picture and replays boards and a saved screw path within the step", async ({ page }) => {
  const playbackErrors: string[] = [];
  page.on("pageerror", (error) => playbackErrors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const draft = blank("Screw playback");
  const rear = part("Back", "plywood", [10, 10, 0.75], [0, 5, 0], draft.steps[0].id, "Test box");
  const front = part("Front", "plywood", [10, 10, 0.75], [0, 5, 0.75], draft.steps[0].id, "Test box");
  const box = { ...draft, pieces: [rear, front] };
  const plan = addFastenerLocation(makeFastenerPlan(box, front.id, rear.id));
  plan.locations[0].entranceLocal = [0, 0, 0.375];
  plan.locations[0].driveLocal = [0, 0, -1];
  plan.measurements = { ...plan.measurements, surfaceToTipDepth: 1, pilotDiameter: 0.125, pilotDepth: 0.94,
    basis: "Synthetic test measurement", measuredAt: "2026-11-17T09:00:00Z" };
  const project = generateBuildGuide(saveFastenerPlan(box, plan));
  const boxStep = project.pieces.find(({ id }) => id === front.id)!.stepId;
  await page.goto("/");
  await page.getByRole("button", { name: "Import a plan", exact: true }).click();
  await page.getByRole("dialog", { name: "Import a plan" }).locator("input[type=file]").first().setInputFiles({
    name: "screw-playback.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await page.getByRole("button", { name: "Open booklet", exact: true }).click();
  const booklet = page.getByRole("dialog", { name: "Build booklet" });
  await booklet.getByRole("combobox", { name: "Booklet page" }).selectOption(boxStep);
  const illustrations = booklet.getByRole("list", { name: "Illustrated assembly actions" });
  await expect(illustrations.getByRole("img", { name: "Labeled part positions for this guide step" }).first()).toBeInViewport();
  await expect(illustrations.getByRole("img", { name: "1 pilot mark on the +Z face" })).toBeVisible();
  await illustrations.getByText("Pilot dimensions and setup", { exact: true }).click();
  await expect(illustrations.getByRole("table", { name: "Pilot hole locations" })).toContainText("5 in");
  await booklet.getByRole("button", { name: "Play this step" }).click();
  const timeline = page.getByRole("dialog", { name: "Build timeline" });
  await expect(timeline.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  const actions = timeline.getByRole("list", { name: "Actions in this guide step" });
  await actions.getByRole("button", { name: /Place .*Front/ }).click();
  await expect(timeline.getByRole("img", { name: /3D placement of P/ })).toBeVisible();
  await actions.getByRole("button", { name: /Drill pilot holes/ }).click();
  await expect(timeline.getByRole("table", { name: "Pilot hole locations" })).toBeVisible();
  await expect(timeline.getByRole("img", { name: "3D pilot drilling" }).locator("canvas")).toBeVisible();
  await actions.getByRole("button", { name: /Drive screw/ }).click();
  const picture = timeline.locator("[data-screw-progress]");
  await expect(picture.getByRole("img", { name: "3D screw drive" }).locator("canvas")).toBeVisible();
  await expect(picture.getByRole("img", { name: "Saved screw path through the two labeled parts" })).toBeVisible();
  await expect(timeline.getByRole("button", { name: "Next build action" })).toBeDisabled();
  await timeline.getByRole("combobox", { name: "Speed" }).selectOption("2");
  await timeline.getByRole("button", { name: "Play step", exact: true }).click();
  await expect(timeline.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(timeline.getByRole("button", { name: "Play step", exact: true })).toBeVisible({ timeout: 60000 });
  await expect(picture).toHaveAttribute("data-screw-progress", "1.000");
  await expect(timeline.getByRole("combobox", { name: "Guide step" })).toHaveValue(boxStep);
  await timeline.getByRole("button", { name: "Close build timeline" }).click();
  await expect(booklet.getByRole("combobox", { name: "Booklet page" })).toHaveValue(boxStep);
  expect(playbackErrors).toEqual([]);
});
