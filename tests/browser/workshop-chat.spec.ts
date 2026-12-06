import { expect, test, type Page } from "@playwright/test";
import { Matrix4, Vector3 } from "three";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { bounds, distance, validate } from "../../src/engine";
import { blank, part, sectionParts, uid, type Project, type SectionCommand, type V3 } from "../../src/model";
import { saveMotionPlan } from "../../src/mechanismMotion";
import { applyIdeaPlan, localIdeaPlan } from "../../src/planning";
import { guideIsCurrent } from "../../src/guide";
import { blankProjectCode } from "../../src/projectCodeSchema";
import { partLabel } from "../../src/partLabels";
import { floorReceiverLoadReviews } from "../../src/floorReceiverLoads";
import { backingTransferReviews, saveSharedBackingRestraint } from "../../src/partitionBackingTransfer";
import { subfloorJoistReviews } from "../../src/subfloorJoists";
import { adjacentBackingFixture, checkedHangerReversalFixture, floorWithBackingLoads, hangerReversalFixture, partitionFloorFixture, sharedBackingRestraintFixture } from "../fixtures/partitionFloor";
import { floorBeamBlockingFixture } from "../fixtures/floorBeamBlocking";

const draft = (page: Page) => page.evaluate((key) =>
  JSON.parse(localStorage.getItem(key)!).project as Project, CURRENT_DRAFT_KEY);

async function openProject(page: Page, project: Project) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Import a plan", exact: true }).click();
  await page.getByRole("dialog").locator("input[type=file]").first().setInputFiles({
    name: "chat-test.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function send(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Message workshop chat" }).fill(text);
  await page.getByRole("button", { name: "Send workshop message" }).click();
}

test("Workshop shows backing nail conflicts on a shared joist and saves a higher row", async ({ page }) => {
  const { project, leftId, rightId, sharedId } = adjacentBackingFixture();
  await openProject(page, project);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const block = partLabel(project, leftId), joist = partLabel(project, sharedId);
  await send(page, `Check backing nail conflicts between ${block} and ${joist}`);
  await expect(chat.getByText(new RegExp(`conflicts with the saved backing row ${partLabel(project, rightId)} to ${joist}`))).toBeVisible();
  await chat.getByRole("button", { name: "Open backing nail comparison" }).click();
  const nails = page.locator(`[id="partition-backing-nails-${leftId}/${sharedId}"]`);
  await nails.getByRole("button", { name: "Compare end nail and toe nail paths" }).click();
  await nails.getByLabel("Nail method to review").selectOption("toe-first");
  await nails.getByLabel("Demand at this end (lbf)").fill("45");
  await nails.getByLabel("Adjusted allowable for this entire end (lbf)").fill("100");
  await nails.getByLabel("Connection design and load basis").fill("Synthetic complete connection allowance");
  const save = nails.getByRole("button", { name: "Save backing nail comparison" });
  await expect(save).toBeDisabled();
  await nails.getByLabel("Row height offset from block center (in)").fill("0.5");
  await expect(nails.getByRole("list", { name: "Selected backing nail path details" })).toContainText("0.5 in above the block center");
  await save.click();
  await expect(page.locator(".print-guide")).toContainText("Row center 0.5 in above the block center");
  await expect.poll(async () => (await draft(page)).sections[0].partitionFloorBacking?.find(({ blockId }) => blockId === leftId)?.endNails?.[0].input.rowRiseIn).toBe(0.5);
});

test("Workshop chat opens the backing load transfer and remembers the checked details", async ({ page }) => {
  const { project, record } = floorWithBackingLoads();
  await openProject(page, project);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await send(page, `Trace backing load transfer for ${partLabel(project, record.blockId)}`);
  await chat.getByRole("button", { name: "Open backing load transfer" }).click();
  const details = page.locator(`#partition-backing-transfer-${record.blockId}`);
  await expect(details).toHaveAttribute("open", "");
  await details.getByLabel("Receiving floor service case").selectOption({ label: "Synthetic receiving floor · 10 psf dead + 40 psf live" });
  await details.getByLabel("Basis for adding these loads to the floor case").fill("Equipment load additional to the floor area loading");
  await details.getByLabel(/Point load 1/).selectOption("live");
  await expect(details.getByRole("button", { name: "Save backing load transfer" })).toBeDisabled();
  await details.getByLabel("Distributed 10 lbf").selectOption("dead");
  await details.getByRole("button", { name: "Save backing load transfer" }).click();
  const review = details.getByRole("list", { name: "Backing load transfer review" });
  await expect(review).toContainText("Record the adjusted allowable for the torsional restraint");
  for (const id of record.joistIds) {
    const restraint = details.getByRole("group", { name: `${partLabel(project, id)} torsional restraint` });
    await restraint.getByLabel("Adjusted torsional allowable (lbf·in)").fill("60");
    await restraint.getByLabel("Torsional restraint detail and basis").fill("Synthetic local restraint for this connection");
  }
  await details.getByRole("button", { name: "Save backing load transfer" }).click();
  await expect(review).toContainText("The signed vertical reactions enter the linked floor case");
  await expect(review).toContainText("54.375 lbf·in peak local torsional demand");
  await expect.poll(async () => (await draft(page)).sections[0].partitionFloorBacking?.[0].transfer?.input.restraint.length).toBe(2);
});

