import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { guideIsCurrent } from "../../src/guide";
import { applyCommand, blank, parsePrompt, type Project } from "../../src/model";
import { partLabel } from "../../src/partLabels";
import { previewWallDrywall } from "../../src/wallDrywall";
import { doorAndWindowExample } from "../../src/wallOpenings";
import { bounds } from "../../src/engine";
import { previewDoorCasing } from "../../src/doorCasing";
import type { DoorUnit } from "../../src/doorWall";

function workshop(page: Page) {
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const dialog = page.getByRole("dialog");
  const draft = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).project as Project, CURRENT_DRAFT_KEY);
  const send = async (text: string) => {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(text);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  };
  const apply = () => chat.getByRole("button", { name: /^(Apply proposal|Apply reviewed changes)$/ }).click();
  const close = () => dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
  const importProject = async (buffer: Buffer) => {
    await page.getByRole("button", { name: "Open project", exact: true }).click();
    await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
    await dialog.locator("input[type=file]").first().setInputFiles({ name: "interior.yardwork.json", mimeType: "application/json", buffer });
    await expect(dialog).toHaveCount(0);
  };
  const tab = async (name: string) => {
    const show = page.getByRole("button", { name: "Show inspector", exact: true });
    if (await show.isVisible()) await show.click();
    await inspector.getByRole("button", { name, exact: true }).click();
  };
  const handoff = async (stepTitle: RegExp, purchase: RegExp) => {
    await tab("Guide");
    const generate = inspector.getByRole("button", { name: "Generate build guide", exact: true });
    if (await generate.isVisible()) await generate.click();
    await expect.poll(async () => guideIsCurrent(await draft())).toBe(true);
    const saved = await draft();
    const step = saved.steps.find(({ id, title }) => stepTitle.test(title) && saved.pieces.some(({ stepId, offcut }) => stepId === id && !offcut));
    expect(step).toBeDefined();
    await page.getByRole("button", { name: "Build timeline", exact: true }).click();
    const timeline = page.getByRole("dialog", { name: "Build timeline" });
    await timeline.getByRole("combobox", { name: "Guide step" }).selectOption(step!.id);
    const placements = timeline.getByRole("list", { name: "Actions in this guide step" }).getByRole("button", { name: /Place P\d+/ });
    await expect(placements.first()).toBeVisible();
    await placements.first().click();
    await expect(timeline.getByRole("img", { name: /3D placement of P\d+/ })).toBeVisible();
    await timeline.getByRole("button", { name: "Replay action" }).click();
    await expect(timeline.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await timeline.getByRole("button", { name: "Close build timeline" }).click();
    await tab("Tools");
    await expect(inspector.getByRole("region", { name: "Tools for this build" })).toContainText("Needed");
    await page.setViewportSize({ width: 390, height: 844 });
    await tab("List");
    await inspector.getByRole("button", { name: "Shopping checklist" }).click();
    const labelText = () => dialog.getByRole("checkbox").evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).labels?.[0].textContent));
    await expect(dialog.getByRole("list", { name: "Home Depot shopping checklist" })).toContainText(purchase);
    const quantities = await labelText();
    await dialog.getByLabel("Shopping retailer").selectOption("lowes");
    await expect(dialog.getByRole("list", { name: "Lowe's shopping checklist" })).toContainText(purchase);
    expect(await labelText()).toEqual(quantities);
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await close();
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const downloading = page.waitForEvent("download");
    await dialog.getByRole("button", { name: /^Editable project/ }).click();
    const exported = await readFile((await (await downloading).path())!);
    await close();
    await importProject(exported);
    await expect.poll(async () => (await draft()).retailer).toBe("lowes");
    await tab("Guide");
    await inspector.getByRole("button", { name: "Read booklet" }).click();
    const booklet = page.getByRole("dialog", { name: "Build booklet" });
    await expect(booklet).toBeVisible();
    await expect(page.locator(".print-guide").getByRole("img", { name: "Labeled part positions for this guide step", includeHidden: true }).first()).toBeAttached();
    expect(await booklet.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  };
  return { chat, dialog, inspector, draft, send, apply, close, importProject, handoff };
}

