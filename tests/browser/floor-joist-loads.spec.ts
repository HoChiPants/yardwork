import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { applyCommand, blank, part, projectSchema, sectionParts, uid, type Project, type SectionCommand, type V3 } from "../../src/model";
import { floorBaseConnections } from "../../src/floorBaseConnections";
import { floorHangerFit, saveFloorHangerPlan } from "../../src/floorHangerPlans";
import { fittingBaseBoards } from "../../src/homeDepotTreatedLumber";
import { partLabel } from "../../src/partLabels";
import { saveSubfloorJoists } from "../../src/subfloorJoists";
import { openAssemblies } from "./workshopNavigation";

test("review a proposed joist bore in the cut editor and find it from Workshop chat", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const joist = sample.pieces.find(({ name }) => name === "Joist 2")!;
  const label = partLabel(sample, joist.id);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "floor-cuts.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sample)),
  });
  await expect(dialog).toHaveCount(0);

  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  async function ask(prompt: string) {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(prompt);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  }
  await ask(`Check joist holes for ${label}`);
  await chat.getByRole("button", { name: "Open joist", exact: true }).click();
  await page.getByRole("button", { name: "Cut / resize stock", exact: true }).click();
  await dialog.getByRole("button", { name: "Round opening", exact: true }).click();
  const draft = dialog.getByRole("region", { name: "Proposed joist cut review" });
  await expect(draft).toContainText("Within modeled cut limits");
  await dialog.getByRole("spinbutton", { name: "Opening diameter", exact: true }).fill("3");
  await expect(draft).toContainText("Cut limit exceeded");
  await expect(draft).toContainText("diameter 3 in · maximum 2.41667 in");
  await dialog.getByRole("button", { name: "Apply round opening", exact: true }).click();
  await expect(dialog).toBeHidden();
  await ask(`Check joist cuts for ${label}`);
  await expect(chat.getByText(`${label} · Cut limit exceeded`, { exact: true })).toBeVisible();
  await chat.getByRole("button", { name: "Inspect joist cuts", exact: true }).click();
  await expect(page.getByRole("region", { name: "Modeled joist cut review" })).toContainText("Resolve the joist cut review before cutting.");
  await page.getByRole("button", { name: "Cut / resize stock", exact: true }).click();
  await dialog.getByRole("button", { name: "Rectangular cut", exact: true }).click();
  await dialog.getByRole("spinbutton", { name: "Start from −Y edge", exact: true }).fill("5.25");
  await dialog.getByRole("spinbutton", { name: "Start from −Z edge", exact: true }).fill("4");
  await dialog.getByRole("spinbutton", { name: "Cut size along Z", exact: true }).fill("2");
  await expect(draft).toContainText("Top notch 1 from 4 in to 6 in along the stock has depth 2 in · maximum 1.20833 in");
});

