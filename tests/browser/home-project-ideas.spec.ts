import { expect, test, type Page } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";

async function browseProjects(page: Page) {
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.locator("#workshop-library").getByRole("button", { name: "Browse home projects" }).click();
  return page.getByRole("dialog");
}

test("the home project library filters a large catalog and saves a measured arch brief", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const catalog = await browseProjects(page);
  await expect(catalog.getByRole("status")).toHaveText(/2\d\d projects/);
  await catalog.getByLabel("Area").selectOption("Garden, patio & outbuildings");
  await expect(catalog.getByRole("button", { name: /Raised garden bed/ })).toBeVisible();
  await expect(catalog.getByRole("button", { name: /Doorway-to-archway/ })).toHaveCount(0);
  await catalog.getByRole("button", { name: "Show more projects", exact: true }).click();
  await expect(catalog.getByRole("button", { name: /Outdoor catio/ })).toBeVisible();
  await catalog.getByLabel("Area").selectOption("");
  await catalog.getByRole("searchbox").fill("turn a doorway into an archway");
  await expect(catalog.getByRole("status")).toHaveText("1 project");
  await catalog.getByRole("button", { name: /Doorway-to-archway/ }).click();
  const save = catalog.getByRole("button", { name: "Add layout to project notes" });
  await expect(save).toBeDisabled();
  for (const [label, value] of [["Opening width", "36"], ["Opening height", "80"], ["Opening depth", "4.5"], ["Arch rise", "20"]])
    await catalog.getByRole("spinbutton", { name: label, exact: true }).fill(value);
  await expect(catalog.getByRole("status")).toContainText("half its span");
  await catalog.getByRole("combobox", { name: "Arch profile", exact: true }).selectOption("elliptical");
  await expect(catalog.getByRole("img", { name: "elliptical arch in a 36 in by 80 in opening" })).toBeVisible();
  await expect(catalog.getByText("60 in", { exact: true })).toBeVisible();
  await catalog.getByRole("spinbutton", { name: "Arch rise", exact: true }).fill("9");
  await catalog.getByRole("combobox", { name: "Arch profile", exact: true }).selectOption("circular");
  await expect(catalog.getByText("22.5 in", { exact: true })).toBeVisible();
  await save.click();
  await expect(catalog.getByRole("status")).toHaveText("Added to project notes.");
  await save.click();
  await expect(catalog.getByRole("status")).toHaveText("Already in project notes.");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").project?.notes, CURRENT_DRAFT_KEY))
    .toContain("a springline (where the curve meets the sides) at 71 in");
  await catalog.getByRole("button", { name: "Home project ideas", exact: true }).click();
  await expect(catalog.getByRole("searchbox")).toHaveValue("turn a doorway into an archway");
  await expect(catalog.getByRole("button", { name: /Doorway-to-archway/ })).toBeFocused();
  const visibleWidth = await catalog.locator(".project-ideas-modal").evaluate((modal) => modal.scrollWidth <= modal.clientWidth + 1);
  expect(visibleWidth).toBe(true);

  await catalog.getByRole("button", { name: "Plan a different project" }).click();
  await catalog.getByLabel("Project name").fill("Fold-out sewing station");
  await catalog.getByLabel("What you want to build").fill("A 32-inch work surface with a pass-through for the cord.");
  await catalog.getByRole("button", { name: "Add brief to project notes" }).click();
  await expect(catalog.getByRole("status")).toHaveText("Added to project notes.");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").project?.notes, CURRENT_DRAFT_KEY))
    .toContain("Fold-out sewing station");
});

test("catalog entries reach existing studies, project tools and an editable Workshop starter", async ({ page }) => {
  await page.goto("/");
  let catalog = await browseProjects(page);
  await catalog.getByLabel("Starting point").selectOption("example");
  await expect(catalog.getByRole("status")).toHaveText("5 projects");
  await catalog.getByRole("button", { name: /Gabled greenhouse/ }).click();
  await catalog.getByRole("button", { name: "Open editable study" }).click();
  await expect(page.getByRole("combobox", { name: "Choose a build study" })).toHaveValue("greenhouse");
  await page.getByRole("button", { name: "Close dialog" }).click();

  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const composer = chat.getByRole("textbox", { name: "Message workshop chat" });
  await chat.getByRole("button", { name: "Browse home projects" }).click();
  catalog = page.getByRole("dialog");
  await catalog.getByRole("searchbox").fill("room hvac rough in");
  await catalog.getByRole("button", { name: /Room HVAC rough-in/ }).click();
  await catalog.getByRole("button", { name: "Open HVAC layout planner" }).click();
  await expect(page.getByRole("dialog")).toContainText(/HVAC/i);
  await page.getByRole("button", { name: "Close dialog" }).click();

  await composer.fill("My own unsent draft");
  await chat.getByRole("button", { name: "Browse home projects" }).click();
  catalog = page.getByRole("dialog");
  await catalog.getByRole("searchbox").fill("workbench");
  await catalog.getByRole("button", { name: /^Workbench / }).click();
  await catalog.getByRole("button", { name: "Use in Workshop chat" }).click();
  await expect(composer).toHaveValue("My own unsent draft");
  await chat.getByRole("button", { name: "Replace draft with project starter" }).click();
  await expect(composer).toHaveValue(/Build a workbench/);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByRole("button", { name: /^(Apply proposal|Apply reviewed changes)$/ })).toBeVisible();
});

test("a storage improvement carries its target into Workshop and reloads the measured comparison", async ({ page }) => {
  await page.goto("/");
  const catalog = await browseProjects(page);
  await catalog.getByLabel("What do you want to improve?").selectOption("Fit more in the same space");
  await expect(catalog.getByRole("button", { name: /Garage bin shelving/ })).toBeVisible();
  await expect(catalog.getByRole("button", { name: /Doorway-to-archway conversion/ })).toHaveCount(0);
  await catalog.getByRole("button", { name: /Garage bin shelving/ }).click();
  const current = catalog.getByRole("spinbutton", { name: "Current", exact: true });
  const target = catalog.getByRole("spinbutton", { name: "Target", exact: true });
  const actual = catalog.getByRole("spinbutton", { name: "Measured after build", exact: true });
  const comparison = catalog.getByRole("list", { name: "Improvement comparison" });
  const save = catalog.getByRole("button", { name: "Add brief to project notes" });
  await current.fill("4");
  await target.fill("8");
  await expect(comparison).toContainText("Planned change +4 bins");
  await actual.fill("7");
  await expect(comparison).toContainText("Measured change +3 bins");
  await expect(comparison).toContainText("Measured result falls short of the target.");
  await actual.fill("8");
  await expect(comparison).toContainText("Measured result meets the target.");
  await save.click();
  await expect(catalog.getByRole("status")).toHaveText("Added to project notes.");
  await expect.poll(() => page.evaluate((key) =>
    JSON.parse(localStorage.getItem(key) ?? "{}").project?.homeImprovementMeasurements?.["Garage bin shelving"],
  CURRENT_DRAFT_KEY)).toEqual({ current: 4, target: 8, actual: 8 });
  await page.reload();
  await browseProjects(page);
  await catalog.getByRole("searchbox").fill("garage bin shelving");
  await catalog.getByRole("button", { name: /Garage bin shelving/ }).click();
  await expect(target).toHaveValue("8");
  await expect(actual).toHaveValue("8");
  await catalog.getByRole("button", { name: "Use in Workshop chat" }).click();
  const composer = page.getByRole("textbox", { name: "Message workshop chat" });
  await expect(composer).toHaveValue(/garage shelving for 8 storage bins/);
});
