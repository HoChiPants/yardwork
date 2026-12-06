import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { applyHvacLayout } from "../../src/hvacLayout";
import { partLabel } from "../../src/partLabels";
import type { Project } from "../../src/model";
import { hvacWorkshop } from "../helpers/hvacWorkshop";
import { shedWithDripTray, shedWithWindowDrainage, shelfWithSetupRail } from "../helpers/scenarioMilestone";

test.use({ actionTimeout: 30_000, video: process.env.YARDWORK_SCENARIO_CAPTURE ? "on" : "off" });

async function importProject(page: Page, project: Project) {
  await page.goto("/", { waitUntil: "commit" });
  const importPlan = page.getByRole("button", { name: "Import a plan", exact: true });
  await expect(importPlan).toBeVisible({ timeout: 90_000 });
  await importPlan.click();
  await page.getByRole("dialog", { name: "Import a plan" }).locator('input[type="file"][accept=".json,.zip"]').setInputFiles({
    name: "scenario.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator(".breadcrumb")).toContainText(project.name);
}

async function exportEditableProject(page: Page) {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Export project" });
  const downloading = page.waitForEvent("download");
  await menu.getByRole("button", { name: /^Editable project/ }).click();
  const contents = await readFile((await (await downloading).path())!, "utf8");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  return { contents, project: JSON.parse(contents) as Project };
}

async function saveAndReopenProject(page: Page, name: string) {
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  await expect(page.getByText("Saved to library", { exact: true })).toHaveCount(1);
  const open = page.getByRole("button", { name: "Open project", exact: true });
  const library = page.getByRole("dialog", { name: "Projects" });
  await open.click();
  await library.getByRole("button", { name: "New project", exact: true }).click();
  await open.click();
  await library.locator(".project-list").getByRole("button").filter({ hasText: name }).click();
  await expect(library).toHaveCount(0);
  await expect(page.getByText("Saved to library", { exact: true })).toHaveCount(1);
}

test("a staged garage shelf stops on its setup rail and clears after a measured model edit", async ({ page }, info) => {
  const { project, shelf, setupRail } = shelfWithSetupRail();
  project.name = `Garage bin shelving ${project.id.slice(0, 8)}`;
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await importProject(page, project);

  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const checks = inspector.getByRole("button", { name: /^Checks/ }).first();
  await checks.click();
  const issue = inspector.getByRole("button", { name: /Blocked placement.*shelf 1/ });
  await issue.click();

  const timeline = page.getByRole("dialog", { name: "Build timeline" });
  const step = timeline.getByRole("combobox", { name: "Guide step" });
  const shelfLabel = partLabel(project, shelf.id);
  const placement = timeline.getByRole("img", { name: `3D placement of ${shelfLabel}` });
  const status = timeline.getByRole("status");
  const play = timeline.getByRole("button", { name: "Play timeline", exact: true });
  const slider = timeline.getByRole("slider", { name: "Timeline position" });
  const closeTimeline = timeline.getByRole("button", { name: "Close build timeline" });

  await expect(step).toHaveValue(shelf.stepId);
  await expect(placement).toHaveAttribute("data-placement-blocker", setupRail.id);
  await expect(placement.locator("canvas")).toBeVisible();
  await expect(status).toContainText(/Placement stopped.*Temporary setup rail/);
  const blockedProgress = await placement.getAttribute("data-placement-progress");
  expect(Number(blockedProgress)).toBeGreaterThan(0);
  expect(Number(blockedProgress)).toBeLessThan(1);
  const blockedAction = await slider.inputValue();
  const clockStart = Date.now();
  await page.clock.install({ time: clockStart });
  await page.clock.pauseAt(clockStart + 30_000);
  await play.press("Space");
  const pause = timeline.getByRole("button", { name: "Pause", exact: true });
  await expect(pause).toBeVisible();
  await page.clock.fastForward(3000);
  await expect(pause).toBeVisible();
  expect(Number(await placement.getAttribute("data-placement-progress"))).toBeLessThan(Number(blockedProgress));
  await pause.press("Space");
  await expect(play).toBeVisible();
  await play.press("Space");
  for (let frame = 0; frame < 10; frame++) await page.clock.fastForward(250);
  await expect(play).toBeVisible();
  await page.clock.resume();
  await expect(status).toContainText("Placement stopped.");
  await expect(slider).toHaveValue(blockedAction);
  await expect(placement).toHaveAttribute("data-placement-progress", blockedProgress!);
  await timeline.screenshot({ path: info.outputPath("shelf-blocked.png") });

  await timeline.getByRole("button", { name: "Next build action" }).click();
  await expect(slider).toHaveValue(String(Number(blockedAction) + 1));
  await slider.press("ArrowLeft");
  await expect(placement).toHaveAttribute("data-placement-blocker", setupRail.id);
  await timeline.getByRole("button", { name: "Reset timeline" }).click();
  await expect(slider).toHaveValue("1");
  await timeline.getByRole("button", { name: "First blocked placement" }).click();
  await expect(slider).toHaveValue(blockedAction);
  await closeTimeline.click();

  await page.getByRole("button", { name: "Open booklet", exact: true }).click();
  const booklet = page.getByRole("dialog", { name: "Build booklet" });
  await booklet.getByRole("navigation", { name: "Booklet contents" })
    .getByRole("button", { name: /Lower shelf 1 onto its rails/ }).click();
  await expect(booklet.getByText(/The shown approach crosses .*Temporary setup rail/)).toBeVisible();
  await booklet.getByRole("button", { name: "Inspect blocked placement" }).click();
  await expect(placement).toHaveAttribute("data-placement-blocker", setupRail.id);
  await closeTimeline.click();
  await booklet.getByRole("button", { name: "Close booklet" }).click();

  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.locator(".workshop-chat-targets summary").click();
  await chat.getByRole("button", { name: /Temporary setup rail/ }).click();
  await page.getByRole("toolbar", { name: "Selected part tools" }).getByRole("button", { name: "Part details" }).click();
  const railX = inspector.getByRole("spinbutton", { name: "X", exact: true });
  await railX.fill("48");
  await railX.press("Enter");
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const saved = JSON.parse(localStorage.getItem(key)!).project as Project;
    return saved.pieces.find((piece) => piece.id === id)?.position[0];
  }, { key: CURRENT_DRAFT_KEY, id: setupRail.id })).toBe(48);

  await checks.click();
  await expect(issue).toHaveCount(0);
  const generate = page.getByRole("button", { name: "Generate build guide", exact: true });
  if (await generate.isVisible()) await generate.click();
  await saveAndReopenProject(page, project.name);
  await checks.click();
  await expect(issue).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  const hideChat = page.getByRole("button", { name: "Hide chat", exact: true });
  if (await hideChat.isVisible()) await hideChat.click();
  await page.getByRole("button", { name: "Open booklet", exact: true }).click();
  await booklet.getByRole("combobox", { name: "Booklet page" }).selectOption(shelf.stepId);
  await expect(booklet.getByRole("button", { name: "Inspect blocked placement" })).toHaveCount(0);
  await booklet.getByRole("button", { name: "Play this step" }).click();
  await timeline.getByRole("button", { name: new RegExp(`Place ${shelfLabel}`) }).click();
  await expect(placement).toHaveAttribute("data-placement-progress", "1.000");
  await expect(placement).not.toHaveAttribute("data-placement-blocker", /.+/);
  await timeline.getByRole("button", { name: "Replay action" }).click();
  await expect(placement).toHaveAttribute("data-placement-progress", "1.000");
  expect(await timeline.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await timeline.screenshot({ path: info.outputPath("shelf-cleared.png") });
});