test("Workshop compares both directions of a shared backing restraint after live loads cancel", async ({ page }) => {
  const { project, rightId, sharedId } = sharedBackingRestraintFixture();
  await openProject(page, project);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await send(page, `Trace backing load transfer for ${partLabel(project, rightId)}`);
  await expect(chat.getByText(/0 lbf·in with all live load.*50\.625 lbf·in clockwise and 50\.625 lbf·in counterclockwise/)).toBeVisible();
  await chat.getByRole("button", { name: "Open backing load transfer" }).click();
  const transfer = page.locator(`#partition-backing-transfer-${rightId}`);
  const group = transfer.getByRole("group", { name: `Shared restraint on ${partLabel(project, sharedId)}` });
  await group.getByLabel("Clockwise allowable (lbf·in)", { exact: true }).fill("50");
  await group.getByLabel("Counterclockwise allowable (lbf·in)", { exact: true }).fill("60");
  await group.getByLabel("Shared restraint detail and basis").fill("Synthetic shared restraint detail for both blocks");
  await group.getByRole("button", { name: "Save shared restraint" }).click();
  const review = transfer.getByRole("list", { name: "Backing load transfer review" });
  await expect(review).toContainText("The shared joist restraint exceeds a directional allowable");
  await group.getByLabel("Clockwise allowable (lbf·in)", { exact: true }).fill("55");
  await group.getByRole("button", { name: "Save shared restraint" }).click();
  await expect(review).toContainText("The signed vertical reactions enter the linked floor case");
  await expect.poll(async () => (await draft(page)).sharedBackingRestraints?.map(({ input }) => input.clockwiseLbfIn)).toEqual([55]);
  await expect(page.locator(".print-guide")).toContainText("55 lbf·in clockwise and 60 lbf·in counterclockwise");
  await expect(page.locator(".print-guide")).toContainText("Reaction ranges and peak moment include partial live loading across the backing blocks");
});

test("Workshop checks joist uplift caused by partially loaded backing blocks and saves the seat ties", async ({ page }) => {
  const { project, sharedId, sheet } = sharedBackingRestraintFixture("up");
  const group = backingTransferReviews(project)[0].ends.find(({ joistId }) => joistId === sharedId)!.shared!;
  const linked = saveSharedBackingRestraint(project, group.id, { clockwiseLbfIn: 200, counterclockwiseLbfIn: 200,
    basis: "Synthetic shared restraint capacities" });
  await openProject(page, linked);
  await send(page, `Trace the floor load path for ${partLabel(linked, sheet.id)}`);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await expect(chat.getByRole("button", { name: "Open floor load path" })).toBeVisible();
  await expect(page.locator(".print-guide")).toContainText("Up to 3.19 lbf uplift from this joist");
  await expect(page.locator(".print-guide")).toContainText("Resolve the backing load transfer or uplift restraint");
  await send(page, `Check joist uplift for ${partLabel(linked, sharedId)}`);
  const uplift = chat.getByRole("region", { name: "Review joist seat uplift" });
  await expect(uplift).toBeVisible();
  await uplift.getByRole("button", { name: "Open joist uplift check" }).first().click();
  const tie = page.getByRole("group", { name: "Joist uplift tie" });
  await expect(tie).toContainText("3.19 lbf governing uplift");
  const saveTie = async (allowable: string) => {
    await tie.getByLabel("Adjusted uplift allowable (lbf)").fill(allowable);
    await tie.getByLabel("Tie detail and allowable source").fill("Synthetic installed seat detail");
    await tie.getByLabel(/documented tie resists uplift/).check();
    await tie.getByRole("button", { name: "Save joist uplift tie" }).click();
  };
  await saveTie("2");
  await expect(tie).toContainText("The upward reaction exceeds the recorded tie allowable");
  await expect(page.locator(".print-guide")).toContainText("Resolve the backing load transfer or uplift restraint");
  const ties = subfloorJoistReviews(linked)[0].rows.flatMap(({ uplift }) => uplift ?? []);
  for (const { key } of ties) {
    await page.getByLabel("Direct joist seat").selectOption(key);
    await saveTie("10");
    await expect(tie).toContainText("The upward reaction is within the recorded tie comparison");
  }
  await expect.poll(async () => (await draft(page)).floorJoistUpliftEvidence?.map(({ allowableLbf }) => allowableLbf))
    .toEqual(ties.map(() => 10));
  await expect(page.locator(".print-guide")).toContainText(/-3\.19–[\d.]+ lbf by wood seat and documented uplift tie/);
});

test("Workshop checks both directions of a reversing hanger before releasing its beam loads", async ({ page }) => {
  const { project, sharedId } = hangerReversalFixture();
  await openProject(page, project);
  await send(page, `Check hanger uplift for ${partLabel(project, sharedId)}`);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const uplift = chat.getByRole("region", { name: "Review hanger uplift and load reversal" });
  await expect(uplift).toContainText("214.03 lbf peak downward reaction");
  await uplift.getByRole("button", { name: "Open joist uplift check" }).first().click();
  const hanger = page.getByRole("group", { name: "Hanger load reversal" });
  await expect(hanger).toContainText("3.19 lbf governing uplift");
  const save = hanger.getByRole("button", { name: "Save hanger reversal check" });
  const confirm = hanger.getByRole("checkbox", { name: /source covers each loaded direction/ });
  const saveComparison = async (downward: string) => {
    await hanger.getByLabel("Adjusted uplift allowable (lbf)").fill("10");
    await hanger.getByLabel("Adjusted downward allowable (lbf)").fill(downward);
    await hanger.getByLabel("Hanger attachment and allowable source").fill("Synthetic documented hanger reversal");
    await confirm.check();
  };
  await saveComparison("");
  await expect(save).toBeDisabled();
  await hanger.getByLabel("Adjusted downward allowable (lbf)").fill("200");
  await confirm.check();
  await save.click();
  await expect(hanger).toContainText("The downward reaction exceeds the recorded hanger allowable");
  const ties = subfloorJoistReviews(project)[0].rows.flatMap(({ uplift }) => uplift ?? []);
  for (const { key } of ties) {
    await page.getByLabel("Joist support end").selectOption(key);
    await saveComparison("250");
    await save.click();
    await expect(hanger).toContainText("The modeled reactions are within the recorded directional hanger allowables");
  }
  await expect.poll(async () => (await draft(page)).floorJoistUpliftEvidence?.map(({ hangerDownwardLbf }) => hangerDownwardLbf)).toEqual([250, 250]);
  await expect(page.locator(".print-guide")).toContainText("-3.19–214.03 lbf by hanger with documented directional allowables");
});

