import { expect, test, type Page } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import type { Project } from "../../src/model";
import { partLabel } from "../../src/partLabels";
import { saveSdwsStrength } from "../../src/sdwsStrength";
import { sdwsGroupFixture, sdwsPryingAnchorFixture, sdwsSharedAnchorFixture, sdwsSharedBearingFixture, sdwsStrengthFixture, staggeredSdwsPoints } from "../fixtures/sdwsStrength";

async function openScrewPlan(page: Page, { project, plan, head, receiver }: ReturnType<typeof sdwsStrengthFixture>) {
  await page.clock.setFixedTime(new Date("2026-11-24T16:00:00Z"));
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "wood-screw-strength.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const ask = async (request = "Review connection") => {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`${request} between ${partLabel(project, head.id)} and ${partLabel(project, receiver.id)}`);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  };
  await ask();
  await chat.getByRole("button", { name: `Open screw plan ${plan.label}`, exact: true }).click();
  const fasteners = page.getByRole("region", { name: "Wood fastener plans" });
  await fasteners.getByText("SDWS service load comparison", { exact: true }).click();
  await fasteners.getByRole("button", { name: "Enter SDWS load cases" }).click();
  await fasteners.getByRole("combobox", { name: "Governing lumber group" }).selectOption("DFL");
  await fasteners.getByRole("combobox", { name: "In-service moisture" }).selectOption("wet");
  await fasteners.getByRole("spinbutton", { name: "Lateral adjustment factor" }).fill("1");
  await fasteners.getByRole("spinbutton", { name: "Withdrawal adjustment factor" }).fill("1");
  await fasteners.getByRole("spinbutton", { name: /Effective thread penetration in the receiver/ }).fill("1.1");
  await fasteners.getByRole("textbox", { name: "Service case name" }).fill("Concurrent service case");
  return { fasteners, chat, ask };
}

test("Workshop records a concurrent screw load and shows the adjusted allowable on the joint", async ({ page }) => {
  const fixture = sdwsStrengthFixture();
  const { plan } = fixture;
  const { fasteners, chat, ask } = await openScrewPlan(page, fixture);
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("60");
  await fasteners.getByRole("spinbutton", { name: "Concurrent withdrawal (lbf)" }).fill("40");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic service case, verified framing and flush seating");
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("105 lbf adjusted shear allowable");
  await expect(preview).toContainText("90.805 lbf adjusted withdrawal allowable");
  const save = fasteners.getByRole("button", { name: "Save SDWS load comparison" });
  await save.click();
  const saved = fasteners.getByRole("list", { name: "Saved SDWS strength comparison" });
  await expect(saved).toContainText("within the adjusted screw allowables");
  await expect.poll(() => page.evaluate(({ key, planId }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    return project.fastenerPlans.find(({ id }) => id === planId)?.sdwsStrength?.input.cases[0].withdrawalLbf;
  }, { key: CURRENT_DRAFT_KEY, planId: plan.id })).toBe(40);
  await ask();
  await expect(chat.getByRole("list", { name: `Screw strength for ${plan.label}` })).toContainText("under NDS 12.4.1");
  await fasteners.getByRole("button", { name: "Revise SDWS load cases" }).click();
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("80");
  await fasteners.getByRole("spinbutton", { name: "Concurrent withdrawal (lbf)" }).fill("75");
  await expect(preview).toContainText("demand exceeds the adjusted screw allowable");
  await save.click();
  await expect(saved).toContainText("demand exceeds the adjusted screw allowable");
  await fasteners.getByRole("button", { name: "Remove SDWS load comparison" }).click();
  await expect(saved).toHaveCount(0);
});

test("Workshop exposes the screw group reduction and the governing whole-joint wood limit", async ({ page }) => {
  const fixture = sdwsGroupFixture();
  const { fasteners, chat, ask } = await openScrewPlan(page, fixture);
  const save = fasteners.getByRole("button", { name: "Save SDWS load comparison" });
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("240");
  await fasteners.getByRole("spinbutton", { name: "Concurrent withdrawal (lbf)" }).fill("160");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic service forces for four SDWS screws");
  await fasteners.getByRole("combobox", { name: "Group load distribution" }).selectOption("equal");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic group calculation with centered loading and local stress checks");
  await expect(save).toBeDisabled();
  const wood = fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" });
  await wood.fill("285");
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("Table 26 spacing factor 0.91");
  await expect(preview).toContainText("demand exceeds the documented local wood allowable for the group");
  await wood.fill("300");
  await expect(preview).toContainText("300 lbf allowable for the centered joint · local wood allowable governs");
  await save.click();
  await expect(fasteners.getByRole("list", { name: "Saved SDWS strength comparison" })).toContainText("within the adjusted screw allowables");
  await ask();
  const strength = chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` });
  await expect(strength).toContainText("4 screws · documented equal shares");
  await expect(strength).toContainText("288.444 lbf resultant versus 300 lbf documented local wood allowable");
});

test("Workshop saves an eccentric screw load and traces the independent moment path", async ({ page }) => {
  const fixture = sdwsGroupFixture([[0, -0.75], [0, 0.75]]);
  const { fasteners, chat, ask } = await openScrewPlan(page, fixture);
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("60");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("150");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic local wood limits for screw row");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic off-center shelf load");
  await fasteners.getByRole("checkbox", { name: "Calculate eccentric screw loads" }).check();
  const offset = fasteners.getByRole("spinbutton", { name: "Y offset from group center (in)" });
  await offset.fill("1.5");
  await fasteners.getByRole("spinbutton", { name: "Z offset from group center (in)" }).fill("0.5");
  await fasteners.getByRole("spinbutton", { name: "In-plane moment allowable (lbf·in)", exact: true }).fill("100");
  const independent = fasteners.getByRole("spinbutton", { name: "Independent out-of-plane moment allowable (lbf·in)" });
  await independent.fill("0");
  await fasteners.getByRole("textbox", { name: "Moment and restraint basis" }).fill("Synthetic independent blocking path under concurrent load");
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("F002 · 90 lbf calculated shear");
  await expect(preview).toContainText("Out-of-plane moment exceeds the documented independent path limit");
  await independent.fill("40");
  await expect(preview).toContainText("90 lbf lateral parallel to receiving grain versus 95.55 lbf adjusted shear allowable");
  await fasteners.getByRole("button", { name: "Save SDWS load comparison" }).click();
  const saved = fasteners.getByRole("list", { name: "Saved SDWS strength comparison" });
  await expect(saved).toContainText("within the adjusted screw allowables");
  await ask("Check eccentric screw loads");
  const strength = chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` });
  await expect(strength).toContainText("30 lbf·in out-of-plane moment");
  await fasteners.getByRole("button", { name: "Revise SDWS load cases" }).click();
  await expect(offset).toHaveValue("1.5");
  await expect(independent).toHaveValue("40");
  await expect.poll(() => page.evaluate(({ key, planId }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    return project.fastenerPlans.find(({ id }) => id === planId)?.sdwsStrength?.input.cases[0].eccentric?.offsetIn;
  }, { key: CURRENT_DRAFT_KEY, planId: fixture.plan.id })).toEqual([0, 1.5, 0.5]);
});