test("Workshop chat opens a floor load review and reports saved reactions and their receiving supports", async ({ page }) => {
  await page.goto("/");
  const sampleURL = "/examples/flooring/subfloor.yardwork.json";
  const sample = projectSchema.parse(await (await page.request.get(sampleURL)).json());
  const panelId = sample.subfloorChecks![0];
  const pieces = sample.pieces.map((piece) => ({
    ...piece,
    position: [piece.position[0], piece.position[1] + 15.25, piece.position[2]] as V3,
    ...(piece.name.startsWith("Joist ") ? { size: [1.5, 7.25, 120] as V3, cutStock: null } : {}),
  }));
  for (const x of [-60.75, 60.75]) {
    pieces.push(part("Full-depth rim", "two-eight", [1.5, 7.25, 74], [x, 18.875, 0], sample.steps[0].id, "Floor framing"));
  }
  for (const x of [-59.25, 59.25]) {
    pieces.push(part("Receiving timber", "two-eight", [1.5, 7.25, 74], [x, 11.625, 0], sample.steps[0].id, "Bearing"));
    for (const z of [-35.5, 35.5]) {
      pieces.push(part("End bearing block", "two-six", [1.5, 8, 3], [x, 4, z], sample.steps[0].id, "Bearing"));
    }
  }
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "floor-load-review.yardwork.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...sample, pieces })),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const send = async () => {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check joist loads");
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  };
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Trace the floor load path");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await chat.getByRole("button", { name: "Open floor load path" }).click();
  const pathPanel = page.getByRole("region", { name: "Floor load path", exact: true });
  const path = pathPanel.getByRole("list", { name: "Floor load path checks" });
  await expect(path).toContainText("Joist spans and reactions · Needs evidence");
  await expect(path).toContainText("Joist-end rotation restraint · Needs evidence");
  await path.getByRole("button", { name: "Open joist restraint check" }).click();
  const restraint = dialog.locator("details[data-joist-restraint]");
  await expect(restraint.getByRole("status")).toContainText("Full-depth rim or header");
  await restraint.getByRole("textbox", { name: "Restraint detail and fastening source" }).fill("Synthetic rim attachment S-8");
  const saveRestraint = restraint.getByRole("button", { name: "Save joist restraint detail" });
  await expect(saveRestraint).toBeDisabled();
  await restraint.getByRole("checkbox", { name: /detail covers joist rotation restraint/ }).check();
  await saveRestraint.click();
  await expect(restraint.getByRole("status")).toContainText("The attachment detail is recorded for this geometry.");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)
    .project.floorJoistRestraintEvidence?.[0]?.source, CURRENT_DRAFT_KEY)).toBe("Synthetic rim attachment S-8");
  await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check joist restraint");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/Restraint basis · Synthetic rim attachment S-8/)).toBeVisible();
  await path.getByRole("button", { name: "Open joist bearing and loads" }).click();
  await expect(dialog.getByText("Joist bearing and span", { exact: true })).toBeVisible();
  await dialog.getByRole("spinbutton", { name: "Unfactored live load (psf)" }).fill("40");
  await dialog.getByRole("spinbutton", { name: "Unfactored dead load including joists (psf)" }).fill("20");
  await dialog.getByRole("spinbutton", { name: "Loaded width per joist (in)" }).fill("24");
  await dialog.getByRole("textbox", { name: "Load and width source" }).fill("Synthetic browser scenario");
  await dialog.getByRole("button", { name: "Save and calculate joist loads" }).click();

  const results = dialog.getByRole("list", { name: "Joist load estimates" });
  await expect(results).toContainText("600 lbf to");
  await expect(results).toContainText("2400 lbf from 4 joist ends in this review");
  await expect(results).toContainText("→ modeled floor");
  await expect.poll(() => page.evaluate(({ key, id }) => JSON.parse(localStorage.getItem(key)!)
    .project.subfloorJoistPlans?.find(({ panelId }: { panelId: string }) => panelId === id)?.load?.livePsf,
  { key: CURRENT_DRAFT_KEY, id: panelId })).toBe(40);

  await dialog.getByText("Check direct joist seats", { exact: true }).click();
  const joistSeats = dialog.locator("details[data-joist-seats]");
  const seatPicker = joistSeats.getByRole("combobox", { name: "Direct joist seat" });
  await seatPicker.selectOption({ index: 1 });
  const savedSeat = await seatPicker.inputValue();
  await joistSeats.getByRole("spinbutton", { name: "Joist direct-bearing allowable, perpendicular to grain (psi)" }).fill("300");
  await joistSeats.getByRole("spinbutton", { name: "Support direct-bearing allowable, perpendicular to grain (psi)" }).fill("240");
  await joistSeats.getByRole("textbox", { name: "Direct-bearing design source" }).fill("Synthetic joist bearing S-7");
  const saveJoistSeat = joistSeats.getByRole("button", { name: "Save bearing limits" });
  await expect(saveJoistSeat).toBeDisabled();
  await joistSeats.getByRole("checkbox", { name: /adjusted limits cover the actual wood grades/ }).check();
  await saveJoistSeat.click();
  await expect(joistSeats.getByRole("list", { name: "Joist seat bearing comparison" }))
    .toContainText("Support perpendicular to grain · 240 psi allowable · Exceeds limit");

  await dialog.getByRole("button", { name: /^Inspect support P/ }).first().click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("toolbar", { name: "Selected part tools" })).toContainText("Receiving timber");
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check joist bearing");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/Support perpendicular to grain · 240 psi allowable · Exceeds limit/)).toBeVisible();
  await chat.getByRole("button", { name: "Open joist seat check" }).nth(1).click();
  await expect(seatPicker).toHaveValue(savedSeat);
  await expect(joistSeats.getByRole("list", { name: "Joist seat bearing comparison" })).toContainText("Synthetic joist bearing S-7");
  await dialog.getByRole("button", { name: /^Inspect support P/ }).first().click();
  await expect(dialog).toHaveCount(0);
  await send();
  await expect(chat.getByText(/Largest end reaction 600 lbf/)).toBeVisible();
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check header loads");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/Peak bending moment 1187\.5 lbf·ft/)).toHaveCount(2);
  await chat.getByRole("button", { name: "Open receiving member check" }).first().click();
  const receiving = page.getByRole("region", { name: "Loads on receiving members" });
  const checked = receiving.locator(".workshop-check-card[open]");
  await expect(checked).toContainText("2400 lbf from 4 joists");
  await expect(checked).toContainText("1200 lbf downward · 266.67 psi average bearing demand");
  await expect(checked).toContainText("600 lbf by wood bearing");
  await checked.getByText("Check beam strength and deflection", { exact: true }).click();
  await checked.getByRole("textbox", { name: "Grade stamp or product designation" }).fill("Synthetic 2×8 grade stamp");
  await checked.getByRole("spinbutton", { name: "Adjusted allowable bending stress (psi)" }).fill("900");
  await checked.getByRole("spinbutton", { name: "Adjusted allowable shear stress (psi)" }).fill("200");
  await checked.getByRole("spinbutton", { name: "Applicable modulus of elasticity E (psi)" }).fill("1600000");
  await checked.getByRole("spinbutton", { name: "Beam self-weight (lbf/ft)" }).fill("3");
  await checked.getByRole("textbox", { name: "Beam design source and applicable conditions" }).fill("Synthetic design S-2");
  const saveBeam = checked.getByRole("button", { name: "Save beam design values" });
  await expect(saveBeam).toBeDisabled();
  await checked.getByRole("checkbox", { name: /inputs apply to this single solid rectangular member/ }).check();
  await saveBeam.click();
  const beam = checked.getByRole("list", { name: "Beam design comparisons" });
  await expect(beam).toContainText(/Bending stress.+900 psi adjusted allowable · Exceeds limit/);
  await expect(beam).toContainText("1209.25 lbf at the start seat and 1209.25 lbf at the far seat");
  await expect(beam).toContainText("2021 IRC floor L/360 reference");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)
    .project.floorBeamEvidence?.[0]?.source, CURRENT_DRAFT_KEY)).toBe("Synthetic design S-2");
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check beam capacity");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/Bending stress.+900 psi adjusted allowable · Exceeds limit/)).toBeVisible();
  const seatTitle = checked.getByText(/^Start wood seat · P/);
  await seatTitle.click();
  const seat = checked.locator('details[id^="floor-seat-"]').filter({ has: page.getByText(/^Start wood seat · P/) });
  await seat.getByRole("spinbutton", { name: "Beam direct-bearing allowable, perpendicular to grain (psi)" }).fill("267.5");
  await seat.getByRole("spinbutton", { name: "Support direct-bearing allowable, parallel to grain (psi)" }).fill("300");
  await seat.getByRole("textbox", { name: "Direct-bearing design source" }).fill("Synthetic direct wood S-4");
  const saveSeat = seat.getByRole("button", { name: "Save bearing limits" });
  await expect(saveSeat).toBeDisabled();
  await seat.getByRole("checkbox", { name: /adjusted limits cover the actual wood grades/ }).check();
  await saveSeat.click();
  const pressure = seat.getByRole("list", { name: "Wood bearing comparison" });
  await expect(pressure).toContainText("268.72 psi average bearing demand");
  await expect(pressure).toContainText("Beam perpendicular to grain · 267.5 psi allowable · Exceeds limit");
  await expect(pressure).toContainText("Support parallel to grain · 300 psi allowable");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)
    .project.floorSeatEvidence?.[0]?.source, CURRENT_DRAFT_KEY)).toBe("Synthetic direct wood S-4");
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check beam bearing");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/Beam perpendicular to grain.+267.5 psi allowable · Exceeds limit/)).toBeVisible();
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check post buckling");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await chat.getByRole("button", { name: "Open floor post check" }).first().click();
  const posts = page.getByRole("region", { name: "Floor post compression and buckling" });
  const post = posts.locator(".workshop-check-card[open]");
  await expect(post).toContainText(/1209\.[23] lbf from 1 receiving member/);
  await post.getByRole("textbox", { name: "Post species and grade stamp" }).fill("Synthetic sawn wood post");
  await post.getByRole("spinbutton", { name: "Adjusted compression before column stability (psi)" }).fill("250");
  await post.getByRole("spinbutton", { name: "Adjusted stability modulus E′min (psi)" }).fill("450000");
  await post.getByRole("spinbutton", { name: "Effective length for buckling along section width (in)" }).fill("8");
  await post.getByRole("spinbutton", { name: "Effective length for buckling along section depth (in)" }).fill("8");
  await post.getByRole("spinbutton", { name: "Post self-weight (lbf)" }).fill("2");
  await post.getByRole("textbox", { name: "Post design and restraint source" }).fill("Synthetic restraint detail S-5");
  const savePost = post.getByRole("button", { name: "Save post design values" });
  await expect(savePost).toBeDisabled();
  await post.getByRole("checkbox", { name: /values apply to the installed single sawn wood post/ }).check();
  await savePost.click();
  await expect(post.getByRole("list", { name: "Post compression comparison" })).toContainText(
    "The recorded axial demand exceeds the calculated column limit.");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)
    .project.floorPostEvidence?.[0]?.source, CURRENT_DRAFT_KEY)).toBe("Synthetic restraint detail S-5");
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check post connections");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await chat.getByRole("button", { name: "Open post connection check" }).first().click();
  const postJoint = post.locator('details[id^="floor-post-connection-"][open]');
  await postJoint.getByRole("textbox", { name: "Connector or designed attachment" }).fill("Synthetic post cap and specified fasteners");
  await postJoint.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic joint load detail S-9");
  await postJoint.getByRole("textbox", { name: "Load case name" }).fill("Synthetic wind case");
  await postJoint.getByRole("spinbutton", { name: "Uplift demand (lbf)" }).fill("120");
  await postJoint.getByRole("spinbutton", { name: "Lateral along post width demand (lbf)" }).fill("-80");
  await postJoint.getByRole("spinbutton", { name: "Uplift allowance (lbf)" }).fill("200");
  await postJoint.getByRole("spinbutton", { name: "Lateral along post width allowance (lbf)" }).fill("160");
  await postJoint.getByRole("combobox", { name: "Interaction for simultaneous actions" }).selectOption("linear");
  const saveConnection = postJoint.getByRole("button", { name: "Save post connection comparison" });
  await expect(saveConnection).toBeDisabled();
  await postJoint.getByRole("checkbox", { name: /source covers the entered load directions/ }).check();
  await saveConnection.click();
  await expect(postJoint.getByRole("list", { name: "Post connection comparison" })).toContainText("Linear interaction 110%");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)
    .project.floorPostConnectionEvidence?.[0]?.source, CURRENT_DRAFT_KEY)).toBe("Synthetic joint load detail S-9");
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check footing");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await chat.getByRole("button", { name: "Open footing check" }).first().click();
  const footing = post.locator('details[id^="floor-footing-"][open]');
  await footing.getByRole("spinbutton", { name: "Footing width (in)", exact: true }).fill("16");
  await footing.getByRole("spinbutton", { name: "Footing length (in)", exact: true }).fill("16");
  await footing.getByRole("spinbutton", { name: "Footing thickness (in)", exact: true }).fill("8");
  await footing.getByRole("spinbutton", { name: "Centered bearing contact width (in)" }).fill("3");
  await footing.getByRole("spinbutton", { name: "Centered bearing contact length (in)" }).fill("3");
  await footing.getByRole("spinbutton", { name: "Concrete unit weight (lb/ft³)" }).fill("150");
  await footing.getByRole("spinbutton", { name: "Other permanent load on this footing (lbf)" }).fill("100");
  await footing.getByRole("spinbutton", { name: "Documented gross allowable soil pressure (psf)" }).fill("800");
  await footing.getByRole("textbox", { name: "Footing and soil source" }).fill("Synthetic soil and footing S-6");
  await footing.getByRole("combobox", { name: "Footing location and depth method" }).selectOption("exterior-below-frost");
  await footing.getByRole("spinbutton", { name: "Footing bottom below undisturbed ground (in)" }).fill("10");
  await footing.getByRole("spinbutton", { name: "Footing bottom below finished grade (in)" }).fill("28");
  await footing.getByRole("spinbutton", { name: "Local minimum depth below finished grade (in)" }).fill("30");
  await footing.getByRole("textbox", { name: "Local depth or alternate frost method source" }).fill("Synthetic jurisdiction site sheet");
  const saveFooting = footing.getByRole("button", { name: "Save footing and soil inputs" });
  await expect(saveFooting).toBeDisabled();
  await footing.getByRole("checkbox", { name: /centered, level isolated footing for this post/ }).check();
  await saveFooting.click();
  const soil = footing.getByRole("list", { name: "Footing and soil comparison" });
  await expect(soil).toContainText("Gross pressure exceeds the documented soil allowance.");
  await expect(soil).toContainText("28 in below finished grade vs 30 in local minimum");
  await expect(soil).toContainText("shallower than the 12 in reference below undisturbed ground");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)
    .project.floorFootingEvidence?.[0]?.siteSource, CURRENT_DRAFT_KEY)).toBe("Synthetic soil and footing S-6");
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Trace the floor load path");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await chat.getByRole("button", { name: "Open floor load path" }).last().click();
  await expect(path).toContainText("Joist-to-beam connections · Exceeds a checked limit");
  await expect(path).toContainText("Gross pressure exceeds the documented soil allowance.");
  await expect(path).toContainText("At least one recorded case exceeds the entered joint limits.");
  await path.getByRole("button", { name: "Open footing check" }).first().click();
  await expect(soil).toBeVisible();
  await checked.getByRole("button", { name: "Inspect receiving member" }).click();
  await expect(page.getByRole("toolbar", { name: "Selected part tools" })).toContainText("Receiving timber");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: /^Build guide Markdown/ }).click();
  const guide = await readFile((await (await download).path())!, "utf8");
  expect(guide).toContain("Synthetic browser scenario");
  expect(guide).toContain("Loads on receiving members");
  expect(guide).toContain("## Floor load path");
  expect(guide).toContain("Synthetic rim attachment S-8");
  expect(guide).toContain("Joist-to-beam connections · Exceeds a checked limit");
  expect(guide).toContain("Peak bending moment 1187.5 lbf·ft");
  expect(guide).toContain("Synthetic design S-2");
  expect(guide).toContain("Synthetic joist bearing S-7");
  expect(guide).toContain("Synthetic direct wood S-4");
  expect(guide).toContain("Synthetic restraint detail S-5");
  expect(guide).toContain("Synthetic joint load detail S-9");
  expect(guide).toContain("Linear interaction 110%");
  expect(guide).toContain("Synthetic soil and footing S-6");
  expect(guide).toContain("28 in below finished grade vs 30 in local minimum");
  expect(guide).toContain("Buckling-adjusted allowable");
  expect(guide).toContain("268.72 psi average bearing demand");
  expect(guide).toContain("2021 IRC floor L/360 reference");
  expect(guide).toContain("266.67 psi average bearing demand");
  await expect(page.locator(".subfloor-joists-print")).toContainText("2400 lbf from 4 joist ends");
});