test("Workshop checks beam roll through two seats and records the member and restraint allowances", async ({ page }) => {
  const { project } = checkedHangerReversalFixture();
  const beam = floorReceiverLoadReviews(project, subfloorJoistReviews(project))[0];
  await openProject(page, project);
  await send(page, `Check beam roll for ${partLabel(project, beam.pieceId)}`);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const result = chat.getByRole("region", { name: "Review beam roll and torsion" });
  await expect(result).toContainText("729.17 lbf·in clockwise");
  await result.getByRole("button", { name: "Open beam roll check" }).click();
  const check = page.locator(".floor-beam-roll-check[open]");
  const member = check.getByLabel("Adjusted beam torsion allowance (lbf·in)");
  const save = check.getByRole("button", { name: "Save beam roll comparison" });
  const confirm = check.getByRole("checkbox", { name: /documented details hold rotation/ });
  await member.fill("300");
  await check.getByLabel("Rotation restraint and member design source").fill("Synthetic combined torsion and bracing design");
  await confirm.check();
  await expect(save).toBeDisabled();
  for (const { supportId } of beam.solution!.supports) {
    const seat = check.getByRole("group", { name: `${partLabel(project, supportId)} · Rotation restraint` });
    await seat.getByRole("checkbox").check();
    await seat.getByLabel("Clockwise roll allowed (lbf·in)", { exact: true }).fill("1000");
    await seat.getByLabel("Counterclockwise roll allowed (lbf·in)", { exact: true }).fill("0");
  }
  await confirm.check();
  await save.click();
  await expect(check).toContainText("The internal beam torque exceeds the documented member allowance");
  await member.fill("1000");
  await confirm.check();
  await save.click();
  await expect(check).toContainText("within the documented allowances for this case");
  await expect(page.locator(".print-guide")).toContainText("Peak internal torque 412.28 lbf·in");
  await expect.poll(async () => (await draft(page)).floorBeamRollEvidence?.[0]?.restraints.length).toBe(2);
});

test("Workshop routes floor beam roll through modeled blocking and its screw group", async ({ page }) => {
  const { project, beamId, seatId, upper, lower, backer, plan } = floorBeamBlockingFixture();
  await openProject(page, project);
  await send(page, `Check beam roll for ${partLabel(project, beamId)}`);
  await page.getByRole("region", { name: "Review beam roll and torsion" }).getByRole("button", { name: "Open beam roll check" }).click();
  const check = page.locator(".floor-beam-roll-check[open]");
  const seat = check.getByRole("group", { name: `${partLabel(project, seatId)} · Rotation restraint` });
  await check.getByLabel("Adjusted beam torsion allowance (lbf·in)").fill("1000");
  await seat.getByRole("checkbox", { name: "This seat prevents beam rotation" }).check();
  await seat.getByLabel("Rotation restraint detail").selectOption("blocking");
  const clockwise = seat.getByRole("group", { name: "Clockwise blocking", exact: true });
  await clockwise.getByRole("checkbox", { name: /^Use blocking on/ }).check();
  await clockwise.getByLabel("Upper blocking face").selectOption(upper.id);
  await clockwise.getByLabel("Lower blocking face").selectOption(lower.id);
  for (const edge of ["Upper", "Lower"]) {
    const block = clockwise.getByRole("group", { name: `${edge} blocking`, exact: true });
    await block.getByLabel("Beam bearing allowable (psi)").fill("200");
    await block.getByLabel("Blocking bearing allowable (psi)").fill("200");
    await block.getByLabel("Attachment path allowable (lbf)").fill("300");
  }
  const upperBlock = clockwise.getByRole("group", { name: "Upper blocking", exact: true });
  await upperBlock.getByRole("checkbox", { name: "Link an SDWS screw group" }).check();
  await upperBlock.getByLabel("Saved lateral screw group case").selectOption(JSON.stringify([plan.id, "Blocking shear"]));
  await upperBlock.getByLabel("Concurrent in-plane moment allowable (lbf·in)").fill("100");
  await upperBlock.getByLabel("Independent out-of-plane moment allowable (lbf·in)").fill("150");
  await upperBlock.getByLabel("Screw stiffness and concurrent moment source").fill("Synthetic concurrent screw and backing source");
  await upperBlock.getByLabel("Independent out-of-plane moment destination").selectOption(backer.id);
  await clockwise.getByRole("group", { name: "Lower blocking", exact: true })
    .getByLabel("Documented attachment destination").selectOption(backer.id);
  await clockwise.getByLabel("Blocking stiffness and attachment source").fill("Synthetic wood bearing and blocking attachment detail");
  await check.getByLabel("Rotation restraint and member design source").fill("Synthetic member and blocking rigidity");
  await check.getByRole("checkbox", { name: /documented details hold rotation/ }).check();
  await check.getByRole("button", { name: "Save beam roll comparison" }).click();
  await expect(check.getByRole("list", { name: "Beam roll comparison" })).toContainText("134.35 lbf calculated shear");
  await expect(check).toContainText("within the documented allowances for this case");
  await expect(page.locator(".print-guide")).toContainText("at the blocking station 4 in");
  await expect.poll(async () => {
    const restraint = (await draft(page)).floorBeamRollEvidence?.[0]?.restraints[0];
    return restraint && "blocking" in restraint ? restraint.blocking.clockwise?.upper.screws?.planId : undefined;
  }).toBe(plan.id);
  await send(page, `Check roll backing for ${partLabel(project, backer.id)}`);
  const result = page.getByRole("region", { name: "Review roll backing loads" });
  await expect(result).toContainText("Moment about X · 0 to 729.17 lbf·in");
  await expect(result).not.toContainText("Force along Z");
  await result.getByRole("button", { name: "Open roll backing check" }).click();
  const onward = page.getByRole("region", { name: "Roll backing members" }).locator(".workshop-check-card[open]");
  const allowable = onward.getByLabel("Moment about X allowable (lbf·in)");
  await allowable.fill("700");
  await onward.getByLabel("Backing member and onward attachment source").fill("Synthetic combined backing and anchor design");
  const confirmBacking = onward.getByRole("checkbox", { name: /source covers the original load locations/ });
  await confirmBacking.check();
  const saveBacking = onward.getByRole("button", { name: "Save roll backing comparison" });
  await saveBacking.click();
  await expect(onward).toContainText("directional limit or the documented concurrent-action limit is exceeded");
  await allowable.fill("800");
  await confirmBacking.check();
  await saveBacking.click();
  await expect(onward).toContainText("combined linked actions are within");
  await expect(page.locator(".print-guide")).toContainText("729.17 lbf·in · 800 lbf·in allowable magnitude");
  await check.getByRole("button", { name: `Open ${partLabel(project, upper.id)} connections` }).click();
  await expect(page.getByRole("region", { name: "Connection review" })).toBeVisible();
});