test("Workshop checks a prying couple and modeled bearing before previewing a screw revision", async ({ page }) => {
  const fixture = sdwsGroupFixture([[-2, -1], [2, -1], [-2, 1], [2, 1]]);
  const { fasteners, chat, ask } = await openScrewPlan(page, fixture);
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("80");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("250");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic local wood evidence");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic eccentric load with independent restraint");
  await fasteners.getByRole("checkbox", { name: "Calculate eccentric screw loads" }).check();
  await fasteners.getByRole("spinbutton", { name: "Y offset from group center (in)" }).fill("1");
  await fasteners.getByRole("spinbutton", { name: "Z offset from group center (in)" }).fill("0.5");
  await fasteners.getByRole("spinbutton", { name: "In-plane moment allowable (lbf·in)", exact: true }).fill("90");
  await fasteners.getByRole("textbox", { name: "Moment and restraint basis" }).fill("Synthetic concurrent moment limit");
  await fasteners.getByRole("checkbox", { name: "Check an independent tension and compression pair" }).check();
  const save = fasteners.getByRole("button", { name: "Save SDWS load comparison" });
  await expect(save).toBeDisabled();
  for (const [label, coordinates] of [["Tension", ["-2", "4", "0"]], ["Compression", ["2", "4", "-2"]]] as const) {
    for (const [index, axis] of ["X", "Y", "Z"].entries())
      await fasteners.getByRole("spinbutton", { name: `${label} point ${axis} (in)` }).fill(coordinates[index]);
  }
  await fasteners.getByRole("spinbutton", { name: "Adjusted tension path allowable (lbf)" }).fill("12");
  const compression = fasteners.getByRole("spinbutton", { name: "Adjusted compression path allowable (lbf)" });
  await compression.fill("9");
  await fasteners.getByRole("textbox", { name: "Independent restraint design basis" }).fill("Synthetic separate tie and bearing stop");
  await fasteners.getByRole("checkbox", { name: "Use a documented off-axis shear allowable" }).check();
  await fasteners.getByRole("spinbutton", { name: "Adjusted per-screw allowable for all lateral angles (lbf)" }).fill("35");
  await fasteners.getByRole("spinbutton", { name: "Fitted layout in-plane moment allowable (lbf·in)" }).fill("90");
  await fasteners.getByRole("textbox", { name: "Off-axis shear design basis" }).fill("Synthetic concurrent full-angle design");
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("40 lbf·in out-of-plane moment ÷ 4 in effective lever arm = 10 lbf on each reaction line");
  await expect(preview).toContainText("The independent compression path exceeds its documented allowable");
  await compression.fill("11");
  const sense = fasteners.getByRole("combobox", { name: "Lateral load sense" });
  await sense.selectOption("negative");
  await expect(preview).toContainText("would reverse the documented tension and compression reactions");
  await sense.selectOption("positive");
  await fasteners.getByRole("checkbox", { name: "Check modeled wood bearing for compression" }).check();
  await fasteners.getByRole("combobox", { name: "Supporting wood" }).selectOption(fixture.receiver.id);
  await fasteners.getByRole("spinbutton", { name: "Loaded wood bearing allowable (psi)" }).fill("1");
  const supportingPsi = fasteners.getByRole("spinbutton", { name: "Supporting wood bearing allowable (psi)" });
  await supportingPsi.fill("0.1");
  await expect(preview).toContainText("0.11364 psi estimated peak bearing pressure");
  await expect(preview).toContainText("Peak bearing pressure exceeds a documented allowable");
  await supportingPsi.fill("1");
  await save.click();
  await ask("Check prying bearing");
  const answer = chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` });
  await expect(answer).toContainText("10 lbf on each reaction line");
  await expect(answer).toContainText("0.11364 psi estimated peak bearing pressure");
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  await fasteners.getByRole("button", { name: "Compare loaded screw layouts" }).click();
  const staggered = fasteners.getByRole("region", { name: "Loaded screw layout comparison" }).getByRole("article").filter({ hasText: "Two staggered rows" });
  await staggered.getByText("Calculation and open checks").click();
  await expect(staggered).toContainText("10 lbf on each reaction line");
  await expect(staggered.getByRole("button", { name: "Preview revision for two staggered rows" })).toBeVisible();
});

test("Workshop links the prying tension reaction to a saved SDWS anchor", async ({ page }) => {
  const fixture = sdwsPryingAnchorFixture(2);
  const { fasteners, chat, ask } = await openScrewPlan(page, fixture);
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("80");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("250");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic shear group basis");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic pry and lateral force");
  await fasteners.getByRole("checkbox", { name: "Calculate eccentric screw loads" }).check();
  await fasteners.getByRole("spinbutton", { name: "Z offset from group center (in)" }).fill("2");
  await fasteners.getByRole("spinbutton", { name: "In-plane moment allowable (lbf·in)", exact: true }).fill("0");
  await fasteners.getByRole("textbox", { name: "Moment and restraint basis" }).fill("Synthetic independent restraint");
  await fasteners.getByRole("checkbox", { name: "Check an independent tension and compression pair" }).check();
  for (const [label, coordinates] of [["Tension", ["-6", "4.5", "-0.75"]], ["Compression", ["2", "4.5", "-0.75"]]] as const) {
    for (const [i, axis] of ["X", "Y", "Z"].entries())
      await fasteners.getByRole("spinbutton", { name: `${label} point ${axis} (in)` }).fill(coordinates[i]);
  }
  await fasteners.getByRole("spinbutton", { name: "Adjusted tension path allowable (lbf)" }).fill("50");
  await fasteners.getByRole("spinbutton", { name: "Adjusted compression path allowable (lbf)" }).fill("50");
  await fasteners.getByRole("textbox", { name: "Independent restraint design basis" }).fill("Synthetic compression path and tied support");
  await fasteners.getByRole("checkbox", { name: "Check a linked SDWS withdrawal anchor" }).check();
  await fasteners.getByRole("combobox", { name: "Tension anchor service case" }).selectOption({ label: `${fixture.anchor.label} · ${fixture.name}` });
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("0.5 in off the tension reaction line");
  await fasteners.getByRole("button", { name: "Use modeled anchor center" }).click();
  await expect(fasteners.getByRole("spinbutton", { name: "Tension point Y (in)" })).toHaveValue("4");
  await fasteners.getByRole("spinbutton", { name: "Compression point Y (in)" }).fill("4");
  await expect(preview).toContainText("20 lbf applied to the linked withdrawal check");
  await expect(preview).toContainText("120 lbf adjusted total anchor allowable");
  await fasteners.getByRole("button", { name: "Save SDWS load comparison" }).click();
  await ask("Check prying anchor");
  const strength = chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` });
  await expect(strength).toContainText("10 lbf withdrawal versus 90.805 lbf adjusted withdrawal allowable");
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  await fasteners.getByRole("button", { name: "Compare loaded screw layouts" }).click();
  const aligned = fasteners.getByRole("region", { name: "Loaded screw layout comparison" }).getByRole("article").filter({ hasText: "Two aligned rows" });
  await expect(aligned.getByRole("button", { name: "Preview revision for two aligned rows" })).toBeVisible();
});

