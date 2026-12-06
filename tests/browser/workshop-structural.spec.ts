import { expect, test, type Page } from "@playwright/test";
import { saveStairLanding } from "../../src/deckStairLandingChecks";
import { cpt44Standoff } from "../../src/concretePostBaseReference";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { previewConcretePostBase } from "../../src/floorConcreteBasePreview";
import { saveFloorFoundationSoil } from "../../src/floorFoundationSoil";
import { saveFloorFoundationUplift } from "../../src/floorFoundationUplift";
import { saveFloorFootingEvidence } from "../../src/floorFootingChecks";
import { saveFloorFootingConcrete } from "../../src/floorFootingConcrete";
import { floorLoadPathAnalyses } from "../../src/floorLoadPaths";
import { saveFloorPostConnection } from "../../src/floorPostConnections";
import { saveGravityBearing } from "../../src/gravityBearing";
import { part, type Project } from "../../src/model";
import { ensurePartLabels, partLabel } from "../../src/partLabels";
import { landingLateralFixture } from "../fixtures/landingLateral";
import { interiorLedgerFixture, interiorLedgerScrewFixture } from "../fixtures/interiorLedger";
import { sdwsReviewedSharedBearingFixture } from "../fixtures/sdwsStrength";
import { workshopBeamDiagonalFixture, workshopCenterBeamFixture, workshopPostCapFixture, workshopScrewFixture, workshopSupportFixture, workshopWoodPostBaseFixture } from "../fixtures/workshopStructural";
import { gravityBearingBeamFixture, gravityBearingFixture, gravityPressureFixture, gravityRestraintScrewsFixture, gravitySeatRestraintFixture, gravityTwoSeatFixture, gravityUpliftFixture } from "../fixtures/gravityBearing";

async function importProject(page: Page, project: Project) {
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "structural-revision.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const ask = async (prompt: string) => {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(prompt);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  };
  const select = async (id: string) => {
    const parts = chat.locator(".workshop-chat-targets details");
    if ((await parts.getAttribute("open")) === null) await parts.locator("summary").click();
    await chat.getByRole("group", { name: "Parts to edit" }).getByRole("button", { name: new RegExp(`^${partLabel(project, id)}\\b`) }).click();
  };
  return { chat, ask, select };
}

const savedZ = (page: Page, id: string) => page.evaluate(({ key, id }) => {
  const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
  return project.pieces.find((piece) => piece.id === id)?.position[2];
}, { key: CURRENT_DRAFT_KEY, id });

test("Workshop traces interior ledger demand, saves the design and reports a roll limit exceeded", async ({ page }) => {
  const { project, ledger, backing } = interiorLedgerFixture();
  const { chat, ask } = await importProject(page, project);
  const prompt = `Check interior ledger ${partLabel(project, ledger.id)}`;
  await ask(prompt);
  const answer = chat.getByRole("region", { name: "Review interior ledger attachments" });
  await expect(answer).toContainText("1200 lbf vertical shear");
  await expect(answer).toContainText("900 lbf·in roll");
  await answer.getByRole("button", { name: "Open interior ledger check" }).click();
  const form = page.locator("details.interior-ledger-check");
  await expect(form.getByRole("combobox", { name: "Ledger backing" })).toHaveValue(backing.id);
  await form.getByRole("spinbutton", { name: "Ledger weight and other centered dead load (lbf)" }).fill("40");
  await form.getByRole("spinbutton", { name: "Simultaneous vertical shear allowance (lbf)" }).fill("1300");
  const roll = form.getByRole("spinbutton", { name: "Simultaneous roll moment allowance (lbf·in)" });
  await roll.fill("920");
  await form.getByRole("spinbutton", { name: "Simultaneous in-plane moment allowance (lbf·in)" }).fill("900");
  await form.getByRole("textbox", { name: "Ledger attachment design source" }).fill("Synthetic ledger attachment detail S5");
  const save = form.getByRole("button", { name: "Save interior ledger comparison" });
  const confirm = form.getByRole("checkbox", { name: /cited design covers these allowances acting together/ });
  await expect(save).toBeDisabled();
  await confirm.check();
  await save.click();
  const comparison = form.getByRole("list", { name: "Interior ledger attachment comparison" });
  await expect(comparison).toContainText("Ledger attachment demand exceeds a recorded simultaneous allowance");
  await expect(comparison).toContainText("930 lbf·in roll");
  await roll.fill("960");
  await confirm.check();
  await save.click();
  await ask(prompt);
  await expect(answer).toContainText("within the recorded simultaneous allowances");
  await expect(answer).toContainText("1240 lbf vertical shear");
});

test("Workshop fits and revises a ledger trial before applying the one selected strip", async ({ page }) => {
  const { project, ledger, backing, panel } = interiorLedgerFixture();
  const source = { ...project, pieces: project.pieces.filter(({ id }) => id !== ledger.id) };
  const { chat, ask } = await importProject(page, source);
  const seat = `under ${partLabel(source, panel.id)} on ${partLabel(source, backing.id)} with 2 in past each end`;
  const stock = () => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    return saved?.project.pieces.filter(({ name }) => name.startsWith("Interior floor ledger")).map(({ size }) => size);
  }, CURRENT_DRAFT_KEY);
  await ask(`Preview a 2x2 ledger ${seat}`);
  const trial = chat.getByRole("region", { name: /Interior ledger trial/ });
  await expect(chat).toContainText("Fitted a 43.5 in 2×2 under 3 joist ends");
  await expect(trial).toContainText("900 lbf·in roll");
  await trial.getByRole("button", { name: "Open trial ledger check" }).click();
  await expect(page.locator("details.interior-ledger-check").getByRole("list", { name: "Interior ledger attachment comparison" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save interior ledger comparison" })).toHaveCount(0);
  await expect.poll(stock).toEqual([]);
  await ask(`Preview a 2x4 ledger flat ${seat}`);
  await expect(trial).toContainText("3.5 in projection by 1.5 in depth");
  await expect(trial).toContainText("2122.46 lbf·in roll");
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await expect.poll(stock).toEqual([[43.5, 1.5, 3.5]]);
  await expect(chat).toContainText("Resolve the review findings before building");
});

test("Workshop links the ledger reactions to a saved screw group and opens the governing fastener plan", async ({ page }) => {
  const { project, ledger, plan, input } = interiorLedgerScrewFixture();
  const { chat, ask } = await importProject(page, project);
  const prompt = `Check interior ledger ${partLabel(project, ledger.id)}`;
  await ask(prompt);
  const answer = chat.getByRole("region", { name: "Review interior ledger attachments" });
  await answer.getByRole("button", { name: "Open interior ledger check" }).click();
  const form = page.locator("details.interior-ledger-check");
  const planLabel = project.fastenerPlans.find(({ id }) => id === plan.id)!.label;
  const screwCase = form.getByRole("combobox", { name: "Ledger SDWS group case" });
  await screwCase.selectOption({ label: `${planLabel} · ${input.cases[0].name}` });
  await form.getByRole("spinbutton", { name: "Ledger weight and other centered dead load (lbf)" }).fill("0");
  await form.getByRole("spinbutton", { name: "Simultaneous vertical shear allowance (lbf)" }).fill("1500");
  await form.getByRole("spinbutton", { name: "Simultaneous roll moment allowance (lbf·in)" }).fill("1200");
  await form.getByRole("spinbutton", { name: "Simultaneous in-plane moment allowance (lbf·in)" }).fill("1000");
  await form.getByRole("textbox", { name: "Ledger attachment design source" }).fill("Synthetic documented ledger design S6");
  await form.getByRole("checkbox", { name: /cited design covers these allowances acting together/ }).check();
  await form.getByRole("button", { name: "Save interior ledger comparison" }).click();
  await expect(form.getByRole("list", { name: "Interior ledger attachment comparison" })).toContainText(
    "Ledger reactions exceed a limit in the linked SDWS group comparison");
  await expect(screwCase).toHaveValue(JSON.stringify([plan.id, input.cases[0].name]));
  await ask(prompt);
  await expect(answer).toContainText("666.67 lbf calculated shear");
  await expect(answer.getByRole("link", { name: "IAPMO UES ER-192 SDWS design values" })).toBeVisible();
  await form.getByRole("button", { name: `Open linked screw plan ${planLabel}` }).click();
  const fasteners = page.getByRole("region", { name: "Wood fastener plans" });
  await expect(fasteners).toBeVisible();
  await expect(fasteners.locator('[aria-label="Fastener plan name"]')).toHaveValue(plan.name);
});

test("Workshop compares end post caps and opens the specific beam-to-post detail", async ({ page }) => {
  const { project, beam, end } = workshopPostCapFixture();
  const { chat, ask } = await importProject(page, project);
  await ask(`Compare post caps between ${partLabel(project, beam.id)} and ${partLabel(project, end.id)}`);
  const comparison = chat.getByRole("region", { name: "Compare listed post caps" });
  const endCap = comparison.getByRole("article", { name: /^EPC44-16 ·/ });
  await expect(endCap).toContainText("890 lbf isolated uplift");
  await expect(endCap).toContainText("Record design actions at this joint");
  await expect(comparison.getByRole("article", { name: /^PC44-16 ·/ })).toContainText("continuous beam");
  await endCap.getByRole("button", { name: "Open post cap comparison" }).click();
  const caps = page.getByRole("list", { name: "Listed post cap comparison" });
  await expect(caps).toBeVisible();
  await expect(caps).toContainText("EPC44-16");
  await expect(page.getByRole("textbox", { name: "Connector or designed attachment" }).first()).toBeVisible();
});

test("Workshop saves a listed post cap with a locked schedule and documented design cases", async ({ page }) => {
  const { project, beam, end } = workshopPostCapFixture();
  const { chat, ask } = await importProject(page, project);
  await ask(`Compare post caps between ${partLabel(project, beam.id)} and ${partLabel(project, end.id)}`);
  const result = chat.getByRole("region", { name: "Compare listed post caps" });
  await result.getByRole("article", { name: /^EPC44-16 ·/ }).getByRole("button", { name: "Open post cap comparison" }).click();
  const joint = page.locator(`[id="floor-post-connection-${end.id}-0/top/${beam.id}"]`);
  await joint.getByRole("combobox", { name: "Post connection design basis" }).selectOption("EPC44-16");
  await expect(joint.getByRole("spinbutton", { name: "Uplift allowance (lbf)" })).toHaveCount(0);
  await expect(joint.getByRole("combobox", { name: "Interaction for simultaneous actions" })).toHaveCount(0);
  await joint.getByRole("spinbutton", { name: "Lowest wood specific gravity" }).fill("0.5");
  await joint.getByRole("spinbutton", { name: "Highest wood moisture content (%)" }).fill("20");
  await joint.getByRole("spinbutton", { name: "Highest sustained temperature (°F)" }).fill("90");
  await joint.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic wind design case W-1");
  await joint.getByRole("textbox", { name: "Load case name" }).fill("Independent wind uplift");
  await joint.getByRole("spinbutton", { name: "Uplift demand (lbf)" }).fill("800");
  await joint.getByRole("checkbox", { name: /cases use the 10-minute ASD basis/ }).check();
  const save = joint.getByRole("button", { name: "Save post connection comparison" });
  await expect(save).toBeDisabled();
  await joint.getByRole("spinbutton", { name: "Highest wood moisture content (%)" }).fill("16");
  await joint.getByRole("checkbox", { name: /cases use the 10-minute ASD basis/ }).check();
  await save.click();
  await expect(joint.getByRole("list", { name: "Post connection comparison" })).toContainText("800 lbf demand · 890 lbf allowable");
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    return saved?.project.floorPostConnectionEvidence?.[0]?.listedCap?.model;
  }, CURRENT_DRAFT_KEY)).toBe("EPC44-16");
});

test("Workshop records a listed wood post base and its installed orientation", async ({ page }) => {
  const { project, end, support } = workshopWoodPostBaseFixture();
  const { chat, ask } = await importProject(page, project);
  await ask(`Compare post bases between ${partLabel(project, end.id)} and ${partLabel(project, support.id)}`);
  const result = chat.getByRole("region", { name: "Compare listed post bases" });
  const choice = result.getByRole("article", { name: /^BC40 ·/ });
  await expect(choice).toContainText("770 lbf isolated lateral perpendicular to the flanges");
  await choice.getByRole("button", { name: "Open post base comparison" }).click();
  const joint = page.locator(`[id="floor-post-connection-${end.id}-0/base"]`);
  await joint.getByRole("combobox", { name: "Post connection design basis" }).selectOption("BC40");
  await joint.getByRole("spinbutton", { name: "Lowest wood specific gravity" }).fill("0.5");
  await joint.getByRole("spinbutton", { name: "Highest wood moisture content (%)" }).fill("16");
  await joint.getByRole("spinbutton", { name: "Highest sustained temperature (°F)" }).fill("89");
  await joint.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic 10-minute wind design W-2");
  await joint.getByRole("textbox", { name: "Load case name" }).fill("Isolated lateral");
  await joint.getByRole("spinbutton", { name: "Lateral along post width demand (lbf)" }).fill("750");
  const confirmed = joint.getByRole("checkbox", { name: /cases use the 10-minute ASD basis/ });
  await confirmed.check();
  const save = joint.getByRole("button", { name: "Save post connection comparison" });
  await expect(save).toBeDisabled();
  await joint.getByRole("combobox", { name: "Flanges perpendicular to" }).selectOption("width");
  await confirmed.check();
  await save.click();
  await expect(joint.getByRole("list", { name: "Post connection comparison" })).toContainText("750 lbf demand · 770 lbf allowable");
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    return saved?.project.floorPostConnectionEvidence?.[0]?.listedBase?.supportId;
  }, CURRENT_DRAFT_KEY)).toBe(support.id);
});