test("Workshop chat compares middle support, bearing and continuous joist strength", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const panelId = sample.subfloorChecks![0];
  const pieces = sample.pieces.map((piece) => ({ ...piece,
    position: [piece.position[0], piece.position[1] + 15.25, piece.position[2]] as V3,
    ...(piece.name.startsWith("Joist ") ? { size: [1.5, 7.25, 120] as V3, cutStock: null } : {}),
  }));
  const beams = [-59.25, 0, 59.25].map((x) => part("Bearing beam", "two-eight", [1.5, 7.25, 74], [x, 11.625, 0], sample.steps[0].id, "Bearing"));
  for (const beam of beams) {
    pieces.push(beam);
    for (const z of [-35.5, 35.5]) pieces.push(part("Beam post", "post", [1.5, 8, 3], [beam.position[0], 4, z], sample.steps[0].id, "Bearing"));
  }
  const draft = saveSubfloorJoists({ ...sample, pieces }, panelId, {
    load: { livePsf: 40, deadPsf: 20, widthIn: 24, basis: "Test patterned occupancy" },
  });
  const joist = partLabel(draft, pieces.find(({ name }) => name === "Joist 2")!.id);
  const center = partLabel(draft, beams[1].id);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "continuous-joist.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(draft)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  async function ask(text: string) {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(text);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  }
  await ask(`Compare joist support options for ${joist}`);
  const comparison = chat.getByRole("region", { name: "Compare joist support options" });
  await expect(comparison).toContainText("Two end seats");
  await expect(comparison).toContainText(`Modeled interior seat ${center}`);
  await expect(comparison).toContainText(/up to [\d.]+ \/ 740\.48 \/ [\d.]+ lbf at the start, interior and far seats/);
  await comparison.getByRole("button", { name: "Open floor support comparison" }).click();
  await expect(dialog.getByRole("list", { name: "Joist support alternatives" })).toBeVisible();
  await expect(dialog.getByRole("list", { name: "Joist load estimates" })).toContainText("Live on start span");
  await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
  await ask(`Check joist seats for ${joist}`);
  const interior = chat.getByRole("article", { name: new RegExp(`${joist} interior seat on ${center}`) });
  await interior.getByRole("button", { name: "Open joist seat check" }).click();
  await expect(dialog.getByRole("combobox", { name: "Direct joist seat" })).toHaveValue(/\/interior$/);
  await expect(dialog.getByRole("list", { name: "Joist seat bearing comparison" })).toContainText("740.48 lbf");
  await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
  await ask(`Check joist strength and deflection for ${joist}`);
  await chat.getByRole("button", { name: "Open joist design check", exact: true }).click();
  const design = dialog.locator("details[data-joist-design]");
  await expect(design).toHaveAttribute("open", "");
  await design.getByRole("textbox", { name: "Joist grade stamp" }).fill("Test sawn joist");
  await design.getByRole("textbox", { name: "Joist design values and restraint source" }).fill("Test continuous joist design S-3");
  await design.getByRole("spinbutton", { name: "Adjusted sagging bending allowable (psi)" }).fill("1200");
  await design.getByRole("spinbutton", { name: "Adjusted hogging bending allowable (psi)" }).fill("100");
  await design.getByRole("spinbutton", { name: "Adjusted shear allowable (psi)" }).fill("150");
  await design.getByRole("spinbutton", { name: "Adjusted joist modulus E (psi)" }).fill("1500000");
  const save = design.getByRole("button", { name: "Save joist design values" });
  await expect(save).toBeDisabled();
  await design.getByRole("checkbox", { name: /These adjusted values apply/ }).check();
  await save.click();
  const result = design.getByRole("list", { name: "Joist strength and deflection comparison" });
  await expect(result).toContainText(/Hogging bending stress.+100 psi adjusted allowable.+Exceeds limit/);
  await expect(result).toContainText(/Live-load flexural deflection in far span.+L\/360.+Within limit/);
  await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
  await ask(`Check joist strength for ${joist}`);
  const designAnswer = chat.getByRole("region", { name: "Check joist strength and deflection" });
  await expect(designAnswer).toContainText("Test continuous joist design S-3");
  await expect(designAnswer).toContainText(/Hogging bending stress.+Exceeds limit/);
});