test("Workshop combines shared prying reactions and honors documented separate load sets", async ({ page }) => {
  const fixture = sdwsSharedAnchorFixture();
  const { ownerCase, otherCase, other, input } = fixture;
  const peerCouple = otherCase.eccentric!.pryingCouple!;
  const peer = { ...otherCase, eccentric: { ...otherCase.eccentric!, pryingCouple: { ...peerCouple,
    tensionAnchor: { ...peerCouple.tensionAnchor!, loadSet: "Wind" } } } };
  const withPeer = saveSdwsStrength(fixture.project, other.id, { ...input, cases: [peer] });
  const { fasteners, chat, ask } = await openScrewPlan(page, { ...fixture, project: withPeer });
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("80");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("250");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic first joint check");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic lateral loads and load compatibility");
  await fasteners.getByRole("checkbox", { name: "Calculate eccentric screw loads" }).check();
  await fasteners.getByRole("spinbutton", { name: "Z offset from group center (in)" }).fill(String(ownerCase.eccentric!.offsetIn[2]));
  await fasteners.getByRole("spinbutton", { name: "In-plane moment allowable (lbf·in)", exact: true }).fill("0");
  await fasteners.getByRole("textbox", { name: "Moment and restraint basis" }).fill("Synthetic concurrent lateral case");
  await fasteners.getByRole("checkbox", { name: "Check an independent tension and compression pair" }).check();
  for (const [label, coordinates] of [["Tension", ["-6", "4", "-0.75"]], ["Compression", ["2", "4", "-0.75"]]] as const) {
    for (const [index, axis] of ["X", "Y", "Z"].entries())
      await fasteners.getByRole("spinbutton", { name: `${label} point ${axis} (in)` }).fill(coordinates[index]);
  }
  await fasteners.getByRole("spinbutton", { name: "Adjusted tension path allowable (lbf)" }).fill("50");
  await fasteners.getByRole("spinbutton", { name: "Adjusted compression path allowable (lbf)" }).fill("50");
  await fasteners.getByRole("textbox", { name: "Independent restraint design basis" }).fill("Synthetic shared anchor and load combinations");
  await fasteners.getByRole("checkbox", { name: "Check a linked SDWS withdrawal anchor" }).check();
  await fasteners.getByRole("combobox", { name: "Tension anchor service case" }).selectOption({ label: `${fixture.anchor.label} · ${fixture.name}` });
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("40 lbf combined demand");
  await expect(preview).toContainText("35 lbf adjusted total anchor allowable");
  await expect(fasteners).toContainText("Each saved case must include the complete concurrent demand at its joint");
  const set = fasteners.getByRole("textbox", { name: "Simultaneous anchor load set" });
  await set.fill("Wind");
  const save = fasteners.getByRole("button", { name: "Save SDWS load comparison" });
  await save.click();
  await ask("Check shared prying anchor");
  await expect(chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` })).toContainText("Wind · 20 lbf from this joint · 40 lbf combined demand");
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  await fasteners.getByRole("button", { name: "Compare loaded screw layouts" }).click();
  const comparison = fasteners.getByRole("region", { name: "Loaded screw layout comparison" });
  await expect(comparison.getByRole("button", { name: "Preview revision for two aligned rows" })).toHaveCount(0);
  await fasteners.getByRole("button", { name: "Revise SDWS load cases" }).click();
  await expect(set).toHaveValue("Wind");
  await set.fill("Separate service condition");
  await expect(preview).toContainText("20 lbf applied to the linked withdrawal check");
  await expect(preview).not.toContainText("combined demand");
  await save.click();
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  await fasteners.getByRole("button", { name: "Compare loaded screw layouts" }).click();
  await expect(comparison.getByRole("button", { name: "Preview revision for two aligned rows" })).toBeVisible();
});

test("Workshop checks shared bearing pressure at the combined reaction location", async ({ page }) => {
  const fixture = sdwsSharedBearingFixture();
  const { ownerCase, otherCase, other, input, stop } = fixture;
  const peer = { ...otherCase, eccentric: { ...otherCase.eccentric, pryingCouple: { ...otherCase.eccentric.pryingCouple, loadSet: "Wind" } } };
  const withPeer = saveSdwsStrength(fixture.project, other.id, { ...input, cases: [peer] });
  const { fasteners, chat, ask } = await openScrewPlan(page, { ...fixture, project: withPeer });
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("80");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("250");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic local wood check");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic concurrent prying case");
  await fasteners.getByRole("checkbox", { name: "Calculate eccentric screw loads" }).check();
  await fasteners.getByRole("spinbutton", { name: "Z offset from group center (in)" }).fill(String(ownerCase.eccentric.offsetIn[2]));
  await fasteners.getByRole("spinbutton", { name: "In-plane moment allowable (lbf·in)", exact: true }).fill("0");
  await fasteners.getByRole("textbox", { name: "Moment and restraint basis" }).fill("Synthetic in-plane design and prying restraint");
  await fasteners.getByRole("checkbox", { name: "Check an independent tension and compression pair" }).check();
  for (const [role, point] of [["Tension", ownerCase.eccentric.pryingCouple.tensionPoint], ["Compression", ownerCase.eccentric.pryingCouple.compressionPoint]] as const) {
    for (const [index, axis] of ["X", "Y", "Z"].entries())
      await fasteners.getByRole("spinbutton", { name: `${role} point ${axis} (in)` }).fill(String(point[index]));
  }
  await fasteners.getByRole("spinbutton", { name: "Adjusted tension path allowable (lbf)" }).fill("50");
  await fasteners.getByRole("spinbutton", { name: "Adjusted compression path allowable (lbf)" }).fill("50");
  await fasteners.getByRole("textbox", { name: "Independent restraint design basis" }).fill("Synthetic shared bearing and anchor basis");
  await fasteners.getByRole("checkbox", { name: "Check modeled wood bearing for compression" }).check();
  await fasteners.getByRole("combobox", { name: "Supporting wood" }).selectOption(stop.id);
  await fasteners.getByRole("spinbutton", { name: "Loaded wood bearing allowable (psi)" }).fill("100");
  await fasteners.getByRole("spinbutton", { name: "Supporting wood bearing allowable (psi)" }).fill("4.5");
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("40 lbf combined compression in the peak pressure check");
  await expect(preview).toContainText("5 psi estimated peak bearing pressure");
  const loadSet = fasteners.getByRole("textbox", { name: "Simultaneous bearing load set" });
  await loadSet.fill("Wind");
  const save = fasteners.getByRole("button", { name: "Save SDWS load comparison" });
  await save.click();
  await ask("Check shared prying bearing");
  const answer = chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` });
  await expect(answer).toContainText("Peak bearing pressure exceeds a documented allowable");
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  await fasteners.getByRole("button", { name: "Compare loaded screw layouts" }).click();
  const comparison = fasteners.getByRole("region", { name: "Loaded screw layout comparison" });
  await expect(comparison.getByRole("button", { name: "Preview revision for two aligned rows" })).toHaveCount(0);
  await fasteners.getByRole("button", { name: "Revise SDWS load cases" }).click();
  await expect(loadSet).toHaveValue("Wind");
  await loadSet.fill("Separate service condition");
  await expect(preview).toContainText("4 psi estimated peak bearing pressure");
  await expect(preview).not.toContainText("combined compression");
});