test("Workshop previews a concrete standoff and records its separate anchor design", async ({ page }) => {
  const { project, end } = workshopPostCapFixture();
  const { chat, ask } = await importProject(page, project);
  const label = partLabel(project, end.id);
  await ask(`Preview ABA44 for ${label}`);
  await expect(chat).toContainText(`Previewed a 1 in ABA44 standoff under ${label}`);
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await ask(`Compare post bases for ${label}`);
  const comparison = chat.getByRole("region", { name: "Compare listed post bases" });
  const choice = comparison.getByRole("article", { name: /^ABA44 ·/ });
  await expect(choice).toContainText("610 lbf isolated uplift");
  await choice.getByRole("button", { name: "Open post base comparison" }).click();
  const joint = page.locator(`[id="floor-post-connection-${end.id}-0/base"]`);
  await joint.getByRole("combobox", { name: "Post connection design basis" }).selectOption("ABA44");
  await joint.getByRole("spinbutton", { name: "Lowest wood specific gravity" }).fill("0.52");
  await joint.getByRole("spinbutton", { name: "Highest wood moisture content (%)" }).fill("14");
  await joint.getByRole("spinbutton", { name: "Highest sustained temperature (°F)" }).fill("90");
  await joint.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic 10-minute uplift case W-16");
  await joint.getByRole("textbox", { name: "Load case name" }).fill("Independent uplift");
  await joint.getByRole("spinbutton", { name: "Uplift demand (lbf)" }).fill("550");
  const confirmed = joint.getByRole("checkbox", { name: /cases use the 10-minute ASD basis/ });
  await confirmed.check();
  const save = joint.getByRole("button", { name: "Save post connection comparison" });
  await expect(save).toBeDisabled();
  await joint.getByRole("spinbutton", { name: "Documented concrete anchor uplift allowance (lbf)" }).fill("500");
  await joint.getByRole("textbox", { name: "Concrete anchor design source" }).fill("Synthetic concrete anchor detail A-16");
  await confirmed.check();
  await save.click();
  await expect(joint.getByRole("list", { name: "Post connection comparison" })).toContainText("550 lbf demand · 500 lbf allowable");
  await expect(joint.getByRole("list", { name: "Post connection comparison" })).toContainText("exceeds the listed base limits");
});

test("Workshop compares concrete bases, switches the trial and checks the installed F1 anchor limit", async ({ page }) => {
  const { project, end } = workshopPostCapFixture();
  const { chat, ask } = await importProject(page, project);
  const label = partLabel(project, end.id);
  const prompt = `Compare concrete post bases for ${label}`;
  await ask(prompt);
  const options = chat.getByRole("region", { name: "Compare concrete post bases" });
  await expect(options.getByRole("article", { name: /^ABA44 ·/ })).toContainText("Table 16 supplies no lateral allowance");
  await expect(options.getByRole("article", { name: /^CPT44Z ·/ })).toContainText("600 lbf F1 · 605 lbf F2");
  await options.getByRole("button", { name: "Preview ABA44" }).click();
  await expect(chat).toContainText(`Previewed a 1 in ABA44 standoff under ${label}`);
  await ask(`${prompt} with 500 lbf wind lateral`);
  const abaOption = options.getByRole("article", { name: /^ABA44 ·/ });
  await expect(abaOption).toContainText("In the current proposal");
  await expect(abaOption).toContainText("needs a separate lateral load path");
  await options.getByRole("button", { name: "Preview CPT44Z" }).click();
  await expect(chat).toContainText("Switched the trial hardware at the same beam elevation");
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await ask(`Compare post bases for ${label}`);
  const choice = chat.getByRole("region", { name: "Compare listed post bases" }).getByRole("article", { name: /^CPT44Z ·/ });
  await expect(choice).toContainText("600 lbf F1 · 605 lbf F2");
  await choice.getByRole("button", { name: "Open post base comparison" }).click();
  const joint = page.locator(`[id="floor-post-connection-${end.id}-0/base"]`);
  await joint.getByRole("combobox", { name: "Post connection design basis" }).selectOption("CPT44Z");
  await joint.getByRole("spinbutton", { name: "Lowest wood specific gravity" }).fill("0.52");
  await joint.getByRole("spinbutton", { name: "Highest wood moisture content (%)" }).fill("14");
  await joint.getByRole("spinbutton", { name: "Highest sustained temperature (°F)" }).fill("90");
  await joint.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic 10-minute wind case W-79");
  await joint.getByRole("textbox", { name: "Load case name" }).fill("Independent F1");
  await joint.getByRole("spinbutton", { name: "Lateral along post depth demand (lbf)" }).fill("-400");
  await joint.getByRole("spinbutton", { name: "Documented concrete anchor F1 allowance (lbf)" }).fill("395");
  await joint.getByRole("textbox", { name: "Concrete anchor design source" }).fill("Synthetic concrete anchor detail A-79");
  const confirmed = joint.getByRole("checkbox", { name: /post is braced and supported at the top/ });
  await confirmed.check();
  const save = joint.getByRole("button", { name: "Save post connection comparison" });
  await expect(save).toBeDisabled();
  await joint.getByRole("combobox", { name: "CPT44Z F1 direction" }).selectOption("depth");
  await confirmed.check();
  await save.click();
  const result = joint.getByRole("list", { name: "Post connection comparison" });
  await expect(result).toContainText("Lateral along post depth · -400 lbf demand · 395 lbf allowable");
  await expect(result).toContainText("exceeds the listed base limits");

  await joint.getByRole("combobox", { name: "CPT44Z anchorage basis" }).selectOption("catalog");
  await joint.getByRole("combobox", { name: "Catalog anchor detail" }).selectOption("adhesive-flush");
  await joint.getByRole("combobox", { name: "Catalog seismic applicability" }).selectOption("A-B");
  await joint.getByRole("spinbutton", { name: "Effective anchor embedment (in)" }).fill("2.75");
  const edge = joint.getByRole("spinbutton", { name: "Anchor edge distance per catalog drawing (in)" });
  await edge.fill("0.75");
  await joint.getByRole("spinbutton", { name: "Concrete thickness at the anchors (in)" }).fill("4");
  await joint.getByRole("spinbutton", { name: "Specified concrete compressive strength (psi)" }).fill("2500");
  const catalogConfirmation = joint.getByRole("checkbox", { name: /documented two-anchor installation matches/ });
  await expect(catalogConfirmation).toBeDisabled();
  await expect(joint.getByText("The minimum edge distance in the selected detail is 1 in.", { exact: false })).toBeVisible();
  await edge.fill("1");
  await expect(joint.getByText("Catalog anchorage · 405 lbf uplift · 395 lbf F1 · 395 lbf F2.")).toBeVisible();
  await catalogConfirmation.check();
  await confirmed.check();
  await save.click();
  await expect(result).toContainText("CPT44Z catalog anchorage · SET-3G · Corner, flush edge");
  await expect(result).toContainText("Lateral along post depth · -400 lbf demand · 395 lbf allowable");
});

test("Workshop carries a signed simultaneous wind case from the base comparison into the connection draft", async ({ page }) => {
  const { project, end } = workshopPostCapFixture();
  const { chat, ask } = await importProject(page, project);
  const label = partLabel(project, end.id);
  await ask(`Compare concrete post bases for ${label} with 900 lbf wind uplift, -603 lbf lateral along post width and 550 lbf lateral along post depth`);
  const options = chat.getByRole("region", { name: "Compare concrete post bases" });
  await expect(options.getByRole("article", { name: /^ABA44 ·/ })).toContainText("needs a separate lateral load path");
  const concealed = options.getByRole("article", { name: /^CPT44Z ·/ });
  await expect(concealed).toContainText("F1 along post width · -603 lbf along width exceeds 600 lbf");
  await expect(concealed).toContainText("F1 along post depth · The lateral actions are within");
  await concealed.getByRole("button", { name: "Preview CPT44Z" }).click();
  await expect(chat).toContainText("The proposed case carries 900 lbf wind uplift and -603 lbf lateral along post width and 550 lbf lateral along post depth");
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  const joint = page.locator(`[id="floor-post-connection-${end.id}-0/base"]`);
  const draft = joint.getByRole("region", { name: "Proposed post base wind case" });
  await expect(draft).toBeVisible();
  await expect(joint.getByRole("combobox", { name: "Post connection design basis" })).toHaveValue("CPT44Z");
  await expect(joint.getByRole("combobox", { name: "CPT44Z F1 direction" })).toHaveValue("depth");
  await expect(joint.getByRole("textbox", { name: "Load case name" })).toHaveValue("Candidate combined wind");
  await expect(joint.getByRole("spinbutton", { name: "Uplift demand (lbf)" })).toHaveValue("900");
  await expect(joint.getByRole("spinbutton", { name: "Lateral along post width demand (lbf)" })).toHaveValue("-603");
  await expect(joint.getByRole("spinbutton", { name: "Lateral along post depth demand (lbf)" })).toHaveValue("550");
  const save = joint.getByRole("button", { name: "Save post connection comparison" });
  await expect(save).toBeDisabled();
  await joint.getByRole("spinbutton", { name: "Lowest wood specific gravity" }).fill("0.52");
  await joint.getByRole("spinbutton", { name: "Highest wood moisture content (%)" }).fill("14");
  await joint.getByRole("spinbutton", { name: "Highest sustained temperature (°F)" }).fill("90");
  await joint.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic load source W-7");
  await joint.getByRole("textbox", { name: "Concrete anchor design source" }).fill("Synthetic anchor detail A-7");
  await joint.getByRole("spinbutton", { name: "Documented concrete anchor uplift allowance (lbf)" }).fill("1000");
  await joint.getByRole("spinbutton", { name: "Documented concrete anchor F1 allowance (lbf)" }).fill("600");
  await joint.getByRole("spinbutton", { name: "Documented concrete anchor F2 allowance (lbf)" }).fill("605");
  await joint.getByRole("checkbox", { name: /post is braced and supported at the top/ }).check();
  await save.click();
  await expect(draft).toHaveCount(0);
  await expect(joint.getByRole("list", { name: "Post connection comparison" })).toContainText("These actions occur together");
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    return saved?.project.floorPostConnectionEvidence?.[0]?.cases[0].demand;
  }, CURRENT_DRAFT_KEY)).toEqual({ uplift: 900, width: -603, depth: 550 });
});

test("Workshop calculates the nearest concrete edge from both anchors and flags a narrower footing trial", async ({ page }) => {
  const { project, end } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label, cpt44Standoff);
  if ("problem" in trial) throw Error(trial.problem);
  const post = floorLoadPathAnalyses(trial.project).posts.find(({ postId }) => postId === end.id)!;
  const pad = saveFloorFootingEvidence(trial.project, post, { widthIn: 24, lengthIn: 24, thicknessIn: 10,
    contactWidthIn: 3.5, contactLengthIn: 3.5, concretePcf: 150, extraPermanentLbf: 0, grossAllowablePsf: 1500,
    siteSource: "Synthetic rectangular pad", depth: { type: "interior" } });
  const modeled = saveFloorFootingConcrete(pad, post, { concretePsi: 4000, pedestalTravelIn: 8, pedestalAcrossIn: 8,
    aggregateIn: 0.75, travel: { size: "4", count: 4 }, across: { size: "4", count: 4 }, bottomLayer: "travel",
    development: { method: "documented", source: "Synthetic bar detail" }, source: "Synthetic pad design", confirmed: true });
  const { chat, ask } = await importProject(page, modeled);
  await ask(`Compare post bases for ${label}`);
  await chat.getByRole("article", { name: /^CPT44Z ·/ }).getByRole("button", { name: "Open post base comparison" }).click();
  const joint = page.locator(`[id="floor-post-connection-${post.id}/base"]`);
  await joint.getByRole("combobox", { name: "Post connection design basis" }).selectOption("CPT44Z");
  await joint.getByRole("combobox", { name: "CPT44Z anchorage basis" }).selectOption("catalog");
  await joint.getByRole("combobox", { name: "Catalog anchor detail" }).selectOption("adhesive-away");
  await joint.getByRole("combobox", { name: "Anchor concrete geometry" }).selectOption("pad");
  await joint.getByRole("combobox", { name: "Catalog seismic applicability" }).selectOption("A-B");
  await joint.getByRole("spinbutton", { name: "Effective anchor embedment (in)" }).fill("6");
  await joint.getByRole("spinbutton", { name: "Specified concrete compressive strength (psi)" }).fill("4000");
  await joint.getByRole("spinbutton", { name: "Anchor 1 offset along width (in)" }).fill("-0.78125");
  await joint.getByRole("spinbutton", { name: "Anchor 1 offset along length (in)" }).fill("0.84375");
  await joint.getByRole("spinbutton", { name: "Anchor 2 offset along width (in)" }).fill("0.78125");
  await joint.getByRole("spinbutton", { name: "Anchor 2 offset along length (in)" }).fill("-0.84375");
  await expect(joint.getByText("Nearest edge · 11.156 in from anchor 1 to the +length edge.")).toBeVisible();
  await joint.getByRole("checkbox", { name: /documented two-anchor installation matches/ }).check();
  await joint.getByRole("combobox", { name: "CPT44Z F1 direction" }).selectOption("width");
  await joint.getByRole("spinbutton", { name: "Lowest wood specific gravity" }).fill("0.52");
  await joint.getByRole("spinbutton", { name: "Highest wood moisture content (%)" }).fill("14");
  await joint.getByRole("spinbutton", { name: "Highest sustained temperature (°F)" }).fill("90");
  await joint.getByRole("textbox", { name: "Concrete anchor design source" }).fill("Synthetic direct-pad detail D-80");
  await joint.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic 10-minute wind case W-80");
  await joint.getByRole("textbox", { name: "Load case name" }).fill("Independent uplift");
  await joint.getByRole("spinbutton", { name: "Uplift demand (lbf)" }).fill("700");
  await joint.getByRole("checkbox", { name: /cases use the 10-minute ASD basis/ }).check();
  await joint.getByRole("button", { name: "Save post connection comparison" }).click();
  await expect(joint.getByRole("list", { name: "Post connection comparison" })).toContainText("700 lbf demand · 3035 lbf allowable");
  await ask(`Preview a 18-inch square by 10-inch-thick footing under ${label}`);
  const sizing = chat.getByRole("region", { name: `Compare footing sizes under ${label}` });
  const anchorTrial = sizing.getByRole("article", { name: /^Trial .*CPT44Z anchor geometry$/ });
  await expect(anchorTrial).toContainText("8.1563 in nearest edge distance");
  await expect(anchorTrial).toContainText("The minimum edge distance in the selected detail is 9 in.");
  await anchorTrial.getByRole("button", { name: "Review trial in inspector" }).click();
  const geometry = page.getByRole("list", { name: "Trial CPT44Z anchor geometry" });
  await expect(geometry).toContainText("8.1563 in nearest edge distance");
  await expect(geometry).toContainText("The minimum edge distance in the selected detail is 9 in.");
});