test("Workshop chat opens a bearing wall transfer and adds its documented reactions to joist loads", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const panelId = sample.subfloorChecks![0];
  const stepId = sample.steps[0].id;
  const pieces = sample.pieces.map((piece) => ({ ...piece,
    position: [piece.position[0], piece.position[1] + 7.25, piece.position[2]] as V3,
    ...(piece.name.startsWith("Joist ") ? { size: [1.5, 7.25, 120] as V3, cutStock: null } : {}),
  }));
  for (const x of [-59.25, 59.25]) pieces.push(part("Bearing timber", "two-eight", [1.5, 7.25, 74], [x, 3.625, 0], stepId, "Bearing"));
  const sheet = pieces.find(({ id }) => id === panelId)!;
  const origin: V3 = [0, sheet.position[1] + sheet.size[1] / 2, 0];
  const rotation: V3 = [0, Math.PI / 2, 0];
  const generator: SectionCommand = { type: "wall", width: 72, height: 96, depth: 48, spacing: 16, wallStock: "hd-kdht-2x4-8" };
  const wallPieces = sectionParts(generator, stepId, "Test bearing wall", origin, rotation);
  const wall = { id: uid(), name: "Test bearing wall", origin, rotation, generator, pieceIds: wallPieces.map(({ id }) => id), recipe: null };
  const draft = saveSubfloorJoists({ ...sample, pieces: [...pieces, ...wallPieces], sections: [...sample.sections, wall] }, panelId, {
    load: { livePsf: 40, deadPsf: 20, widthIn: 24, basis: "Test floor service loads" },
  });
  const plate = partLabel(draft, wallPieces[0].id);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "bearing-wall.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(draft)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  async function ask(text: string) {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(text);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  }
  await ask(`Check bearing wall support for ${plate}`);
  await chat.getByRole("button", { name: "Open bearing wall review", exact: true }).click();
  const wallPanel = page.getByRole("region", { name: "Bearing wall floor support" });
  const crossings = wallPanel.getByRole("list", { name: "Bearing wall crossings" });
  await expect(crossings).toContainText("59.25 in from the bearing center");
  await expect(crossings).toContainText("additional joist design required");
  await wallPanel.getByRole("button", { name: "Mark as a bearing wall" }).click();
  await expect(crossings).toContainText("Record the documented point load");
  await wallPanel.getByRole("textbox", { name: "Wall reaction and distribution source" }).fill("Test wall distribution W-1");
  const dead = wallPanel.getByRole("spinbutton", { name: "Dead reaction (lbf)" });
  const live = wallPanel.getByRole("spinbutton", { name: "Live reaction (lbf)" });
  await expect(dead).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    await dead.nth(i).fill("200");
    await live.nth(i).fill("100");
  }
  const save = wallPanel.getByRole("button", { name: "Save bearing wall reactions" });
  await expect(save).toBeDisabled();
  await wallPanel.getByRole("checkbox", { name: /source covers load distribution/ }).check();
  await save.click();
  await expect(crossings).toContainText("Test wall distribution W-1");
  await expect(crossings).toContainText("200 lbf dead and 100 lbf live");
  await ask("Check joist loads");
  await expect(chat.getByText(/Largest end reaction 750 lbf/)).toBeVisible();
});