test("Workshop resolves off-axis screw forces and uses a documented full-angle allowable", async ({ page }) => {
  const fixture = sdwsGroupFixture([[-2, -1], [2, -1], [-2, 1], [2, 1]]);
  const { fasteners, chat, ask } = await openScrewPlan(page, fixture);
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("80");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("250");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic local wood review for four screws");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic off-center lateral load");
  await fasteners.getByRole("checkbox", { name: "Calculate eccentric screw loads" }).check();
  await fasteners.getByRole("spinbutton", { name: "Y offset from group center (in)" }).fill("1");
  await fasteners.getByRole("spinbutton", { name: "In-plane moment allowable (lbf·in)", exact: true }).fill("80");
  await fasteners.getByRole("spinbutton", { name: "Independent out-of-plane moment allowable (lbf·in)" }).fill("0");
  await fasteners.getByRole("textbox", { name: "Moment and restraint basis" }).fill("Synthetic concurrent moment case");
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("F001 · 16 lbf along and -8 lbf across receiving grain · 26.565° to head-side grain");
  await expect(preview).toContainText("Required off-axis per-screw allowable · 25.298 lbf");
  await expect(preview).toContainText("need an allowable for their actual grain directions");
  await fasteners.getByRole("checkbox", { name: "Use a documented off-axis shear allowable" }).check();
  const allowable = fasteners.getByRole("spinbutton", { name: "Adjusted per-screw allowable for all lateral angles (lbf)" });
  await allowable.fill("24");
  await fasteners.getByRole("textbox", { name: "Off-axis shear design basis" }).fill("Synthetic full-angle concurrent screw and local wood allowable");
  await expect(preview).toContainText("25.298 lbf off-axis shear versus 24 lbf adjusted shear allowable");
  await expect(preview).toContainText("demand exceeds the adjusted screw allowable");
  await allowable.fill("100");
  await expect(preview).toContainText("25.298 lbf off-axis shear versus 95.55 lbf adjusted shear allowable");
  await fasteners.getByRole("button", { name: "Save SDWS load comparison" }).click();
  await ask("Check screw force directions");
  await expect(chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` })).toContainText("Checked both Table 26 loading directions in each member");
  await fasteners.getByRole("button", { name: "Revise SDWS load cases" }).click();
  await expect(allowable).toHaveValue("100");
});

test("Workshop checks staggered screw spacing before saving lateral strength", async ({ page }) => {
  const { fasteners, chat, ask } = await openScrewPlan(page, sdwsGroupFixture(staggeredSdwsPoints));
  const placement = chat.getByRole("region", { name: "SDWS placement check" }).last();
  await ask("Check screw spacing parallel to grain");
  await expect(placement).toContainText("Meets the selected ER-192 placement limits");
  await expect(placement).toContainText("0.4375 in along the load · 0.4375 in between rows");
  await ask("Check screw spacing for withdrawal");
  await expect(placement).toContainText("spacing along grain is 0.4375 in. The minimum is 1.625 in");

  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("240");
  await fasteners.getByRole("combobox", { name: "Group load distribution" }).selectOption("equal");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("300");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic centered lateral load and local wood limit");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic staggered spacing check");
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("Table 26 spacing factor 0.91");
  await fasteners.getByRole("button", { name: "Save SDWS load comparison" }).click();
  await expect(fasteners.getByRole("list", { name: "Saved SDWS strength comparison" })).toContainText("within the adjusted screw allowables");
});

test("Workshop compares fitted layouts under a saved load without rewriting the recorded joint", async ({ page }) => {
  const fixture = sdwsGroupFixture();
  const { fasteners, chat, ask } = await openScrewPlan(page, fixture);
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("400");
  await fasteners.getByRole("combobox", { name: "Group load distribution" }).selectOption("equal");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("300");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic local wood limit on the existing row");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic centered lateral load for the layout comparison");
  await fasteners.getByRole("button", { name: "Save SDWS load comparison" }).click();
  await expect(fasteners.getByRole("list", { name: "Saved SDWS strength comparison" })).toContainText("exceeds the documented local wood allowable");
  await ask("Compare screw layout strength");
  await expect(chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` })).toContainText("400 lbf resultant versus 300 lbf");
  const savedPlan = () => page.evaluate(({ key, planId }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    return project.fastenerPlans.find(({ id }) => id === planId);
  }, { key: CURRENT_DRAFT_KEY, planId: fixture.plan.id });
  await expect.poll(async () => (await savedPlan())?.sdwsStrength?.input.cases[0].lateralLbf).toBe(400);
  const before = await savedPlan();
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  const revision = fasteners.getByRole("region", { name: "Screw layout revision" });
  await fasteners.getByRole("button", { name: "Find fewest screws" }).click();
  const minimums = fasteners.getByRole("region", { name: "Screw-count search" });
  await expect(minimums.getByRole("listitem").filter({ hasText: "Single row" })).toContainText("4 screws · 100 lbf demand versus 105 lbf adjusted allowable");
  await expect(minimums.getByRole("listitem").filter({ hasText: "Two aligned rows" })).toContainText("6 screws · 66.667 lbf demand versus 95.55 lbf adjusted allowable");
  await minimums.getByRole("button", { name: "Preview 4-screw single row revision" }).click();
  await expect(revision).toContainText(`4 proposed locations for ${fixture.plan.label}`);
  await revision.getByRole("button", { name: "Cancel layout revision" }).click();
  expect(await savedPlan()).toEqual(before);
  const compare = fasteners.getByRole("button", { name: "Compare loaded screw layouts" });
  await compare.click();
  const results = fasteners.getByRole("region", { name: "Loaded screw layout comparison" });
  const single = results.getByRole("article").filter({ hasText: "Single row" });
  const aligned = results.getByRole("article").filter({ hasText: "Two aligned rows" });
  await expect(single).toContainText("100 lbf demand versus 105 lbf adjusted allowable");
  await expect(aligned).toContainText("100 lbf demand versus 95.55 lbf adjusted allowable");
  await expect(aligned).toContainText("The screw demand exceeds the adjusted allowable");
  await aligned.getByText("Calculation and open checks").click();
  await expect(aligned).toContainText("Confirm the revised screw seating, load sharing, local wood strength and any moment restraint");
  await fasteners.getByRole("spinbutton", { name: "Proposed screw count" }).fill("6");
  await compare.click();
  await expect(aligned).toContainText("66.667 lbf demand versus 95.55 lbf adjusted allowable");
  expect(await savedPlan()).toEqual(before);
  const openRevision = aligned.getByRole("button", { name: "Preview revision for two aligned rows" });
  await openRevision.click();
  await expect(revision).toContainText(`6 proposed locations for ${fixture.plan.label}`);
  await expect(page.getByTestId("fastener-contact-row-marker")).toHaveCount(6);
  expect(await savedPlan()).toEqual(before);
  await revision.getByRole("button", { name: "Cancel layout revision" }).click();
  await expect(revision).toHaveCount(0);
  await expect(page.getByTestId("fastener-contact-row-marker")).toHaveCount(0);
  await openRevision.click();
  await revision.getByRole("button", { name: "Save revised screw layout" }).click();
  await expect.poll(async () => {
    const plan = await savedPlan();
    return { label: plan?.label, labels: plan?.locations.map(({ label }) => label), seating: plan?.measurements.surfaceToTipDepth,
      currentStrength: plan?.sdwsStrength?.input.cases[0].lateralLbf, archivedStrength: plan?.referenceHistory[0]?.previous.sdwsStrength?.input.cases[0].lateralLbf };
  }).toEqual({ label: fixture.plan.label, labels: ["F005", "F006", "F007", "F008", "F009", "F010"], seating: null,
    currentStrength: undefined, archivedStrength: 400 });
  await expect(fasteners.getByRole("list", { name: "Saved SDWS strength comparison" })).toHaveCount(0);
  await fasteners.getByText("SDWS service load comparison", { exact: true }).click();
  await expect(fasteners.getByText("Record the revised screw seating and resolve the screw paths to reuse an archived load.")).toBeVisible();
  await fasteners.getByText("User measurements · unknown values stay blank", { exact: true }).click();
  await fasteners.getByRole("spinbutton", { name: "Surface-to-tip depth after seating" }).fill("2.9");
  await fasteners.getByRole("textbox", { name: "Fastener measurement basis" }).fill("Synthetic review of the revised seated detail");
  await fasteners.getByLabel("Fastener measurement date").fill("2026-11-24T09:00");
  await fasteners.getByRole("button", { name: "Save fastener plan", exact: true }).click();
  await expect.poll(async () => (await savedPlan())?.measurements.surfaceToTipDepth).toBe(2.9);
  const archivedForces = fasteners.getByRole("button", { name: "Use archived forces" });
  if (!await archivedForces.isVisible()) await fasteners.getByText("SDWS service load comparison", { exact: true }).click();
  await archivedForces.click();
  await expect(fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" })).toHaveValue("400");
  await expect(fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" })).toHaveValue("");
  const saveUpdated = fasteners.getByRole("button", { name: "Save SDWS load comparison" });
  await expect(saveUpdated).toBeDisabled();
  await fasteners.getByRole("combobox", { name: "Governing lumber group" }).selectOption("DFL");
  await fasteners.getByRole("combobox", { name: "In-service moisture" }).selectOption("wet");
  await fasteners.getByRole("spinbutton", { name: "Lateral adjustment factor" }).fill("1");
  await fasteners.getByRole("combobox", { name: "Group load distribution" }).selectOption("equal");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic revised local wood calculation");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("450");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic confirmation of the original force on the revised joint");
  await expect(fasteners.getByRole("list", { name: "SDWS strength preview" })).toContainText("450 lbf documented local wood allowable");
  await saveUpdated.click();
  await expect(fasteners.getByRole("list", { name: "Saved SDWS strength comparison" })).toContainText("within the adjusted screw allowables");
  await expect.poll(async () => {
    const plan = await savedPlan();
    return [plan?.sdwsStrength?.input.cases[0].woodAllowableLbf, plan?.referenceHistory[0]?.previous.sdwsStrength?.input.cases[0].woodAllowableLbf];
  }).toEqual([450, 300]);
});