test("shift-selected boards gain an exact gap and a short board can be placed against a named wall", async ({ page }) => {
  const project = blank("Workshop chat geometry");
  const stepId = project.steps[0].id;
  const generator: SectionCommand = { type: "wall", width: 84, height: 78, depth: 48, spacing: 16 };
  const origin: V3 = [-50, 0, 0], rotation: V3 = [0, Math.PI / 2, 0];
  const members = sectionParts(generator, stepId, "Left wall", origin, rotation);
  const first = part("First loose board", "stud", [1.5, 24, 3.5], [12, 12, 40], stepId, "Loose parts");
  const second = part("Second loose board", "stud", [1.5, 24, 3.5], [24, 12, 40], stepId, "Loose parts");
  project.pieces = [...members, first, second];
  project.sections = [{ id: uid(), name: "Left wall", pieceIds: members.map(({ id }) => id), origin, rotation, generator, recipe: null }];
  await openProject(page, project);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.locator("summary").click();
  await chat.getByRole("button", { name: /First loose board/ }).click();
  await chat.getByRole("button", { name: /Second loose board/ }).click({ modifiers: ["Shift"] });
  await expect(chat.getByText("2 selected", { exact: true })).toBeVisible();
  await chat.getByRole("button", { name: "Clear", exact: true }).click();
  const canvas = page.locator(".canvas-wrap canvas");
  await page.getByRole("button", { name: "Front", exact: true }).click();
  const clickAtPart = async (position: V3, extend = false) => {
    let frame: { width: number; height: number; pose: { projectionMatrix: number[]; matrixWorldInverse: number[] } } | undefined;
    await expect.poll(async () => {
      frame = await canvas.evaluate((element) => {
        const { width, height } = element.getBoundingClientRect();
        const container = element.closest(".canvas-wrap")!;
        const pose = JSON.parse(element.getAttribute("data-workshop-camera") ?? "{}");
        if (!pose.settled || Math.abs((pose.matrixWorldInverse?.[0] ?? 0) - 1) >= 0.001 ||
          Math.abs(container.clientWidth - width) >= 1 || Math.abs(container.clientHeight - height) >= 1 ||
          Math.abs((pose.viewport?.height ?? 0) - height) >= 1 || Math.abs((pose.viewport?.width ?? 0) - width) >= 1)
          return undefined;
        return { width, height, pose };
      });
      return !!frame;
    }).toBe(true);
    const { width, height, pose } = frame!;
    const view = new Matrix4().fromArray(pose.matrixWorldInverse);
    const projection = new Matrix4().fromArray(pose.projectionMatrix);
    const point = new Vector3(...position).divideScalar(12).applyMatrix4(view).applyMatrix4(projection);
    await canvas.click({ position: { x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2 },
      modifiers: extend ? ["Shift"] : [] });
  };
  await clickAtPart(first.position);
  await expect(chat.getByRole("button", { name: /First loose board/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("toolbar", { name: "Selected part tools" })).toBeVisible();
  await clickAtPart(second.position, true);
  await expect(chat.getByText("2 selected", { exact: true })).toBeVisible();
  await send(page, "Add 2 inches of space between these");
  await expect(chat.getByText(/12.5 in of clear spacing/)).toBeVisible();
  expect((await draft(page)).pieces.find(({ id }) => id === second.id)?.position[0]).toBe(24);
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await expect.poll(async () => (await draft(page)).pieces.find(({ id }) => id === second.id)?.position[0]).toBe(26);
  await send(page, "Put a 2x4 attached to the left wall that is only 4 feet long");
  await expect(chat.getByText(/flush against .* in Left wall/)).toBeVisible();
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await expect.poll(async () => (await draft(page)).pieces.length).toBe(project.pieces.length + 1);
  const saved = await draft(page);
  const board = saved.pieces.at(-1)!;
  expect(board.size[1]).toBe(48);
  expect(members.some((member) => distance(board, member) < 0.00001)).toBe(true);
  expect(saved.workspaceChats?.[0].messages.filter(({ role }) => role === "user")).toHaveLength(2);
});

test("Workshop chat clarifies a wall, refines its preview and keeps the applied conversation", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await expect(chat.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Plan an idea", exact: true })).toHaveCount(0);
  await send(page, "Build a framed wall");
  await expect(chat.getByText(/Give both dimensions in feet or inches/)).toBeVisible();
  await send(page, "8 ft wide and 6 ft 6 in tall");
  await expect(page.getByText("Proposal preview", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await send(page, "Make it 2 inches taller");
  await expect(chat.getByText(/80 in high/)).toBeVisible();
  const targets = chat.getByRole("group", { name: "Parts to edit" });
  await chat.locator(".workshop-chat-targets summary").click();
  const studs = targets.getByRole("button", { name: /stud [1-9]/i });
  await studs.first().click();
  await studs.nth(1).click({ modifiers: ["Shift"] });
  await send(page, "Add 2 inches of space between these");
  await expect(chat.getByText(/of clear spacing/)).toBeVisible();
  await chat.getByRole("button", { name: "Apply proposal" }).click();
  await expect(page.getByText("Proposal preview", { exact: true })).toBeHidden();
  await expect.poll(async () => (await draft(page)).workspaceChats?.[0].messages.length).toBe(9);
  const project = await draft(page);
  const [first, second] = project.pieces.filter(({ name }) => /stud [12]$/i.test(name)).map(bounds);
  expect(second.min[0] - first.max[0]).toBeCloseTo(15.75);
  expect(Math.max(...project.pieces.map((piece) => bounds(piece).max[1]))).toBe(80);
  expect(project.workspaceChats?.[0].sectionIds).toEqual(project.sections.map(({ id }) => id));
  await chat.getByRole("button", { name: "New workshop chat" }).click();
  await chat.getByRole("button", { name: "Chat history" }).click();
  await chat.getByRole("button", { name: "Build a framed wall", exact: true }).click();
  await expect(chat.getByText(/Applied the proposal to the workshop.*build guide is updated/)).toBeVisible();
});

test("Workshop chat reviews the actual partition and checks recorded utility grade", async ({ page }) => {
  const project = blank("Partition review browser fixture");
  project.projectCode = {
    ...blankProjectCode(), region: "utah", projectDate: "2026-11-23",
    buildingAuthority: "Building department", authorityBasis: "Synthetic test context",
    work: "new", codePath: "irc", trades: ["building"],
  };
  await openProject(page, project);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  let plannerCalls = 0;
  await page.route("**/api/planner", (route) => {
    plannerCalls++;
    return route.abort();
  });
  await send(page, "Build an interior wall 8 ft wide, 8 ft tall, 24 in on center");
  await expect(chat.getByText(/10 of 10 stud ends meet a plate/)).toBeVisible();
  await send(page, "Is this up to code?");
  await expect(chat.getByText(/Construction review for the current model/)).toBeVisible();
  await send(page, "How should I fasten studs to the plates?");
  await expect(chat.getByText(/End nail before raising/)).toBeVisible();
  await expect(chat.getByText(/Toe nail with plates in place/)).toBeVisible();
  await expect(chat.getByText(/End nailing with 16d common takes 20 nails. Toe nailing with 8d common takes 40 nails/)).toBeVisible();
  await chat.getByRole("button", { name: "Apply proposal" }).click();
  expect(plannerCalls).toBe(0);

  await page.getByRole("button", { name: /^Checks/ }).first().click();
  const partition = page.getByRole("region", { name: "Interior partition framing" });
  await partition.getByText("Wall 1 · Review stud details", { exact: true }).click();
  await partition.getByRole("checkbox", { name: /Interior nonbearing partition/ }).check();
  await partition.getByLabel("Stud grade stamps").selectOption("utility");
  await partition.getByRole("button", { name: "Save partition evidence" }).click();
  await expect(partition.getByText(/exceed the utility-grade exception limits of 16 in/)).toBeVisible();
  await expect.poll(async () => (await draft(page)).sections[0].partitionEvidence?.grade).toBe("utility");
  await expect(page.locator(".print-guide")).toContainText("Toe nail with plates in place");

  await send(page, "Compare stud-to-plate fastening for P001");
  await chat.getByRole("button", { name: "Open stud-to-plate fastening plan" }).click();
  const plan = partition.locator("details[id^=partition-fastening-]");
  await expect(plan).toHaveAttribute("open", "");
  await plan.getByRole("combobox", { name: "Top plate nail and method" }).selectOption("end/16d-common");
  await plan.getByRole("combobox", { name: "Bottom plate nail and method" }).selectOption("toe/8d-common");
  await plan.getByRole("textbox", { name: "Applicable schedule and driving access" }).fill("Synthetic assembly and fastening basis");
  await expect(plan.getByRole("list", { name: "Stud-to-plate nail preview" })).toContainText("Nail takeoff · 10 × 16d common");
  await plan.getByRole("button", { name: "Save stud-to-plate fastening plan" }).click();
  await expect(plan.getByRole("list", { name: "Saved stud-to-plate fastening plan" })).toContainText("20 × 8d common");
  await expect.poll(async () => (await draft(page)).sections[0].partitionNailing?.input.bottom.method).toBe("toe");
  await expect(page.locator(".print-guide")).toContainText("Nail takeoff · 10 × 16d common");

  await partition.getByText("Stud-to-plate joints", { exact: true }).click();
  await partition.getByRole("button", { name: /Full modeled end contact/ }).first().click();
  await expect(page.getByRole("region", { name: "Connection review" })).toBeVisible();
});

test("Workshop compares bottom plate nail rows against the modeled floor and records a backed layout", async ({ page }) => {
  const { project, plate } = partitionFloorFixture();
  await openProject(page, project);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await send(page, `Compare bottom plate fastening for ${partLabel(project, plate.id)}`);
  await expect(chat.getByText(/6 backed marks.*gap exceeds 12 in/)).toBeVisible();
  await chat.getByRole("button", { name: "Open bottom plate fastening check" }).click();
  const check = page.locator("details[id^=partition-floor-fastening-]");
  await expect(check).toHaveAttribute("open", "");
  await check.getByRole("button", { name: "Compare floor nail layouts" }).click();
  const comparison = check.getByRole("list", { name: "Bottom plate nail comparison" });
  await expect(comparison).toContainText("6 backed marks");
  await expect(comparison).toContainText("gap exceeds 12 in");
  await expect(comparison).toContainText("at most 0.797 in");
  await check.getByRole("textbox", { name: "Floor fastening applicability and access" }).fill("Synthetic floor backing and nail access test");
  await check.getByRole("button", { name: "Save bottom plate fastening plan" }).click();
  await expect(check.getByRole("list", { name: "Saved bottom plate fastening plan" })).toContainText("6 backed marks");
  await expect.poll(async () => (await draft(page)).sections[0].partitionFloorFastening?.input.nail).toBe("16d-common");
  await expect(page.locator(".print-guide")).toContainText("modeled reach into the framing");
});

test("Workshop inserts fitted blocking in a proposal and opens the actual end joints after applying", async ({ page }) => {
  const { project, plate } = partitionFloorFixture([4, 20, 52, 68, 76]);
  await openProject(page, project);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await send(page, `Compare bottom plate fastening for ${partLabel(project, plate.id)}`);
  await chat.getByRole("button", { name: "Open bottom plate fastening check" }).click();
  const check = page.locator("details[id^=partition-floor-fastening-]");
  await check.getByRole("button", { name: "Compare floor nail layouts" }).click();
  await check.getByRole("button", { name: "Preview backing blocks" }).click();
  const answer = chat.getByRole("region", { name: "Bottom plate backing" });
  await expect(answer).toContainText("Square cut to 30.5 in");
  await expect(answer).toContainText("Rechecked nail row");
  expect((await draft(page)).sections[0].partitionFloorBacking).toBeUndefined();
  await chat.getByRole("button", { name: "Apply proposal" }).click();
  await expect.poll(async () => (await draft(page)).sections[0].partitionFloorBacking?.length).toBe(1);
  await expect(page.locator(".print-guide")).toContainText("30.5 in floor backing between");
  await send(page, `Compare bottom plate fastening for ${partLabel(project, plate.id)}`);
  await chat.getByRole("button", { name: "Open bottom plate fastening check" }).click();
  const wall = page.getByRole("region", { name: "Interior partition framing" });
  await wall.getByText("Floor backing connections", { exact: true }).click();
  await wall.getByRole("button", { name: /^Review P\d+ to P\d+$/ }).first().click();
  await expect(page.getByRole("region", { name: "Connection review" })).toBeVisible();

  const built = await draft(page);
  const record = built.sections[0].partitionFloorBacking![0];
  const joistId = record.joistIds[0];
  await send(page, `Compare backing nails between ${partLabel(built, record.blockId)} and ${partLabel(built, joistId)}`);
  await chat.getByRole("button", { name: "Open backing nail comparison" }).click();
  const nails = page.locator(`[id="partition-backing-nails-${record.blockId}/${joistId}"]`);
  await nails.getByRole("button", { name: "Compare end nail and toe nail paths" }).click();
  await expect(nails.getByRole("list", { name: "Backing nail method comparison" })).toContainText("1.53775 in modeled receiving penetration");
  await nails.getByRole("combobox", { name: "Nail method to review" }).selectOption("toe-first");
  await nails.getByRole("spinbutton", { name: "Demand at this end (lbf)" }).fill("70");
  await nails.getByRole("spinbutton", { name: "Adjusted allowable for this entire end (lbf)" }).fill("100");
  await nails.getByRole("textbox", { name: "Connection design and load basis" }).fill("Synthetic 100 lbf adjusted allowable for the whole nail group");
  await nails.getByRole("button", { name: "Save backing nail comparison" }).click();
  await expect(nails.getByRole("list", { name: "Saved backing nail comparison" })).toContainText("70% used");
  await expect.poll(async () => (await draft(page)).sections[0].partitionFloorBacking?.[0].endNails?.[0].input.method).toBe("toe-first");
  await expect(page.locator(".print-guide")).toContainText("70 lbf lateral demand versus 100 lbf adjusted allowable");

  await nails.getByLabel("Vertical spacing (in)").fill("1");
  const methods = nails.getByRole("list", { name: "Backing nail method comparison" });
  await expect(methods).toContainText("1 in across-grain pitch versus 1.31 in recommended");
  await expect(nails.getByRole("button", { name: "Save backing nail comparison" })).toBeDisabled();
  await nails.getByRole("checkbox", { name: "Prebore the head-side member" }).check();
  await nails.getByLabel("Side-member pilot diameter (in)").fill("0.1");
  await nails.getByLabel("Backing block specific gravity (G)").fill("0.50");
  await nails.getByLabel("Joist specific gravity (G)").fill("0.42");
  await expect(methods).toContainText("exceeds the 0.09825 in NDS limit");
  await expect(nails.getByRole("button", { name: "Save backing nail comparison" })).toBeDisabled();
  await nails.getByLabel("Side-member pilot diameter (in)").fill("0.09375");
  await expect(methods).toContainText("1 in across-grain pitch versus 0.655 in recommended");

  await nails.getByRole("checkbox", { name: "Calculate the 2018 NDS nail yield limit" }).check();
  await expect(nails.getByRole("button", { name: "Save backing nail comparison" })).toBeDisabled();
  await nails.getByLabel("Documented nail bending yield strength (psi)").fill("100000");
  await nails.getByLabel("Product of remaining applicable ASD factors").fill("0.55");
  await expect(methods).toContainText("65.54 lbf sum of individual yield allowables");
  await expect(methods).toContainText("81.19 lbf sum of individual yield allowables");
  await nails.getByRole("button", { name: "Save backing nail comparison" }).click();
  await expect(nails.getByRole("list", { name: "Saved backing nail comparison" })).toContainText("81.19 lbf sum of individual yield allowables");
  await expect(page.locator(".print-guide")).toContainText("0.09375 in pilot");
  await expect(page.locator(".print-guide")).toContainText("70 lbf lateral demand versus 81.1939 lbf adjusted allowable");
  await send(page, `Check backing nail spacing between ${partLabel(built, record.blockId)} and ${partLabel(built, joistId)}`);
  await expect(chat.getByText(/1 in across-grain pitch versus 0\.655 in recommended/).first()).toBeVisible();
  await expect(chat.getByText(/65\.54 lbf sum of individual yield allowables/).first()).toBeVisible();

  await send(page, `Check backing block loads for ${partLabel(built, record.blockId)}`);
  await chat.getByRole("button", { name: "Open block load case" }).click();
  const block = page.locator(`[id="partition-backing-load-${record.blockId}"]`);
  await block.getByRole("textbox", { name: "Block load case name" }).fill("Vertical service case");
  await block.getByRole("textbox", { name: "Concurrent block load basis" }).fill("Synthetic load through the block center plane");
  await block.getByRole("spinbutton", { name: "Distributed downward load including block weight (lbf)" }).fill("10");
  await block.getByRole("spinbutton", { name: "Distance from first joist face (in)" }).fill("7.625");
  await block.getByRole("spinbutton", { name: "Point force (lbf)" }).fill("90");
  await block.getByRole("button", { name: "Calculate block reactions" }).click();
  const reactions = block.getByRole("list", { name: "Backing block reaction preview" });
  await expect(reactions).toContainText("72.5 lbf upward reaction");
  await expect(reactions).toContainText("27.5 lbf upward reaction");
  await block.getByRole("button", { name: "Save block load case" }).click();
  await expect(block.getByRole("list", { name: "Saved backing block load case" })).toContainText("Vertical service case");

  await nails.getByRole("checkbox", { name: "Use the saved block reaction" }).check();
  await nails.getByRole("button", { name: "Save backing nail comparison" }).click();
  await expect(nails.getByRole("list", { name: "Saved backing nail comparison" })).toContainText("72.5 lbf lateral demand");
  await expect(page.locator(".print-guide")).toContainText("72.5 lbf lateral demand versus 81.1939 lbf adjusted allowable");
});

test("the workshop remembers a shelf unit clarification even when the model repeats its question", async ({ page }) => {
  const prompts: string[] = [];
  await page.route("**/api/planner", (route) => {
    const payload = route.request().postDataJSON();
    prompts.push(payload.prompt);
    return route.fulfill({ json: { plan: {
      title: "Confirm the measurement units",
      summary: "Answer the planning questions before build geometry can be proposed.",
      assumptions: [],
      questions: ["Are those measurements in inches or feet?"],
      suggestions: [],
      modules: [],
      structures: [],
    } } });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await send(page, "A 4 by 4 shelf for little storage containers that are about 1 foot by 1 foot. Some have doors and some dont");
  await expect(chat.getByText(/Are those measurements in inches or feet/)).toBeVisible();
  await send(page, "The 4 by 4 are in feet, the 1 by 1 is feet as well");
  await expect(chat.getByText(/48 in wide × 48 in tall × 20 in deep/)).toBeVisible();
  await expect(chat.getByText(/Are those measurements in inches or feet/)).toHaveCount(1);
  await expect(chat.getByRole("button", { name: "Apply proposal" })).toBeEnabled();
  expect(prompts[1]).toContain("4 ft by 4 ft shelf");
  expect(prompts[1]).toContain("1 ft by 1 ft");
  expect(prompts[1]).not.toContain("are in feet");
});

const binShelf = "A 4 by 4 foot shelf for little storage containers that are about 1 foot by 1 foot. Some have doors and some dont";

test("an existing shelf gets a supported repair, screw counts and a ready guide", async ({ page }) => {
  const original = applyIdeaPlan(blank("Existing bin shelf"), localIdeaPlan({ prompt: binShelf }));
  expect(original.fastenerPlans).toHaveLength(0);
  await openProject(page, original);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("button", { name: "Part", exact: true })).toHaveCount(0);
  await expect(inspector.getByRole("button", { name: "Sections", exact: true })).toHaveCount(0);
  await inspector.getByRole("button", { name: "Preview shelf supports and screws" }).click();
  await expect(page.getByRole("complementary", { name: "Workshop chat" })).toContainText(/30 provisional screw locations/);
  await inspector.getByRole("button", { name: "List", exact: true }).click();
  const list = inspector.getByRole("table");
  await expect(list.getByText("24 screws", { exact: true })).toBeVisible();
  await expect(list.getByText("6 screws", { exact: true })).toBeVisible();
  await expect(inspector.getByRole("button", { name: "Export shopping list" })).toBeHidden();
  await inspector.getByRole("button", { name: "Guide", exact: true }).click();
  await inspector.getByRole("button", { name: "Apply and generate guide" }).click();
  await expect(inspector.getByRole("button", { name: "Read booklet" })).toBeVisible();
  await expect.poll(async () => (await draft(page)).fastenerPlans.length).toBe(30);
  const saved = await draft(page);
  expect(saved.pieces.filter(({ designRole }) => designRole?.startsWith("shelf-bearing-block-"))).toHaveLength(12);
  expect(saved.fastenerPlans.every(({ measurements, locations }) => measurements.surfaceToTipDepth === null && locations[0]?.entranceLocal)).toBe(true);
  expect(validate(saved).filter(({ id, severity }) => severity !== "info" && /^(collision|floating|panel-floor-bearing)/.test(id))).toEqual([]);
  expect(guideIsCurrent(saved)).toBe(true);
});

test("the four-tab inspector has a simpler tool list and Home Depot materials", async ({ page }) => {
  const project = applyIdeaPlan(blank("Tool list"), localIdeaPlan({ prompt: binShelf }));
  await openProject(page, project);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Tools", exact: true }).click();
  await expect(inspector.getByRole("heading", { name: "Tools for this build" })).toBeVisible();
  await expect(inspector.getByText(/Lowe.s/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Add 2 × 4 framing lumber", exact: true }).click();
  await expect(page.getByRole("dialog").getByText(/Lowe.s/i)).toHaveCount(0);
});

test("a work zone request previews a connected twelve-member wood perimeter before applying", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await send(page, "I want a work zone with a wood frame around the whole thing");
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await expect(chat.getByText(/What width, depth and height/)).toBeVisible();
  await send(page, "8 × 10 × 7 ft");
  await expect(chat.getByText(/four 2×4 corner posts and eight perimeter rails/)).toBeVisible();
  await expect(page.getByText("Proposal preview", { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate((key) =>
    JSON.parse(localStorage.getItem(key) ?? "null")?.project.pieces.length, CURRENT_DRAFT_KEY)).toBe(0);
  await send(page, "Apply the proposal");
  await expect.poll(async () => (await draft(page)).pieces.length).toBe(12);
  const applied = await draft(page);
  expect(applied.workZone).toEqual({ width: 96, depth: 120, height: 84 });
  expect(applied.sections[0].pieceIds).toHaveLength(12);
  for (const piece of applied.pieces) {
    const neighbors = applied.pieces.filter((member) => member.id !== piece.id && distance(piece, member) < 1e-6);
    expect(neighbors.length).toBeGreaterThanOrEqual(2);
  }
});

test("project actions wrap on a phone and New project opens an empty canvas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openProject(page, { ...blank("Prior draft"), workZone: { width: 96, depth: 96, height: 96 } });
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const backup = dialog.getByRole("link", { name: "Download workshop backup" });
  await expect(backup).toBeVisible();
  const backupBox = (await backup.boundingBox())!;
  const dialogBox = (await dialog.boundingBox())!;
  expect(backupBox.x + backupBox.width).toBeLessThanOrEqual(dialogBox.x + dialogBox.width);
  expect(backupBox.x + backupBox.width).toBeLessThanOrEqual(390);
  await dialog.getByRole("button", { name: "New project" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Untitled project", exact: true })).toBeVisible();
  await expect.poll(async () => (await draft(page)).workZone).toBeNull();
  await page.getByRole("button", { name: "Import a plan", exact: true }).click();
  await expect(page.getByRole("option", { name: /inventory snapshot/i })).toHaveCount(0);
});

test("a selected hinged door animates open and closed without changing the saved pose", async ({ page }) => {
  const project = blank("Door quick controls");
  const door = part("Cabinet door", "plywood", [24, 30, 0.75], [12, 20, 0], project.steps[0].id, "Cabinet");
  const swing = saveMotionPlan({ ...project, pieces: [door] }, { label: door.name, memberIds: [door.id],
    mechanism: { kind: "hinge", axis: [0, 1, 0], pivot: [0, 20, 0], travel: 90 } });
  await openProject(page, swing.project);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.locator(".workshop-chat-targets summary").click();
  await chat.getByRole("button", { name: /Cabinet door/ }).click();
  await page.getByRole("toolbar", { name: "Selected part tools" }).getByRole("button", { name: "Open door" }).click();
  const preview = page.getByTestId("motion-preview-label");
  await expect(preview).toHaveAttribute("data-pose", "90");
  await page.getByRole("group", { name: "Door motion" }).getByRole("button", { name: "Close door" }).click();
  await expect(preview).toHaveAttribute("data-pose", "0");
  expect((await draft(page)).pieces[0].position).toEqual(door.position);
});

test("focus expands the model and Add keeps the inspector and chat in place", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const viewport = page.locator(".canvas-wrap");
  const original = (await viewport.boundingBox())!;
  await page.getByRole("button", { name: "Focus workspace" }).click();
  await expect(page.getByRole("complementary", { name: "Workshop chat" })).toBeHidden();
  await expect(page.getByRole("complementary", { name: "Inspector" })).toBeHidden();
  await expect.poll(async () => (await viewport.boundingBox())!.width).toBeGreaterThan(original.width);
  await expect.poll(async () => (await viewport.boundingBox())!.height).toBeGreaterThan(original.height);
  await page.getByRole("button", { name: "Exit focus mode" }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Add 2 × 4 framing lumber", exact: true }).click();
  const picker = page.getByRole("dialog");
  await expect(picker).toBeVisible();
  const area = (await viewport.boundingBox())!;
  const card = (await picker.boundingBox())!;
  expect(card.x).toBeGreaterThanOrEqual(area.x);
  expect(card.x + card.width).toBeLessThanOrEqual(area.x + area.width);
  await picker.getByRole("button", { name: "Place material", exact: true }).click();
  await expect(picker).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Checks/ })).toHaveClass("active");
  await expect(page.getByRole("complementary", { name: "Workshop chat" })).toBeVisible();
});