test("Design Tests distinguishes a connected branch from a removed connection", async ({ page }, info) => {
  const { project, layout, joist, main } = hvacWorkshop();
  project.name = `Framed workshop HVAC ${project.id.slice(0, 8)}`;
  project.pieces = [{ ...joist, position: [26, 30, 0] }];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await importProject(page, applyHvacLayout(project, layout));

  const open = page.getByRole("button", { name: "Design Tests", exact: true });
  const scenario = page.getByRole("dialog", { name: "Design Tests" });
  const status = scenario.getByRole("status").filter({ hasText: /Duct (connected|disconnected)/ });
  const time = scenario.getByRole("slider", { name: "Preview time" });
  const flow = scenario.getByRole("combobox", { name: "Flow source" });
  const close = scenario.getByRole("button", { name: "Close design tests" });

  await open.click();
  await flow.selectOption(main);
  await expect(scenario.locator("canvas")).toBeVisible();
  await expect(status).toContainText("Duct connected");
  await expect(time).toHaveValue("0");
  await expect(scenario.getByRole("button", { name: "Play preview" })).toBeVisible();
  await time.press("End");
  await expect(time).toHaveValue("8");
  await scenario.getByRole("button", { name: "Restart preview" }).press("Enter");
  await expect(time).toHaveValue("0");
  await scenario.screenshot({ path: info.outputPath("duct-connected.png") });
  await close.click();

  const showInspector = page.getByRole("button", { name: "Show inspector", exact: true });
  if (await showInspector.isVisible()) await showInspector.click();
  await page.locator(".inspector-tabs").getByRole("button", { name: /^Checks/ }).click();
  await page.getByRole("button", { name: "HVAC duct layout", exact: true }).click();
  const editor = page.getByRole("dialog");
  await editor.getByRole("listitem").filter({ hasText: /East branch · end.*East boot/ })
    .getByRole("button", { name: "Remove connection" }).click();
  await editor.getByRole("button", { name: "Preview HVAC layout" }).click();
  await expect(editor.getByRole("region", { name: "HVAC preview findings" })).toContainText("East branch has an open end tip.");
  await editor.getByRole("button", { name: "Apply HVAC layout" }).click();
  await expect(editor).toHaveCount(0);

  if (await showInspector.isVisible()) await showInspector.click();
  await open.click();
  await flow.selectOption(main);
  await expect(status).toContainText("Duct disconnected");
  await expect(status).toContainText("The tracer stops at the open end tip.");
  const reverse = scenario.getByRole("checkbox", { name: "Reverse display direction" });
  await reverse.check();
  await expect(status).toContainText("The tracer cannot enter at the open end tip.");
  await reverse.uncheck();
  await expect(status).toContainText("The tracer stops at the open end tip.");
  expect(await scenario.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await scenario.screenshot({ path: info.outputPath("duct-disconnected.png") });
  const speed = scenario.getByRole("slider", { name: "Playback flow speed" });
  await speed.fill("66");
  await reverse.check();
  await scenario.getByRole("button", { name: "Keep settings", exact: true }).click();
  await expect(scenario.getByText(/Kept in this project/)).toBeVisible();
  await close.click();
  await saveAndReopenProject(page, project.name);
  await open.click();
  await expect(flow).toHaveValue(main);
  await expect(speed).toHaveValue("66");
  await expect(reverse).toBeChecked();
  await expect(status).toContainText("The tracer cannot enter at the open end tip.");
  await expect(time).toHaveValue("0");
  await time.press("ArrowRight");
  await expect(time).toHaveValue("0.05");
  await scenario.getByRole("button", { name: "Restart preview" }).press("Enter");
  await expect(time).toHaveValue("0");
  await expect(status).toContainText("The tracer cannot enter at the open end tip.");

  await reverse.uncheck();
  await expect(status).toContainText("The tracer stops at the open end tip.");
  await close.click();
  await page.reload({ waitUntil: "commit" });
  await open.click();
  await expect(flow).toHaveValue(main);
  await expect(reverse).toBeChecked();
  await expect(status).toContainText("The tracer cannot enter at the open end tip.");
});

test("rain shows where runoff lands after moving the shed window's drip tray", async ({ page }, info) => {
  const { project, dripTray, movedZ } = shedWithDripTray();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await importProject(page, project);

  const open = page.getByRole("button", { name: "Design Tests", exact: true });
  const scenario = page.getByRole("dialog", { name: "Design Tests" });
  const runoff = scenario.getByRole("region", { name: "Runoff destinations" });
  const ground = runoff.getByRole("listitem").filter({ hasText: "Ground" });
  const tray = runoff.getByRole("listitem").filter({ hasText: "Drip tray" });
  const time = scenario.getByRole("slider", { name: "Preview time" });
  await open.click();
  await expect(scenario.getByRole("button", { name: "Rain", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(scenario.locator("canvas")).toBeVisible();
  await expect(tray).toContainText("19");
  await expect(ground).toContainText("27");
  await expect(time).toHaveValue("0");
  await runoff.scrollIntoViewIfNeeded();
  await scenario.screenshot({ path: info.outputPath("shed-tray-catching.png") });

  await scenario.getByRole("button", { name: "Close design tests" }).click();
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.locator(".workshop-chat-targets summary").click();
  await chat.getByRole("button", { name: /Drip tray/ }).click();
  await page.getByRole("toolbar", { name: "Selected part tools" }).getByRole("button", { name: "Part details" }).click();
  const z = page.getByRole("complementary", { name: "Inspector" }).getByRole("spinbutton", { name: "Z", exact: true });
  await z.fill(String(movedZ));
  await z.press("Enter");
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const saved = JSON.parse(localStorage.getItem(key)!).project as Project;
    return saved.pieces.find((piece) => piece.id === id)?.position[2];
  }, { key: CURRENT_DRAFT_KEY, id: dripTray.id })).toBe(movedZ);
  await page.setViewportSize({ width: 390, height: 844 });
  const hideChat = page.getByRole("button", { name: "Hide chat", exact: true });
  if (await hideChat.isVisible()) await hideChat.click();
  const hideInspector = page.getByRole("button", { name: "Hide inspector", exact: true });
  if (await hideInspector.isVisible()) await hideInspector.click();
  await open.click();
  await expect(tray).toHaveCount(0);
  await expect(ground).toContainText("45");
  await time.press("End");
  await expect(time).toHaveValue("8");
  await scenario.getByRole("button", { name: "Restart preview" }).press("Enter");
  await expect(time).toHaveValue("0");
  await expect(ground).toContainText("45");
  await runoff.scrollIntoViewIfNeeded();
  await scenario.screenshot({ path: info.outputPath("shed-tray-moved.png") });
});

test("shed window drainage reaches the tray or stops at a modeled outlet obstruction", async ({ page }, info) => {
  const { project, stop } = shedWithWindowDrainage();
  project.name = `Shed window drainage ${project.id.slice(0, 8)}`;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await importProject(page, project);
  const open = page.getByRole("button", { name: "Design Tests", exact: true });
  const scenario = page.getByRole("dialog", { name: "Design Tests" });
  const close = scenario.getByRole("button", { name: "Close design tests" });
  const landings = scenario.getByRole("region", { name: "Runoff destinations" });
  const drainage = scenario.getByRole("region", { name: "Window sill drainage" });
  const time = scenario.getByRole("slider", { name: "Preview time" });
  const sill = landings.getByRole("listitem").filter({ hasText: "Window rough sill" });

  await open.click();
  await expect(scenario.locator("canvas")).toBeVisible();
  await expect(sill).toContainText("8");
  await landings.scrollIntoViewIfNeeded();
  await scenario.screenshot({ path: info.outputPath("first-landing.png") });
  await expect(drainage.getByText("Discharges to Drip tray")).toBeVisible();
  await expect(drainage.getByText("8 of 8 sill samples have a modeled outlet")).toBeVisible();
  await drainage.scrollIntoViewIfNeeded();
  await scenario.screenshot({ path: info.outputPath("window-drain-open.png") });
  await scenario.getByRole("button", { name: "Keep settings", exact: true }).click();
  await close.click();
  await saveAndReopenProject(page, project.name);
  await open.click();
  await expect(drainage.getByText("Discharges to Drip tray")).toBeVisible();
  await close.click();

  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.locator(".workshop-chat-targets summary").click();
  await chat.getByRole("button", { name: /Sill outlet stop/ }).click();
  await page.getByRole("toolbar", { name: "Selected part tools" }).getByRole("button", { name: "Part details" }).click();
  const x = page.getByRole("complementary", { name: "Inspector" }).getByRole("spinbutton", { name: "X", exact: true });
  await x.fill("0");
  await x.press("Enter");
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const saved = JSON.parse(localStorage.getItem(key)!).project as Project;
    return saved.pieces.find((piece) => piece.id === id)?.position[0];
  }, { key: CURRENT_DRAFT_KEY, id: stop.id })).toBe(0);
  await saveAndReopenProject(page, project.name);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ["Hide chat", "Hide inspector"]) {
    const hide = page.getByRole("button", { name, exact: true });
    if (await hide.isVisible()) await hide.click();
  }
  await open.click();
  await expect(sill).toContainText("8");
  await expect(drainage.getByText("Blocked by Sill outlet stop")).toBeVisible();
  await expect(drainage.getByText("0 of 8 sill samples have a modeled outlet")).toBeVisible();
  await expect(drainage.getByText("Discharges to Drip tray")).toHaveCount(0);
  await expect(scenario.getByRole("button", { name: "Play preview" })).toBeVisible();
  await expect(time).toHaveValue("0");
  await time.press("ArrowRight");
  await expect(time).toHaveValue("0.05");
  await scenario.getByRole("button", { name: "Restart preview" }).press("Enter");
  await expect(time).toHaveValue("0");
  await expect(drainage.getByText("Blocked by Sill outlet stop")).toBeVisible();
  await drainage.scrollIntoViewIfNeeded();
  await scenario.screenshot({ path: info.outputPath("window-drain-blocked.png") });
  await close.click();

  const exported = await exportEditableProject(page);
  await page.getByRole("button", { name: "Import a plan", exact: true }).click();
  await page.getByRole("dialog", { name: "Import a plan" }).locator('input[type="file"][accept=".json,.zip"]').setInputFiles({
    name: "shed-window-drainage.yardwork.json", mimeType: "application/json", buffer: Buffer.from(exported.contents),
  });
  await expect(page.getByRole("heading", { name: exported.project.name, exact: true })).toBeVisible();
  await open.click();
  await expect(sill).toContainText("8");
  await expect(drainage.getByText("Blocked by Sill outlet stop")).toBeVisible();
  await expect(time).toHaveValue("0");
  await close.click();
  const copy = (await exportEditableProject(page)).project;
  expect(copy.id).not.toBe(exported.project.id);
  expect(copy.openingFlashings).toEqual(exported.project.openingFlashings);
  expect(copy.designTestSettings).toEqual(exported.project.designTestSettings);
});