test("Workshop searches all saved cases together and previews the governing count on one layout", async ({ page }) => {
  const fixture = sdwsGroupFixture();
  const { fasteners } = await openScrewPlan(page, fixture);
  await fasteners.getByRole("combobox", { name: "Group load distribution" }).selectOption("equal");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic layout alternatives on the same joint");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic independent gravity and wind cases");
  const gravity = fasteners.getByRole("group", { name: "SDWS case 1" });
  await gravity.getByRole("textbox", { name: "Service case name" }).fill("Gravity shear");
  await gravity.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("400");
  await gravity.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("500");
  await fasteners.getByRole("button", { name: "Add service case" }).click();
  const wind = fasteners.getByRole("group", { name: "SDWS case 2" });
  await wind.getByRole("textbox", { name: "Service case name" }).fill("Cross-grain wind");
  await wind.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("460");
  await wind.getByRole("combobox", { name: "Lateral direction relative to receiving grain" }).selectOption("perpendicular");
  await wind.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("500");
  await fasteners.getByRole("button", { name: "Save SDWS load comparison" }).click();
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  const mode = fasteners.getByRole("combobox", { name: "Saved load case", exact: true });
  await expect(mode.locator("option:checked")).toHaveText("All saved load cases");
  await fasteners.getByRole("button", { name: "Compare loaded screw layouts" }).click();
  const single = fasteners.getByRole("region", { name: "Loaded screw layout comparison" }).getByRole("article").filter({ hasText: "Single row" });
  await expect(single).toContainText("Cross-grain wind · highest calculated utilization");
  await expect(single).toContainText("The screw demand exceeds the adjusted allowable");
  await expect(single.getByRole("button", { name: "Preview revision for single row" })).toHaveCount(0);

  const find = fasteners.getByRole("button", { name: "Find fewest screws" });
  await find.click();
  const results = fasteners.getByRole("region", { name: "Screw-count search" });
  await expect(results.getByRole("listitem").filter({ hasText: "Single row" })).toContainText("Governing case · Cross-grain wind");
  await results.getByRole("button", { name: "Preview 5-screw single row revision" }).click();
  await expect(page.getByTestId("fastener-contact-row-marker")).toHaveCount(5);
  await mode.selectOption("Gravity shear");
  await expect(page.getByTestId("fastener-contact-row-marker")).toHaveCount(0);
  await find.click();
  await expect(results.getByRole("button", { name: "Preview 4-screw single row revision" })).toBeVisible();
});

