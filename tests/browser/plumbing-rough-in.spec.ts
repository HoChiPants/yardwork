import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { fittedDrainOutlet } from "../../src/plumbingRoughIn";
import { addKitchenetteTradeRoutes, kitchenetteWithSupplies } from "../helpers/plumbingRoughIn";

async function importPlan(page: Page, buffer: Buffer) {
  const importButton = page.getByRole("button", { name: "Import a plan", exact: true });
  if (!(await importButton.isVisible())) await page.getByRole("button", { name: "Open project", exact: true }).click();
  await importButton.click();
  const dialog = page.getByRole("dialog", { name: "Import a plan", exact: true });
  await dialog.locator('input[type="file"]').setInputFiles({ name: "kitchenette.json", mimeType: "application/json", buffer });
  await expect(dialog).toHaveCount(0);
}

async function downloadText(page: Page, button: RegExp) {
  const dialog = page.getByRole("dialog", { name: "Export project", exact: true });
  if (!(await dialog.isVisible())) await page.getByRole("button", { name: "Export", exact: true }).click();
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: button }).click();
  const file = await pending;
  return readFile((await file.path())!, "utf8");
}

test("Workshop previews, applies, undoes, and round-trips a kitchenette fixture rough-in", async ({ page }) => {
  test.setTimeout(210_000);
  const supplies = kitchenetteWithSupplies();
  const { hotRun, hotStop, coldStop, coldSource } = supplies;
  const { project } = addKitchenetteTradeRoutes(supplies.project);
  const start = fittedDrainOutlet(project, project.sinkDrains![0].id)!;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await importPlan(page, Buffer.from(JSON.stringify(project)));
  await expect(page.locator(".breadcrumb")).toContainText("imported");
  await page.getByRole("button", { name: /^Checks(?: \d+)?$/ }).click();
  await page.getByRole("button", { name: "Fixture rough-in", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Fixture rough-in" });
  await dialog.getByLabel("Hot fixture end").selectOption(`stop/${hotStop.id}`);
  await dialog.getByLabel("Hot field source boundary").selectOption(`${hotRun.id}/start`);
  await dialog.getByLabel("Cold fixture end").selectOption(`stop/${coldStop.id}`);
  await dialog.getByLabel("Cold field source boundary").selectOption(`${coldSource.id}/start`);

  await dialog.getByRole("checkbox", { name: "Lay out a downstream gravity drain" }).check();
  await dialog.getByLabel("Drain pipe size and material").fill("1½ in PVC");
  await dialog.getByRole("spinbutton", { name: "Drain outside diameter", exact: true }).fill("1.9");
  await dialog.getByRole("spinbutton", { name: "Design fall per horizontal foot (in/ft)" }).fill("0.25");
  await dialog.getByRole("button", { name: "Use fitted wall tube outlet" }).click();
  await dialog.getByRole("button", { name: "Measure on canvas" }).click();
  const canvas = page.locator("canvas").first();
  await canvas.click({ position: { x: 90, y: 360 } });
  await expect(dialog.getByRole("button", { name: "Use measurement A" }).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Add waypoint before stack" }).click();
  for (const [label, length, fall] of [["Waypoint 1", 12, -0.25], ["Drain or stack connection", 24, 0.5]] as const) {
    for (const [axis, coordinate] of [["X", start[0]], ["Y", start[1] - fall], ["Z", start[2] + length]] as const)
      await dialog.getByRole("spinbutton", { name: `${label} ${axis}`, exact: true }).fill(coordinate.toFixed(5));
  }
  await dialog.getByRole("group", { name: "Waypoint 1", exact: true }).getByRole("checkbox", { name: "Vent takeoff at this point" }).check();
  await dialog.getByLabel("Specified fitting at waypoint 1").fill("Sanitary tee");
  await dialog.getByRole("button", { name: "Preview fixture rough-in" }).click();
  const preview = dialog.getByRole("region", { name: "Fixture rough-in preview" });
  await expect(preview).toContainText("Drain segment 1 rises downstream");
  await expect(preview).toContainText("Cold · Open pipe end");
  await expect(preview).toContainText("Island sink hot");
  await expect(preview).toContainText("Kitchenette water test");
  await dialog.getByRole("spinbutton", { name: "Waypoint 1 Y", exact: true }).fill((start[1] - 0.25).toFixed(5));
  await expect(preview).toHaveCount(0);
  const fieldPoints = dialog.getByRole("checkbox", { name: "Record this point as field measured" });
  await expect(fieldPoints).toHaveCount(3);
  for (const checkbox of await fieldPoints.all()) await checkbox.check();
  await dialog.getByLabel("Field measurement notes").fill("Measured from the finished island datum.");
  await dialog.getByRole("button", { name: "Preview fixture rough-in" }).click();
  await expect(preview).toContainText("0.25 in fall");
  await expect(preview).not.toContainText("Field measurements missing");
  await expect(preview).not.toContainText("rises downstream");
  await dialog.getByRole("button", { name: "Apply fixture rough-in" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hide fixture routes" })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Hide fixture routes" })).toHaveCount(0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Hide fixture routes" })).toBeVisible();

  await page.getByRole("button", { name: "List", exact: true }).click();
  const materialList = page.getByRole("region", { name: "Material list", exact: true });
  await expect(materialList.getByRole("row", { name: /Sanitary tee.*1 each/ })).toBeVisible();
  const json = await downloadText(page, /^Editable project/);
  const markdown = await downloadText(page, /^Build guide/);
  expect(markdown).toMatch(/Fixture rough-in · Kitchen sink[\s\S]*Measured from the finished island datum[\s\S]*Before concealment/);
  const csv = await downloadText(page, /^Shopping list/);
  expect(csv).toMatch(/"Sanitary tee",[^\r\n]+"FIELD QUANTITY"/);
  await page.getByRole("dialog", { name: "Export project" }).getByRole("button", { name: "Close dialog" }).click();
  await importPlan(page, Buffer.from(json));
  await page.getByRole("button", { name: /^Checks(?: \d+)?$/ }).click();
  await page.getByRole("button", { name: "Open Rough-in", exact: true }).click();
  const roughIn = page.getByRole("region", { name: "Rough-in", exact: true });
  const routes = roughIn.locator("details").filter({ hasText: /^Modeled routes and markers/ });
  await routes.getByText(/^Modeled routes and markers/).click();
  await expect(routes.getByRole("button", { name: "Plumbing · Kitchen sink", exact: true })).toBeVisible();
  for (const [trade, label] of [
    ["Plumbing", "Plumbing · Kitchen sink"],
    ["Electrical", "Electrical · Kitchenette cable"],
    ["HVAC", "HVAC · Kitchenette return"],
  ] as const) {
    const control = roughIn.getByRole("checkbox", { name: trade, exact: true });
    const record = routes.getByRole("button", { name: label, exact: true });
    await expect(record).toBeVisible();
    await control.uncheck();
    await expect(record).toHaveCount(0);
    await control.check();
    await expect(record).toBeVisible();
  }
  const clash = roughIn.getByRole("region", { name: "Rough-in findings" })
    .getByRole("button", { name: /Kitchenette cable.*Hot · Island hot PEX.*modeled envelopes overlap/i });
  await clash.click();
  await expect(clash).toHaveAttribute("aria-pressed", "true");
  await roughIn.getByRole("button", { name: "Fixture rough-in", exact: true }).click();
  await expect(dialog.getByRole("region", { name: "Saved fixture rough-in" })).toContainText("0.25 in fall");
  await expect(dialog.getByRole("region", { name: "Saved fixture rough-in" })).not.toContainText("Field measurements missing");
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("textbox", { name: "Message workshop chat" }).fill("Review the fixture rough-in");
  await page.getByRole("button", { name: "Send workshop message" }).click();
  await page.getByRole("complementary", { name: "Workshop chat" }).getByRole("button", { name: "Open fixture rough-in", exact: true }).click();
  await expect(dialog).toBeVisible();
  expect(errors).toEqual([]);
});