test("unequal closet bays revise the rods and tower and retain the build handoff", async ({ page }) => {
  await page.goto("/");
  const ui = workshop(page);
  await ui.send("Closet insert, overall width 72 inches, clear tower width 25 inches, left hanging bay width 16 inches, rod center height 60 inches, with Everbilt closet rods.");
  await ui.apply();
  await expect.poll(async () => (await ui.draft()).pieces.length).toBeGreaterThan(10);
  await ui.send("Set the right hanging bay width to 30 inches and rod center height to 62 inches.");
  await ui.apply();
  await expect.poll(async () => (await ui.draft()).ideaBindings.some(({ entries }) => entries.some(({ spec }) =>
    spec.type === "structure" && spec.structure.kind === "closet-insert" && spec.structure.parameters.rightBayWidth === 30))).toBe(true);
  const resized = await ui.draft();
  expect(resized.pieces.filter(({ material }) => material === "hd-everbilt-closet-rod-96").map(({ size }) => size[1]).sort()).toEqual([14, 30]);
  await expect(page.locator(".print-guide")).toContainText(/socket setbacks and insertion clearance/i);
  await ui.send("Set the right hanging bay width to 45 inches.");
  await expect(ui.chat.getByText(/leave no valid hanging bays/).first()).toBeVisible();
  const discard = ui.chat.getByRole("button", { name: "Discard", exact: true });
  if (await discard.isVisible()) await discard.click();
  await ui.handoff(/Dry-fit hanging rods/, /plywood/i);
});

test("workbench changes width and checks a diagonal brace on two real post faces", async ({ page }) => {
  await page.goto("/");
  const ui = workshop(page);
  await ui.send("Build a workbench 48 inches wide, 24 inches deep and 36 inches high.");
  await ui.apply();
  await expect.poll(async () => (await ui.draft()).pieces.length).toBeGreaterThan(5);
  await ui.send("Set the workbench width to 54 inches.");
  await ui.apply();
  await expect.poll(async () => (await ui.draft()).sections.find(({ recipe }) => recipe?.kind === "workbench")?.recipe?.width).toBe(54);
  const frame = await ui.draft();
  const frontPosts = frame.pieces.filter(({ designRole, position }) => designRole === "leg" && position[2] > 0).sort((a, b) => a.position[0] - b.position[0]);
  await ui.send(`Plan a diagonal brace between ${partLabel(frame, frontPosts[0].id)} and ${partLabel(frame, frontPosts.at(-1)!.id)}`);
  await ui.chat.getByRole("button", { name: "Open diagonal brace planner" }).click();
  await ui.dialog.getByRole("combobox", { name: "First post mounting face" }).selectOption("+Z");
  await ui.dialog.getByRole("spinbutton", { name: "First mark above post bottom" }).fill("4");
  await ui.dialog.getByRole("spinbutton", { name: "Second mark above post bottom" }).fill("27");
  await ui.dialog.getByRole("button", { name: "Preview brace and cuts" }).click();
  const preview = ui.dialog.getByRole("region", { name: "Diagonal brace preview" });
  await expect(preview.getByRole("list", { name: "Modeled end contact" }).getByRole("listitem")).toHaveCount(2);
  await preview.getByRole("button", { name: "Add brace to project" }).click();
  await ui.handoff(/Fit.*brace|Dry-fit the frame/i, /board/i);
});

test("AI raises a workbench top with its frame and updates the build guide", async ({ page }) => {
  await page.goto("/");
  const ui = workshop(page);
  await ui.send("Build a workbench 48 inches wide, 24 inches deep and 36 inches high.");
  await ui.apply();
  await expect.poll(async () => (await ui.draft()).pieces.length).toBeGreaterThan(5);
  const before = await ui.draft();
  const top = before.pieces.find(({ designRole }) => designRole === "top")!;
  await ui.chat.locator(".workshop-chat-targets summary").click();
  await ui.chat.getByRole("button", { name: new RegExp(partLabel(before, top.id)) }).click();
  await ui.send("move this up 4 inches");
  await expect(ui.chat.getByText(/preview rebuilds the frame to support the new height/)).toBeVisible();
  await expect(ui.chat.getByText(/guide will update.*assembly steps/)).toBeVisible();
  await ui.apply();
  await expect.poll(async () => (await ui.draft()).sections[0].recipe?.height).toBe(40);
  const after = await ui.draft();
  const rails = after.pieces.filter(({ designRole }) => designRole === "top-rail");
  const legs = after.pieces.filter(({ designRole }) => designRole === "leg");
  expect(rails.map((rail) => bounds(rail).max[1])).toEqual([39.25, 39.25]);
  expect(legs.every((leg) => bounds(leg).min[1] === 0 && bounds(leg).max[1] === 35.75)).toBe(true);
  expect(guideIsCurrent(after)).toBe(true);
});