test("Workshop reports wood net-section failure and finds a fitted row that clears the screen", async ({ page }) => {
  const fixture = sdwsGroupFixture();
  const { fasteners, chat, ask } = await openScrewPlan(page, fixture);
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("240");
  await fasteners.getByRole("combobox", { name: "Group load distribution" }).selectOption("equal");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("300");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic whole-joint load review");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic axial and screw loads");
  await fasteners.getByRole("checkbox", { name: "Check wood net-section tension" }).check();
  const head = fasteners.getByRole("group", { name: "Head-side member", exact: true });
  await head.getByRole("spinbutton", { name: "Parallel-to-grain tension demand (lbf)" }).fill("275");
  await head.getByRole("spinbutton", { name: "Adjusted tension design value (psi)" }).fill("40");
  await head.getByRole("spinbutton", { name: "Affected width per screw (in)" }).fill("0.5");
  await head.getByRole("spinbutton", { name: "Additional section loss (in²)" }).fill("0.25");
  await fasteners.getByRole("textbox", { name: "Net-section design basis" }).fill("Synthetic adjusted tension and projected hole deductions");
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("6.5 in² net × 40 psi adjusted Ft · 275 lbf demand versus 260 lbf screened allowable");
  await expect(preview).toContainText("60 lbf lateral parallel to receiving grain versus 95.55 lbf adjusted shear allowable");
  await fasteners.getByRole("button", { name: "Save SDWS load comparison" }).click();
  await ask("Check screw strength");
  await expect(chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` })).toContainText("net-section tension demand exceeds the screened allowable");
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  await fasteners.getByRole("button", { name: "Find fewest screws" }).click();
  const result = fasteners.getByRole("region", { name: "Screw-count search" });
  await expect(result.getByRole("button", { name: "Preview 3-screw single row revision" })).toBeVisible();
  await expect(result.getByRole("listitem").filter({ hasText: "Two aligned rows" })).toContainText("net-section tension demand exceeds the screened allowable");
});

test("Workshop reports group tear-out and compares the effect of widening the screw rows", async ({ page }) => {
  const fixture = sdwsGroupFixture();
  const { fasteners, chat, ask } = await openScrewPlan(page, fixture);
  await ask("Check wood tear-out");
  await expect(chat).toContainText("Record the lateral load, adjusted lumber values and effective shear depth");
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("240");
  await fasteners.getByRole("combobox", { name: "Group load distribution" }).selectOption("equal");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("300");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic whole-joint load review");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic lateral case parallel to both members");
  await fasteners.getByRole("checkbox", { name: "Check wood row and group tear-out" }).check();
  const head = fasteners.getByRole("group", { name: "Head-side member", exact: true });
  await head.getByRole("spinbutton", { name: "Adjusted shear design value (psi)" }).fill("30");
  await head.getByRole("spinbutton", { name: "Adjusted tension design value (psi)" }).fill("30");
  await head.getByRole("spinbutton", { name: "Effective tear-out depth (in)" }).fill("1");
  await head.getByRole("spinbutton", { name: "Affected width per screw (in)" }).fill("0.5");
  await head.getByRole("spinbutton", { name: "Additional group section loss (in²)" }).fill("0.25");
  await fasteners.getByRole("textbox", { name: "Tear-out design basis" }).fill("Synthetic effective depth and two shear planes");
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("group tear-out at rows 1–2 · 240 lbf demand versus 232.5 lbf screened allowable");
  await expect(preview).toContainText("60 lbf lateral parallel to receiving grain versus 95.55 lbf adjusted shear allowable");
  await fasteners.getByRole("button", { name: "Save SDWS load comparison" }).click();
  await ask("Check wood tear-out");
  await expect(chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` })).toContainText("group tear-out demand exceeds the screened allowable");
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  await fasteners.getByRole("button", { name: "Compare loaded screw layouts" }).click();
  const wider = fasteners.getByRole("region", { name: "Loaded screw layout comparison" }).getByRole("article").filter({ hasText: "Two aligned rows" });
  await wider.getByText("Calculation and open checks").click();
  await expect(wider).toContainText("group tear-out at rows 1–2 · 240 lbf demand versus 247.5 lbf screened allowable");
  await expect(wider.getByRole("button", { name: "Preview revision for two aligned rows" })).toBeVisible();
});