test("Workshop checks a rectangular CPT44Z footing for anchor clearance before reinforcement is recorded", async ({ page }) => {
  const { project, end } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label, cpt44Standoff);
  if ("problem" in trial) throw Error(trial.problem);
  const post = floorLoadPathAnalyses(trial.project).posts.find(({ postId }) => postId === end.id)!;
  const withPad = saveFloorFootingEvidence(trial.project, post, { widthIn: 24, lengthIn: 24, thicknessIn: 10,
    contactWidthIn: 3.5, contactLengthIn: 3.5, concretePcf: 150, extraPermanentLbf: 0, grossAllowablePsf: 1500,
    siteSource: "Synthetic centered pad", depth: { type: "interior" } });
  const joint = floorLoadPathAnalyses(withPad).postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const anchored = saveFloorPostConnection(withPad, joint, { detail: "CPT44Z", source: "Synthetic 10-minute wind case",
    listedBase: { model: "CPT44Z", supportId: trial.base.id, reportRevision: cpt44Standoff.revision, f1Axis: "width",
      specificGravity: 0.52, moisturePercent: 14, temperatureF: 92, dryServiceAndScheduleConfirmed: true,
      anchorUpliftLbf: null, anchorF1Lbf: null, anchorF2Lbf: null, anchorSource: "Synthetic catalog installation",
      catalogAnchor: { rowId: "adhesive-away", concrete: "cracked", seismic: "A-B", concretePsi: 4000, embedmentIn: 6,
        edgeIn: 11.15625, thicknessIn: 10, pedestalDiameterIn: null, matchesCatalogDetail: true,
        padCenters: [{ widthIn: -0.78125, lengthIn: 0.84375 }, { widthIn: 0.78125, lengthIn: -0.84375 }] } },
    cases: [{ name: "Independent uplift", demand: { uplift: 700, width: 0, depth: 0 }, allowable: { uplift: null, width: null, depth: null },
      interaction: "unverified" }] });
  const { chat, ask } = await importProject(page, anchored);
  await ask(`Check anchor clearance for an 18 by 22 by 10 inch footing under ${label}`);
  const answer = chat.getByRole("region", { name: `Check CPT44Z anchor clearance under ${label}` });
  const candidate = answer.getByRole("article", { name: /^Trial 18 × 22 in pad/ });
  await expect(candidate).toContainText("8.2188 in nearest edge distance");
  await expect(candidate).toContainText("The minimum edge distance in the selected detail is 9 in.");
  await expect(candidate).toContainText("19.5625 in wide × 19.6875 in long");
  await ask(`Compare CPT44Z anchor options for an 18 by 22 by 10 inch footing under ${label} with 1500 lbf wind uplift`);
  const choices = chat.getByRole("region", { name: `Compare CPT44Z anchor options under ${label}` });
  const castInPlace = choices.getByRole("article", { name: "Cast-in-place · Corner, away from edge" });
  await expect(castInPlace).toContainText("Candidate for confirmation.");
  await expect(choices.getByRole("article", { name: "SET-3G · Corner, away from edge" })).toContainText("The minimum edge distance in the selected detail is 9 in.");
  await castInPlace.getByRole("button", { name: "Review anchor candidate" }).click();
  const review = page.getByRole("region", { name: "CPT44Z anchor candidate" });
  await expect(review).toContainText("Compared pad · 18 × 22 in");
  await expect(review).toContainText("Recorded pad · 24 × 24 in");
  await expect(review.getByRole("button", { name: "Use candidate in connection draft" })).toHaveCount(0);
  await ask(`Compare anchor options for a 20 by 22 by 10 inch footing under ${label} with 1500 lbf wind uplift`);
  await expect(choices.getByRole("article", { name: "SET-3G · Corner, away from edge" })).toContainText("Candidate for confirmation.");
  await expect(chat.getByRole("button", { name: "Apply proposal", exact: true })).toHaveCount(0);
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    return saved?.project.floorFootingEvidence?.[0]?.widthIn;
  }, CURRENT_DRAFT_KEY)).toBe(24);

  await ask(`Compare CPT44Z anchor options under ${label} with 1500 lbf wind uplift and -150 lbf lateral along post width`);
  await expect(chat).toContainText("for the combined-load review of the wind case on the 24 × 24 in pad");
  await expect(castInPlace).toContainText("Candidate for combined-load review.");
  await castInPlace.getByRole("button", { name: "Review anchor candidate" }).click();
  await review.getByRole("button", { name: "Use candidate in connection draft" }).click();
  const basePanel = page.locator(`[id="floor-post-connection-${post.id}/base"]`);
  await expect(basePanel.getByRole("combobox", { name: "Catalog anchor detail" })).toHaveValue("cast-away");
  await expect(basePanel.getByRole("spinbutton", { name: "Effective anchor embedment (in)" })).toHaveValue("5");
  await expect(basePanel.getByRole("group", { name: "Connection load case 1" }).getByRole("spinbutton", { name: "Uplift demand (lbf)" })).toHaveValue("700");
  await expect(basePanel.getByRole("group", { name: "Connection load case 2" }).getByRole("spinbutton", { name: "Uplift demand (lbf)" })).toHaveValue("1500");
  await expect(basePanel.getByRole("group", { name: "Connection load case 2" }).getByRole("spinbutton", { name: "Lateral along post width demand (lbf)" })).toHaveValue("-150");
  const catalogConfirmation = basePanel.getByRole("checkbox", { name: /documented two-anchor installation matches/ });
  await expect(catalogConfirmation).not.toBeChecked();
  const save = basePanel.getByRole("button", { name: "Save post connection comparison" });
  await expect(save).toBeDisabled();
  await basePanel.getByRole("textbox", { name: "Concrete anchor design source" }).fill("Synthetic cast-in-place construction detail");
  await basePanel.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic updated wind cases");
  await catalogConfirmation.check();
  await basePanel.getByRole("checkbox", { name: /cases use the 10-minute ASD basis/ }).check();
  await save.click();
  const comparison = basePanel.getByRole("list", { name: "Post connection comparison" });
  await expect(comparison).toContainText("700 lbf demand · 3010 lbf allowable");
  await expect(comparison).toContainText("1500 lbf demand · 3010 lbf allowable");
  await expect(comparison).toContainText("-150 lbf demand · 600 lbf allowable");
  await expect(comparison).toContainText("These actions occur together. Confirm the applicable interaction rule before clearing this case.");
  await expect(review).toHaveCount(0);
  await basePanel.getByText("Document CPT44Z combined-load checks", { exact: true }).click();
  const combined = basePanel.getByRole("group", { name: "Candidate combined wind" });
  await expect(combined).toContainText("Lateral along post width · -150 lbf");
  await combined.getByRole("textbox", { name: "Combined-load design source" }).fill("Synthetic assembly and anchor interaction W-3");
  await combined.getByRole("spinbutton", { name: "Connector demand-to-capacity ratio" }).fill("0.86");
  await combined.getByRole("spinbutton", { name: "Anchor-group demand-to-capacity ratio" }).fill("0.94");
  const saveCombined = combined.getByRole("button", { name: "Save combined-load check" });
  await expect(saveCombined).toBeDisabled();
  await combined.getByRole("checkbox", { name: /cited calculation checks the installed post and connector assembly/ }).check();
  await saveCombined.click();
  await expect(comparison).toContainText("Directional limits and the documented connector and anchor-group interaction checks are within their allowances.");
  await expect(comparison).toContainText("connector 0.86 · anchor group 0.94");
});

for (const model of ["ABA44", "CPT44Z"] as const) test(`Workshop routes ${model} compression to a separate gravity comparison`, async ({ page }) => {
  const { project, end } = workshopPostCapFixture();
  const { chat, ask } = await importProject(page, project);
  const label = partLabel(project, end.id);
  await ask(`Preview ${model} for ${label}`);
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await ask(`Check ${model} compression for ${label}`);
  const answer = chat.getByRole("region", { name: "Review concrete post base compression" });
  const concealed = model === "CPT44Z";
  await expect(answer).toContainText(concealed ? "9,805 lbf CPT44Z connector limit" : "6,000 lbf ABA44 connector limit");
  await answer.getByRole("button", { name: "Open concrete base compression check" }).click();
  const check = page.locator(`[id="floor-post-connection-${end.id}-0/base-gravity"]`);
  const save = check.getByRole("button", { name: "Save concrete compression comparison" });
  await check.getByRole("spinbutton", { name: "Post specific gravity" }).fill("0.52");
  await check.getByRole("spinbutton", { name: "Highest post moisture content (%)" }).fill("14");
  await check.getByRole("spinbutton", { name: "Highest sustained post temperature (°F)" }).fill("90");
  await check.getByRole("spinbutton", { name: "Documented concrete compression allowance (lbf)" }).fill(concealed ? "600" : "300");
  if (concealed) {
    await expect(check.getByRole("combobox", { name: "Documented gravity load duration factor" })).toHaveCount(0);
    await check.getByRole("spinbutton", { name: "Documented wood compression allowance at the connection (lbf)" }).fill("300");
  } else await check.getByRole("combobox", { name: "Documented gravity load duration factor" }).selectOption("1");
  await check.getByRole("textbox", { name: "Concrete transfer and load case source" }).fill("Synthetic concrete transfer CT-16");
  await expect(save).toBeDisabled();
  await check.getByRole("checkbox", { name: /centered compression-only ASD case/ }).check();
  await save.click();
  const comparison = check.getByRole("list", { name: "Concrete post base compression comparison" });
  await expect(comparison).toContainText("300 lbf governing compression limit");
  await expect(comparison).toContainText(concealed ? "exceeds the documented post compression allowance" : "exceeds the documented concrete transfer allowance");
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    return [saved?.project.floorConcreteBaseGravityEvidence?.[0]?.concreteAllowableLbf,
      saved?.project.floorPostConnectionEvidence?.length ?? 0];
  }, CURRENT_DRAFT_KEY)).toEqual([concealed ? 600 : 300, 0]);
});

