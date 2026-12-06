import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { blank, part, projectSchema, uid, type Project, type V3 } from "../../src/model";
import { saveRoundDuct } from "../../src/roundDuct";
import { kitchenetteWithSupplies } from "../helpers/plumbingRoughIn";

test.use({ actionTimeout: 20000 });

async function importProject(page: Page, project: Project) {
  await page.getByRole("button", { name: "Import a plan", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "electrical-rough-in.yardwork.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(dialog).toHaveCount(0);
}

async function exportAs(page: Page, name: RegExp) {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name }).click();
  const file = await (await download).path();
  if (!file) throw Error("Expected the project download.");
  const result = await readFile(file, "utf8");
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  return result;
}

async function coordinates(panel: Locator, label: string, point: V3) {
  for (const [axis, name] of ["X", "Y", "Z"].entries()) {
    await panel.getByRole("spinbutton", { name: `${label} ${name}`, exact: true }).fill(String(point[axis]));
  }
}

async function ask(page: Page, prompt: string, action: string) {
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(prompt);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await chat.getByRole("button", { name: action, exact: true }).click();
}

test("plan a cable around a stud, keep a field observation, and export the editable layout and guide", async ({ page }) => {
  test.setTimeout(180000);
  const room = blank(`Framed kitchenette ${uid().slice(0, 8)}`);
  const stage = room.steps[0].id;
  room.pieces = [
    part("Left stud", "stud", [1.5, 96, 3.5], [-16, 48, 0], stage, "Wall"),
    part("Center stud", "stud", [1.5, 96, 3.5], [0, 48, 0], stage, "Wall"),
    part("Right stud", "stud", [1.5, 96, 3.5], [16, 48, 0], stage, "Wall"),
  ];
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 120000 });
  await importProject(page, room);
  await page.getByRole("button", { name: /^Checks\b/ }).click();
  await page.getByRole("button", { name: "Open Rough-in", exact: true }).click();
  const roughIn = page.getByRole("region", { name: "Rough-in", exact: true });
  const electrical = roughIn.getByRole("region", { name: "Electrical layout", exact: true });
  const findings = roughIn.getByRole("region", { name: "Rough-in findings", exact: true });
  await expect(electrical).toBeVisible();
  await roughIn.getByRole("button", { name: "Back to Checks" }).click();

  await ask(page, "Place an outlet", "Place outlet");
  await expect(electrical.getByLabel("Device type")).toHaveValue("receptacle");
  await electrical.getByRole("button", { name: "Pick device on canvas", exact: true }).click();
  await page.getByRole("button", { name: "Front", exact: true }).click();
  await expect(electrical.getByRole("status")).toContainText("Pick device position");
  const canvas = page.locator("canvas").first();
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(electrical.getByRole("status")).toHaveCount(0);
  await expect(electrical.getByLabel("Device anchor")).toHaveValue(`part:${room.pieces[1].id}`);
  await electrical.getByLabel("Device anchor").selectOption("");
  await electrical.getByLabel("Device name").fill("West outlet");
  await coordinates(electrical, "Device position", [-12, 24, 0]);

  await electrical.getByRole("button", { name: "Add device", exact: true }).click();
  await electrical.getByLabel("Device name").fill("East switch");
  await electrical.getByLabel("Device type").selectOption("switch");
  await coordinates(electrical, "Device position", [12, 24, 0]);
  await electrical.getByRole("button", { name: "Add circuit", exact: true }).click();
  await electrical.getByLabel("Circuit name").fill("Kitchen counter");
  await electrical.getByRole("button", { name: "Add cable route", exact: true }).click();
  await electrical.getByLabel("Route name").fill("Counter feed");
  await electrical.getByLabel("Cable designation").fill("Test jacket designation");
  await electrical.getByLabel("Length allowance (in)").fill("5");
  await electrical.getByLabel("Measured maximum outside cable width (in)").fill("0.25");
  const preview = electrical.getByRole("button", { name: "Preview electrical layout", exact: true });
  const apply = electrical.getByRole("button", { name: "Apply electrical layout", exact: true });
  await expect(apply).toBeDisabled();
  await preview.click();
  await expect(electrical.getByRole("status")).toContainText("1 modeled conflicts");
  const clash = findings.getByRole("button", { name: /Center stud · penetration review/ });
  await clash.click();
  await expect(clash).toHaveAttribute("aria-pressed", "true");
  await roughIn.getByRole("checkbox", { name: "Electrical", exact: true }).uncheck();
  await expect(clash).toHaveCount(0);
  await roughIn.getByRole("checkbox", { name: "Electrical", exact: true }).check();
  await expect(clash).toBeVisible();

  await electrical.getByRole("button", { name: "Pick next waypoint on canvas", exact: true }).click();
  await expect(electrical.getByRole("status").filter({ hasText: "Pick next route waypoint" })).toBeVisible();
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(electrical.getByRole("group", { name: "Waypoint 1", exact: true })).toBeVisible();
  await expect(apply).toBeDisabled();
  await coordinates(electrical, "Waypoint 1", [-12, 24, 5]);
  await electrical.getByRole("button", { name: "Enter waypoint", exact: true }).click();
  await coordinates(electrical, "Waypoint 2", [12, 24, 5]);
  await preview.click();
  await expect(electrical.getByRole("status")).toContainText("0 modeled conflicts");
  await expect(clash).toHaveCount(0);
  await electrical.getByLabel("Field observation").fill("Measured jacket clearance before wall closure.");
  await electrical.getByLabel("I reviewed these endpoints, route and actual site conditions.").check();
  await electrical.getByRole("button", { name: "Add field review to preview", exact: true }).click();
  await apply.click();

  await electrical.getByRole("combobox", { name: /^Device marker/ }).selectOption({ label: "East switch" });
  await electrical.getByRole("button", { name: "Remove device", exact: true }).click();
  await preview.click();
  await apply.click();
  await expect(findings.getByRole("button", { name: /Missing finish device/ })).toBeVisible();
  await expect(findings.getByRole("button", { name: /since the recorded field confirmation/ })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(findings.getByRole("button", { name: /Missing finish device/ })).toHaveCount(0);

  await ask(page, 'Review cable route "Counter feed"', "Review cable route");
  await expect(electrical.getByLabel("Route name")).toHaveValue("Counter feed");
  await page.getByRole("button", { name: "List", exact: true }).click();
  const quantities = page.getByRole("region", { name: "Material list" });
  const cableQuantity = quantities.getByRole("row").filter({ hasText: "Test jacket designation cable" });
  await expect(cableQuantity).toContainText("3′ 3″");
  await expect(quantities.getByRole("row").filter({ hasText: "Receptacle" })).toContainText("1 each");

  const editable = projectSchema.parse(JSON.parse(await exportAs(page, /^Editable project\b/)));
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  await expect.poll(async () => {
    const response = await page.request.get(`/api/projects/${editable.id}`);
    return response.ok() ? (await response.json()).project.electricalRoughIn?.fieldReviews.length : 0;
  }, { timeout: 20000 }).toBe(1);
  const guide = await exportAs(page, /^Build guide\b/);
  expect(guide).toContain("Review electrical rough-in before concealment");
  expect(guide).toContain("Measured jacket clearance before wall closure.");
  expect(editable.electricalRoughIn?.routes[0].waypoints).toEqual([[-12, 24, 5], [12, 24, 5]]);
  await importProject(page, editable);
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(cableQuantity).toContainText("3′ 3″");
  const reopened = projectSchema.parse(JSON.parse(await exportAs(page, /^Editable project\b/)));
  expect(reopened.electricalRoughIn).toEqual(editable.electricalRoughIn);
});