test("Workshop checks shear at a beam connection and holds below-mid-depth suspension for review", async ({ page }) => {
  const fixture = sdwsGroupFixture([[-2, -1], [2, -1], [-2, 1], [2, 1]]);
  const { fasteners, chat, ask } = await openScrewPlan(page, fixture);
  await ask("Check beam shear");
  await expect(chat).toContainText("record the induced beam shear");
  await fasteners.getByRole("spinbutton", { name: "Lateral load along the joint (lbf)" }).fill("100");
  await fasteners.getByRole("combobox", { name: "Lateral direction relative to receiving grain" }).selectOption("perpendicular");
  await fasteners.getByRole("combobox", { name: "Group load distribution" }).selectOption("equal");
  await fasteners.getByRole("spinbutton", { name: "Adjusted local wood allowable for the whole joint (lbf)" }).fill("300");
  await fasteners.getByRole("textbox", { name: "Group load and local wood basis" }).fill("Synthetic centered screw group evidence");
  await fasteners.getByRole("textbox", { name: "Load and applicability basis" }).fill("Synthetic lateral case perpendicular to the beam grain");
  await fasteners.getByRole("checkbox", { name: "Check beam shear at the connection" }).check();
  const check = fasteners.getByRole("group", { name: "Beam shear at the connection" });
  await check.getByRole("spinbutton", { name: "Maximum induced beam shear (lbf)" }).fill("100");
  await check.getByRole("spinbutton", { name: "Adjusted shear design value (psi)" }).fill("50");
  await check.getByRole("textbox", { name: "Beam shear design basis" }).fill("Synthetic section shear and scope for compared layouts");
  const save = fasteners.getByRole("button", { name: "Save SDWS load comparison" });
  await expect(save).toBeDisabled();
  await check.getByRole("combobox", { name: "Vertical load on this beam" }).selectOption("downward");
  const preview = fasteners.getByRole("list", { name: "SDWS strength preview" });
  await expect(preview).toContainText("100 lbf induced shear versus 87.164 lbf screened allowable under NDS 3.4-8");
  await expect(preview).toContainText("25 lbf lateral perpendicular to receiving grain versus 95.55 lbf adjusted shear allowable");
  await save.click();
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  await fasteners.getByRole("button", { name: "Compare loaded screw layouts" }).click();
  const comparison = fasteners.getByRole("region", { name: "Loaded screw layout comparison" });
  const aligned = comparison.getByRole("article").filter({ hasText: "Two aligned rows" });
  await aligned.getByText("Calculation and open checks").click();
  await expect(aligned).toContainText("100 lbf induced shear versus 150.62 lbf screened allowable");
  await expect(aligned.getByRole("button", { name: "Preview revision for two aligned rows" })).toBeVisible();
  await fasteners.getByRole("button", { name: "Revise SDWS load cases" }).click();
  await expect(check.getByRole("combobox", { name: "Vertical load on this beam" })).toHaveValue("downward");
  await check.getByRole("spinbutton", { name: "Maximum induced beam shear (lbf)" }).fill("80");
  await check.getByRole("combobox", { name: "Vertical load on this beam" }).selectOption("suspended");
  await expect(preview).toContainText("This suspended load has screw centers below beam mid-depth");
  await save.click();
  await ask("Check wood splitting");
  await expect(chat).toContainText("Splitting review also needs the actual load path and any cross-grain reinforcement");
  await expect(chat.getByRole("list", { name: `Screw strength for ${fixture.plan.label}` })).toContainText("review a separate cross-grain reinforcement detail");
  await fasteners.getByText("Compare layouts under a saved load", { exact: true }).click();
  await fasteners.getByRole("button", { name: "Compare loaded screw layouts" }).click();
  await aligned.getByText("Calculation and open checks").click();
  await expect(aligned).toContainText("80 lbf induced shear versus 150.62 lbf screened allowable");
  await expect(aligned.getByRole("button", { name: "Preview revision for two aligned rows" })).toHaveCount(0);

  await ask("Find screw layouts above beam mid-depth");
  const chatLayouts = chat.getByRole("region", { name: `Upper screw layout comparison for ${fixture.plan.label}` });
  await expect(chatLayouts.getByRole("listitem").filter({ hasText: "Two staggered rows" })).toContainText("Fits the modeled limits");
  await expect(chatLayouts.getByRole("listitem").filter({ hasText: "Two aligned rows" })).toContainText("The contact leaves");
  await fasteners.getByRole("combobox", { name: "Screw layout height" }).selectOption("above-beam-mid-depth");
  await fasteners.getByRole("button", { name: "Compare loaded screw layouts" }).click();
  await expect(comparison).toContainText("Screw centers above beam mid-depth at Y");
  await expect(comparison.getByRole("button", { name: "Preview revision for two staggered rows" })).toBeVisible();
  await fasteners.getByRole("button", { name: "Find fewest screws" }).click();
  const upperSearch = fasteners.getByRole("region", { name: "Screw-count search" });
  await upperSearch.getByRole("button", { name: "Preview 3-screw two staggered rows revision" }).click();
  const revision = fasteners.getByRole("region", { name: "Screw layout revision" });
  await expect(revision).toContainText("3 proposed locations");
  await revision.getByRole("button", { name: "Save revised screw layout" }).click();
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: Project };
    const plan = project.fastenerPlans.find((plan) => plan.id === id)!;
    return {
      allAbove: plan.locations.every(({ entranceLocal }) => entranceLocal && entranceLocal[1] >= 0),
      count: plan.locations.length,
      previousCount: plan.referenceHistory[0]?.previous.locations.length,
      needsStrength: !plan.sdwsStrength,
    };
  }, { key: CURRENT_DRAFT_KEY, id: fixture.plan.id })).toEqual({ allAbove: true, count: 3, previousCount: 4, needsStrength: true });
});