test("a parallel bearing wall routes explicit shares and opens a separated pair's blocking connections", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const panelId = sample.subfloorChecks![0];
  const stepId = sample.steps[0].id;
  const pieces = sample.pieces.map((piece) => ({ ...piece, position: [piece.position[0], piece.position[1] + 7.25, piece.position[2]] as V3,
    ...(piece.name.startsWith("Joist ") ? { size: [1.5, 7.25, 120] as V3, cutStock: null } : {}),
  }));
  for (const x of [-59.25, 59.25]) pieces.push(part("Bearing timber", "two-eight", [1.5, 7.25, 74], [x, 3.625, 0], stepId, "Bearing"));
  const sheet = pieces.find(({ id }) => id === panelId)!;
  const joist = pieces.find(({ name }) => name === "Joist 2")!;
  const partner = { ...joist, id: uid(), name: "Joist beside service space", position: [0, joist.position[1], joist.position[2] + 3] as V3 };
  const block = { ...part("Service-gap blocking", "two-eight", [1.5, 7.25, 1.5], [0, joist.position[1], joist.position[2] + 1.5], stepId, "Bearing"), stockLengthAxis: 2 as const };
  const origin: V3 = [0, sheet.position[1] + sheet.size[1] / 2, joist.position[2] + 1.5];
  const rotation: V3 = [0, 0, 0];
  const generator: SectionCommand = { type: "wall", width: 24, height: 96, depth: 48, spacing: 16, wallStock: "hd-kdht-2x4-8" };
  const wallPieces = sectionParts(generator, stepId, "Parallel test bearing wall", origin, rotation);
  const wall = { id: uid(), name: "Parallel test bearing wall", origin, rotation, generator, pieceIds: wallPieces.map(({ id }) => id), recipe: null };
  const draft = saveSubfloorJoists({ ...sample, pieces: [...pieces, partner, block, ...wallPieces], sections: [...sample.sections, wall] }, panelId, {
    load: { livePsf: 40, deadPsf: 20, widthIn: 24, basis: "Test floor service loads" },
  });
  const plateLabel = partLabel(draft, wallPieces[0].id), joistLabel = partLabel(draft, joist.id);
  const partnerLabel = partLabel(draft, partner.id), blockLabel = partLabel(draft, block.id);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "parallel-bearing-wall.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(draft)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  async function ask(text: string) {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(text);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  }
  await ask(`Check bearing wall support for ${plateLabel}`);
  await chat.getByRole("button", { name: "Open bearing wall review", exact: true }).click();
  const panel = page.getByRole("region", { name: "Bearing wall floor support" });
  await panel.getByRole("button", { name: "Mark as a bearing wall" }).click();
  await panel.getByRole("textbox", { name: "Wall reaction and distribution source" }).fill("Test longitudinal load split W-2");
  await panel.getByRole("spinbutton", { name: "Uniform dead wall load (lbf/ft)" }).fill("80");
  await panel.getByRole("spinbutton", { name: "Uniform live wall load (lbf/ft)" }).fill("40");
  await panel.getByRole("spinbutton", { name: `${joistLabel} share (%)` }).fill("70");
  await panel.getByRole("spinbutton", { name: `${partnerLabel} share (%)` }).fill("20");
  await panel.getByRole("checkbox", { name: /separated for piping or vents/ }).check();
  const confirm = panel.getByRole("checkbox", { name: /source covers these shares/ });
  await confirm.check();
  const save = panel.getByRole("button", { name: "Save bearing wall line load" });
  await expect(save).toBeDisabled();
  await panel.getByRole("spinbutton", { name: `${partnerLabel} share (%)` }).fill("30");
  await confirm.check();
  await save.click();
  const runs = panel.getByRole("list", { name: "Bearing wall supporting runs" });
  await expect(runs).toContainText(`${joistLabel} at 70%`);
  await expect(runs).toContainText("1 full-depth nominal 2 in block");
  await ask("Check joist loads");
  await expect(chat.getByText(/Largest end reaction 684 lbf/)).toBeVisible();
  await panel.getByText("Review blocking connections", { exact: true }).click();
  await panel.getByRole("button", { name: `${blockLabel} to ${joistLabel}`, exact: true }).click();
  await expect(page.getByRole("region", { name: "Connection review" })).toBeVisible();
});

function continuousReceiverDraft(sample: Project, deadPsf: number) {
  const panelId = sample.subfloorChecks![0];
  const step = sample.steps[0].id;
  const pieces = sample.pieces.map((piece) => ({
    ...piece, position: [piece.position[0], piece.position[1] + 15.25, piece.position[2]] as V3,
    ...(piece.name.startsWith("Joist ") ? { size: [1.5, 7.25, 120] as V3, cutStock: null } : {}),
  }));
  const beam = part("Continuous receiving beam", "two-eight", [1.5, 7.25, 74], [-59.25, 11.625, 0], step, "Bearing");
  const other = part("Floor-mounted receiving timber", "two-eight", [1.5, 7.25, 74], [59.25, 11.625, 0], step, "Bearing");
  const posts = [-35.5, -6, 35.5].map((z) =>
    part("Beam bearing post", "two-six", [1.5, 8, 3], [-59.25, 4, z], step, "Bearing"));
  const draft = saveSubfloorJoists({ ...sample, pieces: [...pieces, beam, other, ...posts] }, panelId, {
    load: { livePsf: 40, deadPsf, widthIn: 24, basis: "Synthetic continuous beam case" },
  });
  return { draft, beam, posts };
}