test("the main Rough-in view combines saved electrical, PEX, and duct layouts", async ({ page }) => {
  test.setTimeout(180000);
  const { project, hotRun } = kitchenetteWithSupplies();
  const pipe = project.pieces.find(({ id }) => id === hotRun.pipeId)!;
  const [x, y, z] = pipe.position;
  const withDuct = saveRoundDuct(project, {
    name: "Kitchen supply duct", start: [x + 12, y + 24, z], end: [x + 36, y + 24, z],
    diameter: 6, airflow: "supply", envelopeWidth: 6,
    stockLength: 60, startEngagement: 1, endEngagement: 1, jointOverlap: 1, cutLoss: 0.125,
  });
  const circuit = { id: uid(), name: "Kitchen branch" };
  const start = { id: uid(), label: "Left marker", kind: "receptacle" as const, position: [x - 3, y, z] as V3 };
  const finish = { id: uid(), label: "Right marker", kind: "switch" as const, position: [x + 3, y, z] as V3 };
  const route = {
    id: uid(), label: "Counter crossing", circuitId: circuit.id, waypoints: [],
    endpoints: [start, finish].map(({ id, position }) => ({ deviceId: id, position })),
    cable: "Measured jacket", diameter: 0.25, allowance: 2,
  };
  const room = projectSchema.parse({
    ...withDuct, electricalRoughIn: { devices: [start, finish], circuits: [circuit], routes: [route], fieldReviews: [] },
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await importProject(page, room);
  await page.getByRole("button", { name: /^Checks\b/ }).click();
  await page.getByRole("button", { name: "Open Rough-in", exact: true }).click();

  const view = page.getByRole("region", { name: "Rough-in", exact: true });
  await view.getByText(/^Modeled routes and markers/).click();
  const namedRoutes = [
    ["Electrical", "Counter crossing"],
    ["Plumbing", "Island hot PEX"],
    ["HVAC", "Kitchen supply duct"],
  ] as const;
  for (const [trade, label] of namedRoutes) {
    const visibility = view.getByRole("checkbox", { name: trade, exact: true });
    const record = view.getByRole("button", { name: `${trade} · ${label}`, exact: true });
    await expect(record).toBeVisible();
    await visibility.uncheck();
    await expect(record).toHaveCount(0);
    for (const [other, name] of namedRoutes) if (other !== trade)
      await expect(view.getByRole("button", { name: `${other} · ${name}`, exact: true })).toBeVisible();
    await visibility.check();
  }
  const clash = view.getByRole("button", { name: /Counter crossing \/ Island hot PEX/ });
  await clash.click();
  await expect(clash).toHaveAttribute("aria-pressed", "true");
  expect(await exportAs(page, /^Build guide\b/)).toContain("Counter crossing / Island hot PEX");

  const editor = view.getByRole("region", { name: "Electrical layout" });
  await editor.getByRole("combobox", { name: /^Cable route/ }).selectOption(route.id);
  await editor.getByRole("button", { name: "Enter waypoint", exact: true }).click();
  await coordinates(editor, "Waypoint 1", [x - 3, y + 6, z]);
  await editor.getByRole("button", { name: "Enter waypoint", exact: true }).click();
  await coordinates(editor, "Waypoint 2", [x + 3, y + 6, z]);
  await editor.getByRole("button", { name: "Preview electrical layout" }).click();
  await expect(clash).toHaveCount(0);
  await editor.getByRole("button", { name: "Apply electrical layout" }).click();

  const updated = projectSchema.parse(JSON.parse(await exportAs(page, /^Editable project\b/)));
  expect(updated.waterRuns).toEqual(room.waterRuns);
  expect(updated.roundDuctRuns).toEqual(room.roundDuctRuns);
  expect(updated.electricalRoughIn?.routes[0].waypoints).toEqual([[x - 3, y + 6, z], [x + 3, y + 6, z]]);
  expect(await exportAs(page, /^Build guide\b/)).not.toContain("Counter crossing / Island hot PEX");
  await importProject(page, updated);
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "Measured jacket cable" })).toContainText("1′ 8″");
});