test("Workshop checks footing sliding for a saved lateral post-base case", async ({ page }) => {
  test.setTimeout(120_000);
  const fixture = workshopPostCapFixture();
  const { end, beam } = fixture;
  const compression = workshopBeamDiagonalFixture(fixture.project, beam);
  const { brace, anchor } = compression;
  const mirrored = workshopBeamDiagonalFixture(compression.project, beam, -1);
  const { project } = mirrored;
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label);
  if ("problem" in trial) throw Error(trial.problem);
  const analysis = floorLoadPathAnalyses(trial.project);
  const post = analysis.posts.find(({ postId }) => postId === end.id)!;
  const base = analysis.postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const pad = saveFloorFootingEvidence(trial.project, post, { widthIn: 24, lengthIn: 30, thicknessIn: 12,
    contactWidthIn: 4, contactLengthIn: 4, concretePcf: 150, extraPermanentLbf: 0, grossAllowablePsf: 450,
    siteSource: "Synthetic site bearing F-32", depth: { type: "interior" } });
  const loaded = saveFloorPostConnection(pad, base, { detail: "Designed post base", source: "Synthetic joint design F-32",
    cases: [{ name: "Diagonal wind", demand: { width: 120, depth: 50, uplift: 40 },
      allowable: { width: 400, depth: 300, uplift: 250 }, interaction: "linear" }] });
  const { chat, ask } = await importProject(page, loaded);
  await ask(`Check footing sliding under ${label}`);
  const answer = chat.getByRole("region", { name: "Review foundation sliding and lateral bearing" });
  await expect(answer).toContainText("130 lbf resultant base shear");
  await answer.getByRole("button", { name: "Open foundation lateral check" }).click();
  const soil = page.locator(`[id="floor-post-connection-${post.id}/foundation-soil"]`);
  await soil.getByRole("spinbutton", { name: "Pad width angle from post width toward post depth (degrees)" }).fill("90");
  await soil.getByRole("spinbutton", { name: "Shear transfer height above soil contact (in)" }).fill("12");
  await soil.getByRole("spinbutton", { name: "Simultaneous post compression before uplift (lbf)" }).fill("600");
  await soil.getByRole("spinbutton", { name: "Documented friction coefficient" }).fill("0.15");
  await soil.getByRole("spinbutton", { name: "Eligible dead load before pad weight and uplift (lbf)" }).fill("100");
  await soil.getByRole("textbox", { name: "Soil-plane load case and resistance source" }).fill("Synthetic concurrent soil basis F-33");
  const save = soil.getByRole("button", { name: "Save foundation lateral comparison" });
  await expect(save).toBeDisabled();
  await soil.getByRole("checkbox", { name: /source covers this isolated level pad/ }).check();
  await save.click();
  const result = soil.getByRole("list", { name: "Foundation lateral comparison" });
  await expect(result).toContainText("349.6 psf peak vs 450 psf documented allowable");
  await expect(result).toContainText("130 lbf resultant shear vs 121.5 lbf sliding resistance");
  await expect(result).toContainText("Sliding demand exceeds the recorded resistance");
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    return saved?.project.floorFootingEvidence?.[0]?.soilLateralCases?.[0]?.source;
  }, CURRENT_DRAFT_KEY)).toBe("Synthetic concurrent soil basis F-33");
  await ask(`Trace wind load path for ${label} in case “Diagonal wind”`);
  const trace = chat.getByRole("region", { name: `Trace post-base load path at ${label}` });
  await expect(trace.getByRole("article", { name: /Connector and anchors/ })).toContainText("Within recorded limits");
  await expect(trace.getByRole("article", { name: /Soil contact and sliding/ })).toContainText("Limit exceeded");
  await trace.getByRole("button", { name: "Open lateral post member check" }).click();
  const member = page.locator(`[id="floor-post-connection-${post.id}/lateral-post"]`).getByRole("group", { name: "Diagonal wind" });
  const postValues = [
    ["Concurrent centered compression including self-weight (lbf)", "560"],
    ["First-order bending moment toward post width (lbf·in)", "1800"],
    ["First-order bending moment toward post depth (lbf·in)", "-500"],
    ["Adjusted compression before column stability (psi)", "1250"],
    ["Adjusted stability modulus E′min (psi)", "550000"],
    ["Adjusted bending toward post width (psi)", "1100"],
    ["Adjusted bending toward post depth (psi)", "950"],
    ["Effective column length for width buckling (in)", "96"],
    ["Effective column length for depth buckling (in)", "84"],
    ["Effective edgewise bending length for biaxial stability (in)", "100"],
  ];
  for (const [name, value] of postValues) await member.getByRole("spinbutton", { name, exact: true }).fill(value);
  await member.getByRole("textbox", { name: "Post member load and design source" }).fill("Synthetic frame and restraint design W-4");
  const saveMember = member.getByRole("button", { name: "Save lateral post member check" });
  await expect(saveMember).toBeDisabled();
  await member.getByRole("checkbox", { name: /source covers the same lateral case/ }).check();
  await saveMember.click();
  await expect(member.getByRole("list", { name: "Post member comparison" })).toContainText("NDS beam-column interaction");
  const momentBasis = member.getByRole("combobox", { name: "First-order post moment basis" });
  await momentBasis.selectOption("uniform");
  const upperRestraint = member.getByRole("spinbutton", { name: "Upper restraint height above the post base (in)" });
  await upperRestraint.fill("10.75");
  const widthMoment = member.getByRole("spinbutton", { name: "First-order bending moment toward post width (lbf·in)" });
  await expect(widthMoment).toHaveValue("322.5");
  await expect(member.getByRole("list", { name: "Pinned post load calculation" })).toContainText("120 lbf along width · 50 lbf along depth");
  await momentBasis.selectOption("point");
  await member.getByRole("spinbutton", { name: "Point load height above the post base (in)" }).fill("4.3");
  await expect(widthMoment).toHaveValue("516");
  await expect(member.getByRole("spinbutton", { name: "First-order bending moment toward post depth (lbf·in)" })).toHaveValue("215");
  await expect(member.getByRole("spinbutton", { name: "Effective column length for width buckling (in)" })).toHaveValue("10.75");
  await member.getByRole("checkbox", { name: /source covers the same lateral case/ }).check();
  await saveMember.click();
  await expect(member.getByRole("list", { name: "Post member comparison" })).toContainText("80 lbf along width · 33.33 lbf along depth");
  await trace.getByRole("button", { name: "Open factored footing design" }).click();
  const concrete = page.locator(`[id="floor-post-connection-${post.id}/lateral-footing-strength"]`);
  const caseFields = concrete.getByRole("group", { name: "Diagonal wind" });
  await caseFields.getByRole("spinbutton", { name: "Flexure demand-to-capacity ratio" }).fill("0.76");
  await caseFields.getByRole("spinbutton", { name: "One-way shear demand-to-capacity ratio" }).fill("0.82");
  await caseFields.getByRole("spinbutton", { name: "Two-way punching shear demand-to-capacity ratio" }).fill("1.05");
  await caseFields.getByRole("spinbutton", { name: "Pedestal and footing force transfer demand-to-capacity ratio" }).fill("0.91");
  await caseFields.getByRole("textbox", { name: "Factored concrete design source" }).fill("Synthetic concrete design F-33");
  const saveStrength = caseFields.getByRole("button", { name: "Save factored footing design" });
  await expect(saveStrength).toBeDisabled();
  await caseFields.getByRole("checkbox", { name: /cited design covers the current concrete/ }).check();
  await saveStrength.click();
  await expect(caseFields.getByRole("list", { name: "Factored footing design comparison" })).toContainText("exceed 1.0 for two-way punching shear");
  await ask(`Trace wind load path for ${label} in case “Diagonal wind”`);
  await expect(trace.getByRole("article", { name: /Post compression and bending/ })).toContainText("Within recorded limits");
  const upperTrace = trace.getByRole("article", { name: /Upper restraint demand/ });
  await expect(upperTrace).toContainText("Load delivered to the upper restraint · 80 lbf");
  await expect(trace.getByRole("article", { name: /Factored concrete strength/ })).toContainText("Two-way punching shear · 1.05 demand-to-capacity");
  await expect(trace.getByRole("article", { name: /Soil contact and sliding/ })).toContainText("Limit exceeded");
  await upperTrace.getByRole("button", { name: "Open upper restraint check" }).click();
  const upper = page.locator(`[id="floor-post-connection-${post.id}/upper-post-restraint"]`).getByRole("group", { name: "Diagonal wind" });
  await upper.getByRole("button", { name: "Open receiving beam connection" }).click();
  const top = page.locator(`[id="floor-post-connection-${post.id}/top/${beam.id}"]`);
  await top.getByRole("textbox", { name: "Connector or designed attachment" }).fill("Synthetic upper beam joint U-4");
  await top.getByRole("textbox", { name: "Post joint design source" }).fill("Synthetic upper design basis W-4");
  const otherCase = top.getByRole("group", { name: "Connection load case 1" });
  await otherCase.getByRole("textbox", { name: "Load case name" }).fill("Existing unsaved case");
  await otherCase.getByRole("spinbutton", { name: "Lateral along post width demand (lbf)" }).fill("-17");
  await otherCase.getByRole("spinbutton", { name: "Lateral along post width allowance (lbf)" }).fill("200");
  await upper.getByRole("button", { name: "Draft calculated reaction at this joint" }).click();
  const draftedCase = top.getByRole("group", { name: "Connection load case 2" });
  await expect(otherCase.getByRole("textbox", { name: "Load case name" })).toHaveValue("Existing unsaved case");
  await expect(otherCase.getByRole("spinbutton", { name: "Lateral along post width demand (lbf)" })).toHaveValue("-17");
  await expect(top.getByRole("textbox", { name: "Post joint design source" })).toHaveValue("Synthetic upper design basis W-4");
  await expect(draftedCase.getByRole("textbox", { name: "Load case name" })).toHaveValue("Upper reaction · Diagonal wind");
  await expect(draftedCase.getByRole("spinbutton", { name: "Lateral along post width demand (lbf)" })).toHaveValue("80");
  const depth = draftedCase.getByRole("spinbutton", { name: "Lateral along post depth demand (lbf)" });
  await expect(depth).toHaveValue(/^33\.333333/);
  await expect(depth).not.toBeEditable();
  const uplift = draftedCase.getByRole("spinbutton", { name: "Uplift demand (lbf)" });
  await expect(uplift).toHaveValue("");
  await draftedCase.getByRole("spinbutton", { name: "Lateral along post width allowance (lbf)" }).fill("200");
  await draftedCase.getByRole("spinbutton", { name: "Lateral along post depth allowance (lbf)" }).fill("150");
  await draftedCase.getByRole("combobox", { name: "Interaction for simultaneous actions" }).selectOption("linear");
  await top.getByRole("checkbox", { name: /source covers the entered load directions/ }).check();
  await expect(top.getByRole("button", { name: "Save post connection comparison" })).toBeDisabled();
  await uplift.fill("0");
  await top.getByRole("checkbox", { name: /source covers the entered load directions/ }).check();
  await top.getByRole("button", { name: "Save post connection comparison" }).click();
  const savedCase = upper.getByRole("combobox", { name: "Saved receiving beam load case" });
  await expect(savedCase).toHaveValue("Upper reaction · Diagonal wind");
  await upper.getByRole("textbox", { name: "Upper restraint design source" }).fill("Synthetic upper restraint detail U-4");
  const linkUpper = upper.getByRole("button", { name: "Link upper restraint case" });
  await expect(linkUpper).toBeDisabled();
  await upper.getByRole("checkbox", { name: /source ties the saved joint/ }).check();
  await linkUpper.click();
  await expect(upper.getByRole("list", { name: "Upper restraint comparison" })).toContainText("within the linked joint comparison");
  await ask(`Trace wind load path for ${label} in case “Diagonal wind”`);
  await expect(upperTrace).toContainText("Within recorded limits");
  await expect(trace.getByRole("article", { name: /Soil contact and sliding/ })).toContainText("Limit exceeded");
  const bracingTrace = trace.getByRole("article", { name: /Receiving beam to bracing/ });
  await expect(bracingTrace).toContainText("Inputs needed");
  await expect(bracingTrace).toContainText("roll 140 lbf·in");
  await bracingTrace.getByRole("button", { name: "Open beam bracing check" }).click();
  const bracing = page.locator(`[id="floor-post-connection-${post.id}/beam-bracing"]`).getByRole("group", { name: "Diagonal wind" });
  const near = bracing.getByRole("spinbutton", { name: "Near restraint station (in)" });
  await near.fill("2");
  await bracing.getByRole("spinbutton", { name: "Far restraint station (in)" }).fill("51.5");
  await bracing.getByRole("combobox", { name: "Axial restraint station" }).selectOption("near");
  const demands = bracing.getByRole("list", { name: "Calculated beam bracing demands" });
  await expect(demands).toContainText("with the post reaction between them");
  await near.fill("0");
  await expect(demands).toContainText("33.33333 lbf along beam");
  await expect(demands).toContainText("axial 33.33333 lbf tension");
  await bracing.getByRole("textbox", { name: "Near restraint detail" }).fill("Synthetic brace B-4");
  await bracing.getByRole("textbox", { name: "Far restraint detail" }).fill("Synthetic brace B-5");
  await bracing.getByRole("spinbutton", { name: "Beam demand-to-capacity" }).fill("0.72");
  await bracing.getByRole("spinbutton", { name: "Near restraint demand-to-capacity" }).fill("0.89");
  await bracing.getByRole("spinbutton", { name: "Far restraint demand-to-capacity" }).fill("0.44");
  await bracing.getByRole("textbox", { name: "Beam and bracing design source" }).fill("Synthetic combined bracing design B-6");
  const saveBracing = bracing.getByRole("button", { name: "Save beam bracing design" });
  await expect(saveBracing).toBeDisabled();
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Within recorded limits");
  await expect(bracingTrace).toContainText("Synthetic combined bracing design B-6");
  await bracing.getByRole("combobox", { name: "Far modeled diagonal" }).selectOption(`${brace.id}/${anchor.id}`);
  await expect(bracing.getByRole("spinbutton", { name: "Far restraint station (in)" })).toHaveValue("40.75");
  await expect(bracing.getByText(/lbf compression at each pin/)).toContainText("vertical on lower support");
  const diagonalMode = bracing.getByRole("combobox", { name: "Far diagonal force directions" });
  await diagonalMode.selectOption("tension-only");
  for (const label of ["Far brace axial allowance (lbf)", "Far beam pin allowance (lbf)", "Far lower pin allowance (lbf)"]) {
    await bracing.getByRole("spinbutton", { name: label }).fill("100");
  }
  await expect(saveBracing).toBeDisabled();
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Limit exceeded");
  await expect(bracingTrace).toContainText("limited to the opposite force direction");
  await diagonalMode.selectOption("reversible");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Within recorded limits");
  await expect(bracingTrace).toContainText("Diagonal ASD demand-to-capacity");
  await bracing.getByRole("combobox", { name: "Far brace compression basis" }).selectOption("nds");
  await bracing.getByRole("textbox", { name: "Far brace species and grade" }).fill("Synthetic sawn No. 2 grade");
  await bracing.getByRole("spinbutton", { name: "Far adjusted compression before column stability (psi)" }).fill("1000");
  await bracing.getByRole("spinbutton", { name: "Far adjusted stability modulus E′min (psi)" }).fill("500000");
  const memberAllowance = bracing.getByRole("spinbutton", { name: "Far whole-brace compression allowance (lbf)" });
  await memberAllowance.fill("");
  const calculated = bracing.getByRole("list", { name: "Far calculated brace compression" });
  await expect(calculated).toContainText("Record the whole-brace compression allowance");
  await expect(saveBracing).toBeDisabled();
  await memberAllowance.fill("1");
  await expect(calculated).toContainText("governing 1 lbf");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Limit exceeded");
  await expect(bracingTrace).toContainText("NDS 2018 solid sawn compression");
  await memberAllowance.fill("100");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Within recorded limits");
  await expect(bracingTrace).toContainText("documented whole-brace allowance 100 lbf · governing 100 lbf");
  await bracing.getByRole("combobox", { name: "Far modeled diagonal" }).selectOption(`${mirrored.brace.id}/${mirrored.anchor.id}`);
  await diagonalMode.selectOption("tension-only");
  await bracing.getByRole("combobox", { name: "Far brace tension basis" }).selectOption("nds-tension");
  await bracing.getByRole("textbox", { name: "Far brace species and grade" }).fill("Synthetic sawn No. 2 grade");
  for (const [field, entry] of [["adjusted parallel-to-grain tension (psi)", "450"], ["governing net section (in²)", "6"],
    ["beam pin allowance (lbf)", "75"], ["lower pin allowance (lbf)", "100"]]) {
    await bracing.getByRole("spinbutton", { name: `Far ${field}` }).fill(entry);
  }
  const tensionCheck = bracing.getByRole("list", { name: "Far calculated brace tension" });
  await expect(tensionCheck).toContainText("net area exceeds the modeled gross brace section");
  await expect(saveBracing).toBeDisabled();
  await bracing.getByRole("spinbutton", { name: "Far governing net section (in²)" }).fill("4");
  await bracing.getByRole("checkbox", { name: "Far beam pin bolt-row tear-out" }).check();
  await bracing.getByRole("spinbutton", { name: "Far beam pin bolt count" }).fill("2");
  await bracing.getByRole("spinbutton", { name: "Far adjusted parallel-to-grain shear (psi)" }).fill("20");
  const criticalArea = bracing.getByRole("spinbutton", { name: "Far beam pin critical area on one shear plane (in²)" });
  await criticalArea.fill("0.1");
  await expect(tensionCheck).toContainText("4 lbf calculated · 75 lbf documented pin allowance · governing 4 lbf");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Limit exceeded");
  await expect(bracingTrace).toContainText("NDS 2018 net-section tension");
  await expect(bracingTrace).toContainText("Beam pin Appendix E row tear-out");
  await criticalArea.fill("1");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Within recorded limits");
  await expect(bracingTrace).toContainText("governing 40 lbf");
  await bracing.getByRole("checkbox", { name: "Far beam pin NDS bolt layout" }).check();
  await bracing.getByRole("combobox", { name: "Far bolt layout wood type" }).selectOption("softwood");
  for (const [field, entry] of [["nominal bolt diameter (in)", "0.5"], ["drilled hole diameter (in)", "0.55"],
    ["minimum end distance (in)", "1.5"], ["minimum edge distance (in)", "0.875"],
    ["minimum row spacing (in)", "1.75"], ["group lateral allowance before CΔ (lbf)", "25"]]) {
    await bracing.getByRole("spinbutton", { name: `Far beam pin ${field}` }).fill(entry);
  }
  const layout = bracing.getByRole("list", { name: "Far calculated bolt geometry" });
  await expect(layout).toContainText("Loaded end distance is below the NDS minimum");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Limit exceeded");
  await expect(bracingTrace).toContainText("Loaded end distance is below the NDS minimum");
  await bracing.getByRole("spinbutton", { name: "Far beam pin minimum end distance (in)" }).fill("1.75");
  await expect(layout).toContainText("CΔ 0.5 · 12.5 lbf adjusted group lateral allowance");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Within recorded limits");
  await expect(bracingTrace).toContainText("CΔ 0.5 · 12.5 lbf adjusted group lateral allowance");
  const supportingGroup = bracing.getByRole("combobox", { name: "Far beam pin supporting bolt group" });
  await expect(supportingGroup.getByRole("option", { name: "Same through-bolt group" })).toBeDisabled();
  await supportingGroup.selectOption("separate");
  for (const [field, entry] of [["minimum end distance (in)", "1.5"], ["loaded edge distance (in)", "1.75"],
    ["unloaded edge distance (in)", "0.875"], ["bolt count", "1"], ["nominal bolt diameter (in)", "0.5"],
    ["drilled hole diameter (in)", "0.55"], ["group lateral allowance before CΔ (lbf)", "10"]]) {
    await bracing.getByRole("spinbutton", { name: `Far beam pin supporting ${field}` }).fill(entry);
  }
  await expect(layout).toContainText("Loaded edge distance is below the NDS minimum");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Limit exceeded");
  await expect(bracingTrace).toContainText("Loaded edge distance is below the NDS minimum");
  await bracing.getByRole("spinbutton", { name: "Far beam pin supporting loaded edge distance (in)" }).fill("2");
  await expect(layout).toContainText("7.5 lbf governing lateral allowance");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Within recorded limits");
  await expect(bracingTrace).toContainText("separate bolt groups · 7.5 lbf governing lateral allowance");
  await bracing.getByRole("checkbox", { name: "Far beam pin calculate bolt group action" }).check();
  await bracing.getByRole("combobox", { name: "Far beam pin group connection materials" }).selectOption("wood-metal");
  await bracing.getByRole("combobox", { name: "Far beam pin group shear configuration" }).selectOption("symmetric-double");
  for (const [field, entry] of [["main member modulus (psi)", "1400000"], ["main member area (in²)", "5.25"],
    ["side member modulus (psi)", "30000000"], ["combined side-member area (in²)", "1"],
    ["per-bolt lateral allowance before Cg and CΔ (lbf)", "5"]]) {
    await bracing.getByRole("spinbutton", { name: `Far beam pin ${field}` }).fill(entry);
  }
  await expect(saveBracing).toBeDisabled();
  await bracing.getByRole("checkbox", { name: /Far beam pin one equally spaced row/ }).check();
  await expect(layout).toContainText("NDS 2018 group action Cg 0.9916107");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Limit exceeded");
  await expect(bracingTrace).toContainText("4.958053 lbf governing lateral allowance");
  await bracing.getByRole("spinbutton", { name: "Far beam pin per-bolt lateral allowance before Cg and CΔ (lbf)" }).fill("7");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Within recorded limits");
  await expect(bracingTrace).toContainText("6.941275 lbf governing lateral allowance");
  await bracing.getByRole("checkbox", { name: "Far beam pin calculate per-bolt yield" }).check();
  await bracing.getByRole("combobox", { name: "Far beam pin yield shear configuration" }).selectOption("symmetric-double");
  await bracing.getByRole("combobox", { name: "Far beam pin main bearing member" }).selectOption("wood");
  await bracing.getByRole("combobox", { name: "Far beam pin side bearing member" }).selectOption("steel");
  for (const [field, entry] of [["main bearing length (in)", "1.5"], ["main assigned specific gravity", "0.5"], ["main load angle to grain (degrees)", "0"],
    ["side bearing length (in)", "0.25"], ["side documented dowel bearing strength (psi)", "87000"], ["bolt bending yield strength (psi)", "45000"],
    ["remaining ASD adjustment factor product", "1"]]) {
    await bracing.getByRole("spinbutton", { name: `Far beam pin ${field}` }).fill(entry);
  }
  await expect(saveBracing).toBeDisabled();
  await bracing.getByRole("checkbox", { name: /Far beam pin full shank bearing/ }).check();
  await expect(layout).toContainText("Mode Im governs after ASD adjustments");
  await expect(layout).toContainText("1050 lbf per bolt before Cg and geometry");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Within recorded limits");
  await expect(bracingTrace).toContainText("1050 lbf per bolt before Cg and geometry");
  await bracing.getByRole("checkbox", { name: "Far beam pin check steel tension plate" }).check();
  await bracing.getByRole("combobox", { name: "Far beam pin steel plate count" }).selectOption("2");
  for (const [field, entry] of [["thickness (in)", "0.25"], ["width (in)", "4"],
    ["documented effective width before hole deduction (in)", "4"], ["documented shear lag factor U", "1"],
    ["loaded-end center distance (in)", "0.5"], ["opposite-end center distance (in)", "1"],
    ["specified yield strength (ksi)", "36"], ["specified tensile strength (ksi)", "58"]]) {
    await bracing.getByRole("spinbutton", { name: `Far beam pin steel plate ${field}`, exact: true }).fill(entry);
  }
  await expect(saveBracing).toBeDisabled();
  const plateDetail = bracing.getByRole("checkbox", { name: /Far beam pin documented axial tension/ });
  await plateDetail.check();
  await expect(layout).toContainText("Steel plate loaded end distance is below the standard AISC 360-16 minimum");
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Limit exceeded");
  await expect(bracingTrace).toContainText("Steel plate loaded end distance is below the standard AISC 360-16 minimum");
  await bracing.getByRole("spinbutton", { name: "Far beam pin steel plate loaded-end center distance (in)" }).fill("0.75");
  await plateDetail.check();
  await bracing.getByRole("checkbox", { name: /cited ASD design verifies the restraint layout/ }).check();
  await saveBracing.click();
  await ask(`Review beam bracing from ${label} in case “Diagonal wind”`);
  await expect(bracingTrace).toContainText("Within recorded limits");
  await expect(bracingTrace).toContainText("Steel plate governing allowance 25556.25 lbf");
});