test("Workshop checks a continuous receiving beam and traces the middle post", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const { draft, beam, posts } = continuousReceiverDraft(sample, 20);
  const beamLabel = partLabel(draft, beam.id), middleLabel = partLabel(draft, posts[1].id);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "continuous-receiver.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(draft)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  async function ask(message: string) {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(message);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  }
  await ask(`Check beam capacity for ${beamLabel}`);
  await chat.getByRole("button", { name: "Open receiving member check" }).click();
  const receiving = page.getByRole("region", { name: "Loads on receiving members" }).locator(".workshop-check-card[open]");
  await expect(receiving).toContainText("on a continuous beam");
  await expect(receiving).toContainText(`Middle seat · ${middleLabel}`);
  await receiving.getByText("Check beam strength and deflection", { exact: true }).click();
  await receiving.getByRole("textbox", { name: "Grade stamp or product designation" }).fill("Synthetic design values");
  await receiving.getByRole("spinbutton", { name: "Adjusted allowable bending stress (psi)" }).fill("5000");
  await receiving.getByRole("spinbutton", { name: "Adjusted allowable shear stress (psi)" }).fill("1000");
  await receiving.getByRole("spinbutton", { name: "Applicable modulus of elasticity E (psi)" }).fill("1600000");
  await receiving.getByRole("spinbutton", { name: "Beam self-weight (lbf/ft)" }).fill("6");
  await receiving.getByRole("textbox", { name: "Beam design source and applicable conditions" }).fill("Synthetic beam detail B-4");
  await receiving.getByRole("checkbox", { name: /inputs apply to this single solid rectangular member/ }).check();
  await receiving.getByRole("button", { name: "Save beam design values" }).click();
  const checks = receiving.getByRole("list", { name: "Beam design comparisons" });
  await expect(checks).toContainText("Hogging bending stress");
  await expect(checks).toContainText("Live-load flexural deflection · start span");
  await expect(checks).toContainText("Live-load flexural deflection · far span");
  await expect(checks).toContainText("lbf at the middle seat");
  await ask(`Check post buckling for ${middleLabel}`);
  await chat.getByRole("button", { name: "Open floor post check" }).click();
  const post = page.getByRole("region", { name: "Floor post compression and buckling" }).locator(".workshop-check-card[open]");
  await expect(post).toContainText(middleLabel);
  await expect(post).toContainText("lbf from 1 receiving member");
});

test("Workshop traces modeled post uplift through the post cap, net section, anchor and foundation", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const { draft, posts } = continuousReceiverDraft(sample, 0);
  const label = partLabel(draft, posts[0].id);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "foundation-uplift.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(draft)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  async function ask(message: string) {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(message);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  }
  await ask(`Check post uplift for ${label}`);
  const baseAnswer = chat.getByRole("article", { name: `Post ${label} base` });
  await expect(baseAnswer).toContainText("lbf modeled base uplift bound");
  await baseAnswer.getByRole("button", { name: "Open post connection check" }).click();
  const post = page.getByRole("region", { name: "Floor post compression and buckling" }).locator(".workshop-check-card[open]");
  const base = post.locator('details[id$="/base"]');
  await base.getByRole("textbox", { name: "Connector or designed attachment" }).fill("Synthetic post base");
  await base.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic anchor design U-1");
  await base.getByRole("textbox", { name: "Load case name" }).fill("Modeled uplift");
  await base.getByRole("button", { name: "Use modeled uplift" }).click();
  expect(Number(await base.getByRole("spinbutton", { name: "Uplift demand (lbf)" }).inputValue())).toBeGreaterThan(11.25);
  await base.getByRole("spinbutton", { name: "Uplift allowance (lbf)" }).fill("1000");
  await base.getByRole("checkbox", { name: /source covers the entered load directions/ }).check();
  await base.getByRole("button", { name: "Save post connection comparison" }).click();
  await expect(base.getByRole("list", { name: "Post connection comparison" })).toContainText("within the documented comparisons");
  await ask(`Check foundation uplift for ${label}`);
  await chat.getByRole("button", { name: "Open foundation uplift check" }).click();
  const foundation = post.locator('details[id$="/foundation"]');
  await foundation.getByRole("spinbutton", { name: "Solid footing width (in)" }).fill("6");
  await foundation.getByRole("spinbutton", { name: "Solid footing length (in)" }).fill("6");
  await foundation.getByRole("spinbutton", { name: "Solid footing thickness (in)" }).fill("6");
  await foundation.getByRole("spinbutton", { name: "Effective concrete unit weight (pcf)" }).fill("150");
  await foundation.getByRole("spinbutton", { name: "Resisting weight factor" }).fill("0.6");
  await foundation.getByRole("textbox", { name: "Foundation uplift design source" }).fill("Synthetic centered design U-2");
  const save = foundation.getByRole("button", { name: "Save foundation uplift comparison" });
  await expect(save).toBeDisabled();
  const confirm = foundation.getByRole("checkbox", { name: /source confirms centered axial uplift/ });
  await confirm.check();
  await save.click();
  const comparison = foundation.getByRole("list", { name: "Foundation uplift comparison" });
  await expect(comparison).toContainText("11.25 lbf effective footing weight.");
  await expect(comparison).toContainText("uplift demand exceeds");
  await foundation.getByRole("spinbutton", { name: "Solid footing width (in)" }).fill("24");
  await foundation.getByRole("spinbutton", { name: "Solid footing length (in)" }).fill("24");
  await foundation.getByRole("spinbutton", { name: "Solid footing thickness (in)" }).fill("12");
  await confirm.check();
  await save.click();
  await expect(comparison).toContainText("360 lbf effective footing weight.");
  await expect(comparison).toContainText("within the recorded foundation comparison");

  const cap = post.locator(':scope > details[id*="/top/"]');
  await cap.locator(":scope > summary").click();
  await cap.getByRole("textbox", { name: "Connector or designed attachment" }).fill("Synthetic post cap");
  await cap.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic cap design U-3");
  await cap.getByRole("textbox", { name: "Load case name" }).fill("Modeled uplift");
  await cap.getByRole("button", { name: "Use modeled uplift" }).click();
  await cap.getByRole("spinbutton", { name: "Uplift allowance (lbf)" }).fill("1000");
  await cap.getByRole("checkbox", { name: /source covers the entered load directions/ }).check();
  await cap.getByRole("button", { name: "Save post connection comparison" }).click();
  await ask(`Check post tension for ${label}`);
  await chat.getByRole("region", { name: "Review post tension and uplift paths" })
    .getByRole("button", { name: "Open post uplift path" }).click();
  const tension = post.locator('details[id$="/tension"]');
  await expect(tension).toBeVisible();
  const area = tension.getByRole("spinbutton", { name: "Least net post area (in²)" });
  const stress = tension.getByRole("spinbutton", { name: "Adjusted tension parallel to grain (psi)" });
  const saveTension = tension.getByRole("button", { name: "Save post tension comparison" });
  const confirmTension = tension.getByRole("checkbox", { name: /documented net section/ });
  await area.fill("5");
  await stress.fill("1");
  await tension.getByRole("textbox", { name: "Post tension design source" }).fill("Synthetic post net section U-4");
  await confirmTension.check();
  await expect(saveTension).toBeDisabled();
  await area.fill("4");
  await confirmTension.check();
  await saveTension.click();
  await expect(tension).toContainText("exceeds the post’s documented net-section tension resistance");
  await stress.fill("100");
  await confirmTension.check();
  await saveTension.click();
  await expect(tension).toContainText("cover this centered uplift path");
  await expect(page.locator(".print-guide")).toContainText("400 lbf net-section resistance");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).project
    .floorPostTensionEvidence?.[0]?.adjustedFtPsi, CURRENT_DRAFT_KEY)).toBe(100);
});

