import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { applyHvacLayout } from "../../src/hvacLayout";
import { hvacRoughInRecords } from "../../src/hvacRoughInAdapter";
import { projectSchema, uid, type Project, type V3 } from "../../src/model";
import { hvacWorkshop } from "../helpers/hvacWorkshop";

test.beforeEach(async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
});

async function importProject(page: Page, name: string, bytes: Buffer) {
  const importPlan = page.getByRole("button", { name: "Import a plan", exact: true });
  if (!(await importPlan.isVisible()))
    await page.getByRole("button", { name: "Open project", exact: true }).click();
  await importPlan.click();
  await page.locator('input[type="file"][accept=".json,.zip"]').setInputFiles({
    name: "hvac-workshop.yardwork.json", mimeType: "application/json", buffer: bytes,
  });
  await expect(page.locator(".breadcrumb")).toContainText(name);
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function exportFile(page: Page, button: RegExp) {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const file = await (await event).path();
  if (!file) throw Error("Workshop export did not produce a file.");
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  return readFile(file);
}

test("Workshop previews, connects, revises, exports and reimports a branched duct layout", async ({ page }) => {
  const { project, layout, tee, joist } = hvacWorkshop();
  project.pieces = [{ ...joist, position: [26, 28, 0] }];
  const start: V3 = [12, 20, -40], end: V3 = [12, 20, -20];
  const firstDevice = uid(), lastDevice = uid(), circuitId = uid();
  project.electricalRoughIn = {
    devices: [
      { id: firstDevice, label: "First outlet", kind: "receptacle", position: start },
      { id: lastDevice, label: "Second outlet", kind: "receptacle", position: end },
    ],
    circuits: [{ id: circuitId, name: "Workshop outlets" }],
    routes: [{
      id: uid(), circuitId, label: "Return crossing cable", cable: "Entered cable designation",
      endpoints: [{ deviceId: firstDevice, position: start }, { deviceId: lastDevice, position: end }],
      waypoints: [], allowance: 0, diameter: 0.25,
    }],
    fieldReviews: [],
  };
  const initial = applyHvacLayout(project, {
    fittings: layout.fittings.filter(({ id }) => id !== tee.id),
    connections: layout.connections.filter(({ fittingId }) => fittingId !== tee.id),
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await importProject(page, project.name, Buffer.from(JSON.stringify(initial)));
  await page.locator(".inspector-tabs").getByRole("button", { name: /^Checks/ }).click();
  await page.getByRole("button", { name: "HVAC duct layout", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const preview = dialog.getByRole("button", { name: "Preview HVAC layout", exact: true });
  const apply = dialog.getByRole("button", { name: "Apply HVAC layout", exact: true });
  const review = dialog.getByRole("region", { name: "HVAC preview findings" });
  await expect(apply).toBeDisabled();
  await dialog.getByRole("button", { name: "Add HVAC fitting", exact: true }).click();
  await dialog.getByRole("combobox", { name: /^Fitting type/ }).selectOption("tee");
  await dialog.getByRole("textbox", { name: "Fitting name", exact: true }).fill("Supply tee");
  await dialog.getByRole("combobox", { name: /^Branch direction/ }).selectOption("+Z");
  await dialog.getByRole("combobox", { name: /^inlet fitting end/ }).selectOption("plain");
  for (const [label, value] of Object.entries({
    "Tee axis intersection X": 26, "Tee axis intersection Y": 20, "Tee axis intersection Z": 0,
    "Envelope width": 16, "Main envelope height": 6, "Branch setback to tip": 7, "Main tip-to-tip length": 10,
  })) await dialog.getByRole("spinbutton", { name: label, exact: true }).fill(String(value));
  const keep = dialog.getByRole("button", { name: "Keep fitting in draft", exact: true });
  await keep.click();
  for (const [label, port] of [
    ["Supply trunk · end · 6 in", "inlet"],
    ["East branch · start · 6 in", "outlet"],
    ["North branch · start · 6 in", "branch"],
  ]) {
    await dialog.getByRole("combobox", { name: /^Duct tip/ }).selectOption({ label });
    await dialog.getByRole("combobox", { name: /^Fitting port/ }).selectOption({ label: `Supply tee · ${port} · 6 in` });
    await dialog.getByRole("button", { name: "Link duct tip to fitting", exact: true }).click();
  }
  await preview.click();
  await expect(review).toContainText(/Supply tee clearance envelope overlaps modeled solid .*Workshop joist/);
  await dialog.getByRole("button", { name: "Edit Supply tee", exact: true }).click();
  await dialog.getByRole("spinbutton", { name: "Envelope width", exact: true }).fill("6");
  await keep.click();
  await dialog.getByRole("textbox", { name: "New field observation (optional)", exact: true }).fill("Measured both supply stub faces.");
  await preview.click();
  await expect(review).toContainText("No unresolved modeled HVAC checks.");
  await apply.click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Open Rough-in", exact: true }).click();
  const roughIn = page.getByRole("region", { name: "Rough-in", exact: true });
  const findings = roughIn.getByRole("region", { name: "Rough-in findings" });
  const clash = findings.getByRole("button", { name: /Return crossing cable.*Return run/ });
  await expect(clash).toBeVisible();
  await clash.click();
  await expect(clash).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(findings.getByRole("button", { name: /Supply trunk has an open end tip/ })).toBeVisible();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(findings.getByRole("button", { name: /Supply trunk has an open end tip/ })).toHaveCount(0);
  await roughIn.getByText(/^Modeled routes and markers/).click();
  const teeMarker = roughIn.getByRole("button", { name: "HVAC · Supply tee", exact: true });
  await expect(teeMarker).toBeVisible();
  await roughIn.getByRole("checkbox", { name: "HVAC", exact: true }).uncheck();
  await expect(teeMarker).toHaveCount(0);
  await expect(roughIn.getByRole("button", { name: "Electrical · Return crossing cable", exact: true })).toBeVisible();
  await roughIn.getByRole("checkbox", { name: "HVAC", exact: true }).check();
  await expect(teeMarker).toBeVisible();

  await page.getByRole("button", { name: "List", exact: true }).click();
  const materials = page.getByRole("region", { name: "Material list" });
  await expect(materials.getByRole("row", { name: /6 in round tee · supply.*1 each/ })).toBeVisible();
  await expect(materials.getByRole("row", { name: /8 in return terminal.*1 each/ })).toBeVisible();
  await page.getByText("Cut lists, pricing and shopping", { exact: true }).click();
  const csvDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export shopping list", exact: true }).click();
  expect(await readFile((await (await csvDownload).path())!, "utf8")).toContain('"8 in round duct · return","","3.3333","linear ft"');
  const guide = await exportFile(page, /^Build guide\b/);
  expect(guide.toString()).toContain("North branch (start) to Supply tee (branch)");
  expect(guide.toString()).toContain("Measured both supply stub faces.");
  expect(guide.toString()).toMatch(/Return crossing cable.*Return run/);
  const exported = await exportFile(page, /^Editable project/);
  const saved = projectSchema.parse(JSON.parse(exported.toString()));
  expect(saved.hvacLayout?.connections).toHaveLength(8);
  expect(saved.electricalRoughIn?.routes[0].id).toBe(project.electricalRoughIn.routes[0].id);
  expect(hvacRoughInRecords(saved).every(({ findings }) => !findings.length)).toBe(true);

  await importProject(page, project.name, exported);
  await page.locator(".inspector-tabs").getByRole("button", { name: /^Checks/ }).click();
  await page.getByRole("button", { name: "Open Rough-in", exact: true }).click();
  await roughIn.getByRole("button", { name: "HVAC duct layout", exact: true }).click();
  await expect(dialog.getByRole("list", { name: "Draft HVAC connections" }).getByRole("listitem")).toHaveCount(8);
  await expect(dialog.getByRole("list", { name: "HVAC field observation history" })).toContainText("Field observation · Measured both supply stub faces.");
});

test("the typed Workshop prompt opens manually sized round duct and saves a measured four-inch run", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const showChat = page.getByRole("button", { name: "Show chat", exact: true });
  if (await showChat.isVisible()) await showChat.click();
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Plan a 4 in round duct run");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await chat.getByRole("button", { name: "Plan round duct run", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: /^Duct diameter/ }).selectOption("4");
  for (const [label, value] of Object.entries({
    "Start X": 0, "Start Y": 16, "Start Z": 0, "End X": 42, "End Y": 16, "End Z": 0, "Clearance envelope width": 4,
  })) await dialog.getByRole("spinbutton", { name: label, exact: true }).fill(String(value));
  await dialog.getByRole("button", { name: "Check measured route", exact: true }).click();
  await expect(dialog.getByRole("region", { name: "Duct route and cuts" })).toContainText("42 in between collar tips.");
  await dialog.getByRole("button", { name: "Save measured duct run", exact: true }).click();
  await expect(page.getByTestId("round-duct-marker")).toHaveText("4 in round duct");
  const file = await exportFile(page, /^Editable project/);
  const saved: Project = projectSchema.parse(JSON.parse(file.toString()));
  expect(saved.roundDuctRuns?.[0].input.diameter).toBe(4);
});