test("Workshop calculates and saves reinforced concrete footing section checks", async ({ page }) => {
  const { project, end } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const base = previewConcretePostBase(project, label);
  if ("problem" in base) throw Error(base.problem);
  const post = floorLoadPathAnalyses(base.project).posts.find(({ postId }) => postId === end.id)!;
  const measured = saveFloorFootingEvidence(base.project, post, { widthIn: 24, lengthIn: 24, thicknessIn: 8,
    contactWidthIn: 4, contactLengthIn: 4, concretePcf: 150, extraPermanentLbf: 0, grossAllowablePsf: 1500,
    siteSource: "Synthetic measured footing and soil P-10", depth: { type: "interior" } });
  const foundation = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const lateral = saveFloorPostConnection(measured, foundation(measured), { detail: "Synthetic footing base", source: "Synthetic load W-5",
    cases: [{ name: "Trial wind", demand: { width: 40, depth: 0, uplift: 0 },
      allowable: { width: 100, depth: null, uplift: null }, interaction: "unverified" },
    { name: "Trial uplift", demand: { width: 0, depth: 0, uplift: 280 },
      allowable: { width: null, depth: null, uplift: 500 }, interaction: "unverified" }] });
  const soil = saveFloorFoundationSoil(lateral, post, foundation(lateral), "Trial wind", { padAngleDeg: 0, shearHeightIn: 8,
    concurrentDownwardLbf: 200, otherDownwardLbf: 0, widthMomentLbfIn: 0, lengthMomentLbfIn: 0, padWeightFactor: 1,
    bearingAllowablePsf: 1500, sliding: { method: "friction", coefficient: 0.2, deadDownwardLbf: 200 }, source: "Synthetic soil case P-10" });
  const loaded = saveFloorFoundationUplift(soil, foundation(soil), { source: "Synthetic uplift case P-10", designDemandLbf: 0,
    resistance: { method: "footing-weight", widthIn: 24, lengthIn: 24, thicknessIn: 8, effectivePcf: 150, weightFactor: 0.6 } });
  const { chat, ask } = await importProject(page, loaded);
  await ask(`Check concrete footing under ${label}`);
  const answer = chat.getByRole("region", { name: "Review reinforced concrete footings" });
  await expect(answer).toContainText("Record the concrete strength");
  await answer.getByRole("button", { name: "Open concrete footing check" }).click();
  const check = page.locator(`[id="floor-post-connection-${post.id}/footing-concrete"]`);
  await check.getByRole("spinbutton", { name: "Specified concrete compressive strength (psi)" }).fill("4000");
  await check.getByRole("spinbutton", { name: "Concrete pedestal dimension along footing width (in)" }).fill("8");
  await check.getByRole("spinbutton", { name: "Concrete pedestal dimension along footing length (in)" }).fill("8");
  await check.getByRole("spinbutton", { name: "Maximum aggregate size (in)" }).fill("0.75");
  await check.getByRole("group", { name: "Along footing width" }).getByRole("spinbutton", { name: "Number of bars" }).fill("4");
  await check.getByRole("group", { name: "Along footing length" }).getByRole("spinbutton", { name: "Number of bars" }).fill("4");
  await check.getByRole("combobox", { name: "Reinforcement development" }).selectOption("documented");
  await check.getByRole("textbox", { name: "Bar development design source" }).fill("Synthetic bar development detail P-10");
  await check.getByRole("textbox", { name: "Concrete pedestal and reinforcement detail source" }).fill("Synthetic reinforced concrete detail F-10");
  const save = check.getByRole("button", { name: "Save concrete footing comparison" });
  await expect(save).toBeDisabled();
  await check.getByRole("checkbox", { name: /normalweight square pad serves one centered pedestal/ }).check();
  await save.click();
  const comparison = check.getByRole("list", { name: "Concrete footing comparison" });
  await expect(comparison).toContainText("Along footing width flexure");
  await expect(comparison).toContainText("Two-way punching shear");
  await expect(comparison).toContainText("effective depth is below the 6 in ACI minimum");
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    return saved?.project.floorFootingEvidence?.[0]?.concreteCases?.[0]?.source;
  }, CURRENT_DRAFT_KEY)).toBe("Synthetic reinforced concrete detail F-10");
  await ask(`Compare footing thickness for ${label}`);
  const alternatives = chat.getByRole("region", { name: `Compare footing thickness under ${label}` });
  await expect(chat).toContainText("10 in is the first thicker whole-inch option");
  await expect(alternatives.getByRole("article", { name: /^Trial 10 in · 40 psf live/ })).toContainText("Pad weight 500 lbf");
  await expect(alternatives.getByRole("article", { name: /^Trial 10 in · 40 psf live/ })).toContainText("Complete upstream loads and self-weight");
  await expect(alternatives.getByRole("article", { name: /^Trial 10 in · Lateral soil · Trial wind/ })).toContainText("10 in from shear transfer to the soil plane");
  await expect(alternatives.getByRole("article", { name: "Saved 8 in · Foundation uplift" })).toContainText("240 lbf effective footing weight");
  await expect(alternatives.getByRole("article", { name: "Trial 10 in · Foundation uplift" })).toContainText("300 lbf effective footing weight");
  await ask(`Compare footing sizes under ${label}`);
  const sizes = chat.getByRole("region", { name: `Compare footing sizes under ${label}` });
  await expect(chat).toContainText("24 in square × 10 in thick uses the least concrete");
  await expect(sizes.getByRole("article", { name: /^Trial 24 in square × 10 in thick · 40 psf live/ })).toContainText("Pad weight 500 lbf");
  await ask(`Preview a 28-inch square by 12-inch-thick footing under ${label}`);
  const wider = sizes.getByRole("article", { name: /^Trial 28 in square × 12 in thick · 40 psf live/ });
  await expect(wider).toContainText("220.43 psf gross soil pressure");
  await expect(wider).toContainText("7.167 in on center");
  await expect(wider).toContainText("Complete upstream loads and self-weight");
  await ask(`Compare footing rebar for a 28-inch square by 12-inch-thick footing under ${label}`);
  const rebar = chat.getByRole("region", { name: `Compare footing rebar under ${label}` });
  await expect(chat).toContainText("6 #3 bars each way uses the least steel area");
  const trialMat = rebar.getByRole("article", { name: /Trial 28 in square × 12 in thick · 6 #3 bars each way/ });
  await expect(trialMat).toContainText("straight bars lack full development");
  await expect(trialMat).not.toContainText("Synthetic bar development detail P-10");
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    const footing = saved?.project.floorFootingEvidence?.[0];
    return [footing?.widthIn, footing?.thicknessIn, footing?.concreteCases?.[0]?.travel];
  }, CURRENT_DRAFT_KEY)).toEqual([24, 8, { size: "4", count: 4 }]);
  await trialMat.getByRole("button", { name: "Review trial in inspector" }).click();
  const draft = page.locator(`[id="floor-post-connection-${post.id}/footing-trial"]`);
  await expect(draft).toBeVisible();
  await expect(draft.getByRole("spinbutton", { name: "Footing width (in)", exact: true })).toHaveValue("28");
  await expect(draft.getByRole("spinbutton", { name: "Footing thickness (in)", exact: true })).toHaveValue("12");
  await expect(draft.getByRole("list", { name: "Trial foundation uplift" })).toContainText("490 lbf effective footing weight");
  const soilSource = draft.getByRole("textbox", { name: "Footing and soil source" });
  await expect(soilSource).toHaveValue("");
  await soilSource.fill("Synthetic documented trial footing and soil F-12");
  const next = draft.getByRole("button", { name: "Review trial reinforcement" });
  await expect(next).toBeDisabled();
  await draft.getByRole("checkbox", { name: /centered, level isolated footing/ }).check();
  await next.click();
  await expect(draft.getByRole("list", { name: "Trial footing and soil comparison" })).toContainText("220.43 psf gross pressure");
  await expect(draft.getByRole("list", { name: "Trial lateral case Trial wind" })).toContainText("12 in from shear transfer to the soil plane");
  const widthBars = draft.getByRole("group", { name: "Along footing width" });
  const lengthBars = draft.getByRole("group", { name: "Along footing length" });
  await expect(widthBars.getByRole("combobox", { name: "Bar size" })).toHaveValue("3");
  await expect(widthBars.getByRole("spinbutton", { name: "Number of bars" })).toHaveValue("6");
  await expect(lengthBars.getByRole("spinbutton", { name: "Number of bars" })).toHaveValue("6");
  await expect(draft.getByRole("combobox", { name: "Reinforcement development" })).toHaveValue("straight");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).project.floorFootingEvidence[0].thicknessIn,
    CURRENT_DRAFT_KEY)).toBe(8);
  const designSource = draft.getByRole("textbox", { name: "Concrete pedestal and reinforcement detail source" });
  await expect(designSource).toHaveValue("");
  await designSource.fill("Synthetic documented trial mat F-12");
  await draft.getByRole("combobox", { name: "Reinforcement development" }).selectOption("documented");
  await draft.getByRole("textbox", { name: "Bar development design source" }).fill("Synthetic documented hook F-12");
  await expect(draft.getByRole("list", { name: "Trial reinforced concrete comparison" })).toContainText("6 #3 bars");
  const apply = draft.getByRole("button", { name: "Save footing and reinforcement" });
  await expect(apply).toBeDisabled();
  await draft.getByRole("checkbox", { name: /normalweight square pad serves one centered pedestal/ }).check();
  await apply.click();
  await expect(draft).toHaveCount(0);
  await expect(check.getByRole("list", { name: "Concrete footing comparison" })).toContainText("Synthetic documented hook F-12");
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    const footing = saved?.project.floorFootingEvidence?.[0];
    return [footing?.widthIn, footing?.thicknessIn, footing?.concreteCases?.[0]?.travel];
  }, CURRENT_DRAFT_KEY)).toEqual([28, 12, { size: "3", count: 6 }]);
  await ask(`Check foundation uplift for ${label}`);
  await expect(chat.getByRole("region", { name: "Review foundation uplift resistance" })).toContainText("Reconfirm the foundation comparison");
});