function deckLedgerDraft(sample: Project) {
  const panelId = sample.subfloorChecks![0];
  const step = sample.steps[0].id;
  const pieces = sample.pieces.map((piece) => ({
    ...piece, position: [piece.position[0], piece.position[1] + 19.25, piece.position[2]] as V3,
    ...(piece.name.startsWith("Joist ") ? { size: [1.5, 7.25, 120] as V3, cutStock: null } : {}),
  }));
  const ledger = part("Deck ledger", "two-eight", [1.5, 7.25, 74], [-59.25, 15.625, 0], step, "Deck");
  const band = part("House band", "two-eight", [1.5, 7.25, 74], [-60.75, 15.375, 0], step, "House");
  const other = part("Exterior receiving timber", "two-eight", [1.5, 7.25, 74], [59.25, 15.625, 0], step, "Deck");
  const draft = saveSubfloorJoists({ ...sample, pieces: [...pieces, ledger, band, other] }, panelId, {
    load: { livePsf: 40, deadPsf: 10, widthIn: 24, basis: "Synthetic deck case" },
  });
  return { draft, ledger };
}

test("Workshop previews deck ledger fastener options and retains a verified layout", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const { draft, ledger } = deckLedgerDraft(sample);
  const label = partLabel(draft, ledger.id);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "deck-ledger.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(draft)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Check deck ledger for ${label}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  const answer = chat.getByRole("article", { name: `Deck ledger ${label}` });
  await expect(answer).toContainText("2000 lbf from 4 recorded joists");
  await expect(answer).toContainText(/lag screws · 5 fasteners.+through-bolts · 4 fasteners/);
  await answer.getByRole("button", { name: "Open deck ledger layout" }).click();
  const review = page.locator(".deck-ledger-check[open]");
  await review.getByRole("button", { name: "Use through-bolt layout" }).click();
  await expect(review.getByRole("spinbutton", { name: "Lower row from ledger top (in)" })).toHaveValue("5.5");
  await expect(review.getByRole("textbox", { name: "Fastener stations from ledger start (in)" })).toHaveValue(/2, upper/);
  await review.getByRole("textbox", { name: "Ledger attachment design basis" }).fill("Synthetic deck attachment detail D-1");
  const save = review.getByRole("button", { name: "Save deck ledger comparison" });
  await expect(save).toBeDisabled();
  const confirm = review.getByRole("checkbox", { name: /live-load row governs/ });
  await confirm.check();
  await save.click();
  const comparison = review.getByRole("list", { name: "Saved deck ledger comparison" });
  await expect(comparison).toContainText("within the referenced spacing and placement limits");
  await expect(comparison).toContainText("4 through-bolts");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).project.deckLedgerEvidence?.[0]?.fasteners.length,
    CURRENT_DRAFT_KEY)).toBe(4);
  await review.getByRole("spinbutton", { name: "Lower row from ledger top (in)" }).fill("3");
  await confirm.check();
  await save.click();
  await expect(comparison).toContainText("falls outside");
  await expect(comparison).toContainText("Place the lower row at least 4.5 in");
});

test("Workshop records a deck lateral tie layout and identifies a shallow wall anchor", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const { draft, ledger } = deckLedgerDraft(sample);
  const label = partLabel(draft, ledger.id);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "deck-lateral.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(draft)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Compare deck lateral connections for ${label}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  const answer = chat.getByRole("article", { name: `Deck lateral ties at ${label}` });
  await expect(answer).toContainText(/1500 lbf minimum per tie.+750 lbf minimum per tie/);
  await answer.getByRole("button", { name: "Open deck lateral layout" }).click();
  const review = page.locator(".deck-lateral-check[open]");
  await review.getByRole("button", { name: "Use wall framing locations" }).click();
  await expect(review.getByRole("group", { name: /^Tension tie / })).toHaveCount(4);
  for (const index of [1, 2, 3, 4]) {
    const tie = review.getByRole("group", { name: `Tension tie ${index}` });
    await tie.getByRole("spinbutton", { name: "Documented allowable tension (lbf)" }).fill("750");
    await tie.getByRole("textbox", { name: "Device and house attachment detail" }).fill(`Synthetic tie ${index}, wall plate and anchor`);
    await tie.getByRole("spinbutton", { name: "Anchor penetration into house framing (in)" }).fill(index === 1 ? "2.5" : "3");
  }
  await review.getByRole("textbox", { name: "Deck lateral design source" }).fill("Synthetic field and installation detail D-5");
  await review.getByRole("checkbox", { name: /evenly distributed along this ledger/ }).check();
  const save = review.getByRole("button", { name: "Save deck lateral comparison" });
  await expect(save).toBeDisabled();
  const confirm = review.getByRole("checkbox", { name: /source covers the adopted detail/ });
  await confirm.check();
  await save.click();
  const comparison = review.getByRole("list", { name: "Saved deck lateral comparison" });
  await expect(comparison).toContainText("Provide at least 3 in");
  await expect(comparison).toContainText("2.5 in recorded penetration");
  const penetration = review.getByRole("group", { name: "Tension tie 1" }).getByRole("spinbutton", { name: "Anchor penetration into house framing (in)" });
  await penetration.fill("3");
  await confirm.check();
  await save.click();
  await expect(comparison).toContainText("within the referenced lateral connection comparison");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).project.deckLateralEvidence?.[0]?.devices.length,
    CURRENT_DRAFT_KEY)).toBe(4);
});

function hangerDraft(sample: Project, solidHeader = false) {
  const panel = sample.pieces.find(({ id }) => id === sample.subfloorChecks![0])!;
  const dimensions = { type: "foundation", width: 108, depth: 48, height: 48, spacing: 16 } as const;
  const initial = applyCommand(blank("Hanger capacity fixture"), { ...dimensions, baseStock: fittingBaseBoards(dimensions) });
  const rims = new Map(floorBaseConnections(initial, [])[0].rows.map(({ rim, side }) => [rim!.id, side]));
  const floor: Project = solidHeader ? { ...initial, pieces: initial.pieces.map((piece) => {
    const side = rims.get(piece.id);
    return { ...piece, material: "two-six", cutStock: null,
      ...(side && { size: [piece.size[0], piece.size[1], 2.5] as V3,
        position: [piece.position[0], piece.position[1], piece.position[2] + (side === "back" ? -0.5 : 0.5)] as V3 }) };
  }) } : initial;
  const base = floorBaseConnections(floor, [])[0];
  const productId = "simpson-lus26z";
  const flangeReach = 1.25;
  const withHangers = saveFloorHangerPlan(floor, base.id, { productId, flangeReach, checkedAt: "2026-11-20T19:00:00.000Z",
    ends: base.rows.filter((row) => !floorHangerFit(base, row, productId, flangeReach))
      .map(({ rim, joist }) => ({ joistId: joist.id, rimId: rim!.id })),
  });
  const sheet = { ...panel, size: [95.875, panel.size[1], 32] as V3,
    position: [0, 5.5 + panel.size[1] / 2, 0] as V3, stockLengthAxis: 0 as const,
    rotation: [0, 0, 0] as V3, stepId: floor.steps[0].id, cutStock: null };
  const project = saveSubfloorJoists({ ...withHangers, pieces: [...withHangers.pieces, sheet] }, sheet.id, {
    load: { livePsf: solidHeader ? 250 : 40, deadPsf: solidHeader ? 30 : 20, widthIn: 24,
      basis: "Synthetic service loads", normalDuration: true },
  });
  return { project, base, floor };
}