test("AI moves the selected wall with its door and trim, keeping the build guide current", async ({ page }) => {
  const measuredDoor: DoorUnit = {
    frameWidth: 31.5, frameHeight: 81.5, jambDepth: 4.375, sideJamb: 0.625,
    headJamb: 0.625, leafWidth: 30, leafHeight: 80, leafThickness: 1.375, floorGap: 0.5,
    frameOffset: 0, leafOffset: 0, leafDepthOffset: 1.4375, hingeSide: "left", swingFace: "front",
    pinSideOffset: 0.0625, pinFaceOffset: 0.125, travel: 90, purchase: "measured",
  };
  const framed = applyCommand(blank("Wall, door and trim"), { ...parsePrompt(doorAndWindowExample), doorUnit: measuredDoor });
  const wall = framed.sections[0];
  const lined = previewWallDrywall(framed, { wallId: wall.id, stockId: "hd-usg-drywall-half-12", side: "front", floorGap: 0.5 });
  const cased = previewDoorCasing(lined.project, { wallId: wall.id, side: "front", reveal: 0.125, bottomGap: 0 });
  await page.goto("/");
  const ui = workshop(page);
  await ui.importProject(Buffer.from(JSON.stringify(cased.project)));
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) !== null, CURRENT_DRAFT_KEY)).toBe(true);
  const before = await ui.draft();
  expect(before.pieces).toHaveLength(cased.project.pieces.length);
  await ui.chat.locator(".workshop-chat-targets summary").click();
  await ui.chat.getByRole("button", { name: new RegExp(partLabel(before, wall.pieceIds[0])) }).click();
  await ui.send("Move this wall to the right 8 inches.");
  await expect(ui.chat.getByText(/8 in along \+X.*including any mounted parts/)).toBeVisible();
  await ui.apply();
  await expect.poll(async () => (await ui.draft()).sections.find(({ id }) => id === wall.id)?.origin[0]).toBe(wall.origin[0] + 8);
  const after = await ui.draft();
  for (const original of before.pieces) {
    expect(after.pieces.find(({ id }) => id === original.id)?.position).toEqual([original.position[0] + 8, original.position[1], original.position[2]]);
  }
  expect(after.motionPlans).toEqual(before.motionPlans);
  expect(guideIsCurrent(after)).toBe(true);
});

test("fitted cabinet pull revision flags blocked door travel and saves the clear placement", async ({ page }) => {
  await page.goto("/");
  const ui = workshop(page);
  await ui.importProject(await readFile("public/examples/interior/cabinet-doors-with-pulls.yardwork.json"));
  await ui.send("Move the cabinet pulls to 1.5 in from the free edge.");
  await ui.chat.getByRole("button", { name: "Open cabinet pulls" }).click();
  const preview = ui.dialog.getByRole("button", { name: "Preview pull placement" });
  await preview.click();
  await expect(ui.dialog.getByRole("status")).toContainText("possible contact at Existing adjacent cabinet lip");
  await ui.dialog.getByRole("spinbutton", { name: "Pull center from free edge" }).fill("3.5");
  await preview.click();
  await expect(ui.dialog.getByRole("status")).toContainText("The modeled opening and closing paths clear.");
  await ui.dialog.getByRole("button", { name: "Apply pull placement" }).click();
  await expect.poll(async () => (await ui.draft()).sections.find(({ cabinetDoors }) => cabinetDoors)?.cabinetDoors?.pull?.inset).toBe(3.5);
  await ui.handoff(/cabinet doors/i, /hinge/i);
});

test("door casing fits a measured jamb and a wider reveal recovers swing clearance", async ({ page }) => {
  await page.goto("/");
  const ui = workshop(page);
  const framed = applyCommand(blank("Measured hallway opening"), {
    ...parsePrompt(doorAndWindowExample), doorUnit: {
      frameWidth: 31.5, frameHeight: 81.5, jambDepth: 4.375, sideJamb: 0.625, headJamb: 0.625,
      leafWidth: 30, leafHeight: 80, leafThickness: 1.375, floorGap: 0.5, frameOffset: 0, leafOffset: 0,
      leafDepthOffset: 1.4375, hingeSide: "left", swingFace: "front", pinSideOffset: 0.0625,
      pinFaceOffset: 0.125, travel: 125, purchase: "measured",
    },
  });
  const lined = previewWallDrywall(framed, { wallId: framed.sections[0].id, stockId: "hd-usg-drywall-half-12", side: "front", floorGap: 0.5 });
  await ui.importProject(Buffer.from(JSON.stringify(lined.project)));
  await ui.inspector.getByRole("button", { name: "Tools", exact: true }).click();
  await ui.inspector.getByText("Workspace tools", { exact: true }).click();
  await ui.inspector.getByRole("button", { name: "Manage assemblies", exact: true }).click();
  await ui.inspector.getByRole("button", { name: "Plan door casing", exact: true }).click();
  await ui.dialog.getByRole("button", { name: "Preview casing and swing", exact: true }).click();
  await expect(ui.dialog.getByText(/Before casing, the door cleared 125°.*114\.1°/)).toBeVisible();
  await ui.dialog.getByRole("button", { name: "Try 0.3125 in reveal", exact: true }).click();
  await expect(ui.dialog.getByText("The modeled door clears its 125° swing with casing installed.")).toBeVisible();
  await ui.dialog.getByRole("button", { name: "Add door casing", exact: true }).click();
  await expect.poll(async () => (await ui.draft()).sections.find(({ doorCasing }) => doorCasing)?.doorCasing?.reveal).toBe(0.3125);
  await ui.handoff(/Fit Casing/, /pine/i);
});