test("Workshop adds a trial floor beam and opens its actual bearing checks before saving", async ({ page }) => {
  const { project, panel, supports } = workshopCenterBeamFixture();
  const { chat, ask } = await importProject(page, project);
  const [first, last] = supports.map(({ id }) => partLabel(project, id));
  await ask(`Preview a 2x8 center beam under ${partLabel(project, panel.id)} on ${first} and ${last}`);
  const trial = chat.getByRole("region", { name: /Interior floor beam trial/ });
  await expect(chat).toContainText("Compared the saved reactions on 3 joists");
  await expect(trial).toContainText("Peak joist bending changes");
  await expect(trial).toContainText("Peak vertical shear");
  await trial.getByRole("button", { name: "Open trial beam and bearing checks" }).click();
  await expect(page.locator("#floor-receiver-loads")).toContainText(first);
  await expect(page.locator("#floor-receiver-loads")).toContainText(last);
  const beamCount = () => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { project: Project } | null;
    return saved?.project.pieces.filter(({ name }) => name.startsWith("Interior floor beam")).length;
  }, CURRENT_DRAFT_KEY);
  await expect.poll(beamCount).toBe(0);
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await expect(chat).toContainText("The build guide is updated. Resolve the review findings before building.");
  await expect.poll(beamCount).toBe(1);
});

test("Workshop previews a newly unsupported part and restores the selected bearing without losing another edit", async ({ page }) => {
  const { project, bearing, above, spare } = workshopSupportFixture();
  const { chat, ask, select } = await importProject(page, project);
  await select(bearing.id);
  await ask("Move the selected part 10 inches along X");
  const proposal = chat.getByLabel("Current proposal");
  const impact = chat.getByRole("region", { name: "Whole-build review" });
  await expect(proposal).toContainText("Resolve the review findings before building.");
  await expect(impact).toContainText("Supported member");
  await impact.getByRole("article").filter({ hasText: "Supported member" }).getByRole("button", { name: "Select affected parts" }).click();
  await expect(chat.getByRole("button", { name: partLabel(project, above.id), exact: true })).toBeVisible();
  await expect(proposal.getByRole("button", { name: "Restore selected placements" })).toHaveCount(0);

  await select(spare.id);
  await ask("Move the selected part 3 inches along Z");
  await expect(impact).toContainText("Supported member");
  expect(await savedZ(page, spare.id)).toBe(spare.position[2]);
  await select(bearing.id);
  await proposal.getByRole("button", { name: "Restore selected placements" }).click();
  await expect(chat).toContainText(`Restored the workshop positions for ${partLabel(project, bearing.id)}`);
  await expect(proposal).not.toContainText("Resolve the review findings before building.");
  await expect(impact).not.toContainText("Supported member");
  await proposal.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await expect(chat).toContainText("The build guide is updated.");
  await expect.poll(() => savedZ(page, spare.id)).toBe(spare.position[2] + 3);
  const saved = await page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as { project: Project }).project, CURRENT_DRAFT_KEY);
  expect(saved.pieces.find(({ id }) => id === bearing.id)?.position).toEqual(bearing.position);
});

test("Workshop keeps unresolved structural status in the apply confirmation", async ({ page }) => {
  const { project, bearing } = workshopSupportFixture();
  const { chat, ask, select } = await importProject(page, project);
  await select(bearing.id);
  await ask("Move the selected part 10 inches along X");
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await expect(chat).toContainText("The build guide is updated. Resolve the review findings before building.");
});

test("a Workshop move previews an invalidated landing brace review and links to the proposed model", async ({ page }) => {
  const { project, input, upper, middle, lower, braces } = landingLateralFixture();
  const saved = saveStairLanding(project, upper.id, middle.id, lower.id, input);
  const { chat, ask, select } = await importProject(page, saved);
  const brace = braces[0];
  await select(brace.id);
  await ask("Move the selected brace 3 inches along -Z");
  const impact = chat.getByRole("region", { name: "Whole-build review" });
  await expect(chat).toContainText("1 deck or stair check changed");
  await expect(impact.getByRole("article", { name: `Intermediate landing · ${partLabel(saved, middle.id)}` })).toContainText("Reconfirm the platform detail");
  await impact.getByRole("button", { name: "Open proposal landing check" }).click();
  const landing = page.locator("#deck-stair-landing");
  await expect(landing.getByRole("list", { name: "Saved intermediate landing review" })).toContainText("Reconfirm the platform detail");
  await expect(landing.getByRole("list", { name: "Intermediate landing preview" })).toContainText("needs retained side contact");
  await expect(landing.getByRole("button", { name: "Save intermediate landing review" })).toHaveCount(0);
  expect(await savedZ(page, brace.id)).toBe(brace.position[2]);
  await ask("Move the selected brace 3 inches along Z");
  await ask("What changed structurally?");
  await expect(chat).toContainText("zero new construction findings");
  await expect(impact.getByRole("article", { name: `Intermediate landing · ${partLabel(saved, middle.id)}` })).toHaveCount(0);
  await chat.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page.getByText("Proposal preview", { exact: true })).toHaveCount(0);
  expect(await savedZ(page, brace.id)).toBe(brace.position[2]);
});

test("Workshop selects both ends of a lost screw location and checks joint contact in the proposal", async ({ page }) => {
  const { project, plan, head, receiver } = workshopScrewFixture();
  const { chat, ask, select } = await importProject(page, project);
  await select(receiver.id);
  await ask("Move the selected board 3 inches along -Z");
  const impact = chat.getByRole("region", { name: "Whole-build review" });
  await expect(chat).toContainText("1 saved connection plan needs rechecking");
  await impact.getByRole("button", { name: "Select affected connection parts" }).click();
  await expect(chat.getByRole("button", { name: partLabel(project, head.id), exact: true })).toBeVisible();
  await expect(chat.getByRole("button", { name: partLabel(project, receiver.id), exact: true })).toBeVisible();
  await ask("How should I connect these?");
  const joint = chat.getByRole("region", { name: "Workspace joint review" });
  await expect(joint).toContainText("Faces are apart");
  await expect(joint).toContainText(plan.label);
  await joint.getByRole("button", { name: "Select joint parts" }).click();
  expect(await savedZ(page, receiver.id)).toBe(receiver.position[2]);
  await chat.getByRole("button", { name: "Discard", exact: true }).click();
  expect(await savedZ(page, receiver.id)).toBe(receiver.position[2]);
});

test("Workshop previews a compression stop move and selects the affected screw load path", async ({ page }) => {
  const { project, plan, other, head, receiver, stop } = sdwsReviewedSharedBearingFixture();
  const { chat, ask, select } = await importProject(page, project);
  await select(stop.id);
  await ask("Move the selected stop 1 inch along -Z");
  const impact = chat.getByRole("region", { name: "Whole-build review" });
  await expect(chat).toContainText("2 saved screw load comparisons need rechecking");
  const row = impact.getByRole("article", { name: `${plan.label} · SDWS load comparison` });
  await expect(row).toContainText("Primary joint");
  await expect(row).toContainText("modeled compression bearing");
  await expect(impact.getByRole("article", { name: `${other.label} · SDWS load comparison` })).toContainText("Second joint");
  await row.getByRole("button", { name: "Select affected screw load path" }).click();
  for (const part of [head, receiver, stop])
    await expect(chat.getByRole("button", { name: partLabel(project, part.id), exact: true })).toBeVisible();
  expect(await savedZ(page, stop.id)).toBe(stop.position[2]);
  await ask(`Check shared prying bearing between ${partLabel(project, head.id)} and ${partLabel(project, receiver.id)}`);
  await expect(chat.getByRole("list", { name: `Screw strength for ${plan.label}` })).toContainText("Reconfirm the service load comparison");
  await chat.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page.getByText("Proposal preview", { exact: true })).toHaveCount(0);
  expect(await savedZ(page, stop.id)).toBe(stop.position[2]);
});

test("Workshop records an eccentric bearing load, reports the required moment, and flags a moved support", async ({ page }) => {
  const { project, top, right } = gravityBearingFixture();
  const { chat, ask, select } = await importProject(page, project);
  const prompt = `Check bearing footprint for ${partLabel(project, top.id)}`;
  await ask(prompt);
  await chat.getByRole("button", { name: "Open bearing load check", exact: true }).click();
  const panel = page.locator("details[data-gravity-bearing]");
  await expect(panel).toHaveAttribute("open", "");
  const fill = async (index: number, name: string, lbf: string, x: string) => {
    const group = panel.getByRole("group", { name: `Load ${index}`, exact: true });
    await group.getByRole("textbox", { name: "Load name" }).fill(name);
    await group.getByRole("spinbutton", { name: "Downward force (lbf)" }).fill(lbf);
    await group.getByRole("spinbutton", { name: "X offset (in)" }).fill(x);
    await group.getByRole("spinbutton", { name: "Z offset (in)" }).fill("0");
  };
  await fill(1, "Member weight", "25", "0");
  await panel.getByRole("button", { name: "Add downward load" }).click();
  await fill(2, "Payload", "100", "10");
  await panel.getByRole("textbox", { name: "Load source and concurrent case" }).fill("Synthetic use case with both loads acting");
  await expect(panel.getByRole("list", { name: "Bearing load preview" })).toContainText("250 lbf·in overturning moment");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  await expect(panel.getByRole("list", { name: "Saved bearing load check" })).toContainText("2 in beyond a bearing edge");
  await expect.poll(() => page.evaluate((key) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    return project.gravityBearingCases?.[0].loads.length;
  }, CURRENT_DRAFT_KEY)).toBe(2);

  await ask(prompt);
  await expect(chat).toContainText("250 lbf·in overturning moment");
  await select(right.id);
  await ask("Move the selected board 1 inch along +X");
  await expect(chat.getByRole("button", { name: "Discard", exact: true })).toBeVisible();
  await expect(chat.getByRole("article", { name: `Vertical bearing loads · ${partLabel(project, top.id)}` })).toContainText("The bearing geometry or support path changed");
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    return project.pieces.find((piece) => piece.id === id)?.position[0];
  }, { key: CURRENT_DRAFT_KEY, id: right.id })).toBe(right.position[0]);
  await ask(prompt);
  await expect(chat).toContainText("The bearing geometry or support path changed");
  await expect(chat.getByRole("button", { name: "Open bearing load check", exact: true })).toHaveCount(0);
  await chat.getByRole("button", { name: "Discard", exact: true }).click();
  await ask(prompt);
  await expect(chat.getByRole("button", { name: "Open bearing load check", exact: true })).toBeVisible();
});

test("Workshop compares peak wood bearing pressure and keeps separation visible under both allowables", async ({ page }) => {
  const { project, top } = gravityPressureFixture();
  const { chat, ask } = await importProject(page, project);
  const prompt = `Check bearing pressure for ${partLabel(project, top.id)}`;
  await ask(prompt);
  await chat.getByRole("button", { name: "Open bearing load check", exact: true }).click();
  const panel = page.locator("details[data-gravity-bearing]");
  await panel.getByRole("textbox", { name: "Load name" }).fill("Combined downward load");
  await panel.getByRole("spinbutton", { name: "Downward force (lbf)" }).fill("4400");
  await panel.getByRole("spinbutton", { name: "X offset (in)" }).fill("2");
  await panel.getByRole("spinbutton", { name: "Z offset (in)" }).fill("0");
  await panel.getByRole("textbox", { name: "Load source and concurrent case" }).fill("Synthetic concurrent service case");
  const preview = panel.getByRole("list", { name: "Bearing load preview" });
  await expect(preview).toContainText("266.67 psi estimated peak bearing pressure · 75%");
  await panel.getByRole("checkbox", { name: "Compare with adjusted bearing allowables" }).check();
  const save = panel.getByRole("button", { name: "Save bearing load case" });
  await expect(save).toBeDisabled();
  await panel.getByRole("spinbutton", { name: "Loaded wood allowable (psi)" }).fill("300");
  const supporting = panel.getByRole("spinbutton", { name: "Supporting wood allowable (psi)" });
  await supporting.fill("250");
  await panel.getByRole("textbox", { name: "Bearing allowable source" }).fill("Synthetic adjusted values for the bearing faces");
  await expect(preview).toContainText("entered allowable for supporting wood");
  await save.click();
  const saved = panel.getByRole("list", { name: "Saved bearing load check" });
  await expect(saved).toContainText("entered allowable for supporting wood");
  await ask(prompt);
  await expect(chat).toContainText("266.67 psi estimated peak bearing pressure");

  await supporting.fill("300");
  await save.click();
  await expect(saved).toContainText("within both entered allowables");
  await expect(saved).toContainText("Part of the seat unloads");
  await expect.poll(() => page.evaluate((key) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    const entry = project.gravityBearingCases?.[0];
    return { supportPsi: entry?.pressure?.supportPsi, signed: !!entry?.pressureSignature };
  }, CURRENT_DRAFT_KEY)).toEqual({ supportPsi: 300, signed: true });
});