test("an exact hanger allowance turns a saved joist reaction into a repairable finding", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const { project, base, floor } = hangerDraft(sample);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "hanger-capacity.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(dialog).toHaveCount(0);
  await openAssemblies(page);
  const reviewEnds = page.getByRole("button", { name: "Review floor-base joist ends", exact: true });
  if (!await reviewEnds.isVisible()) await page.getByText(floor.sections[0].name, { exact: true }).first().click();
  await reviewEnds.click();
  await page.getByText("Check hanger capacity", { exact: true }).click();
  const form = page.locator("details").filter({ has: page.getByText("Check hanger capacity", { exact: true }) })
    .filter({ has: page.getByRole("combobox", { name: "Saved hanger end" }) }).last();
  await expect(form.getByRole("option", { name: /ESR-3096 Table 20/ })).toBeDisabled();
  await form.getByRole("spinbutton", { name: "Allowable downward load (lbf)" }).fill("200");
  await form.getByRole("textbox", { name: "Capacity basis" }).fill("Synthetic project hanger detail S3-4");
  const save = form.getByRole("button", { name: "Save hanger capacity" });
  await expect(save).toBeDisabled();
  await form.getByRole("checkbox", { name: /The source covers this LUS26Z/ }).check();
  await save.click();
  await expect(form.getByRole("list", { name: "Hanger load comparisons" })).toContainText("225 lbf downward. Exceeds 200 lbf allowance");
  const first = project.sections[0].floorHangerPlan!.ends[0];
  await expect.poll(() => page.evaluate(({ key, id }) => JSON.parse(localStorage.getItem(key)!).project.sections
    .find(({ id: sectionId }: { id: string }) => sectionId === id).floorHangerPlan.ends[0].capacity?.detail.allowableLbf,
  { key: CURRENT_DRAFT_KEY, id: base.id })).toBe(200);

  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check hanger capacity");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/Hanger allowance checks · 0 within, 1 exceeded/)).toBeVisible();
  await chat.getByRole("button", { name: "Review overloaded hanger" }).click();
  await expect(page.getByRole("combobox", { name: "Saved hanger end" })).toHaveValue(`${first.rimId}/${first.joistId}`);
  await page.getByRole("button", { name: /^Checks/ }).first().click();
  const finding = page.locator(".findings").getByRole("button", { name: /^Hanger allowance exceeded/ });
  if (!await finding.isVisible()) await page.getByText("More checks and tools", { exact: true }).click();
  await finding.click();
  await expect(page.getByRole("combobox", { name: "Saved hanger end" })).toHaveValue(`${first.rimId}/${first.joistId}`);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: /^Build guide Markdown/ }).click();
  const guide = await readFile((await (await download).path())!, "utf8");
  expect(guide).toContain("Exceeds 200 lbf allowance");
  expect(guide).toContain("Synthetic project hanger detail S3-4");
});

test("Workshop compares listed header screw schedules and reconfirms the selected hanger rating", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const { project, base } = hangerDraft(sample, true);
  const frontRimId = base.rows.find(({ side }) => side === "front")!.rim!.id;
  const first = project.sections[0].floorHangerPlan!.ends.find(({ rimId }) => rimId === frontRimId)!;
  const [joist, header] = [first.joistId, first.rimId].map((id) => partLabel(project, id));
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "hanger-schedules.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Compare connection methods between ${joist} and ${header}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  const methods = chat.getByRole("region", { name: "Connection methods" });
  await expect(methods).toContainText("There is no modeled horizontal seat");
  await expect(methods).toContainText("Saved LUS26Z");
  await expect(methods).toContainText("1050 lbf downward");
  await expect(methods).toContainText("Ledger support");
  await methods.getByRole("button", { name: "Open joist-end connection review" }).click();
  await expect(page.getByRole("combobox", { name: "Saved hanger end" })).toHaveValue(`${first.rimId}/${first.joistId}`);
  await expect(page.locator(`[data-joist-end="front"][data-joist-id="${first.joistId}"]`)).toBeVisible();
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Compare hanger fasteners for ${joist} and ${header}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  const answer = chat.getByRole("article", { name: `LUS26Z · ${joist} to ${header}` });
  await expect(answer).toContainText("1050 lbf downward");
  await expect(answer).toContainText(/990 lbf downward.+reaction exceeds.+1110 lbf downward.+reaction is within/);
  await answer.getByRole("button", { name: "Open hanger screw comparison" }).click();
  await expect(page.getByRole("list", { name: "Listed hanger screw schedules" })).toContainText("Planned schedule · 4 SD9112 at the header");
  const comparisons = page.getByRole("list", { name: "Hanger load comparisons" });
  await page.getByRole("combobox", { name: "Capacity source" }).selectOption("esr-3096-table-20");
  await page.getByRole("textbox", { name: "Capacity basis" }).fill("Synthetic conditions for Table 20");
  const confirm = page.getByRole("checkbox", { name: /The source covers this LUS26Z/ });
  const save = page.getByRole("button", { name: "Save hanger capacity" });
  await confirm.check();
  await save.click();
  await expect(comparisons).toContainText("Exceeds 990 lbf allowance");
  const plan = page.locator("details.floor-hanger-plan");
  await plan.getByText(/^Plan face-mount hangers/).click();
  await plan.getByRole("combobox", { name: "Header screw schedule" }).selectOption("SD9212");
  await plan.getByRole("button", { name: "Save hanger plan" }).click();
  await expect(comparisons).toContainText("planned screws, backing or member geometry changed");
  await expect(save).toBeDisabled();
  await confirm.check();
  await save.click();
  await expect(comparisons).toContainText("Within 1110 lbf allowance");
  await expect.poll(() => page.evaluate(({ key, id }) => JSON.parse(localStorage.getItem(key)!).project.sections
    .find(({ id: sectionId }: { id: string }) => sectionId === id).floorHangerPlan.headerFastener,
  { key: CURRENT_DRAFT_KEY, id: base.id })).toBe("SD9212");
});
