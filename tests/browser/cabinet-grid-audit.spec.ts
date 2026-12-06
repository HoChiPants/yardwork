import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { guideIsCurrent } from "../../src/guide";
import { motionReviewPasses, runMotionTest } from "../../src/mechanismMotion";
import { projectSchema } from "../../src/model";

test("plan, test, and save a mixed cabinet grid from Workshop chat", async ({ page }) => {
  await page.goto("/");
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(
    "Build a 2 column, 3 row cabinet array. Put drawers in the top row, doors in the middle row, and doors with drawers inside in the bottom row.",
  );
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  const form = chat.getByRole("form", { name: "Cabinet grid" });
  await expect(form.getByLabel("Columns")).toHaveValue("2");
  await expect(form.getByLabel("Rows")).toHaveValue("3");
  await expect(form.getByRole("combobox", { name: "Cabinet 1.1", exact: true })).toHaveValue("drawers");
  await expect(form.getByRole("combobox", { name: "Cabinet 2.1", exact: true })).toHaveValue("door");
  await form.getByRole("combobox", { name: "Cabinet 3.2", exact: true }).selectOption("door");
  await form.getByRole("combobox", { name: "Cabinet 3.2", exact: true }).selectOption("inside");
  await form.getByLabel("Depth", { exact: true }).fill("8");
  await form.getByRole("button", { name: "Preview cabinets" }).click();
  await expect(form.getByRole("alert")).toContainText("Make the cabinet deeper");
  await form.getByLabel("Depth", { exact: true }).fill("24");
  await form.getByRole("button", { name: "Preview cabinets" }).click();
  await expect(chat.getByText(/4 doors and 8 drawers/)).toBeVisible();
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  const motionPicker = page.getByRole("combobox", { name: "Test a cabinet door or drawer" });
  await motionPicker.selectOption({ label: "Cabinet 3.1 · Drawer 1" });
  await page.getByRole("button", { name: "Open drawer", exact: true }).click();
  const motion = page.getByTestId("motion-preview-label");
  await expect(motion).toContainText("Cabinet 3.1 · Drawer 1");
  const controls = page.getByRole("group", { name: "Drawer motion" });
  await expect(controls.getByRole("button", { name: "Open drawer" })).toBeEnabled();
  await controls.getByRole("button", { name: "Close drawer" }).click();
  await expect(motion).toHaveAttribute("data-pose", "0");

  const before = projectSchema.parse(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).project, CURRENT_DRAFT_KEY));
  expect(before.sections.filter(({ name }) => name.endsWith("· Box"))).toHaveLength(6);
  expect(before.motionPlans?.filter(({ mechanism }) => mechanism.kind === "hinge")).toHaveLength(4);
  expect(before.motionPlans?.filter(({ mechanism }) => mechanism.kind === "slide")).toHaveLength(8);
  expect(before.supplies.reduce((total, { quantity }) => total + quantity, 0)).toBe(8);
  const box = before.steps.findIndex(({ title }) => title === "Assemble Cabinet 3.1 · Box");
  const spacers = before.steps.findIndex(({ title }) => title === "Fit slide spacers for Cabinet 3.1 · Drawer 1");
  const drawer = before.steps.findIndex(({ title }) => title === "Assemble Cabinet 3.1 · Drawer 1");
  const door = before.steps.findIndex(({ title }) => title === "Fit cabinet 3.1 · door");
  expect(box).toBeGreaterThan(-1);
  expect(spacers).toBeGreaterThan(box);
  expect(drawer).toBeGreaterThan(spacers);
  expect(door).toBeGreaterThan(drawer);
  const insideDrawer = before.motionPlans?.find(({ label }) => label === "Cabinet 3.1 · Drawer 1");
  expect(insideDrawer?.testSetup?.openingOrder).toBe("companion-first");
  const tested = runMotionTest(before, insideDrawer!, insideDrawer!.testSetup).review;
  expect(tested && motionReviewPasses(tested)).toBe(true);
  expect(guideIsCurrent(before)).toBe(true);

  await page.getByRole("button", { name: "Build timeline", exact: true }).click();
  const timeline = page.getByRole("dialog", { name: "Build timeline" });
  await timeline.getByRole("combobox", { name: "Guide step" }).selectOption(before.steps[drawer].id);
  await timeline.getByRole("list", { name: "Actions in this guide step" })
    .getByRole("button", { name: /Place .*Drawer 1 · left side/ }).click();
  await expect(timeline.getByText(/Drawer box bench view/)).toBeVisible();
  await expect(timeline.locator("[data-placement-progress]")).toHaveAttribute("data-placement-progress", "1.000");
  await expect(timeline.getByRole("button", { name: "Show final position", exact: true })).toHaveCount(0);
  await timeline.getByRole("button", { name: "Close build timeline" }).click();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dropdown = page.getByRole("dialog", { name: "Export project" });
  await dropdown.getByRole("button", { name: /^Editable project/ }).click();
  const path = (await (await download).path())!;
  expect(projectSchema.parse(JSON.parse(await readFile(path, "utf8"))).motionPlans).toEqual(before.motionPlans);
});

test("keyboard focus follows workshop dialogs and the export dropdown fits on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const openProject = page.getByRole("button", { name: "Open project", exact: true });
  await openProject.focus();
  await page.keyboard.press("Enter");
  const projects = page.getByRole("dialog", { name: "Projects" });
  await expect(projects.getByRole("button", { name: "Close dialog" })).toBeFocused();
  await expect(projects).toHaveJSProperty("open", true);
  await page.keyboard.press("Escape");
  await expect(projects).toHaveCount(0);
  await expect(openProject).toBeFocused();

  const exportButton = page.getByRole("button", { name: "Export", exact: true });
  await exportButton.focus();
  await page.keyboard.press("Enter");
  const dropdown = page.getByRole("dialog", { name: "Export project" });
  await expect(dropdown).toBeVisible();
  expect(await dropdown.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return node.matches(":popover-open") && !node.matches(":modal") && rect.left >= 0 && rect.right <= innerWidth &&
      rect.top >= 0 && rect.bottom <= innerHeight;
  })).toBe(true);
  await expect(dropdown.getByRole("button", { name: "Close dialog" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dropdown.getByRole("button", { name: /^Editable project/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dropdown).not.toBeVisible();
  await expect(exportButton).toBeFocused();

  await page.getByRole("button", { name: "Rename project" }).click();
  const settings = page.getByRole("dialog", { name: "Project settings" });
  await settings.getByRole("textbox", { name: "Project name" }).fill(
    "Garage storage and shop cabinets along the wall beside the entry door",
  );
  await settings.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Design in chat", exact: true }).click();
  await page.getByRole("button", { name: "Show inspector" }).click();
  await expect(page.getByRole("complementary", { name: "Workshop chat" })).not.toBeVisible();
  await page.getByRole("button", { name: "Hide inspector" }).click();
  await page.getByRole("button", { name: "Design in chat", exact: true }).click();
  await page.getByRole("button", { name: "Hide chat" }).click();
});