test("Workshop links a real SDWS withdrawal case to bearing overturning and keeps the two demands distinct", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-24T16:00:00Z"));
  const { project, top, plan } = gravityUpliftFixture();
  const { chat, ask } = await importProject(page, project);
  const prompt = `Check bearing uplift for ${partLabel(project, top.id)}`;
  await ask(prompt);
  await chat.getByRole("button", { name: "Open bearing load check", exact: true }).click();
  const panel = page.locator("details[data-gravity-bearing]");
  await panel.getByRole("textbox", { name: "Load name" }).fill("Combined gravity");
  await panel.getByRole("spinbutton", { name: "Downward force (lbf)" }).fill("25");
  await panel.getByRole("spinbutton", { name: "X offset (in)" }).fill("6");
  await panel.getByRole("spinbutton", { name: "Z offset (in)" }).fill("0");
  await panel.getByRole("textbox", { name: "Load source and concurrent case" }).fill("Synthetic gravity resultant");
  const preview = panel.getByRole("list", { name: "Bearing load preview" });
  await expect(preview).toContainText("50 lbf·in overturning moment");
  const withdrawal = panel.getByRole("combobox", { name: "Withdrawal-only screw case" });
  const selectCase = (name: string) => withdrawal.selectOption(JSON.stringify([plan.id, name]));
  await selectCase("Insufficient restraint");
  await panel.getByRole("textbox", { name: "Concurrent bearing and screw load basis" }).fill("Synthetic concurrent screw action");
  await expect(preview).toContainText("The entered screw force leaves the compression resultant at or beyond a bearing edge");
  await selectCase("Concurrent design");
  await panel.getByRole("checkbox", { name: "Compare with adjusted bearing allowables" }).check();
  await panel.getByRole("spinbutton", { name: "Loaded wood allowable (psi)" }).fill("20");
  await panel.getByRole("spinbutton", { name: "Supporting wood allowable (psi)" }).fill("20");
  await panel.getByRole("textbox", { name: "Bearing allowable source" }).fill("Synthetic adjusted wood allowables");
  await expect(preview).toContainText("60 lbf withdrawal versus 90.805 lbf adjusted withdrawal allowable");
  await expect(preview).toContainText("85 lbf compression");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  await expect(panel.getByRole("list", { name: "Saved bearing load check" })).toContainText("2.9545 psi estimated peak bearing pressure");
  await expect.poll(() => page.evaluate((key) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    const entry = project.gravityBearingCases?.[0];
    return { name: entry?.uplift?.caseName, hasSignature: !!entry?.upliftSignature };
  }, CURRENT_DRAFT_KEY)).toEqual({ name: "Concurrent design", hasSignature: true });
  await ask(prompt);
  await expect(chat).toContainText("9.0909 lbf is the static tension lower bound");
  await panel.getByRole("button", { name: "Open linked screw plan" }).click();
  await expect(page.getByRole("region", { name: "Wood fastener plans" }).locator(`[data-fastener-plan-id="${plan.id}"]`)).toBeVisible();
});

test("Workshop carries a restrained seat’s net gravity load to the next member and finds an unbalanced lower seat", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-24T16:00:00Z"));
  const { project, top, support, plan } = gravityUpliftFixture(true);
  const withSource = saveGravityBearing(project, top.id, {
    basis: "Synthetic upper gravity case", loads: [{ name: "Combined gravity", lbf: 25, xIn: 6, zIn: 0 }],
    pressure: { loadedPsi: 20, supportPsi: 20, source: "Synthetic wood bearing limits" },
    uplift: { planId: plan.id, caseName: "Concurrent design", basis: "Synthetic concurrent screw action" },
  });
  const { chat, ask } = await importProject(page, withSource);
  const upper = partLabel(withSource, top.id), lower = partLabel(withSource, support.id);
  await ask(`Trace bearing load path from ${upper}`);
  await expect(chat).toContainText("85 lbf compression");
  await expect(chat.getByRole("article", { name: `Bearing below on ${lower}` })).toContainText("available as an incoming load");
  await chat.getByRole("button", { name: `Open ${lower} bearing check`, exact: true }).click();
  const panel = page.locator("details[data-gravity-bearing]");
  await panel.getByRole("checkbox", { name: `Include bearing load from ${upper}` }).check();
  await panel.getByRole("textbox", { name: "Load name" }).fill("Supporting member weight");
  await panel.getByRole("spinbutton", { name: "Downward force (lbf)" }).fill("5");
  await panel.getByRole("spinbutton", { name: "X offset (in)" }).fill("0");
  await panel.getByRole("spinbutton", { name: "Z offset (in)" }).fill("0");
  await panel.getByRole("textbox", { name: "Load source and concurrent case" }).fill("Synthetic local weight concurrent with upper case");
  const preview = panel.getByRole("list", { name: "Bearing load preview" });
  await expect(preview).toContainText(`${upper} transfers 25 lbf at X 6 in`);
  await expect(preview).toContainText("30 lbf resultant · X 5 in");
  await expect(preview).toContainText("1 in beyond a bearing edge");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  await expect(panel.getByRole("list", { name: "Saved bearing load check" })).toContainText("1 in beyond a bearing edge");
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    const entry = project.gravityBearingCases?.find(({ pieceId }) => pieceId === id);
    return { incoming: entry?.incoming, localWeights: entry?.loads.map(({ lbf }) => lbf), signed: !!entry?.incomingSignature };
  }, { key: CURRENT_DRAFT_KEY, id: support.id })).toEqual({ incoming: [top.id], localWeights: [5], signed: true });
  await ask(`Trace bearing load path from ${lower}`);
  await expect(chat).toContainText("30 lbf resultant · X 5 in");
});

test("Workshop resolves two eccentric wood seat reactions and transfers only the selected support's load", async ({ page }) => {
  const { project, top, left, right } = gravityTwoSeatFixture();
  const { chat, ask } = await importProject(page, project);
  const upper = partLabel(project, top.id), first = partLabel(project, left.id), second = partLabel(project, right.id);
  await ask(`Check bearing reactions for ${upper}`);
  await chat.getByRole("button", { name: "Open bearing load check", exact: true }).click();
  const panel = page.locator("details[data-gravity-bearing]");
  const enterForce = async (name: string, force: string, x: string, z: string) => {
    await panel.getByRole("textbox", { name: "Load name" }).fill(name);
    await panel.getByRole("spinbutton", { name: "Downward force (lbf)" }).fill(force);
    await panel.getByRole("spinbutton", { name: "X offset (in)" }).fill(x);
    await panel.getByRole("spinbutton", { name: "Z offset (in)" }).fill(z);
    await panel.getByRole("textbox", { name: "Load source and concurrent case" }).fill("Synthetic concurrent gravity case");
  };
  await enterForce("Eccentric service load", "220", "1", "0.5");
  await panel.getByRole("checkbox", { name: "Calculate reactions for two seats" }).check();
  const save = panel.getByRole("button", { name: "Save bearing load case" });
  await expect(save).toBeDisabled();
  for (const label of [first, second]) {
    const seat = panel.getByRole("group", { name: `Bearing on ${label}`, exact: true });
    await seat.getByRole("spinbutton", { name: "Loaded wood allowable (psi)" }).fill("100");
    await seat.getByRole("spinbutton", { name: "Supporting wood allowable (psi)" }).fill("100");
  }
  await panel.getByRole("textbox", { name: "Two-seat stiffness and allowable source" }).fill("Synthetic equal contact stiffness and adjusted bearing limits");
  const preview = panel.getByRole("list", { name: "Bearing load preview" });
  await expect(preview).toContainText(`${first} · 84.6154 lbf reaction at X -3.9 in, Z 0.65 in`);
  await expect(preview).toContainText(`${second} · 135.385 lbf reaction at X 4.0625 in, Z 0.40625 in`);
  await save.click();
  await expect(panel.getByRole("list", { name: "Saved bearing load check" })).toContainText("Two-seat compression model");
  await ask(`Trace bearing load path from ${upper}`);
  await expect(chat.getByRole("article", { name: `Bearing below on ${first}` })).toContainText("84.6154 lbf from the saved two-seat case");
  await chat.getByRole("button", { name: `Open ${first} bearing check`, exact: true }).click();
  await panel.getByRole("checkbox", { name: `Include bearing load from ${upper}` }).check();
  await enterForce("Lower member weight", "15", "0", "0");
  await expect(preview).toContainText(`${upper} transfers 84.6154 lbf at X 0.1 in, Z 0.65 in`);
  await expect(preview).toContainText("99.615 lbf resultant");
  await save.click();
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    return project.gravityBearingCases?.find(({ pieceId }) => pieceId === id)?.incoming;
  }, { key: CURRENT_DRAFT_KEY, id: left.id })).toEqual([top.id]);
});

test("Workshop records beam strength and deflection limits against the resolved bearing case", async ({ page }) => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const { chat, ask } = await importProject(page, project);
  const label = partLabel(project, top.id);
  await ask(`Check beam bending for ${label}`);
  await expect(chat).toContainText("enter the member design values");
  await chat.getByRole("button", { name: "Open bearing load check", exact: true }).click();
  const panel = page.locator("details[data-gravity-bearing]");
  await panel.getByRole("textbox", { name: "Load name" }).fill("Concurrent gravity");
  for (const [name, value] of [["Downward force (lbf)", "500"], ["X offset (in)", "0"], ["Z offset (in)", "0"]]) {
    await panel.getByRole("spinbutton", { name }).fill(value);
  }
  await panel.getByRole("textbox", { name: "Load source and concurrent case" }).fill("Synthetic load including member weight");
  await panel.getByRole("checkbox", { name: "Calculate reactions for two seats" }).check();
  for (const piece of [left, right]) {
    const seat = panel.getByRole("group", { name: `Bearing on ${partLabel(project, piece.id)}`, exact: true });
    await seat.getByRole("spinbutton", { name: "Loaded wood allowable (psi)" }).fill("100");
    await seat.getByRole("spinbutton", { name: "Supporting wood allowable (psi)" }).fill("100");
  }
  await panel.getByRole("textbox", { name: "Two-seat stiffness and allowable source" }).fill("Synthetic equal stiffness");
  await panel.getByRole("checkbox", { name: "Compare bending, shear and deflection" }).check();
  await expect(panel.getByRole("button", { name: "Save bearing load case" })).toBeDisabled();
  for (const [name, value] of [
    ["Adjusted bending value (psi)", "1500"],
    ["Adjusted shear value (psi)", "80"],
    ["Adjusted modulus of elasticity (psi)", "1600000"],
    ["Allowable deflection for this case (in)", "0.16"],
  ]) {
    await panel.getByRole("spinbutton", { name }).fill(value);
  }
  await panel.getByRole("textbox", { name: "Member design values and deflection source" }).fill("Synthetic adjusted values and test deflection criterion");
  const preview = panel.getByRole("list", { name: "Bearing load preview" });
  await expect(preview).toContainText("Peak sagging moment 10500 lbf·in");
  await expect(preview).toContainText("Flexural deflection 0.18554 in vs 0.16 in entered limit · exceeds limit.");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  await expect(panel.getByRole("list", { name: "Saved bearing load check" })).toContainText("exceeds limit");
  await ask(`Check bearing member deflection for ${label}`);
  await expect(chat).toContainText("Resolve the upper bearing and member comparisons before linking this load.");
  await expect(chat).toContainText("Flexural deflection 0.18554 in vs 0.16 in entered limit");
  const allowable = panel.getByRole("spinbutton", { name: "Allowable deflection for this case (in)" });
  await expect(allowable).toHaveValue("0.16");
  await allowable.fill("0.2");
  await expect(preview).toContainText("Flexural deflection 0.18554 in vs 0.2 in entered limit · within limit.");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    const record = project.gravityBearingCases?.find(({ pieceId }) => pieceId === id);
    return { allowable: record?.memberDesign?.deflectionIn, current: !!record?.memberDesignSignature };
  }, { key: CURRENT_DRAFT_KEY, id: top.id })).toEqual({ allowable: 0.2, current: true });
});

test("Workshop switches named bearing cases and opens the matching case on a support", async ({ page }) => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const full = saveGravityBearing(project, top.id, {
    basis: "Synthetic full loading",
    loads: [{ name: "Full gravity", lbf: 500, xIn: 0, zIn: 0 }],
    twoSeat: {
      source: "Synthetic equal stiffness",
      seats: [
        { supportId: left.id, loadedPsi: 100, supportPsi: 100 },
        { supportId: right.id, loadedPsi: 100, supportPsi: 100 },
      ],
    },
    memberDesign: {
      bendingPsi: 1500, shearPsi: 80, modulusPsi: 1600000, deflectionIn: 0.2, source: "Synthetic full-case values",
    },
  }, "Full storage");
  const { chat, ask } = await importProject(page, full);
  const upper = partLabel(project, top.id), lower = partLabel(project, left.id);
  await ask(`Check beam bending for ${upper} in case "Full storage"`);
  await chat.getByRole("button", { name: "Open bearing load check", exact: true }).last().click();
  const panel = page.locator("details[data-gravity-bearing]");
  const cases = panel.getByRole("combobox", { name: "Bearing load case" });
  await expect(cases).toHaveValue("full storage");
  await panel.getByRole("button", { name: "Add bearing case" }).click();
  const name = panel.getByRole("textbox", { name: "New bearing case name" });
  await name.fill("FULL STORAGE");
  await expect(panel.getByRole("button", { name: "Use case name" })).toBeDisabled();
  await name.fill("Service use");
  await panel.getByRole("button", { name: "Use case name" }).click();
  await expect(cases).toHaveValue("service use");
  await expect(panel.getByRole("textbox", { name: "Load name" })).toHaveValue("");

  const enterForce = async (lbf: string) => {
    await panel.getByRole("textbox", { name: "Load name" }).fill("Concurrent gravity");
    await panel.getByRole("spinbutton", { name: "Downward force (lbf)" }).fill(lbf);
    await panel.getByRole("spinbutton", { name: "X offset (in)" }).fill("0");
    await panel.getByRole("spinbutton", { name: "Z offset (in)" }).fill("0");
    await panel.getByRole("textbox", { name: "Load source and concurrent case" }).fill("Synthetic service case");
  };
  await enterForce("320");
  await panel.getByRole("checkbox", { name: "Calculate reactions for two seats" }).check();
  for (const piece of [left, right]) {
    const seat = panel.getByRole("group", { name: `Bearing on ${partLabel(project, piece.id)}`, exact: true });
    await seat.getByRole("spinbutton", { name: "Loaded wood allowable (psi)" }).fill("100");
    await seat.getByRole("spinbutton", { name: "Supporting wood allowable (psi)" }).fill("100");
  }
  await panel.getByRole("textbox", { name: "Two-seat stiffness and allowable source" }).fill("Synthetic equal stiffness");
  await panel.getByRole("checkbox", { name: "Compare bending, shear and deflection" }).check();
  await panel.getByRole("checkbox", { name: "Bending and shear limits" }).uncheck();
  await expect(panel.getByRole("spinbutton", { name: "Adjusted bending value (psi)" })).toHaveCount(0);
  for (const [label, value] of [
    ["Adjusted modulus of elasticity (psi)", "1600000"],
    ["Allowable deflection for this case (in)", "0.15"],
  ]) {
    await panel.getByRole("spinbutton", { name: label }).fill(value);
  }
  await panel.getByRole("textbox", { name: "Member design values and deflection source" }).fill("Synthetic service limits");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  const saved = panel.getByRole("list", { name: "Saved bearing load check" });
  await expect(saved).toContainText("320 lbf resultant");
  await expect(saved).toContainText("Flexural deflection");
  await expect(saved).not.toContainText("Bending");
  await cases.selectOption("full storage");
  await expect(saved).toContainText("500 lbf resultant");
  await ask(`Trace bearing load path from ${upper} in case Service use`);
  await chat.getByRole("button", { name: `Open ${lower} bearing check`, exact: true }).last().click();
  await expect(cases).toHaveValue("service use");
  await panel.getByRole("checkbox", { name: `Include bearing load from ${upper}` }).check();
  await enterForce("15");
  await expect(panel.getByRole("list", { name: "Bearing load preview" })).toContainText("175 lbf resultant");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    return project.gravityBearingCases?.find((entry) => entry.pieceId === id && entry.caseName === "Service use")?.incoming;
  }, { key: CURRENT_DRAFT_KEY, id: left.id })).toEqual([top.id]);
});

test("Workshop calculates a lower bending allowable for a longer unbraced beam", async ({ page }) => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const known = saveGravityBearing(project, top.id, {
    basis: "Synthetic full gravity load",
    loads: [{ name: "Concurrent gravity", lbf: 500, xIn: 0, zIn: 0 }],
    twoSeat: {
      source: "Synthetic equal stiffness and bearing allowables",
      seats: [
        { supportId: left.id, loadedPsi: 100, supportPsi: 100 },
        { supportId: right.id, loadedPsi: 100, supportPsi: 100 },
      ],
    },
    memberDesign: { bendingPsi: 1500, shearPsi: 80, source: "Synthetic wood values" },
  }, "Full loading");
  const { chat, ask } = await importProject(page, known);
  await ask(`Check beam stability for ${partLabel(project, top.id)} in case Full loading`);
  await chat.getByRole("button", { name: "Open bearing load check", exact: true }).click();
  const panel = page.locator("details[data-gravity-bearing]");
  await expect(panel.getByRole("list", { name: "Saved bearing load check" })).toContainText("Bending 1388.4 psi vs 1500 psi entered limit");
  await panel.getByRole("checkbox", { name: "Calculate beam lateral stability" }).check();
  const bending = panel.getByRole("spinbutton", { name: "Bending value before stability (psi)" });
  await expect(bending).toHaveValue("");
  await bending.fill("1500");
  const restraint = panel.getByRole("group", { name: "Compression edge restraint" });
  await restraint.getByRole("spinbutton", { name: "Adjusted minimum modulus Eₘᵢₙ (psi)" }).fill("450000");
  const effectiveLength = restraint.getByRole("spinbutton", { name: "Top edge effective length for sagging (in)" });
  await effectiveLength.fill("170");
  await restraint.getByRole("textbox", { name: "Beam restraint and effective-length source" }).fill("Synthetic 2018 NDS restraint and length evidence");
  const save = panel.getByRole("button", { name: "Save bearing load case" });
  await expect(save).toBeDisabled();
  await restraint.getByRole("checkbox", { name: /Bearing restraints prevent rotation/ }).check();
  const preview = panel.getByRole("list", { name: "Bearing load preview" });
  await expect(preview).toContainText("Sagging bending 1388.4 psi vs 1128.3 psi stability-adjusted limit · exceeds limit.");
  await save.click();
  await ask(`Check beam lateral stability for ${partLabel(project, top.id)} in case Full loading`);
  await expect(chat).toContainText("Cₗ 0.75217");
  await expect(effectiveLength).toHaveValue("170");
  await effectiveLength.fill("84");
  await expect(preview).toContainText("Sagging bending 1388.4 psi vs 1417.2 psi stability-adjusted limit · within limit.");
  await save.click();
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    return project.gravityBearingCases?.find(({ pieceId }) => pieceId === id)?.memberDesign?.stability?.saggingEffectiveLengthIn;
  }, { key: CURRENT_DRAFT_KEY, id: top.id })).toBe(84);
});

test("Workshop previews a deeper beam, blocks an overlap and saves the reviewed geometry", async ({ page }) => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const block = part("Blocking over the beam", "stud", [8, 1.5, 3.5], [0, 7.75, 0], top.stepId, top.assembly);
  const model = ensurePartLabels({ ...project, pieces: [...project.pieces, block] });
  const baseline = saveGravityBearing(model, top.id, {
    basis: "Synthetic beam and applied loading",
    loads: [{ name: "Concurrent load", lbf: 500, xIn: 0, zIn: 0 }],
    twoSeat: {
      source: "Synthetic equal stiffness and bearing allowables",
      seats: [
        { supportId: left.id, loadedPsi: 100, supportPsi: 100 },
        { supportId: right.id, loadedPsi: 100, supportPsi: 100 },
      ],
    },
    memberDesign: { bendingPsi: 1200, shearPsi: 80, modulusPsi: 1_600_000, deflectionIn: 0.16, source: "Synthetic adjusted values" },
  }, "Storage");
  const { chat, ask, select } = await importProject(page, baseline);
  await ask("Compare beam sizes for P001 in case Storage");
  const options = chat.getByRole("region", { name: "Beam sizes for P001 · Storage" });
  await expect(options.getByRole("article", { name: "2 × 8 · 7.25 in actual depth" })).toContainText("799.05 psi peak bending");
  await expect(options.getByRole("link", { name: "AWC sawn lumber section properties" })).toBeVisible();
  await options.getByRole("button", { name: "Preview 2 × 8", exact: true }).click();
  const apply = chat.getByRole("button", { name: "Apply proposal", exact: true });
  await expect(apply).toBeDisabled();
  await expect(chat).toContainText("needs clearance at P004");
  const stock = () => page.evaluate(({ key, id }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    const beam = project.pieces.find((piece) => piece.id === id)!;
    return { material: beam.material, underside: beam.position[1] - beam.size[1] / 2 };
  }, { key: CURRENT_DRAFT_KEY, id: top.id });
  expect(await stock()).toEqual({ material: "two-six", underside: 1.5 });

  await select(block.id);
  await ask("Move the selected part 3 inches along Y");
  await expect(apply).toBeEnabled();
  const changes = chat.getByRole("region", { name: "Whole-build review" });
  await expect(changes.getByRole("article", { name: "Vertical bearing loads · P001 · Storage" })).toContainText("geometry or support path changed");
  await apply.click();
  await expect.poll(stock).toEqual({ material: "two-eight", underside: 1.5 });
  await ask("Check beam bending for P001 in case Storage");
  await expect(chat).toContainText("Review the load case against the current model.");
});

test("Workshop calculates transverse blocking demands and checks the attachment limit", async ({ page }) => {
  const { project, top, left, right, upper, lower } = gravitySeatRestraintFixture();
  const baseline = saveGravityBearing(project, top.id, {
    basis: "Synthetic beam gravity case",
    loads: [{ name: "Gravity", lbf: 220, xIn: 0, zIn: 0 }],
    twoSeat: {
      source: "Synthetic equal vertical bearing stiffness",
      seats: [
        { supportId: left.id, loadedPsi: 100, supportPsi: 100 },
        { supportId: right.id, loadedPsi: 100, supportPsi: 100 },
      ],
    },
  }, "Seat actions");
  const { chat, ask } = await importProject(page, baseline);
  await ask("Check beam blocking for P001 in case Seat actions");
  await chat.getByRole("button", { name: "Open bearing load check", exact: true }).last().click();
  const panel = page.locator("details[data-gravity-bearing]");
  const seatLabel = partLabel(project, left.id);
  const seat = panel.getByRole("group", { name: `Seat restraint on ${seatLabel}`, exact: true });
  await seat.getByRole("checkbox", { name: `Compare transverse restraint on ${seatLabel}` }).check();
  await seat.getByRole("spinbutton", { name: "Signed roll moment about mid-depth (lbf·in)" }).fill("300");
  const upperBlock = seat.getByRole("group", { name: "Upper blocking", exact: true });
  const lowerBlock = seat.getByRole("group", { name: "Lower blocking", exact: true });
  await upperBlock.getByRole("combobox").selectOption(upper.id);
  await lowerBlock.getByRole("combobox").selectOption(lower.id);
  for (const block of [upperBlock, lowerBlock]) {
    await block.getByRole("spinbutton", { name: "Beam bearing allowable (psi)" }).fill("70");
    await block.getByRole("spinbutton", { name: "Blocking bearing allowable (psi)" }).fill("60");
  }
  await upperBlock.getByRole("spinbutton", { name: "Attachment path allowable (lbf)" }).fill("90");
  await lowerBlock.getByRole("spinbutton", { name: "Attachment path allowable (lbf)" }).fill("120");
  await seat.getByRole("textbox", { name: "Transverse loads, stiffness and attachment source" }).fill("Synthetic net moment, equal stiffness and reviewed attachment directions");
  const preview = panel.getByRole("list", { name: "Bearing load preview" });
  await expect(preview).toContainText("Upper block P004 receives 96.429 lbf transverse");
  await expect(preview).toContainText("Lower block P005 receives -96.429 lbf transverse");
  await expect(preview).toContainText("P004 exceeds its entered attachment path limit");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  await ask("Check bearing seat restraint for P001 in case Seat actions");
  await expect(chat).toContainText("P004 exceeds its entered attachment path limit");
  await chat.getByRole("button", { name: "Open P004 connections", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "Transverse blocking P004", exact: true })).toBeVisible();
  await chat.getByRole("button", { name: "Open bearing load check", exact: true }).last().click();
  await upperBlock.getByRole("spinbutton", { name: "Attachment path allowable (lbf)" }).fill("120");
  await expect(preview).toContainText("Attachment path limit 120 lbf");
  await expect(preview).not.toContainText("exceeds");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    return project.gravityBearingCases?.find(({ pieceId }) => pieceId === id)?.seatRestraints?.[0].upper.attachmentLbf;
  }, { key: CURRENT_DRAFT_KEY, id: top.id })).toBe(120);
});

test("Workshop links a blocking force to its reviewed eccentric screw group", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-24T16:00:00Z"));
  const { project, top, left, right, upper, lower, plan } = gravityRestraintScrewsFixture();
  const baseline = saveGravityBearing(project, top.id, {
    basis: "Synthetic concurrent beam actions",
    loads: [{ name: "Gravity", lbf: 220, xIn: 0, zIn: 0 }],
    twoSeat: {
      source: "Synthetic equal vertical bearing stiffness",
      seats: [
        { supportId: left.id, loadedPsi: 100, supportPsi: 100 },
        { supportId: right.id, loadedPsi: 100, supportPsi: 100 },
      ],
    },
    seatRestraints: [{
      seatId: left.id, transverseLbf: 0, rollLbfIn: 1100,
      upper: { pieceId: upper.id, beamPsi: 70, blockPsi: 60, attachmentLbf: 250 },
      lower: { pieceId: lower.id, beamPsi: 70, blockPsi: 60, attachmentLbf: 250 },
      source: "Synthetic equal stiffness and documented lateral blocking",
    }],
  }, "Linked blocking");
  const { chat, ask } = await importProject(page, baseline);
  await ask("Check beam blocking for P001 in case Linked blocking");
  await chat.getByRole("button", { name: "Open bearing load check", exact: true }).last().click();
  const panel = page.locator("details[data-gravity-bearing]");
  const upperBlock = panel.getByRole("group", { name: "Upper blocking", exact: true });
  await upperBlock.getByRole("checkbox", { name: "Link an SDWS screw group" }).check();
  await upperBlock.getByRole("combobox", { name: "Saved lateral screw group case" }).selectOption(JSON.stringify([plan.id, "Blocking shear"]));
  await upperBlock.getByRole("spinbutton", { name: "Concurrent in-plane moment allowable (lbf·in)" }).fill("120");
  await upperBlock.getByRole("textbox", { name: "Screw stiffness and concurrent moment source" }).fill("Synthetic equal screw stiffness and independent moment restraint");
  const preview = panel.getByRole("list", { name: "Bearing load preview" });
  await expect(preview).toContainText("Out-of-plane moment exceeds the documented independent path limit of 0 lbf·in");
  await upperBlock.getByRole("spinbutton", { name: "Independent out-of-plane moment allowable (lbf·in)" }).fill("200");
  await expect(preview).toContainText("139.01 lbf calculated shear");
  await expect(preview).toContainText("136.5 lbf adjusted shear allowable");
  await expect(preview).toContainText("demand exceeds the adjusted screw allowable");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  await expect(panel.getByRole("list", { name: "Saved bearing load check" })).toContainText("136.5 lbf adjusted shear allowable");
  await panel.getByRole("spinbutton", { name: "Signed roll moment about mid-depth (lbf·in)" }).fill("900");
  await expect(preview).toContainText("113.74 lbf calculated shear");
  await expect(preview).not.toContainText("exceeds");
  await panel.getByRole("button", { name: "Save bearing load case" }).click();
  await expect.poll(() => page.evaluate(({ key, beamId }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    const restraint = project.gravityBearingCases?.find(({ pieceId }) => pieceId === beamId)?.seatRestraints?.[0];
    return { roll: restraint?.rollLbfIn, plan: restraint?.upper.screws?.planId };
  }, { key: CURRENT_DRAFT_KEY, beamId: top.id })).toEqual({ roll: 900, plan: plan.id });
});
