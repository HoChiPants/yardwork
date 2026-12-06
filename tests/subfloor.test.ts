import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { reviewAssemblyOrder } from "../src/assemblyOrder";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { inspectCutStock } from "../src/cutStock";
import { guideMarkdown, validate } from "../src/engine";
import { generateBuildGuide, guideIsCurrent } from "../src/guide";
import { homeDepotShoppingList } from "../src/handoff";
import { addHomeDepotPurchaseNeed, homeDepotPurchaseNeeds } from "../src/handoffPurchases";
import { saveMotionPlan } from "../src/mechanismMotion";
import { applyCommand, blank, part, projectSchema, sectionParts, uid, type Project, type SectionCommand, type V3 } from "../src/model";
import { floorBearingPartitionReviews, saveFloorBearingPartition } from "../src/floorBearingPartitions";
import { deckLedgerAlternatives, reviewDeckLedger, saveDeckLedger } from "../src/deckLedgerChecks";
import { deckLedgerSpacing, proposeDeckLedgerLayout, reviewDeckLedgerLayout, type LedgerGeometry } from "../src/deckLedgerLayout";
import { reviewDeckLateral, saveDeckLateral } from "../src/deckLateralChecks";
import { proposeDeckLateralTies, reviewDeckLateralLayout } from "../src/deckLateralLayout";
import type { DeckLateralInput } from "../src/deckLateralSchema";
import { levelFloorMember } from "../src/floorBearingSeats";
import { parallelSupportRuns, separatedPairBlocking } from "../src/floorParallelWallSupports";
import { floorBaseConnections } from "../src/floorBaseConnections";
import { floorJoistSeatConflicts, reviewFloorJoistSeats, saveFloorJoistSeatEvidence } from "../src/floorJoistSeatChecks";
import { floorJoistRestraintChecks, saveFloorJoistRestraint } from "../src/floorJoistRestraint";
import { reviewJoistCuts } from "../src/floorJoistCuts";
import { floorJoistCutReviews, floorLoadPathAnalyses, floorReviewPanels } from "../src/floorLoadPaths";
import { reviewFloorJoistDesigns, saveFloorJoistDesign } from "../src/floorJoistDesign";
import { floorFootingBearing, reviewFloorFooting, saveFloorFootingEvidence } from "../src/floorFootingChecks";
import { floorFootingConcreteLines, reviewFloorFootingConcrete, saveFloorFootingConcrete } from "../src/floorFootingConcrete";
import { prepareFloorFootingTrial, saveFloorFootingTrial } from "../src/floorFootingTrial";
import { reviewFloorFoundationUplift, saveFloorFoundationUplift } from "../src/floorFoundationUplift";
import type { FloorFootingConcreteInput, FloorFootingInput } from "../src/floorFootingSchema";
import { blankProjectCode } from "../src/projectCodeSchema";
import { comparePostConnectionCase, floorPostConnectionReviews, saveFloorPostConnection } from "../src/floorPostConnections";
import { floorPostReviews, saveFloorPostEvidence, sawnPostCompression } from "../src/floorPostChecks";
import { saveFloorPostTension } from "../src/floorPostUplift";
import { eccentricPostInteraction, postBendingRequirements, postEndDemand } from "../src/floorPostEccentric";
import { reviewFloorSeats, saveFloorSeatEvidence } from "../src/floorSeatChecks";
import { floorBeamLiveDeflection } from "../src/floorBeamAnalysis";
import { reviewFloorBeam, saveFloorBeamEvidence } from "../src/floorBeamChecks";
import { floorReceiverLoadReviews, receiverPointLoadEffects } from "../src/floorReceiverLoads";
import { partLabel } from "../src/partLabels";
import { floorHangerEndKey, floorHangerFit, floorHangerPlanReviews, floorHangerPurchases, saveFloorHangerCapacity, saveFloorHangerPlan } from "../src/floorHangerPlans";
import { fittingBaseBoards } from "../src/homeDepotTreatedLumber";
import { completeOffcutCut } from "../src/offcutCutGuide";
import { rotate } from "../src/spatial";
import { subfloorBlockingLines, subfloorReviews, trackSubfloorPanel } from "../src/subfloor";
import { reviewSubfloorAdhesive, saveSubfloorAdhesive, subfloorAdhesiveTakeoff } from "../src/subfloorAdhesive";
import { previewSubfloorBlocking } from "../src/subfloorBlocking";
import { reviewSubfloorFastening, saveSubfloorFastening, subfloorCommonNailTakeoff } from "../src/subfloorFastening";
import { reviewSubfloorJoists, saveSubfloorJoists, subfloorHangerLoadChecks, subfloorJoistReviews } from "../src/subfloorJoists";
import { subfloorAdhesive, subfloorNails } from "../src/subfloorReference";
import { addSupply } from "../src/supplies";
import { toolChecklist } from "../src/tools";
import { answerStructuralReview } from "../src/structuralReview";
import { floorRevisionChanges } from "../src/proposalStructure";

function fixture() {
  const project = projectSchema.parse(JSON.parse(readFileSync(new URL(
    "../public/examples/flooring/subfloor.yardwork.json", import.meta.url,
  ), "utf8")));
  const panel = project.pieces.find(({ id }) => id === project.subfloorChecks?.[0])!;
  const scrap = project.pieces.find(({ name }) => name === "Offcut · Joist 1")!;
  const repaired = { ...project, pieces: project.pieces.map((piece) => piece.id === scrap.id ? { ...piece, offcut: false } : piece) };
  return { project, panel, scrap, repaired };
}

function jointPractice() {
  const project = projectSchema.parse(JSON.parse(readFileSync(new URL(
    "../public/examples/flooring/subfloor-end-spacing.yardwork.json", import.meta.url,
  ), "utf8")));
  const [first, second] = project.subfloorChecks!.map((id) => project.pieces.find((piece) => piece.id === id)!);
  return { project, first, second };
}

test("measure square ends and retain the planned sheet and offcut quantities after shifting a panel", () => {
  const { project, first } = jointPractice();
  const before = subfloorReviews(project)[0].layout!;
  assert.deepEqual(before.issues, []);
  assert.deepEqual(before.joints.map(({ gap, length, status, retainedLength }) => ({ gap, length, status, retainedLength })),
    [{ gap: 0, length: 32, status: "tight", retainedLength: 39.875 }]);
  assert.equal(validate(project).filter(({ id }) => id.startsWith("subfloor-joint-")).length, 1);
  const guide = guideMarkdown(project);
  assert.match(guide, /P014 far end to P015 start end · 0 in modeled gap along 32 in/);
  assert.equal(guide, readFileSync(new URL("../public/examples/flooring/subfloor-end-spacing-guide.md", import.meta.url), "utf8"));
  assert.ok(guideIsCurrent(project));

  const floorStage = first.stepId;
  const framingStage = project.pieces.find(({ id }) => id === before.supportIds[0])!.stepId;
  const stages = project.steps.map(({ id }) => id);
  assert.ok(stages.indexOf(framingStage) < stages.indexOf(floorStage));
  const outOfOrder = { ...project, steps: [
    project.steps.find(({ id }) => id === floorStage)!,
    ...project.steps.filter(({ id }) => id !== floorStage),
  ] };
  assert.ok(reviewAssemblyOrder(outOfOrder).some(({ current, prerequisites }) =>
    current.step.id === floorStage && prerequisites.some(({ step }) => step.id === framingStage)));

  first.position[2] = 19.875;
  const after = subfloorReviews(project)[0].layout!;
  assert.deepEqual(after.issues, []);
  assert.equal(after.joints[0].gap, 0.125);
  assert.equal(after.joints[0].status, "spaced");
  assert.match(guideMarkdown(project), /0\.125 in modeled gap along 32 in/);
  assert.ok(!validate(project).some(({ id }) => id.startsWith("subfloor-joint-")));
  assert.ok(inspectCutStock(project).valid.has(first.cutStock!.id));
  const stock = homeDepotShoppingList(project).items.find(({ productId }) => productId === "203169027");
  assert.equal(stock?.quantity, 1);
  assert.equal(project.pieces.filter(({ offcut }) => offcut).length, 3);
});

test("an OSB joint stays measured after rotation and separates end spacing from a profile review", () => {
  const { project, second } = jointPractice();
  const yaw: V3 = [0, 0.377, 0];
  const rotated = { ...project, pieces: project.pieces.map((piece) => ({
    ...piece, position: rotate(piece.position, yaw),
    rotation: [piece.rotation[0], piece.rotation[1] + yaw[1], piece.rotation[2]] as V3,
  })) };
  const joint = subfloorReviews(rotated)[0].layout!.joints[0];
  assert.equal(joint.gap, 0);
  assert.ok(Math.abs(joint.length - 32) < 1e-5);

  second.position = [32, 7.6015, 20];
  const long = subfloorReviews(project)[0].layout!.joints[0];
  assert.equal(long.status, "profile");
  assert.equal(long.gap, 0);
  assert.equal(long.retainedLength, undefined);
  second.position[0] = 31.875;
  const profiledOverlap = subfloorReviews(project)[0].layout!.joints[0];
  assert.equal(profiledOverlap.gap, -0.125);
  assert.equal(profiledOverlap.status, "profile");
  assert.ok(!validate(project).some(({ id }) => id.startsWith("subfloor-joint-")));
  second.position = [0, 7.75, 60];
  assert.equal(subfloorReviews(project)[0].layout!.joints.length, 0);
  second.position = [0, 7.6015, 60];
  second.rotation[1] = 0.001;
  assert.equal(subfloorReviews(project)[0].layout!.joints.length, 0);
});

test("detect a missing bay, suggest the matching recorded scrap, and update the guide after reuse", () => {
  const { project, panel, scrap, repaired } = fixture();
  const before = subfloorReviews(project)[0].layout!;
  assert.equal(before.joistCount, 4);
  assert.equal(before.widest, 24);
  assert.deepEqual(before.issues, ["Long side B lacks ½ in bearing along 22.5 in."]);
  assert.equal(before.nails.length, 0);
  assert.match(subfloorBlockingLines(project, before.blocking)[0], /P002 and P003.+22\.5 in.+O003/);
  assert.ok(validate(project).some(({ id }) => id === `subfloor-${panel.id}`));
  assert.ok(guideIsCurrent(project));
  assert.equal(guideMarkdown(project), readFileSync(new URL("../public/examples/flooring/subfloor-guide.md", import.meta.url), "utf8"));
  assert.deepEqual(buildQuestion("Does my subfloor need blocking?"), { kind: "subfloor-support" });

  assert.ok(inspectCutStock(repaired).valid.has(scrap.cutStock!.id));
  const after = subfloorReviews(repaired)[0].layout!;
  assert.deepEqual(after.issues, []);
  assert.equal(after.nails.length, 48);
  assert.equal(new Set(after.nails.map((mark) => mark.join(","))).size, 48);
  for (const x of [-15.625, 15.625]) {
    const edge = after.nails.filter(([at]) => Math.abs(at - x) < 1e-5).map(([, , z]) => z).sort((a, b) => a - b);
    assert.equal(edge[0], -35.625);
    assert.equal(edge.at(-1), 35.625);
    assert.ok(edge.every((z, i) => !i || z - edge[i - 1] <= 6));
  }
  for (const z of [-12, 12]) {
    const row = after.nails.filter(([, , at]) => at === z).map(([x]) => x).sort((a, b) => a - b);
    assert.equal(row.length, 4);
    assert.ok(row.every((x, i) => !i || x - row[i - 1] <= 12));
  }
  assert.ok(!guideIsCurrent(repaired));
  const fresh = generateBuildGuide(repaired);
  assert.match(guideMarkdown(fresh), /48 estimated panel nailing locations/);
  const install = fresh.steps.find(({ id }) => id === fresh.pieces.find(({ id }) => id === panel.id)!.stepId)!;
  const check = fresh.steps.find(({ generated }) => generated?.kind === "subfloor-support-review")!;
  assert.ok(fresh.steps.indexOf(install) < fresh.steps.indexOf(check));
  assert.ok(reviewAssemblyOrder({ ...fresh, steps: [check, ...fresh.steps.filter(({ id }) => id !== check.id)] })
    .some(({ current, prerequisites }) => current.step.id === check.id && prerequisites.some(({ step }) => step.id === install.id)));
  assert.ok(toolChecklist(fresh).requirements.some(({ capability }) => capability === "drive-nail"));
  const withNails = addSupply(fresh, subfloorNails.id, 1, "Reviewed interior fastener option");
  const offer = homeDepotShoppingList(withNails).items.find(({ productId }) => productId === subfloorNails.internet);
  assert.equal(offer?.quantity, 1);
  assert.equal(offer?.snapshot, null);
});

test("review rotated panels, over-spaced joists, overlap, and removed panels without losing saved scope", () => {
  const { repaired, panel } = fixture();
  const yaw: V3 = [0, Math.PI / 5, 0];
  const rotated: Project = { ...repaired, pieces: repaired.pieces.map((piece) => ({
    ...piece, position: rotate(piece.position, yaw), rotation: [0, piece.rotation[1] + yaw[1], 0],
  })) };
  const result = subfloorReviews(rotated)[0].layout!;
  assert.deepEqual(result.issues, []);
  assert.equal(result.nails.length, 48);

  const moved: Project = { ...repaired, pieces: repaired.pieces.map((piece) => piece.name === "Joist 3"
    ? { ...piece, position: [piece.position[0], piece.position[1], 15] } : piece) };
  const wider = subfloorReviews(moved)[0].layout!;
  assert.deepEqual(wider.spans.map(({ problem }) => problem), [false, true, false]);
  assert.match(wider.issues.join(" "), /27 in on center/);
  assert.equal(wider.nails.length, 0);

  const narrow: Project = { ...repaired, pieces: repaired.pieces.map((piece) => piece.id === panel.id
    ? { ...piece, size: [23.75, piece.size[1], piece.size[2]] } : piece) };
  assert.match(subfloorReviews(narrow)[0].layout!.issues.join(" "), /at least 24 in wide/);
  assert.equal(subfloorReviews(narrow)[0].layout!.nails.length, 0);
  const clash: Project = { ...repaired, pieces: repaired.pieces.map((piece) => piece.name === "Joist 3"
    ? { ...piece, position: [piece.position[0], piece.position[1] + 0.25, piece.position[2]] } : piece) };
  assert.match(subfloorReviews(clash)[0].layout!.issues.join(" "), /overlaps the panel/);
  const absent = { ...repaired, pieces: repaired.pieces.filter(({ id }) => id !== panel.id) };
  assert.match(subfloorReviews(absent)[0].problem!, /missing/);
  assert.deepEqual(trackSubfloorPanel(absent, panel.id, false).subfloorChecks, []);
});


test("fit and record the blocking from a distant offcut or a new board with its measured kerf", () => {
  const { project, panel, scrap } = fixture();
  const bay = subfloorReviews(project)[0].layout!.blocking[0];
  const question = buildQuestion("Fit blocking under P10");
  assert.deepEqual(question, { kind: "subfloor-support", panelLabel: "P010" });
  const answer = answerBuildQuestion({ ...project, subfloorChecks: [] }, question!, []);
  assert.deepEqual(answer.link?.action, { kind: "subfloor-support", panelId: panel.id });
  assert.match(answer.rows![0].detail, /22.5 in/);
  const yaw: V3 = [0, Math.PI / 5, 0];
  const rotated: Project = { ...project, pieces: project.pieces.map((piece) => ({ ...piece,
    position: piece.id === scrap.id ? [120, 0, 120] : rotate(piece.position, yaw),
    rotation: [0, piece.rotation[1] + yaw[1], 0],
  })) };
  const reuse = previewSubfloorBlocking(rotated, panel.id, bay.id, "under-sheet", "prefer-offcut");
  assert.equal(reuse.source?.id, scrap.id);
  assert.equal(reuse.sourceOnHand, false);
  const cut = rotated.history.find(({ offcutCut }) => offcutCut?.remnants.some(({ id }) => id === scrap.id))!;
  const stocked = completeOffcutCut(rotated, cut.id);
  const fromStock = previewSubfloorBlocking(stocked, panel.id, bay.id, "under-sheet", "prefer-offcut");
  assert.equal(fromStock.source?.id, scrap.id);
  assert.equal(fromStock.sourceOnHand, true);
  assert.equal(reuse.sourceLength, 22.5);
  assert.deepEqual(reuse.operations, []);
  assert.ok(Math.hypot(...reuse.block.position) < 25);
  assert.equal(reuse.block.cutStock?.id, scrap.cutStock?.id);
  assert.equal(reuse.project.history.at(-1)?.offcutCut?.inputId, scrap.id);
  assert.equal(rotated.pieces.length, project.pieces.length);
  assert.equal(rotated.pieces.find(({ id }) => id === scrap.id)?.offcut, true);
  assert.equal(subfloorReviews(reuse.project)[0].layout?.nails.length, 48);
  assert.throws(() => previewSubfloorBlocking(reuse.project, panel.id, bay.id, "under-sheet", "prefer-offcut"), /bay changed/);

  const configured = { ...project, woodKerfs: { "two-eight": 0.0625 } };
  const fresh = previewSubfloorBlocking(configured, panel.id, bay.id, "centered", "new-board");
  assert.equal(fresh.source, null);
  assert.equal(fresh.sourceLength, 96);
  assert.equal(fresh.kerfLoss, 0.0625);
  assert.equal(fresh.block.position[0], 16);
  assert.equal(fresh.block.cutStock?.woodKerf, 0.0625);
  assert.deepEqual(fresh.operations, ["Crosscut to 22.5 in"]);
  assert.deepEqual(fresh.offcuts[0].size, [1.5, 73.4375, 7.25]);
  assert.ok(inspectCutStock(fresh.project).valid.has(fresh.block.cutStock!.id));
  assert.equal(fresh.project.history.at(-1)?.offcutCut?.cuts[0].kind, "crosscut");
  assert.equal(fresh.project.pieces.find(({ id }) => id === scrap.id)?.offcut, true);
  const purchase = homeDepotShoppingList(fresh.project).items.find(({ productId }) => productId === "100049292");
  assert.equal(purchase?.snapshot, undefined);
  assert.equal(purchase?.quantity, 4);
  assert.equal(homeDepotShoppingList(reuse.project).items.find(({ productId }) => productId === "100049292")?.quantity, 3);
});

test("reject real blocking interference while preserving the original build and cut pool", () => {
  const { project, panel, scrap } = fixture();
  const bay = subfloorReviews(project)[0].layout!.blocking[0];
  const obstruction = { ...scrap, id: crypto.randomUUID(), name: "Existing pipe chase", size: [2, 2, 8] as V3,
    position: [15.25, 3, 0] as V3, offcut: false, cutStock: null };
  const blocked = { ...project, pieces: [...project.pieces, obstruction] };
  assert.throws(() => previewSubfloorBlocking(blocked, panel.id, bay.id, "under-sheet", "prefer-offcut"), /Existing pipe chase obstructs/);
  assert.ok(blocked.pieces.find(({ id }) => id === scrap.id)?.offcut);
  assert.equal(blocked.history.length, project.history.length);
});


test("preview flags blocking that stops a recorded slide between its open and closed positions", () => {
  const { project, panel } = fixture();
  const slide = part("Service drawer", "plywood", [2, 1, 2], [8, 1, 0], project.steps[0].id, "Access opening");
  const { project: withMotion } = saveMotionPlan({ ...project, pieces: [...project.pieces, slide] }, {
    label: "Service drawer", memberIds: [slide.id], mechanism: { kind: "slide", axis: [1, 0, 0], travel: 12 },
  });
  const bay = subfloorReviews(withMotion)[0].layout!.blocking[0];
  const drafted = previewSubfloorBlocking(withMotion, panel.id, bay.id, "under-sheet", "prefer-offcut");
  assert.deepEqual(drafted.motionConflicts, ["Service drawer"]);
  assert.ok(!withMotion.pieces.some(({ id }) => id === drafted.block.id));
});

test("save the adhesive takeoff with the sheet installation and review it again when contact changes", () => {
  const { project, repaired, panel } = fixture();
  const review = (source: Project) => reviewSubfloorAdhesive(source, subfloorReviews(source, [panel.id])[0]);
  assert.match(review(project).problem!, /support and spacing/);
  const initial = review(repaired);
  assert.equal(initial.saved, false);
  const layout = initial.layout!;
  assert.equal(layout.runs.length, 10);
  assert.ok(layout.runs.every(({ points }) => points.every(([, y]) => Math.abs(y - 7.25) < 1e-5)));
  assert.ok(layout.inches > 260 && layout.inches < 262);
  const saved = saveSubfloorAdhesive(repaired, panel.id, layout.signature);
  assert.equal(review(projectSchema.parse(JSON.parse(JSON.stringify(saved)))).planCurrent, true);
  assert.deepEqual(subfloorAdhesiveTakeoff(saved), { inches: layout.inches, required: 1 });
  assert.equal(homeDepotPurchaseNeeds(saved).find(({ id }) => id === subfloorAdhesive.id)?.canAdd, true);
  const withSupply = addHomeDepotPurchaseNeed(saved, subfloorAdhesive.id);
  const item = homeDepotShoppingList(withSupply).items.find(({ productId }) => productId === subfloorAdhesive.internet);
  assert.equal(item?.quantity, 1);
  assert.equal(item?.snapshot, null);
  assert.ok(toolChecklist(saved).requirements.some(({ capability }) => capability === "apply-quart-sealant"));
  const guide = generateBuildGuide(saved);
  assert.match(guide.steps.find(({ id }) => id === guide.pieces.find(({ id }) => id === panel.id)!.stepId)!.notes,
    /Install and check the joists and blocking first.*seat and fasten/);
  assert.match(guideMarkdown(guide), /Subfloor adhesive[\s\S]*1 × 28 fl oz LNP-902 cartridge/);
  assert.deepEqual(buildQuestion("Plan subfloor adhesive under P10"), { kind: "subfloor-support", panelLabel: "P010" });
  const moved: Project = { ...saved, pieces: saved.pieces.map((piece) => ({
    ...piece, position: [piece.position[0] + 3, piece.position[1], piece.position[2]],
  })) };
  assert.match(review(moved).problem!, /bearing strips changed/);
  assert.throws(() => saveSubfloorAdhesive(moved, panel.id, layout.signature), /bearing strips changed/);
  assert.equal(subfloorAdhesiveTakeoff(moved).required, null);
  assert.equal(homeDepotPurchaseNeeds(moved).find(({ id }) => id === subfloorAdhesive.id)?.canAdd, false);
  assert.ok(validate(moved).some(({ id }) => id === `subfloor-adhesive-${panel.id}`));
  assert.deepEqual(saveSubfloorAdhesive(moved, panel.id, null).subfloorAdhesivePlans, []);
});

test("neighboring sheets get separate bead paths on their shared joist and share the cartridge budget", () => {
  const { project } = fixture();
  const stepId = project.steps[0].id;
  const rows = [-39.3125, -20.0625, 0, 20.0625, 39.3125];
  const joists = rows.map((z) => ({
    ...part("Joist", "two-eight", [1.5, 7.25, 32], [0, 3.625, z], stepId, "Floor"),
    rotation: [0, Math.PI / 2, 0] as V3,
  }));
  const blocks = rows.slice(1).flatMap((end, i) => [-15.25, 15.25].map((x) =>
    part("Blocking", "two-eight", [1.5, 7.25, end - rows[i] - 1.5],
      [x, 3.625, (end + rows[i]) / 2], stepId, "Floor")));
  const sheets = [-20.0625, 20.0625].map((z) => part("Deck", "hd-osb-subfloor-486701",
    [32, 0.703, 40], [0, 7.6015, z], stepId, "Floor"));
  let assembly: Project = { ...project, pieces: [...joists, ...blocks, ...sheets], subfloorChecks: [] };
  const layouts = subfloorReviews(assembly, sheets.map(({ id }) => id)).map((review) => {
    const adhesive = reviewSubfloorAdhesive(assembly, review);
    assert.equal(adhesive.problem, undefined);
    return adhesive.layout!;
  });
  assert.ok(layouts[0].runs.find(({ supportId }) => supportId === joists[2].id)!.points.every(([, , z]) => z < -0.0625));
  assert.ok(layouts[1].runs.find(({ supportId }) => supportId === joists[2].id)!.points.every(([, , z]) => z > 0.0625));
  for (const [index, panel] of sheets.entries()) assembly = saveSubfloorAdhesive(assembly, panel.id, layouts[index].signature);
  assert.deepEqual(subfloorAdhesiveTakeoff(assembly), { required: 1, inches: layouts[0].inches + layouts[1].inches });
});

test("record nails by receiver, reject a path through a retained opening, and remove stale purchase quantities", () => {
  const { repaired, panel, scrap } = fixture();
  const standard = (source: Project) => reviewSubfloorFastening(source, subfloorReviews(source, [panel.id])[0], "deformed-6d");
  const common = (source: Project) => reviewSubfloorFastening(source, subfloorReviews(source, [panel.id])[0], "common-8d");
  assert.equal(standard(repaired).marks, 48);
  const layout = common(repaired);
  assert.equal(layout.ready, true);
  assert.equal(layout.groups.length, 10);
  assert.equal(layout.groups.reduce((sum, { count }) => sum + count, 0), 48);
  assert.equal(layout.groups.find(({ id }) => id === scrap.id)?.count, 3);
  const fastened = saveSubfloorFastening(repaired, panel.id, { schedule: "common-8d", signature: layout.signature });
  assert.equal(common(projectSchema.parse(JSON.parse(JSON.stringify(fastened)))).current, true);
  assert.deepEqual(subfloorCommonNailTakeoff(fastened), { marks: 48, required: 1 });
  const shopping = homeDepotShoppingList(addHomeDepotPurchaseNeed(fastened, subfloorNails.id));
  const supply = shopping.items.find(({ productId }) => productId === subfloorNails.internet);
  assert.equal(supply?.quantity, 1);
  assert.equal(supply?.snapshot, null);
  assert.ok(toolChecklist(fastened).requirements.some(({ capability, necessity }) =>
    capability === "drive-nail" && necessity === "required"));
  const guide = generateBuildGuide(fastened);
  assert.match(guideMarkdown(guide), /Subfloor fasteners[\s\S]+48 nails total · estimated 1 × 1-lb box/);
  assert.match(guide.steps.find(({ id }) => id === guide.pieces.find(({ id }) => id === panel.id)!.stepId)!.notes,
    /48 reviewed Grip-Rite 8C1/);

  const cut: Project = { ...fastened, pieces: fastened.pieces.map((piece) => piece.id === scrap.id ? {
    ...piece, cutStock: null, rectangularOpenings: [{ axis: 0, center: [1.96, 0], spans: [0.2, 3] }],
  } : piece) };
  assert.equal(subfloorReviews(cut)[0].layout!.nails.length, 48);
  assert.equal(standard(cut).ready, true);
  assert.match(common(cut).problem!, /1 of 48 marks need one unbroken wood path/);
  assert.equal(common(cut).problemMarks.length, 1);
  assert.equal(homeDepotPurchaseNeeds(cut).find(({ id }) => id === subfloorNails.id)?.canAdd, false);
  assert.ok(validate(cut).some(({ id }) => id === `subfloor-fasteners-${panel.id}`));
  assert.throws(() => saveSubfloorFastening(cut, panel.id, { schedule: "common-8d", signature: layout.signature }), /paths changed/);
  const revised = saveSubfloorFastening(cut, panel.id, { schedule: "deformed-6d", signature: standard(cut).signature });
  assert.equal(subfloorCommonNailTakeoff(revised), null);
  assert.match(guideMarkdown(revised), /48 × 6d ring- or screw-shank/);
});

test("pool common-nail counts across sheets, pause changed plans, and flag treated wood", () => {
  const { repaired, panel, scrap } = fixture();
  const sheets: string[] = [];
  const pieces = [0, 200, 400].flatMap((offset) => repaired.pieces.filter(({ offcut }) => !offcut)
    .map((piece) => {
      const id = crypto.randomUUID();
      if (piece.id === panel.id) sheets.push(id);
      return { ...piece, id, cutStock: null, position: [piece.position[0], piece.position[1], piece.position[2] + offset] as V3 };
    }));
  let assembly: Project = { ...repaired, pieces, subfloorChecks: sheets };
  for (const review of subfloorReviews(assembly)) {
    const preview = reviewSubfloorFastening(assembly, review, "common-8d");
    assert.ok(preview.ready);
    assembly = saveSubfloorFastening(assembly, review.panelId, { schedule: "common-8d", signature: preview.signature });
  }
  assert.deepEqual(subfloorCommonNailTakeoff(assembly), { marks: 144, required: 2 });
  const shifted: Project = { ...assembly, pieces: assembly.pieces.map((piece) => piece.position[2] < 100 ? {
    ...piece, position: [piece.position[0] + 1, piece.position[1], piece.position[2]],
  } : piece) };
  assert.deepEqual(subfloorCommonNailTakeoff(shifted), { marks: null, required: null });
  const treated: Project = { ...repaired, pieces: repaired.pieces.map((piece) => piece.id === scrap.id ?
    { ...piece, material: "treated", cutStock: null } : piece) };
  assert.match(reviewSubfloorFastening(treated, subfloorReviews(treated)[0], "common-8d").problem!, /treated framing/);
  assert.deepEqual(buildQuestion("How many nails for P10?"), { kind: "subfloor-support", panelLabel: "P010" });
});

function supportedFloor(length: number, startWidth = 1.5) {
  const { repaired, panel } = fixture();
  const step = repaired.steps[0].id;
  const pieces = repaired.pieces.map((piece) => ({
    ...piece, position: [piece.position[0], piece.position[1] + 7.25, piece.position[2]] as V3,
    ...(piece.name.startsWith("Joist ") ? { size: [1.5, 7.25, length] as V3, cutStock: null } : {}),
  }));
  const first = part("Start support", "two-eight", [startWidth, 7.25, 74], [(startWidth - length) / 2, 3.625, 0], step, "Bearing");
  const last = part("Far support", "two-eight", [1.5, 7.25, 74], [(length - 1.5) / 2, 3.625, 0], step, "Bearing");
  const center = part("Middle support", "two-eight", [1.5, 7.25, 74], [0, 3.625, 0], step, "Bearing");
  return { project: { ...repaired, pieces: [...pieces, first, last] }, panel, first, last, center };
}

test("deck ledger alternatives use the 2021 IRC table and check both fastener rows", () => {
  const direct = { method: "lag", sheathing: "direct" } as const;
  assert.equal(deckLedgerSpacing(60, direct, 0), 30);
  assert.equal(deckLedgerSpacing(108, direct, 0), 20.5);
  assert.equal(deckLedgerSpacing(216, direct, 0), 10);
  assert.equal(deckLedgerSpacing(217, direct, 0), undefined);
  assert.equal(deckLedgerSpacing(120, { method: "lag", sheathing: "wood" }, 0.75), undefined);
  assert.equal(deckLedgerSpacing(120, { method: "bolt", sheathing: "wood" }, 0.75), 29);
  assert.equal(deckLedgerSpacing(120, { method: "bolt", sheathing: "other-bolt" }, 0.25), 29);
  const geometry: LedgerGeometry = { bandId: uid(), lengthIn: 120, depthIn: 7.25, widthIn: 1.5, bandDepthIn: 7.25, bandWidthIn: 1.5,
    bandStartIn: 0, bandEndIn: 120, bandTopFromLedgerIn: 0, gapIn: 0 };
  const method = { method: "bolt", sheathing: "direct" } as const;
  const reduced = proposeDeckLedgerLayout(geometry, 120, method)!;
  assert.ok(reduced);
  assert.equal(reduced.lowerFromTopIn, 4.5);
  assert.equal(reduced.fasteners.length, 8);
  assert.equal(reviewDeckLedgerLayout(geometry, 120, method, reduced).spacing, 18);
  assert.equal(proposeDeckLedgerLayout({ ...geometry, bandWidthIn: 2.5 }, 120, method), undefined);
  const bad = { ...reduced, upperFromTopIn: 1, fasteners: [{ atIn: 1, row: "upper" as const }, { atIn: 119, row: "upper" as const }] };
  const rejected = reviewDeckLedgerLayout(geometry, 120, method, bad);
  assert.equal(rejected.issues.length, 4);
  const standard = proposeDeckLedgerLayout({ ...geometry, bandTopFromLedgerIn: 0.25 }, 120, method)!;
  assert.equal(standard.lowerFromTopIn, 5.5);
  assert.equal(standard.fasteners.length, 5);
  assert.equal(reviewDeckLedgerLayout({ ...geometry, bandTopFromLedgerIn: 0.25 }, 120, method, standard).spacing, 34);
});

function modeledDeckLedger() {
  const { project, panel, first } = supportedFloor(120);
  const shifted = project.pieces.map((piece) => ({ ...piece, position: [piece.position[0], piece.position[1] + 12, piece.position[2]] as V3 }));
  const band = part("House band", "two-eight", first.size, [first.position[0] - 1.5, 15.375, 0], first.stepId, "House");
  const deckLoad = { livePsf: 40, deadPsf: 10, widthIn: 24, basis: "Synthetic deck gravity case" };
  const loaded = saveSubfloorJoists({ ...project, pieces: [...shifted, band] }, panel.id, { load: deckLoad });
  const receiver = (model: Project) => floorReceiverLoadReviews(model, subfloorJoistReviews(model)).find(({ pieceId }) => pieceId === first.id)!;
  return { loaded, receiver, panel, first, band, deckLoad };
}

test("deck ledger layouts use saved joist reactions and trace the reviewed connection to the house band", () => {
  const { loaded, receiver, panel, first, band, deckLoad } = modeledDeckLedger();
  const check = (model: Project) => reviewDeckLedger(model, receiver(model));
  const draft = check(loaded);
  assert.equal(draft.status, "missing", draft.detail);
  assert.deepEqual(draft.bands.map(({ bandId }) => bandId), [band.id]);
  assert.equal(draft.load?.spanIn, 120);
  assert.ok(Math.abs(draft.load!.totalLbf - 2000) < 1e-8);
  const [lag, bolt] = deckLedgerAlternatives(draft.bands[0], 120, "direct");
  assert.equal(lag.proposal?.fasteners.length, 5);
  assert.equal(bolt.proposal?.fasteners.length, 4);
  const layout = { ...bolt.proposal!, bandId: band.id, method: "bolt" as const, sheathing: "direct" as const, source: "Synthetic deck attachment D-1" };
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveDeckLedger(loaded, receiver(loaded), layout))));
  assert.equal(check(saved).status, "within");
  const stages = floorLoadPathAnalyses(saved).paths[0].stages;
  assert.equal(stages.find(({ id }) => id === receiver(saved).id)?.transfersLoad, true);
  assert.match(stages.find(({ id }) => id === `ledger-band/${receiver(saved).id}`)!.title, /House band/);
  assert.match(guideMarkdown(saved), /Recorded deck ledger.+[\s\S]*Fasteners from ledger stock start/);
  const answer = answerBuildQuestion(saved, buildQuestion(`Check deck ledger for ${partLabel(saved, first.id)}`)!, []);
  assert.match(answer.rows![0].detail, /5 fasteners.+4 fasteners/);
  assert.equal(answer.rows![0].link?.action.kind, "floor-receiver-loads");

  const wrong = saveDeckLedger(saved, receiver(saved), { ...layout, lowerFromTopIn: 3 });
  assert.equal(check(wrong).status, "exceeded");
  assert.ok(validate(wrong).some(({ id }) => id.startsWith("floor-receiver-ledger-")));
  const moved = { ...saved, pieces: saved.pieces.map((piece) => piece.id === band.id
    ? { ...piece, position: [band.position[0] - 0.375, band.position[1], band.position[2]] as V3 } : piece) };
  assert.equal(check(moved).status, "stale");
  const heavier = saveSubfloorJoists(saved, panel.id, { load: { ...deckLoad, deadPsf: 12 } });
  assert.match(check(heavier).detail, /saved deck loads exceed/);
});

test("IRC lateral tie proposals use actual joists and apply the correct deck or ledger end window", () => {
  const slots = [2, 21, 42, 62, 84, 98].map((centerIn) => ({ centerIn, widthIn: 1.5, joistId: uid() }));
  const extents = { deckStartIn: 0, deckEndIn: 100 };
  const inside = proposeDeckLateralTies(slots, "floor-joists", 100, extents);
  assert.deepEqual(inside.map(({ centerIn }) => centerIn), [2, 98]);
  const wall = proposeDeckLateralTies(slots, "wall-framing", 100, { ...extents, deckStartIn: -23 });
  assert.deepEqual(wall.map(({ centerIn }) => centerIn), [2, 42, 62, 98]);
  assert.equal(proposeDeckLateralTies(slots, "floor-joists", 100, { ...extents, deckStartIn: -23 }).length, 0);
  assert.equal(proposeDeckLateralTies(slots, "wall-framing", 100, { ...extents, deckEndIn: 85 }).length, 0);
  assert.equal(proposeDeckLateralTies(slots.slice(0, 3), "wall-framing", 100, extents).length, 0);
});

test("deck lateral records check each tie, keep gravity independent and appear in the load path and guide", () => {
  const { loaded, receiver, first, band, panel, deckLoad } = modeledDeckLedger();
  const current = receiver(loaded);
  const gravity = reviewDeckLedger(loaded, current);
  const bolt = deckLedgerAlternatives(gravity.bands[0], 120, "direct")[1];
  const attached = saveDeckLedger(loaded, current, { ...bolt.proposal!, bandId: band.id, method: "bolt", sheathing: "direct",
    source: "Synthetic vertical deck ledger D-1" });
  const lateral = (model: Project) => reviewDeckLateral(model, receiver(model));
  const draft = lateral(attached);
  assert.equal(draft.status, "missing");
  assert.equal(draft.context?.slots.length, 4);
  assert.ok(validate(attached).some(({ id }) => id.startsWith("floor-receiver-lateral-")));
  const { slots, lengthIn } = draft.context!;
  const extents = { deckStartIn: 0, deckEndIn: lengthIn };
  const floorTies = proposeDeckLateralTies(slots, "floor-joists", lengthIn, extents);
  const floor: Extract<DeckLateralInput, { method: "floor-joists" }> = {
    ...extents, bandId: band.id, method: "floor-joists", sheathingSpacingIn: 6, source: "Synthetic floor tie details D-2",
    devices: floorTies.map(({ joistId, centerIn }) => ({ joistId, atIn: centerIn, allowableLbf: 1500, detail: "Synthetic floor joist attachment" })),
  };
  const one = reviewDeckLateralLayout(slots, lengthIn, { ...floor, devices: [floor.devices[0]] });
  assert.match(one.issues.join(" "), /2 distinct.+24 in of each deck end/);
  const floored = saveDeckLateral(attached, receiver(attached), floor);
  assert.equal(lateral(floored).status, "within");
  assert.equal(reviewDeckLateral(floored, { ...receiver(floored), deckLedgerLoad: undefined }).status, "within");
  const weakFloor = saveDeckLateral(floored, receiver(floored), {
    ...floor, sheathingSpacingIn: 6.25, devices: floor.devices.map((tie, i) => ({ ...tie, allowableLbf: i ? 1500 : 1499 })),
  });
  assert.match(lateral(weakFloor).layout!.issues.join(" "), /1500 lbf.+at most 6 in/);
  assert.equal(reviewDeckLedger(weakFloor, receiver(weakFloor)).status, "within");
  const wallTies = proposeDeckLateralTies(slots, "wall-framing", lengthIn, extents);
  const wall: Extract<DeckLateralInput, { method: "wall-framing" }> = {
    ...extents, bandId: band.id, method: "wall-framing", evenDistributionConfirmed: true, source: "Synthetic wall tie details D-3",
    devices: wallTies.map(({ joistId, centerIn }) => ({
      joistId, atIn: centerIn, allowableLbf: 750, penetrationIn: 3, anchor: "top-plate", detail: "Synthetic wall attachment",
    })),
  };
  const shallow = saveDeckLateral(floored, receiver(floored), { ...wall, evenDistributionConfirmed: false,
    devices: wall.devices.map((tie, i) => i ? tie : { ...tie, allowableLbf: 749, penetrationIn: 2.5 }) });
  assert.equal(lateral(shallow).status, "exceeded");
  assert.match(lateral(shallow).layout!.issues.join(" "), /750 lbf.+at least 3 in.+even distribution/);
  assert.ok(validate(shallow).some(({ id, detail }) => id.startsWith("floor-receiver-lateral-") && /2.5 in recorded penetration/.test(detail)));
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveDeckLateral(shallow, receiver(shallow), wall))));
  assert.equal(lateral(saved).status, "within");
  assert.match(guideMarkdown(saved), /Recorded deck lateral ties[\s\S]*750 lbf allowable tension[\s\S]*3 in recorded penetration/);
  assert.ok(floorLoadPathAnalyses(saved).paths[0].stages.some(({ id, status }) => id.startsWith("deck-lateral/") && status === "matched"));
  const question = buildQuestion(`Check deck lateral connections for ${partLabel(saved, first.id)}`)!;
  const answer = answerBuildQuestion(saved, question, []);
  assert.equal(answer.rows?.length, 1);
  assert.match(answer.rows![0].detail, /1500 lbf minimum per tie.+750 lbf minimum per tie/);
  const heavy = saveSubfloorJoists(saved, panel.id, { load: { ...deckLoad, deadPsf: 12 } });
  assert.equal(reviewDeckLedger(heavy, receiver(heavy)).status, "unavailable");
  assert.equal(lateral(heavy).status, "within");
  const moved = { ...saved, projectCode: { ...blankProjectCode(), siteReference: "Different house" } };
  assert.equal(lateral(moved).status, "stale");
});

test("compare sawn joist bores using the actual depth and the shortest hole edge distances", () => {
  const { project } = supportedFloor(120);
  const joist = project.pieces.find(({ name }) => name.startsWith("Joist "))!;
  const context = { spans: [], moving: false };
  const diameter = 7.25 / 3;
  const edge = 7.25 / 2 - diameter / 2 - 2;
  const roundOpenings = [
    { axis: 0 as const, center: [edge, 0] as [number, number], diameter },
    { axis: 0 as const, center: [-edge, Math.sqrt((diameter + 2) ** 2 - (2 * edge) ** 2)] as [number, number], diameter },
  ];
  assert.equal(reviewJoistCuts({ ...joist, roundOpenings }, context)?.state, "within");
  const moved = [...roundOpenings];
  moved[1] = { ...moved[1], center: [-edge - 0.01, moved[1].center[1] - 0.1] };
  const result = reviewJoistCuts({ ...joist, roundOpenings: moved }, context);
  assert.equal(result?.state, "outside");
  assert.match(result!.details[0], /clearance to bottom/);
  assert.match(result!.details[1], /bore 2 edge clearance.*minimum 2 in/);
  assert.equal(reviewJoistCuts({ ...joist, material: "one-six", roundOpenings }, context)?.state, "review");
  assert.equal(reviewJoistCuts({ ...joist, roundOpenings }, { ...context, moving: true })?.state, "review");
  assert.equal(reviewJoistCuts({ ...joist, roundOpenings: [{ ...roundOpenings[0], axis: 1 }] }, context)?.state, "review");
});

test("check notch geometry and spans even when a top notch changes the sheet contact", () => {
  const { project, panel, last } = supportedFloor(120);
  const joist = project.pieces.find(({ name }) => name.startsWith("Joist "))!;
  const withNotch = (station: number, depth = 1, width = 2) => {
    const model = { ...joist, rectangularOpenings: [{
      axis: 0 as const, center: [7.25 / 2 - depth + 1, station - 60] as [number, number],
      spans: [2, width] as [number, number],
    }] };
    return { ...project, pieces: project.pieces.map((piece) => piece.id === joist.id ? model : piece) };
  };
  const outer = withNotch(22, 7.25 / 6, 7.25 / 3);
  const result = floorJoistCutReviews(outer)[0];
  assert.equal(result?.id, joist.id);
  assert.deepEqual(result.panelIds, [panel.id]);
  assert.equal(result.state, "within");
  assert.match(result.details.join(" "), /outer third/);
  const crossing = withNotch(40.25);
  assert.match(floorJoistCutReviews(crossing)[0].details[0], /middle third/);
  const interruptsSheet = withNotch(60);
  assert.ok(!floorReviewPanels(interruptsSheet).find(({ panelId }) => panelId === panel.id)?.layout?.joistIds.includes(joist.id));
  assert.equal(floorJoistCutReviews(interruptsSheet)[0].id, joist.id);
  assert.match(floorJoistCutReviews(interruptsSheet)[0].details[0], /middle third/);
  const noFarBearing = { ...outer, pieces: outer.pieces.filter(({ id }) => id !== last.id) };
  assert.equal(floorJoistCutReviews(noFarBearing)[0].state, "review");
  assert.match(floorJoistCutReviews(withNotch(1, 1.82))[0].details[0], /maximum 1.8125 in/);
  assert.equal(floorJoistCutReviews(withNotch(1, 1.8125))[0].state, "review");
  const withBore = { ...outer, pieces: outer.pieces.map((piece) => piece.id !== joist.id ? piece : {
    ...piece, roundOpenings: [{ axis: 0 as const, center: [0.5, -38] as [number, number], diameter: 1 }],
  }) };
  assert.match(floorJoistCutReviews(withBore)[0].details[0], /edge clearance.*minimum 2 in/);
  assert.ok(validate(crossing).some(({ id }) => id === `floor-joist-cut-${joist.id}`));
  assert.match(guideMarkdown(crossing), /## Floor joist holes and notches[\s\S]*Cut limit exceeded/);
  const path = floorLoadPathAnalyses(crossing).paths.find(({ panelId }) => panelId === panel.id);
  assert.equal(path?.stages.find(({ id }) => id === "joist-cuts")?.status, "exceeded");
  const matchedCutPath = floorLoadPathAnalyses(outer).paths.find(({ panelId }) => panelId === panel.id);
  assert.equal(matchedCutPath?.stages.find(({ id }) => id === "joist-cuts")?.status, "matched");
  assert.equal(matchedCutPath?.stages.find(({ id }) => id === "joists")?.status, "review");
  const question = buildQuestion(`Check joist cuts for ${partLabel(project, joist.id)}`)!;
  const answer = answerBuildQuestion(crossing, question, []);
  assert.deepEqual(answer.rows?.[0]?.link?.action, { kind: "joist-cuts", id: joist.id });
});

test("follow actual wood seats, show an end shortage and flag a modeled overhang", () => {
  const { project, panel, first, last } = supportedFloor(36, 0.75);
  const view = (p: Project) => reviewSubfloorJoists(p, subfloorReviews(p)[0]);
  const rows = view(project).rows;
  assert.equal(rows.length, 4);
  for (const row of rows) {
    assert.equal(row.ends[0].inches, 0.75);
    assert.equal(row.ends[0].supportId, first.id);
    assert.match(row.ends[0].issue!, /0\.75 in more wood seat/);
    assert.equal(row.ends[1].inches, 1.5);
    assert.equal(row.ends[1].supportId, last.id);
    assert.deepEqual(row.clear, []);
    assert.ok(row.marks[0].problem);
  }
  const shifted: Project = { ...project, pieces: project.pieces.map((piece) => piece.id === first.id
    ? { ...piece, position: [piece.position[0] + 2, piece.position[1], piece.position[2]] } : piece) };
  assert.match(view(shifted).rows[0].ends[0].issue!, /2 in inboard/);
  const saved = saveSubfloorJoists(project, panel.id, { reference: null });
  assert.ok(validate(saved).some(({ title, detail }) => title === "Review joist P001" && detail.includes("0.75 in more")));
  assert.match(guideMarkdown(generateBuildGuide(saved)), /Joist bearing and span[\s\S]*0.75 in more wood seat/);
  assert.deepEqual(buildQuestion("Check joist bearing under P10"), { kind: "subfloor-support", panelLabel: "P010" });
});

test("compare clear spans to the confirmed table row and recalculate after an interior support", () => {
  const { project, panel, center } = supportedFloor(121);
  assert.throws(() => saveSubfloorJoists(project, panel.id, { reference: { species: "syp", spacing: 16 } }), /actual maximum spacing/);
  const saved = saveSubfloorJoists(project, panel.id, { reference: { species: "syp", spacing: 24 } });
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  const [inspection] = subfloorJoistReviews(reopened);
  assert.equal(inspection.referenceProblem, undefined);
  assert.ok(inspection.rows.every(({ clear, limit, issue }) => clear[0] === 118 && limit === 106 && issue?.includes("1 ft")));
  assert.match(guideMarkdown(generateBuildGuide(saved)), /Clear span 118 in · reference limit 106 in/);
  const added = { ...saved, pieces: [...saved.pieces, center] };
  const [withCenter] = subfloorJoistReviews(added);
  for (const row of withCenter.rows) {
    assert.equal(row.clear.length, 2);
    assert.ok(row.clear.every((span) => Math.abs(span - 58.25) < 1e-5));
    assert.equal(row.issue, undefined);
    assert.ok(row.supportIds.includes(center.id));
    assert.ok(row.marks.every(({ problem }) => !problem));
  }
  const yaw: V3 = [0, Math.PI / 7, 0];
  const rotated: Project = { ...added, pieces: added.pieces.map((piece) => ({
    ...piece, position: rotate(piece.position, yaw), rotation: [0, piece.rotation[1] + yaw[1], 0],
  })) };
  assert.ok(subfloorJoistReviews(rotated)[0].rows.every(({ clear, issue }) =>
    clear.length === 2 && clear.every((span) => Math.abs(span - 58.25) < 1e-5) && !issue));
  const changed: Project = { ...added, pieces: added.pieces.map((piece) => piece.name === "Joist 1"
    ? { ...piece, material: "treated" } : piece) };
  assert.match(subfloorJoistReviews(changed)[0].referenceProblem!, /Confirm the species and grade stamps again/);
  assert.ok(subfloorJoistReviews(changed)[0].rows.every(({ limit }) => limit === null));
});

const uniformFloorLoad = { livePsf: 40, deadPsf: 20, widthIn: 24, basis: "Synthetic living-area loading" };

test("joist loads balance across the saved span, report bearing pressure and trace the receiving timber", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const saved = saveSubfloorJoists(project, panel.id, { load: uniformFloorLoad, reference: { species: "dfir", spacing: 24 } });
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  const [review] = subfloorJoistReviews(reopened);
  assert.deepEqual(review.load, uniformFloorLoad);
  assert.ok(review.rows.every(({ limit }) => limit === 114));
  for (const { demand } of review.rows) {
    assert.ok(demand);
    assert.equal(demand.total, 1200);
    assert.equal(demand.lineLoad, 120);
    assert.ok(Math.abs(demand.peakMoment - 1462.5) < 1e-9);
    assert.deepEqual(demand.ends.map(({ kind, supportId }) => [kind, supportId]),
      [["wood-seat", first.id], ["wood-seat", last.id]]);
    assert.ok(demand.ends.every(({ force }) => Math.abs(force - 600) < 1e-9));
    assert.ok(Math.abs(demand.ends[0].pressure! - 600 / 2.25) < 1e-9);
  }
  assert.deepEqual([...review.receivingPaths], [[first.id, [first.id]], [last.id, [last.id]]]);
  assert.match(guideMarkdown(reopened), /600 lbf to P\d+ · Wood seat · 2\.25 in² · 266\.67 psi average bearing demand/);
  assert.match(guideMarkdown(reopened), /2400 lbf from 4 joist ends in this review/);
  const prompt = buildQuestion("Check joist loads")!;
  assert.match(answerBuildQuestion(reopened, prompt, []).rows![0].detail, /Largest end reaction 600 lbf/);
  const removed = saveSubfloorJoists(reopened, panel.id, { load: null });
  assert.equal(subfloorJoistReviews(removed)[0].load, null);
  assert.deepEqual(removed.subfloorJoistPlans?.[0].reference, reopened.subfloorJoistPlans?.[0].reference);
  const differentWood: Project = { ...saved, pieces: saved.pieces.map((piece) => piece.name === "Joist 1" ? { ...piece, material: "treated" } : piece) };
  const withEditedLoads = saveSubfloorJoists(differentWood, panel.id, { load: { ...uniformFloorLoad, livePsf: 50 } });
  assert.match(subfloorJoistReviews(withEditedLoads)[0].referenceProblem!, /stock changed/);
});

test("a level third wood seat carries continuous joist reactions through bearings, beams and posts", () => {
  const { project, panel, first, last, center } = supportedFloor(120);
  const two = saveSubfloorJoists(project, panel.id, { load: uniformFloorLoad });
  const question = buildQuestion(`Compare joist support options for ${partLabel(two, panel.id)}`)!;
  assert.equal(question.kind, "floor-joist-options");
  assert.match(answerBuildQuestion(two, question, []).rows![0].detail, /Two end seats.*Hypothetical center seat/);
  const withCenter = { ...two, pieces: [...two.pieces, center] };
  const raised = elevateReceivers(withCenter, [first.id, last.id, center.id]);
  const [inspection] = subfloorJoistReviews(raised);
  assert.ok(inspection.rows.every(({ demand }) => demand?.continuous && !demand.continuous.uplift));
  const joist = inspection.rows[0];
  const [start, middle, end] = joist.demand!.ends;
  assert.deepEqual([start.position, middle.position, end.position], ["start", "interior", "far"]);
  const expectedMiddle = (1.25 * 59.25 - 1.5 * 0.75 ** 2 / 59.25) * 10;
  assert.ok(Math.abs(middle.force - expectedMiddle) < 1e-8);
  assert.ok(Math.abs(middle.deadForce! - expectedMiddle / 3) < 1e-8);
  assert.ok(start.force > joist.demand!.continuous!.patterns[1].reactions[0], "one loaded span governs the outer support maximum");
  const receivers = floorReceiverLoadReviews(raised, [inspection]);
  const beam = receivers.find(({ pieceId }) => pieceId === center.id)!;
  assert.ok(beam.solution);
  assert.ok(beam.solution.points.every(({ deadForce, minimumForce, force }) => deadForce !== undefined &&
    minimumForce !== undefined && force > minimumForce));
  assert.ok(Math.abs(beam.solution.effects.total - 4 * expectedMiddle) < 1e-8);
  const post = floorPostReviews(raised, receivers).find(({ postId }) => postId === beam.solution!.supports[0].supportId)!;
  assert.ok(post.baseLoad?.patterned);
  assert.ok(Math.abs(post.bearings[0].force - post.bearings[0].liveForce - 2 * expectedMiddle / 3) < 1e-8);
  const middleReview = reviewFloorJoistSeats(raised, inspection).find(({ joistId, end }) => joistId === joist.id && end === "interior")!;
  const checked = saveFloorJoistSeatEvidence(raised, inspection, middleReview.key, {
    loadedPsi: 500, supportPsi: 500, source: "Synthetic checked center bearing detail",
  });
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(checked)));
  assert.equal(reviewFloorJoistSeats(reopened, subfloorJoistReviews(reopened)[0]).find(({ key }) => key === middleReview.key)?.state, "within");
  assert.match(guideMarkdown(reopened), /Live on start span[\s\S]+Synthetic checked center bearing detail/);
  assert.match(answerBuildQuestion(reopened, question, []).rows![0].detail, /Modeled interior seat/);
  const narrowerCenter = { ...withCenter, pieces: withCenter.pieces.map((piece) => piece.id === center.id
    ? { ...piece, size: [1, piece.size[1], piece.size[2]] as V3 } : piece) };
  const [narrowReview] = subfloorJoistReviews(narrowerCenter);
  const narrowerSeat = reviewFloorJoistSeats(narrowerCenter, narrowReview).find(({ end }) => end === "interior")!;
  assert.equal(narrowerSeat.short, false, "the prescriptive end-bearing reference is distinct from interior bearing");
  const narrowEvidence = saveFloorJoistSeatEvidence(narrowerCenter, narrowReview, narrowerSeat.key, {
    loadedPsi: 500, supportPsi: 500, source: "Synthetic one-inch interior bearing",
  });
  const sizedSeat = reviewFloorJoistSeats(narrowEvidence, narrowReview).find(({ key }) => key === narrowerSeat.key)!;
  assert.equal(sizedSeat.state, "within");
  assert.ok(Math.abs(sizedSeat.comparison!.requiredLength - expectedMiddle / (1.5 * 500)) < 1e-8);
  const lifting = saveSubfloorJoists(raised, panel.id, { load: { ...uniformFloorLoad, deadPsf: 0 } });
  const liftedReviews = subfloorJoistReviews(lifting);
  assert.ok(liftedReviews[0].rows.every(({ demand }) => demand?.continuous?.uplift));
  assert.ok(floorReceiverLoadReviews(lifting, liftedReviews).every(({ heldJoistIds, solution }) => heldJoistIds?.length === 4 && !solution));
  assert.ok(reviewFloorJoistSeats(lifting, liftedReviews[0]).every(({ state }) => state === "unavailable"));
  assert.match(answerBuildQuestion(lifting, question, []).rows![0].detail, /needs up to .* lbf of uplift restraint/);
});

test("joist member design checks govern independently and retain their geometry and load evidence", () => {
  const { project, panel, center } = supportedFloor(120);
  const modeled = { ...project, pieces: [...project.pieces, center] };
  const saved = saveSubfloorJoists(modeled, panel.id, { load: uniformFloorLoad });
  const [review] = subfloorJoistReviews(saved);
  const target = review.rows[0].id;
  const read = (draft: Project) => reviewFloorJoistDesigns(draft, subfloorJoistReviews(draft)[0]).find(({ joistId }) => joistId === target)!;
  assert.equal(read(saved).status, "missing");
  const record = { stock: "Test sawn stock", source: "Synthetic joist grades and lateral restraint S-3",
    positiveBendingPsi: 1200, negativeBendingPsi: 100, shearPsi: 150, modulusPsi: 1_500_000 };
  const designed = saveFloorJoistDesign(saved, review, target, record);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(designed)));
  const result = read(reopened);
  assert.equal(result.status, "exceeded");
  assert.deepEqual(result.checks!.filter(({ exceeded }) => exceeded).map(({ label }) => label), ["Hogging bending stress"]);
  assert.equal(result.checks!.filter(({ unit }) => unit === "in").length, 2);
  assert.ok(validate(reopened).some(({ id, pieceId }) => id.startsWith("floor-joist-design-") && pieceId === target));
  assert.equal(floorLoadPathAnalyses(reopened).paths[0].stages.find(({ id }) => id === "joist-design")?.status, "exceeded");
  const query = buildQuestion(`Check joist deflection for ${partLabel(reopened, target)}`)!;
  assert.equal(query.kind, "floor-joist-design");
  assert.match(answerBuildQuestion(reopened, query, []).rows![0].detail, /Hogging bending stress.*100 psi adjusted allowable.*Exceeds limit/);
  assert.match(guideMarkdown(reopened), /Synthetic joist grades and lateral restraint S-3[\s\S]+L\/360/);

  const soft = saveFloorJoistDesign(reopened, review, target, { ...record, negativeBendingPsi: 1200, modulusPsi: 1000 });
  assert.deepEqual(read(soft).checks!.filter(({ exceeded }) => exceeded).map(({ unit }) => unit), ["in", "in"]);
  const conforming = saveFloorJoistDesign(reopened, review, target, { ...record, negativeBendingPsi: 1200 });
  assert.equal(read(conforming).status, "within");
  const relocated = { ...conforming, pieces: conforming.pieces.map((piece) => piece.id === center.id
    ? { ...piece, position: [piece.position[0] + 2, piece.position[1], piece.position[2]] as V3 } : piece) };
  assert.equal(read(relocated).status, "stale");
  const changedLoads = saveSubfloorJoists(conforming, panel.id, { load: { ...uniformFloorLoad, widthIn: 30 } });
  assert.equal(read(changedLoads).status, "stale");
  const conflicts = floorJoistSeatConflicts([review, { ...review, load: { ...uniformFloorLoad, widthIn: 30 } }]);
  assert.equal(reviewFloorJoistDesigns(conforming, review, conflicts).find(({ joistId }) => joistId === target)?.status, "conflict");
  assert.throws(() => saveFloorJoistDesign(conforming, review, target, record, conflicts), /Resolve the joist/);
  assert.equal(read(saveFloorJoistDesign(conforming, review, target, null)).status, "missing");
});

test("a perpendicular bearing partition measures its offset and routes documented reactions to joists and receiving beams", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const raised = elevateReceivers(project, [first.id, last.id]);
  const sheet = raised.pieces.find(({ id }) => id === panel.id)!;
  const command: SectionCommand = { type: "wall", width: 72, height: 96, depth: 48, spacing: 16, wallStock: "hd-kdht-2x4-8" };
  const origin: V3 = [0, sheet.position[1] + sheet.size[1] / 2, 0];
  const rotation: V3 = [0, Math.PI / 2, 0];
  const members = sectionParts(command, raised.steps[0].id, "Bearing test wall", origin, rotation);
  const wall = { id: uid(), name: "Bearing test wall", pieceIds: members.map(({ id }) => id), origin, rotation, generator: command, recipe: null };
  const framed = saveSubfloorJoists({ ...raised, pieces: [...raised.pieces, ...members], sections: [...raised.sections, wall] }, panel.id,
    { load: uniformFloorLoad });
  const marked = saveFloorBearingPartition(framed, wall.id, "mark");
  const [open] = floorBearingPartitionReviews(marked);
  assert.equal(open.status, "missing", open.detail);
  assert.equal(open.orientation, "perpendicular");
  assert.equal(open.crossings.length, 4);
  assert.ok(open.crossings.every(({ offsetIn, depth }) => offsetIn !== undefined && offsetIn > depth));
  const heldReviews = subfloorJoistReviews(marked);
  assert.ok(heldReviews[0].rows.every(({ reactionHold }) => reactionHold));
  const held = floorReceiverLoadReviews(marked, heldReviews);
  assert.equal(held.length, 2);
  assert.ok(held.every(({ solution, problem }) => !solution && /bearing-wall reactions/.test(problem ?? "")));

  const input = { source: "Synthetic wall distribution and bearing design W-1", reactions: open.crossings.map(({ joistId }) => ({ joistId, deadLbf: 200, liveLbf: 100 })) };
  assert.throws(() => saveFloorBearingPartition(marked, wall.id, { ...input, reactions: input.reactions.slice(1) }), /every current/);
  const saved = saveFloorBearingPartition(marked, wall.id, input);
  const restored = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  assert.equal(floorBearingPartitionReviews(restored)[0].status, "ready");
  const [loaded] = subfloorJoistReviews(restored);
  const max = loaded.rows[0].demand!;
  assert.equal(max.total, 1500);
  assert.ok(max.ends.every(({ force, deadForce }) => Math.abs(force - 750) < 1e-8 && Math.abs(deadForce! - 300) < 1e-8));
  assert.ok(floorReceiverLoadReviews(restored, [loaded]).every(({ solution }) => Math.abs(solution!.effects.total - 3000) < 1e-8));
  const path = floorLoadPathAnalyses(restored).paths.find(({ panelId }) => panel.id === panelId)!;
  assert.equal(path.stages.find(({ id }) => id === `bearing-wall/${wall.id}`)?.status, "exceeded");
  assert.equal(path.stages.find(({ id }) => id === "joist-design")?.status, "inputs");
  assert.match(guideMarkdown(restored), /## Bearing wall floor support[\s\S]+Synthetic wall distribution and bearing design W-1/);
  const moved = { ...restored, pieces: restored.pieces.map((piece) => wall.pieceIds.includes(piece.id)
    ? { ...piece, position: [piece.position[0] + 2, piece.position[1], piece.position[2]] as V3 } : piece) };
  assert.equal(floorBearingPartitionReviews(moved)[0].status, "stale");
  assert.ok(subfloorJoistReviews(moved)[0].rows.every(({ reactionHold }) => reactionHold));
  const turned = { ...marked, pieces: [...raised.pieces, ...sectionParts(command, raised.steps[0].id, wall.name, origin, [0, 0, 0])],
    sections: [{ ...wall, rotation: [0, 0, 0] as V3 }] };
  // Keep the regenerated members attached to their wall for the parallel geometry review.
  turned.sections[0].pieceIds = turned.pieces.slice(raised.pieces.length).map(({ id }) => id);
  const parallel = floorBearingPartitionReviews(turned)[0];
  assert.equal(parallel.orientation, "parallel");
  assert.match(parallel.detail, /no overlapping joist line/);
  assert.equal(parallel.signature, undefined);
});

test("parallel bearing wall shares transfer over the loaded run and flag missing service-gap blocking", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const raised = elevateReceivers(project, [first.id, last.id]);
  const sheet = raised.pieces.find(({ id }) => id === panel.id)!;
  const joist = raised.pieces.find(({ name }) => name === "Joist 2")!;
  const partner = { ...joist, id: uid(), name: "Parallel wall partner", position: [joist.position[0], joist.position[1], joist.position[2] + 3] as V3 };
  const command: SectionCommand = { type: "wall", width: 24, height: 96, depth: 48, spacing: 16, wallStock: "hd-kdht-2x4-8" };
  const origin: V3 = [0, sheet.position[1] + sheet.size[1] / 2, joist.position[2] + 1.5];
  const rotation: V3 = [0, 0, 0];
  const members = sectionParts(command, raised.steps[0].id, "Parallel bearing wall", origin, rotation);
  const wall = { id: uid(), name: "Parallel bearing wall", pieceIds: members.map(({ id }) => id), origin, rotation, generator: command, recipe: null };
  const floor = saveSubfloorJoists({ ...raised, pieces: [...raised.pieces, partner, ...members], sections: [...raised.sections, wall] }, panel.id,
    { load: uniformFloorLoad });
  const marked = saveFloorBearingPartition(floor, wall.id, "mark");
  const [open] = floorBearingPartitionReviews(marked);
  assert.equal(open.orientation, "parallel");
  assert.equal(open.status, "missing", open.detail);
  const [run] = open.parallelRuns;
  assert.deepEqual([run.from, run.to], [0, 24]);
  assert.deepEqual(new Set(run.members.map(({ joistId }) => joistId)), new Set([joist.id, partner.id]));
  assert.ok(subfloorJoistReviews(marked)[0].rows.filter(({ id }) => id === joist.id || id === partner.id).every(({ reactionHold }) => reactionHold));
  const input = { source: "Synthetic longitudinal transfer detail", lineLoad: { deadPlf: 80, livePlf: 40,
    runs: [{ key: run.key, separatedForServices: true as const, shares: [{ joistId: joist.id, percent: 70 }, { joistId: partner.id, percent: 30 }] }] } };
  assert.throws(() => saveFloorBearingPartition(marked, wall.id, { ...input, lineLoad: { ...input.lineLoad,
    runs: [{ ...input.lineLoad.runs[0], shares: [{ joistId: joist.id, percent: 60 }, { joistId: partner.id, percent: 30 }] }] } }), /100%/);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorBearingPartition(marked, wall.id, input))));
  const [assigned] = floorBearingPartitionReviews(saved);
  assert.equal(assigned.status, "ready");
  assert.equal(assigned.serviceBlocking?.[0].within, false);
  assert.equal(floorLoadPathAnalyses(saved).paths[0].stages.find(({ id }) => id === `bearing-wall/${wall.id}`)?.status, "exceeded");
  const [review] = subfloorJoistReviews(saved);
  const a = review.rows.find(({ id }) => id === joist.id)!.demand!;
  const b = review.rows.find(({ id }) => id === partner.id)!.demand!;
  assert.deepEqual(a.wallLines?.map(({ start, end, deadPlf, livePlf }) => [start, end, deadPlf, livePlf]), [[48, 72, 56, 28]]);
  assert.ok(a.ends.every(({ force }) => Math.abs(force - 684) < 1e-8));
  assert.ok(b.ends.every(({ force }) => Math.abs(force - 636) < 1e-8));
  const beamReviews = floorReceiverLoadReviews(saved, [review]);
  assert.ok(beamReviews.every(({ solution }) => Math.abs(solution!.effects.total - 3120) < 1e-8));

  const block = { ...part("Full-depth service-gap block", "two-eight", [1.5, 7.25, 1.5], [0, joist.position[1], origin[2]], raised.steps[0].id, "Blocking"),
    stockLengthAxis: 2 as const };
  const blocked = { ...saved, pieces: [...saved.pieces, block] };
  const [checked] = floorBearingPartitionReviews(blocked);
  assert.equal(checked.status, "ready");
  assert.deepEqual(checked.serviceBlocking?.[0].ids, [block.id]);
  assert.equal(checked.serviceBlocking?.[0].within, true);
  assert.match(guideMarkdown(blocked), /70%[\s\S]+1 full-depth nominal 2 in block/);
  const shifted = { ...blocked, pieces: blocked.pieces.map((piece) => wall.pieceIds.includes(piece.id)
    ? { ...piece, position: [piece.position[0] + 1, piece.position[1], piece.position[2]] as V3 } : piece) };
  assert.equal(floorBearingPartitionReviews(shifted)[0].status, "stale");
});

test("longitudinal support runs retain gaps and check the installed blocking intervals on a separated pair", () => {
  const scene = blank();
  const step = scene.steps[0].id;
  const wall = levelFloorMember(part("Wall plate", "stud", [144, 1.5, 3.5], [0, 8, 0], step, "Wall"))!;
  const line = (length: number, x: number, z: number) => part("Joist line", "two-eight", [length, 7.25, 1.5], [x, 3.625, z], step, "Joists");
  const runs = parallelSupportRuns(wall, [line(60, -42, 0), line(60, 42, 0)]);
  assert.deepEqual(runs.map(({ from, to, members }) => [from, to, members.length]), [[0, 60, 1], [60, 84, 0], [84, 144, 1]]);
  const pair = [line(144, 0, -1.5), line(144, 0, 1.5)];
  const [run] = parallelSupportRuns(wall, pair);
  const blocks = [-48, 0, 48].map((x) => ({ ...part("Pair block", "two-eight", [1.5, 7.25, 1.5], [x, 3.625, 0], step, "Blocking"), stockLengthAxis: 2 as const }));
  const active = new Set(pair.map(({ id }) => id));
  assert.deepEqual(separatedPairBlocking({ ...scene, pieces: [...pair, ...blocks] }, wall, run, active, new Set()),
    { ids: blocks.map(({ id }) => id), widest: 48, within: true });
  const interrupted = separatedPairBlocking({ ...scene, pieces: [...pair, blocks[0], blocks[2]] }, wall, run, active, new Set());
  assert.equal(interrupted?.widest, 96);
  assert.equal(interrupted?.within, false);
});

test("withhold span-table comparisons at higher loads and keep partial or continuous supports visible", () => {
  const { project, panel, first, last, center } = supportedFloor(120, 0.75);
  assert.throws(() => saveSubfloorJoists(project, panel.id, { load: { ...uniformFloorLoad, widthIn: 16 } }), /less than the modeled/);
  assert.throws(() => saveSubfloorJoists(project, panel.id, { load: { ...uniformFloorLoad, livePsf: 0, deadPsf: 0 } }), /at least 0.01 psf/);
  const saved = saveSubfloorJoists(project, panel.id, { load: { ...uniformFloorLoad, livePsf: 50 }, reference: { species: "syp", spacing: 24 } });
  const [review] = subfloorJoistReviews(saved);
  assert.match(review.referenceLoadIssue!, /exceed the 40 psf/);
  const [row] = review.rows;
  assert.match(row.ends[0].issue!, /0.75 in more/);
  assert.ok(row.demand);
  assert.equal(row.demand.total, 1400);
  assert.ok(Math.abs(row.demand.ends.reduce((sum, { force }) => sum + force, 0) - 1400) < 1e-8);
  assert.ok(row.demand.ends[1].force > row.demand.ends[0].force);
  const continuous = { ...saved, pieces: [...saved.pieces, center] };
  const [threeSupports] = subfloorJoistReviews(continuous);
  assert.ok(threeSupports.rows.every(({ demand, loadIssue }) => !demand && loadIssue?.includes("single span")));
  const missingEnd = { ...saved, pieces: saved.pieces.filter(({ id }) => id !== last.id) };
  assert.ok(subfloorJoistReviews(missingEnd)[0].rows.every(({ demand }) => !demand));

  const shifted = { ...saved, pieces: saved.pieces.map((piece) => ({
    ...piece, position: [piece.position[0], piece.position[1] + 1, piece.position[2]] as V3,
  })) };
  const [floating] = subfloorJoistReviews(shifted);
  assert.equal(floating.receivingPaths.get(first.id), null);
  assert.ok(validate(shifted).some(({ id, pieceId }) => id.startsWith("subfloor-load-support-") && pieceId === first.id));
});

function supportedHangerFloor(depth: 5.5 | 7.5 = 5.5, solidHeader = false) {
  const { panel } = fixture();
  const layout = { type: "foundation", width: 108, depth: 48, height: 48, spacing: 16 } as const;
  const initialBase = applyCommand(blank(), { ...layout, baseStock: fittingBaseBoards(layout, depth) });
  const rimIds = new Map(floorBaseConnections(initialBase, [])[0].rows.map(({ rim, side }) => [rim!.id, side]));
  const base = solidHeader ? { ...initialBase, pieces: initialBase.pieces.map((piece) => {
    const side = rimIds.get(piece.id);
    return { ...piece, material: depth === 5.5 ? "two-six" as const : "two-eight" as const, cutStock: null,
      ...(side && { size: [piece.size[0], piece.size[1], 2.5] as V3,
        position: [piece.position[0], piece.position[1], piece.position[2] + (side === "back" ? -0.5 : 0.5)] as V3 }) };
  }) } : initialBase;
  const section = base.sections[0];
  const initial = floorBaseConnections(base, [])[0];
  const productId = depth === 5.5 ? "simpson-lus26z" : "simpson-lus28z";
  const flangeReach = 1.25;
  const matching = initial.rows.filter((row) => !floorHangerFit(initial, row, productId, flangeReach));
  const attached = saveFloorHangerPlan(base, section.id, {
    productId, flangeReach, checkedAt: "2026-11-20T19:00:00.000Z",
    ends: matching.map(({ rim, joist }) => ({ joistId: joist.id, rimId: rim!.id })),
  });
  const sheet = { ...panel, size: [95.875, panel.size[1], 32] as V3, position: [0, depth + panel.size[1] / 2, 0] as V3,
    stockLengthAxis: 0 as const, rotation: [0, 0, 0] as V3, stepId: base.steps[0].id, cutStock: null };
  const project = { ...attached, pieces: [...attached.pieces, sheet] };
  return { saved: saveSubfloorJoists(project, sheet.id, { load: uniformFloorLoad }), sheet, matching, section };
}

test("a joist load follows only the matching hanger on each rim and stops when a saved end moves", () => {
  const { saved, matching } = supportedHangerFloor();
  const [review] = subfloorJoistReviews(saved);
  const row = review.rows.find(({ demand }) => demand)!;
  assert.ok(row);
  assert.deepEqual(row.clear, [45]);
  assert.ok(row.ends.every(({ hangerModel, issue }) => hangerModel === "LUS26Z" && !issue));
  for (const end of row.demand!.ends) {
    assert.equal(end.kind, "hanger");
    assert.equal(end.pressure, null);
    assert.equal(end.force, 225);
    assert.ok(matching.some(({ rim, joist }) => rim?.id === end.supportId && joist.id === row.id));
  }
  const receiver = row.demand!.ends[0].supportId;
  const changed = { ...saved, pieces: saved.pieces.map((piece) => piece.id === receiver
    ? { ...piece, position: [piece.position[0], piece.position[1], piece.position[2] - 0.25] as V3 } : piece) };
  const changedRow = subfloorJoistReviews(changed)[0].rows.find(({ id }) => id === row.id)!;
  assert.equal(changedRow.demand, undefined);
  assert.equal(changedRow.ends.filter(({ hangerModel }) => hangerModel).length, 1);
  assert.equal(changedRow.ends.filter(({ issue }) => issue).length, 1);
  assert.deepEqual(changedRow.clear, []);
});

test("compare the recorded allowance only for the exact end and an applicable load case", () => {
  const { saved, sheet, section } = supportedHangerFloor();
  const [first] = subfloorHangerLoadChecks(subfloorJoistReviews(saved)[0]);
  const pair = floorHangerEndKey(first);
  const table = { source: "esr-3096-table-20", basis: "Synthetic report basis", confirmed: true } as const;
  assert.throws(() => saveFloorHangerCapacity(saved, section.id, pair, table), /2½ in of modeled solid header/);
  const detail = { source: "project-detail", basis: "Synthetic drawing S3, detail 4", confirmed: true, allowableLbf: 225 } as const;
  const evidence = saveFloorHangerCapacity(saved, section.id, pair, detail);
  assert.match(subfloorHangerLoadChecks(subfloorJoistReviews(evidence)[0])[0].detail, /Confirm a normal-duration/);
  const normalLoad = { ...uniformFloorLoad, normalDuration: true } as const;
  const applicable = saveSubfloorJoists(evidence, sheet.id, { load: normalLoad });
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(applicable)));
  const checks = subfloorHangerLoadChecks(subfloorJoistReviews(reopened)[0]);
  assert.deepEqual(checks.filter(({ state }) => state === "within").map(floorHangerEndKey), [pair]);
  assert.ok(checks.filter((check) => floorHangerEndKey(check) !== pair).every(({ state }) => state === "pending"));
  assert.match(checks[0].detail, /Within 225 lbf allowance \(100% used\)/);

  const load = { ...normalLoad, livePsf: 45 };
  const increased = saveSubfloorJoists(reopened, sheet.id, { load });
  const finding = validate(increased).find(({ id }) => id.startsWith("subfloor-hanger-capacity-"))!;
  assert.deepEqual(finding.connectionScope?.focusPair, [first.joistId, first.rimId]);
  assert.match(finding.detail, /243\.75 lbf\. Exceeds 225 lbf/);
  assert.match(guideMarkdown(increased), /Exceeds 225 lbf allowance[\s\S]*Synthetic drawing S3/);
  const question = buildQuestion("Check hanger capacity")!;
  assert.match(answerBuildQuestion(increased, question, []).rows![0].detail, /0 within, 1 exceeded/);

  const moved: Project = { ...reopened, pieces: reopened.pieces.map((piece) => ({
    ...piece, position: [piece.position[0] + 12, piece.position[1], piece.position[2]] as V3,
  })) };
  assert.equal(subfloorHangerLoadChecks(subfloorJoistReviews(moved)[0])[0].state, "within");
  const changed: Project = { ...moved, pieces: moved.pieces.map((piece) => piece.id === first.rimId
    ? { ...piece, size: [piece.size[0] + 1, piece.size[1], piece.size[2]] } : piece) };
  const [stale] = subfloorHangerLoadChecks(subfloorJoistReviews(changed)[0]);
  assert.equal(stale.state, "pending");
  assert.match(stale.detail, /backing or member geometry changed/);
  const cleared = saveFloorHangerCapacity(reopened, section.id, pair, null);
  assert.ok(subfloorHangerLoadChecks(subfloorJoistReviews(cleared)[0]).every(({ state }) => state === "pending"));
});

test("use the 2026 Table 20 normal-duration values only with matching solid dry-stock evidence", () => {
  for (const [depth, expected] of [[5.5, 990], [7.5, 1335]] as const) {
    const { saved, sheet, section } = supportedHangerFloor(depth, true);
    const [first] = subfloorHangerLoadChecks(subfloorJoistReviews(saved)[0]);
    const pair = floorHangerEndKey(first);
    const basis = { source: "esr-3096-table-20", basis: "Synthetic confirmed dry sawn timber and solid backing", confirmed: true } as const;
    const capacity = saveFloorHangerCapacity(saved, section.id, pair, basis);
    const selectedPlan = capacity.sections[0].floorHangerPlan!;
    const unchanged = projectSchema.parse(saveFloorHangerPlan(capacity, section.id, { ...selectedPlan,
      ends: selectedPlan.ends.map(({ joistId, rimId }) => ({ joistId, rimId })) }));
    assert.deepEqual(unchanged.sections[0].floorHangerPlan, selectedPlan);
    const normal = saveSubfloorJoists(unchanged, sheet.id, { load: { ...uniformFloorLoad, normalDuration: true } });
    const [check] = subfloorHangerLoadChecks(subfloorJoistReviews(normal)[0]);
    assert.equal(check.state, "within");
    assert.match(check.detail, new RegExp(`Within ${expected} lbf allowance.*ESR-3096`));
    const treated: Project = { ...normal, pieces: normal.pieces.map((piece) => piece.id === first.rimId
      ? { ...piece, material: "treated" } : piece) };
    const row = floorHangerPlanReviews(treated)[0].rows.find(({ end }) => floorHangerEndKey(end) === pair)!;
    assert.match("issue" in row.capacity ? row.capacity.issue : "", /geometry changed/);
    assert.throws(() => saveFloorHangerCapacity(treated, section.id, pair, basis), /dry, untreated/);
  }
});

test("Table 20 long-header screw schedules change the eligible rating and combine identical screw packs", () => {
  for (const [depth, livePsf, demand, shortRating, longRating] of [[5.5, 250, 1050, 990, 1110], [7.5, 350, 1425, 1335, 1510]] as const) {
    const { saved, sheet, section } = supportedHangerFloor(depth, true);
    const loaded = saveSubfloorJoists(saved, sheet.id, { load: { ...uniformFloorLoad, deadPsf: 30, livePsf, normalDuration: true } });
    const loads = (model: Project) => subfloorHangerLoadChecks(subfloorJoistReviews(model)[0]);
    const first = loads(loaded)[0];
    const pair = floorHangerEndKey(first);
    assert.equal(first.force, demand);
    const detail = { source: "esr-3096-table-20", basis: "Synthetic field confirmation S-12", confirmed: true } as const;
    const short = saveFloorHangerCapacity(loaded, section.id, pair, detail);
    assert.equal(loads(short)[0].state, "exceeded");
    const question = buildQuestion(`Compare hanger fasteners for ${partLabel(short, first.joistId)} and ${partLabel(short, first.rimId)}`)!;
    const rows = answerBuildQuestion(short, question, []).rows!;
    assert.equal(rows.length, 1);
    assert.match(rows[0].detail, new RegExp(`${shortRating} lbf downward.*reaction exceeds.*${longRating} lbf downward.*reaction is within`));
    assert.equal(rows[0].link?.action.kind, "floor-hanger-review");

    const plan = short.sections[0].floorHangerPlan!;
    const longer = saveFloorHangerPlan(short, section.id, { ...plan, headerFastener: "SD9212" });
    assert.match(loads(longer)[0].detail, /geometry changed|fasteners changed/);
    const verified = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorHangerCapacity(longer, section.id, pair, detail))));
    assert.equal(loads(verified)[0].state, "within");
    assert.match(loads(verified)[0].detail, new RegExp(`Within ${longRating} lbf allowance`));
    const units = (depth === 5.5 ? 8 : 10) * plan.ends.length;
    assert.deepEqual(floorHangerPurchases(verified), [
      { productId: plan.productId, units: plan.ends.length, required: plan.ends.length },
      { productId: "simpson-sd9212r100-r", units, required: Math.ceil(units / 100) },
    ]);
    assert.match(guideMarkdown(verified), /SD9212 rim screws and \d+ SD9212 joist screws/);
  }

  const { saved, section } = supportedHangerFloor();
  const plan = saved.sections[0].floorHangerPlan!;
  assert.throws(() => saveFloorHangerPlan(saved, section.id, { ...plan, headerFastener: "SD9212" }), /2½ in of modeled solid header backing/);
  const [first] = plan.ends;
  const q = buildQuestion(`Compare hanger fasteners between ${partLabel(saved, first.joistId)} and ${partLabel(saved, first.rimId)}`)!;
  const [thin] = answerBuildQuestion(saved, q, []).rows!;
  assert.match(thin.detail, /Straight SD9212 header screws need at least 2½ in/);
  assert.doesNotMatch(thin.detail, /reaction is within/);
});

test("point load statics handle unequal loading, edge loads and coincident stations", () => {
  const loads = [{ station: 0, force: 10 }, { station: 4, force: 40 }, { station: 4, force: 60 },
    { station: 7, force: 50 }, { station: 11, force: 20 }];
  const result = receiverPointLoadEffects(1, 11, loads);
  assert.deepEqual(result, { total: 180, nearForce: 101, farForce: 79, peakShear: 91, peakMoment: 263 / 12 });
  const uplift = receiverPointLoadEffects(1, 11, [{ station: 0, force: 10 }]);
  assert.deepEqual(uplift, { total: 10, nearForce: 11, farForce: -1, peakShear: 10, peakMoment: 10 / 12 });
  const onSeat = receiverPointLoadEffects(1, 11, [{ station: 1 + 1e-10, force: 10 }]);
  assert.deepEqual(onSeat, { total: 10, nearForce: 10, farForce: 0, peakShear: 0, peakMoment: 0 });
});

function elevateReceivers(project: Project, receiverIds: string[]) {
  const lifted = project.pieces.map((piece) => ({
    ...piece, position: [piece.position[0], piece.position[1] + 8, piece.position[2]] as V3,
  }));
  const seats = lifted.filter(({ id }) => receiverIds.includes(id)).flatMap((receiver) => {
    const axis = receiver.stockLengthAxis ?? receiver.size.indexOf(Math.max(...receiver.size));
    return [-1, 1].map((sign) => {
      const size: V3 = [receiver.size[0], 8, receiver.size[2]];
      size[axis] = 3;
      const position: V3 = [receiver.position[0], 4, receiver.position[2]];
      position[axis] += sign * (receiver.size[axis] - size[axis]) / 2;
      return part("End bearing block", "two-six", size, position, receiver.stepId, "Bearing");
    });
  });
  return { ...project, pieces: [...lifted, ...seats] };
}

test("receiving members transfer modeled joist gravity to both seats with measured shear and moment", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const saved = saveSubfloorJoists(elevateReceivers(project, [first.id, last.id]), panel.id, { load: uniformFloorLoad });
  const [review] = subfloorJoistReviews(saved);
  const rows = floorReceiverLoadReviews(saved, [review]);
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.ok(row.solution);
    const { span, points, effects, supports } = row.solution;
    assert.equal(span, 71);
    assert.equal(points.length, 4);
    assert.ok(points.every(({ kind }) => kind === "wood-seat"));
    assert.ok(Math.abs(effects.total - 2400) < 1e-9);
    assert.ok(Math.abs(effects.peakShear - 1200) < 1e-9);
    assert.ok(Math.abs(effects.peakMoment - 1187.5) < 1e-9);
    assert.ok(supports.every(({ force, inches, pressure, grounded }) =>
      Math.abs(force - 1200) < 1e-9 && inches === 3 && Math.abs(pressure! - 1200 / 4.5) < 1e-9 && grounded));
  }

  const label = partLabel(saved, first.id);
  const question = buildQuestion(`Check header loads for ${label}`)!;
  assert.deepEqual(question, { kind: "floor-receiver-loads", partLabel: label });
  const answer = answerBuildQuestion(saved, question, []);
  assert.equal(answer.rows?.length, 1);
  assert.match(answer.rows![0].detail, /Peak bending moment 1187\.5 lbf·ft/);
  assert.equal(answer.rows![0].link?.action.kind, "floor-receiver-loads");
  assert.match(guideMarkdown(saved), /Loads on receiving members[\s\S]+Peak bending moment 1187\.5 lbf·ft/);

  const row = rows.find(({ pieceId }) => pieceId === first.id)!;
  const startSeat = row.solution!.supports[0].supportId;
  const short = { ...saved, pieces: saved.pieces.map((piece) => piece.id !== startSeat ? piece : {
    ...piece, size: [piece.size[0], piece.size[1], 1] as V3,
    position: [piece.position[0], piece.position[1], piece.position[2] - 1] as V3,
  }) };
  assert.ok(validate(short).some(({ pieceId, detail }) => pieceId === first.id && /Below the 1½ in wood bearing reference/.test(detail)));

  const step = saved.steps[0].id;
  const center = part("Intermediate support", "two-six", [1.5, 8, 3], [first.position[0], 4, 0], step, "Bearing");
  const fourth = { ...center, id: uid(), position: [first.position[0], 4, 12] as V3 };
  const unsupported = { ...saved, pieces: [...saved.pieces, center, fourth] };
  const blocked = floorReceiverLoadReviews(unsupported, subfloorJoistReviews(unsupported)).find(({ pieceId }) => pieceId === first.id)!;
  assert.match(blocked.problem!, /two separate/);
  assert.equal(blocked.solution, undefined);
});

test("adjacent sheets count a shared joist once and conflicts withhold combined statics", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const elevated = elevateReceivers(project, [first.id, last.id]);
  const original = elevated.pieces.find(({ id }) => id === panel.id)!;
  const adjacent = { ...original,
    id: part("Adjacent sheet", original.material, original.size, original.position, original.stepId, original.assembly).id,
    position: [original.position[0] + original.size[0],
    original.position[1], original.position[2]] as V3 };
  const one = saveSubfloorJoists({ ...elevated, pieces: [...elevated.pieces, adjacent] }, panel.id, { load: uniformFloorLoad });
  const both = saveSubfloorJoists(one, adjacent.id, { load: uniformFloorLoad });
  const [initial, neighbor] = subfloorJoistReviews(both);
  assert.equal(neighbor.rows.filter(({ demand }) => demand).length, 4);
  assert.deepEqual(initial.rows.map(({ id }) => id), neighbor.rows.map(({ id }) => id));
  assert.ok(floorReceiverLoadReviews(both, [initial, neighbor]).every(({ count, solution }) =>
    count === 4 && !!solution && Math.abs(solution.effects.total - 2400) < 1e-9));

  const paths = floorLoadPathAnalyses(both).paths;
  const sharedTransfers = paths[0].stages.filter(({ comparisonKey, transfersLoad }) => comparisonKey && transfersLoad &&
    paths[1].stages.some((stage) => stage.comparisonKey === comparisonKey && stage.transfersLoad));
  assert.ok(sharedTransfers.length > 0);
  const omitSheets = (ids: string[]) => ({ ...both,
    pieces: both.pieces.filter(({ id }) => !ids.includes(id)),
    subfloorJoistPlans: both.subfloorJoistPlans?.filter(({ panelId }) => !ids.includes(panelId)),
    subfloorChecks: both.subfloorChecks?.filter((id) => !ids.includes(id)),
  });
  const withoutOne = floorRevisionChanges(both, omitSheets([panel.id]));
  assert.ok(!withoutOne.some(({ priority, title }) => priority === "lost" && sharedTransfers.some((stage) => stage.title === title)));
  const withoutSheets = floorRevisionChanges(both, omitSheets([panel.id, adjacent.id]));
  for (const stage of sharedTransfers) {
    const lost = withoutSheets.filter(({ title, priority }) => title === stage.title && priority === "lost");
    assert.equal(lost.length, 1);
    assert.equal(lost[0].link?.action.kind, "proposal-members");
  }

  const conflict = saveSubfloorJoists(both, adjacent.id, { load: { ...uniformFloorLoad, widthIn: 25 } });
  const conflicts = floorReceiverLoadReviews(conflict, subfloorJoistReviews(conflict));
  assert.equal(conflicts.length, 2);
  assert.ok(conflicts.every(({ solution, conflicts }) => !solution && conflicts.length === 4));
  assert.ok(validate(conflict).some(({ detail }) => /Saved sheets disagree/.test(detail)));

  const otherCase = saveSubfloorJoists(both, adjacent.id, { load: { ...uniformFloorLoad, livePsf: 45 } });
  assert.equal(floorReceiverLoadReviews(otherCase, subfloorJoistReviews(otherCase)).length, 4);
});

test("face-mount hanger reactions enter the receiving beam at their joist stations", () => {
  const { saved } = supportedHangerFloor();
  const receivers = [...subfloorJoistReviews(saved)[0].receiverLoads.keys()];
  const elevated = elevateReceivers(saved, receivers);
  const reviews = floorReceiverLoadReviews(elevated, subfloorJoistReviews(elevated));
  assert.equal(reviews.length, 2);
  for (const { solution } of reviews) {
    assert.ok(solution);
    const { effects, points, supports } = solution;
    assert.ok(points?.every(({ force, kind }) => force === 225 && kind === "hanger"));
    assert.ok(supports?.every(({ grounded }) => grounded));
    assert.equal(effects.total, 225 * points!.length);
  }
});

test("beam self-weight and live-load deflection agree with closed-form simple-beam cases", () => {
  const uniform = receiverPointLoadEffects(0, 120, [], 120, 12);
  assert.deepEqual(uniform, { total: 120, nearForce: 60, farForce: 60, peakShear: 60, peakMoment: 150 });
  const combined = receiverPointLoadEffects(0, 120, [{ station: 60, force: 100 }], 120, 12);
  assert.deepEqual(combined, { total: 220, nearForce: 110, farForce: 110, peakShear: 110, peakMoment: 400 });

  const rigidity = 1e8;
  const midspan = floorBeamLiveDeflection(0, 120, [{ station: 60, force: 100 }], rigidity);
  assert.ok(Math.abs(midspan - 100 * 120 ** 3 / (48 * rigidity)) < 1e-12);

  const tail = Math.sqrt((120 ** 2 - 30 ** 2) / 3);
  const offCenter = 100 * 30 * tail * (120 ** 2 - 30 ** 2 - tail ** 2) / (6 * 120 * rigidity);
  assert.ok(Math.abs(floorBeamLiveDeflection(0, 120, [{ station: 30, force: 100 }], rigidity) - offCenter) < 1e-12);

  const overhang = 100 * 10 * 100 ** 2 / (9 * Math.sqrt(3) * rigidity);
  assert.ok(Math.abs(floorBeamLiveDeflection(10, 110, [{ station: 0, force: 100 }], rigidity) - overhang) < 1e-12);
  assert.equal(floorBeamLiveDeflection(0, 120, [], rigidity), 0);
});

test("beam design evidence includes self-weight, survives reopen and requires reconfirmation after edits", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const loaded = saveSubfloorJoists(elevateReceivers(project, [first.id, last.id]), panel.id, { load: uniformFloorLoad });
  const firstReview = (p: Project) => floorReceiverLoadReviews(p, subfloorJoistReviews(p))
    .find(({ pieceId }) => pieceId === first.id)!;
  const original = firstReview(loaded);
  assert.equal(reviewFloorBeam(loaded, original).state, "missing");
  const inputs = { stock: "Synthetic grade stamp", source: "Synthetic adjusted design  S-2",
    bendingPsi: 900, shearPsi: 200, modulusPsi: 1_600_000, weightPlf: 3 };
  const saved = saveFloorBeamEvidence(loaded, original, inputs);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  const result = reviewFloorBeam(reopened, firstReview(reopened));
  assert.equal(result.state, "exceeded");
  assert.ok(Math.abs(result.effects!.total - 2418.5) < 1e-9);
  assert.ok(result.checks?.[0].exceeded);
  assert.ok(!result.checks?.[1].exceeded);
  assert.equal(result.checks?.[2].limit, 71 / 360);
  assert.ok(result.checks![2].demand > 0);
  assert.ok(validate(reopened).some(({ id, title }) => id.startsWith("floor-receiver-beam-") && /Beam limit exceeded/.test(title)));
  assert.match(guideMarkdown(reopened), /Beam design basis.+Synthetic adjusted design.+3 lbf\/ft self-weight/);
  const question = buildQuestion(`Check beam capacity for ${partLabel(reopened, first.id)}`)!;
  assert.match(answerBuildQuestion(reopened, question, []).rows![0].detail, /Bending stress.+Exceeds limit/);

  const repositioned = { ...reopened, pieces: reopened.pieces.map((piece) => ({
    ...piece, position: [piece.position[0] + 20, piece.position[1], piece.position[2] - 30] as V3,
  })) };
  assert.equal(reviewFloorBeam(repositioned, firstReview(repositioned)).state, "exceeded");
  const changed = { ...reopened, pieces: reopened.pieces.map((piece) => piece.id === first.id
    ? { ...piece, material: "treated" as const } : piece) };
  assert.equal(reviewFloorBeam(changed, firstReview(changed)).state, "stale");
  assert.equal(reviewFloorBeam(changed, firstReview(changed)).checks, undefined);
  assert.ok(validate(changed).some(({ title }) => /Review saved beam design values/.test(title)));
  const reconfirmed = saveFloorBeamEvidence(changed, firstReview(changed), { ...inputs, bendingPsi: 1600 });
  assert.equal(reconfirmed.floorBeamEvidence?.length, 1);
  assert.equal(reviewFloorBeam(reconfirmed, firstReview(reconfirmed)).state, "within");
  const cleared = saveFloorBeamEvidence(reconfirmed, firstReview(reconfirmed), null);
  assert.equal(reviewFloorBeam(cleared, firstReview(cleared)).state, "missing");
});

test("a middle receiving-beam post gets its own bearing, post, connection and footing load path", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const frame = elevateReceivers(project, [first.id, last.id]);
  const middle = part("Interior beam post", "two-six", [1.5, 8, 3], [first.position[0], 4, -6], first.stepId, "Bearing");
  const loaded = saveSubfloorJoists({ ...frame, pieces: [...frame.pieces, middle] }, panel.id, { load: uniformFloorLoad });
  const receivers = (model: Project) => floorReceiverLoadReviews(model, subfloorJoistReviews(model));
  const beam = (model: Project) => receivers(model).find(({ pieceId }) => pieceId === first.id)!;
  const inputs = { stock: "Synthetic timber", source: "Synthetic continuous beam B-4",
    bendingPsi: 5_000, shearPsi: 1_000, modulusPsi: 1_600_000, weightPlf: 6 };
  const row = beam(loaded);
  assert.ok(row.solution, row.problem);
  assert.equal(row.solution.section.middle, 31);
  assert.equal(row.solution.supports[1].supportId, middle.id);
  const saved = saveFloorBeamEvidence(loaded, row, inputs);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  const currentBeam = beam(reopened);
  const result = reviewFloorBeam(reopened, currentBeam);
  assert.equal(result.state, "within", result.detail);
  assert.deepEqual(result.checks?.slice(-2).map(({ limit }) => limit), [29.5 / 360, 41.5 / 360]);
  const middleForce = result.effects!.continuous!.reactions[1].force;
  assert.ok(middleForce > currentBeam.solution!.supports[1].force);
  const middleSeat = reviewFloorSeats(reopened, currentBeam, result)[1];
  assert.match(middleSeat.name, /Middle wood seat/);
  assert.equal(middleSeat.demand?.force, middleForce);
  const post = floorPostReviews(reopened, receivers(reopened)).find(({ postId }) => postId === middle.id)!;
  assert.equal(post.totals.force, middleForce);
  assert.equal(post.baseLoad?.force, middleForce);
  const path = floorLoadPathAnalyses(reopened).paths[0];
  assert.ok(path.stages.some(({ id }) => id === `${currentBeam.id}/${middle.id}`));
  assert.ok(path.stages.some(({ id }) => id === `post-connections/${post.id}`));
  assert.ok(path.stages.some(({ id }) => id === `footing/${post.id}`));
  const question = buildQuestion(`Check beam capacity for ${partLabel(reopened, first.id)}`)!;
  assert.match(answerBuildQuestion(reopened, question, []).rows![0].detail, /Hogging bending stress/);

  const moved = { ...reopened, pieces: reopened.pieces.map((piece) => piece.id === middle.id
    ? { ...piece, position: [middle.position[0], 4, -8] as V3 } : piece) };
  assert.equal(reviewFloorBeam(moved, beam(moved)).state, "stale");

  const liveOnly = saveSubfloorJoists(loaded, panel.id, { load: { ...uniformFloorLoad, deadPsf: 0 } });
  const conditional = saveFloorBeamEvidence(liveOnly, beam(liveOnly), inputs);
  const conditionalBeam = beam(conditional);
  const end = conditionalBeam.solution!.supports[0];
  assert.ok(end.minimumForce! < 0 && end.force > 0);
  const held = reviewFloorBeam(conditional, conditionalBeam);
  assert.equal(held.state, "unavailable");
  assert.equal(held.checks?.length, 5);
  const posts = floorPostReviews(conditional, receivers(conditional));
  assert.equal(posts.find(({ postId }) => postId === middle.id)?.baseLoad, undefined);
  const connection = floorPostConnectionReviews(conditional, posts).get(end.supportId)?.find(({ otherId }) => otherId === first.id);
  assert.ok(connection?.signature);
  assert.equal(connection.uplift, -held.effects!.continuous!.reactions[0].minimumForce);
  assert.ok(floorLoadPathAnalyses(conditional).paths[0].stages.some(({ id, status, transfersLoad }) =>
    id === conditionalBeam.id && status === "review" && !transfersLoad));
});

test("modeled beam uplift reaches the anchor and a separate foundation resistance check", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const frame = elevateReceivers(project, [first.id, last.id]);
  const middle = part("Interior beam post", "two-six", [1.5, 8, 3], [first.position[0], 4, -6], first.stepId, "Bearing");
  const loaded = saveSubfloorJoists({ ...frame, pieces: [...frame.pieces, middle] }, panel.id,
    { load: { ...uniformFloorLoad, deadPsf: 0 } });
  const { receivers, posts } = floorLoadPathAnalyses(loaded);
  const end = receivers.find(({ pieceId }) => pieceId === first.id)!.solution!.supports[0];
  const post = posts.find(({ postId }) => postId === end.supportId)!;
  const joints = (model: Project) => {
    const p = floorLoadPathAnalyses(model).posts;
    return floorPostConnectionReviews(model, p).get(end.supportId)!;
  };
  const base = (model: Project) => joints(model).find(({ jointKey }) => jointKey === "base")!;
  assert.ok(base(loaded).uplift > 11.25);
  assert.equal(base(loaded).uplift, -end.minimumForce!);
  const anchor = {
    detail: "Synthetic post base and anchor", source: "Synthetic anchor review U-1",
    cases: [{ name: "Modeled uplift", demand: { uplift: 1, width: 0, depth: 0 },
      allowable: { uplift: 500, width: null, depth: null }, interaction: "unverified" as const }],
  };
  const short = saveFloorPostConnection(loaded, base(loaded), anchor);
  assert.equal(base(short).status, "pending");
  const anchored = saveFloorPostConnection(short, base(short), { ...anchor, cases: [{
    ...anchor.cases[0], demand: { uplift: 200, width: 0, depth: 0 },
  }] });
  assert.equal(base(anchored).status, "within");
  const weight = {
    source: "Synthetic centered uplift U-2", designDemandLbf: 0,
    resistance: { method: "footing-weight" as const, widthIn: 6, lengthIn: 6, thicknessIn: 6, effectivePcf: 150, weightFactor: 0.6 },
  };
  const light = saveFloorFoundationUplift(anchored, base(anchored), weight);
  const insufficient = reviewFloorFoundationUplift(light, base(light));
  assert.equal(insufficient.status, "exceeded");
  assert.equal(insufficient.demand, 200);
  assert.equal(insufficient.allowance, 11.25);
  assert.ok(validate(light).some(({ id, title }) => id.endsWith("/foundation") && /resistance exceeded/.test(title)));
  const larger = saveFloorFoundationUplift(light, base(light),
    { ...weight, resistance: { ...weight.resistance, widthIn: 24, lengthIn: 24, thicknessIn: 12 } });
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(larger)));
  const resistance = reviewFloorFoundationUplift(reopened, base(reopened));
  assert.equal(resistance.allowance, 360);
  assert.equal(resistance.status, "within");
  assert.ok(floorLoadPathAnalyses(reopened).paths[0].stages.some(({ id, status }) => id === `foundation-uplift/${post.id}` && status === "matched"));
  assert.match(guideMarkdown(reopened), /Foundation uplift.+[\s\S]*360 lbf effective footing weight/);
  const chat = answerBuildQuestion(reopened, buildQuestion(`Check foundation uplift for ${partLabel(reopened, post.postId)}`)!, []);
  assert.equal(chat.rows?.length, 1);
  assert.match(chat.rows![0].detail, /200 lbf governing upward force.+360 lbf effective footing weight/);
  assert.equal(chat.rows![0].link?.action.kind, "floor-post-loads");
  const shiftedSite = { ...reopened, projectCode: { ...blankProjectCode(), siteReference: "Different site" } };
  assert.equal(reviewFloorFoundationUplift(shiftedSite, base(shiftedSite)).status, "stale");
  const designed = saveFloorFoundationUplift(reopened, base(reopened), {
    designDemandLbf: 450, source: "Synthetic ground anchorage design U-3",
    resistance: { method: "documented-resistance", allowableLbf: 600 },
  });
  assert.equal(reviewFloorFoundationUplift(designed, base(designed)).demand, 450);
  assert.equal(reviewFloorFoundationUplift(designed, base(designed)).status, "within");
  assert.equal(saveFloorFoundationUplift(designed, base(designed), null).floorFoundationUpliftEvidence?.length, 0);

  const initialBearing = post.bearings[0];
  const separateBeams = [
    { ...post, bearings: [{ ...initialBearing, minimumForce: -45 }] },
    { ...post, caseKey: "Other", bearings: [
      { ...initialBearing, minimumForce: -50 },
      { ...initialBearing, minimumForce: -35, beamId: last.id, point: [initialBearing.point[0], initialBearing.point[1], initialBearing.point[2] + 1] as V3 },
    ] },
    { ...post, caseKey: "Compression", bearings: [{ ...initialBearing, minimumForce: 900 }] },
  ];
  const aggregateBase = floorPostConnectionReviews(loaded, separateBeams).get(post.postId)!.find(({ jointKey }) => jointKey === "base")!;
  assert.equal(aggregateBase.uplift, 85);
  assert.equal(aggregateBase.eccentricUplift, true);
  assert.equal(aggregateBase.upliftMoments?.x, 35);
  assert.throws(() => saveFloorFoundationUplift(loaded, aggregateBase, weight), /off center/);
  assert.equal(reviewFloorFoundationUplift(designed, aggregateBase).status, "stale");
  const momentDesign = saveFloorFoundationUplift(designed, aggregateBase, { designDemandLbf: 0,
    source: "Synthetic footing and eccentric anchor design U-4", resistance: { method: "documented-resistance", allowableLbf: 600 } });
  assert.equal(reviewFloorFoundationUplift(momentDesign, aggregateBase).status, "within");
});

test("every lifting beam seat needs a verified path through the post net section to ground", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const frame = elevateReceivers(project, [first.id, last.id]);
  const middle = part("Interior beam post", "two-six", [1.5, 8, 3], [first.position[0], 4, -6], first.stepId, "Bearing");
  const floor = saveSubfloorJoists({ ...frame, pieces: [...frame.pieces, middle] }, panel.id,
    { load: { ...uniformFloorLoad, deadPsf: 0 } });
  const beamFor = (model: Project) => floorLoadPathAnalyses(model).receivers.find(({ pieceId }) => pieceId === first.id)!;
  let model: Project = saveFloorBeamEvidence(floor, beamFor(floor), { stock: "Synthetic sawn wood", source: "Synthetic beam design",
    bendingPsi: 5000, shearPsi: 1000, modulusPsi: 1_600_000, weightPlf: 6 });
  const required = [...floorLoadPathAnalyses(model).postUplift.keys()];
  assert.equal(required.length, 2);
  const connection = (postId: string, joint: string) =>
    floorLoadPathAnalyses(model).postConnections.get(postId)!.find(({ jointKey }) => jointKey === joint)!;
  const tension = (postId: string) => floorLoadPathAnalyses(model).postUplift.get(postId)!;
  const input = { netAreaIn2: 4, adjustedFtPsi: 100, source: "Synthetic adjusted net-section design", centeredAndRestrained: true as const };
  const jointDesign = (detail: string, uplift: number) => ({
    detail, source: "Synthetic joint design", cases: [{ name: "Centered force", demand: { uplift, width: 0, depth: 0 },
      allowable: { uplift: 300, width: null, depth: null }, interaction: "unverified" as const }],
  });
  for (const postId of required) {
    assert.equal(tension(postId).status, "missing");
    const topKey = `top/${first.id}`;
    model = saveFloorPostConnection(model, connection(postId, topKey), jointDesign("Synthetic paired cap", 200));
    model = saveFloorPostConnection(model, connection(postId, "base"), jointDesign("Synthetic base anchor", 150));
    model = saveFloorFoundationUplift(model, connection(postId, "base"), {
      source: "Synthetic documented ground resistance", designDemandLbf: 0,
      resistance: { method: "documented-resistance", allowableLbf: 250 },
    });
    assert.throws(() => saveFloorPostTension(model, tension(postId), { ...input, netAreaIn2: 5 }), /net section/);
    model = saveFloorPostTension(model, tension(postId), { ...input, adjustedFtPsi: 25 });
    assert.deepEqual([tension(postId).status, tension(postId).demand], ["exceeded", 200]);
    assert.ok(validate(model).some(({ title }) => /Post tension limit exceeded/.test(title)));
    model = saveFloorPostTension(model, tension(postId), input);
    const partial = tension(postId);
    assert.equal(partial.status, "partial");
    assert.equal("next" in partial && partial.next, "base");
    assert.equal(floorLoadPathAnalyses(model).restrainedBeams.has(beamFor(model).id), false);
    model = saveFloorPostConnection(model, connection(postId, "base"), jointDesign("Synthetic base anchor", 200));
    assert.equal(tension(postId).status, "within");
  }
  model = projectSchema.parse(JSON.parse(JSON.stringify(model)));
  const analyzed = floorLoadPathAnalyses(model);
  const beam = beamFor(model);
  assert.ok(analyzed.restrainedBeams.has(beam.id));
  assert.equal(reviewFloorBeam(model, beam, true).state, "within");
  assert.equal(analyzed.posts.find(({ postId }) => postId === middle.id)?.baseLoad?.force,
    reviewFloorBeam(model, beam, true).effects?.continuous?.reactions[1].force);
  assert.ok(analyzed.paths[0].stages.some(({ id, status, transfersLoad }) => id === beam.id && status === "matched" && transfersLoad));
  assert.match(guideMarkdown(model), /200 lbf governing axial tension[\s\S]*400 lbf net-section resistance/);
  const question = buildQuestion(`Trace beam uplift path for ${partLabel(model, first.id)}`)!;
  const chat = answerBuildQuestion(model, question, []);
  assert.equal(chat.rows?.length, 2);
  assert.match(chat.rows![0].detail, /cover this centered uplift path/);
  const noFoundation = saveFloorFoundationUplift(model, connection(required[0], "base"), null);
  assert.equal(floorLoadPathAnalyses(noFoundation).postUplift.get(required[0])?.status, "partial");
  assert.equal(floorLoadPathAnalyses(noFoundation).restrainedBeams.has(beam.id), false);
  model = saveFloorPostConnection(model, connection(required[0], `top/${first.id}`), jointDesign("Changed cap and fastener bores", 200));
  assert.equal(tension(required[0]).status, "stale");
  assert.equal(floorLoadPathAnalyses(model).restrainedBeams.has(beam.id), false);
});

test("wood seats compare both grain directions and include beam self-weight before clearing demand", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const loaded = saveSubfloorJoists(elevateReceivers(project, [first.id, last.id]), panel.id, { load: uniformFloorLoad });
  const receiver = (p: Project) => floorReceiverLoadReviews(p, subfloorJoistReviews(p))
    .find(({ pieceId }) => pieceId === first.id)!;
  const seats = (p: Project) => {
    const row = receiver(p);
    return reviewFloorSeats(p, row, reviewFloorBeam(p, row));
  };
  const [start, far] = seats(loaded);
  assert.equal(start.grain, "parallel");
  assert.equal(start.state, "missing");
  assert.ok(Math.abs(start.demand!.pressure - 1200 / 4.5) < 1e-12);
  const input = { beamPsi: 267.5, supportPsi: 300, source: "Synthetic direct wood detail S-4" };
  const partial = saveFloorSeatEvidence(loaded, receiver(loaded), start.supportId, input);
  assert.equal(seats(partial)[0].state, "partial");

  const withBoth = saveFloorSeatEvidence(partial, receiver(partial), far.supportId, { ...input, beamPsi: 400, supportPsi: 260 });
  assert.equal(seats(withBoth)[1].state, "exceeded");
  assert.match(seats(withBoth)[1].detail, /joist loads alone/);
  const weighted = saveFloorBeamEvidence(withBoth, receiver(withBoth), {
    stock: "Synthetic grade stamp", source: "Synthetic design detail", bendingPsi: 1800,
    shearPsi: 200, modulusPsi: 1_600_000, weightPlf: 3,
  });
  const restored = projectSchema.parse(JSON.parse(JSON.stringify(weighted)));
  const [crossGrain, endGrain] = seats(restored);
  assert.equal(crossGrain.state, "exceeded");
  assert.equal(crossGrain.demand!.includesBeamWeight, true);
  assert.ok(Math.abs(crossGrain.demand!.pressure - 1209.25 / 4.5) < 1e-10);
  assert.ok(Math.abs(crossGrain.comparison!.requiredLength - 1209.25 / (1.5 * 267.5)) < 1e-10);
  assert.equal(crossGrain.comparison?.beamExceeded, true);
  assert.equal(crossGrain.comparison?.supportExceeded, false);
  assert.equal(endGrain.comparison?.beamExceeded, false);
  assert.equal(endGrain.comparison?.supportExceeded, true);
  assert.ok(validate(restored).some(({ id, pieceIds }) => id.startsWith("floor-receiver-seat-") &&
    pieceIds?.includes(first.id) && pieceIds?.includes(start.supportId)));
  const prompt = buildQuestion(`Check beam bearing for ${partLabel(restored, first.id)}`)!;
  assert.match(answerBuildQuestion(restored, prompt, []).rows![0].detail, /Support parallel to grain.+260 psi allowable · Exceeds limit/);
  assert.match(guideMarkdown(restored), /Direct-bearing basis · Synthetic direct wood detail S-4/);

  const rotatedGrain = { ...restored, pieces: restored.pieces.map((piece) => piece.id === start.supportId
    ? { ...piece, stockLengthAxis: 2 as const } : piece) };
  const changed = seats(rotatedGrain)[0];
  assert.equal(changed.grain, "perpendicular");
  assert.equal(changed.state, "stale");
  assert.equal(changed.comparison, undefined);
  const replaced = saveFloorSeatEvidence(rotatedGrain, receiver(rotatedGrain), start.supportId, { ...input, beamPsi: 375 });
  assert.equal(replaced.floorSeatEvidence?.length, 2);
  assert.equal(seats(replaced)[0].state, "within");
});

test("the sawn-post compression screen follows the NDS stability equation", () => {
  const fc = 1000;
  const emin = 450000;
  const slenderness = 96 / 3.5;
  const ratio = 0.822 * emin / slenderness ** 2 / fc;
  const a = (1 + ratio) / (2 * 0.8);
  assert.ok(Math.abs(sawnPostCompression(slenderness, fc, emin) -
    fc * (a - Math.sqrt(a ** 2 - ratio / 0.8))) < 1e-9);
  assert.ok(sawnPostCompression(40, fc, emin) < sawnPostCompression(15, fc, emin));
  assert.ok(Math.abs(sawnPostCompression(1e-5, fc, emin) - fc) < 1e-9);
});

test("eccentric end compression uses both NDS interaction terms and guards elastic instability", () => {
  const demand = { force: 1900, moments: { width: 450, depth: 300 }, eccentricity: 0.29, bounded: false };
  const evidence = { stock: "Test sawn stock", source: "Test detail", compressionPsi: 1000, stabilityPsi: 450000,
    effectiveWidthIn: 72, effectiveDepthIn: 84, selfWeightLbf: 20,
    bending: { widthPsi: 950, depthPsi: 1100, effectiveEdgewiseIn: 100, confirmed: true as const } };
  const result = eccentricPostInteraction(demand, { width: 6, depth: 4 }, 900, evidence);
  assert.equal(result.axialPsi, 80);
  assert.equal(result.widthPsi, 18.75);
  assert.equal(result.depthPsi, 18.75);
  assert.ok(Math.abs(result.ratio! - 0.04768415413558669) < 1e-10);
  assert.ok(Math.abs(result.stability! - 0.09537882437477824) < 1e-10);
  const swapped = eccentricPostInteraction({ ...demand, moments: { width: 300, depth: 450 } },
    { width: 4, depth: 6 }, 900, {
      ...evidence, effectiveWidthIn: 84, effectiveDepthIn: 72,
      bending: { ...evidence.bending, widthPsi: 1100, depthPsi: 950 },
    });
  assert.equal(swapped.ratio, result.ratio);
  assert.match(eccentricPostInteraction(demand, { width: 6, depth: 4 }, 900, { ...evidence, stabilityPsi: 1000 }).issue!, /elastic buckling/);
});

test("opposing reactions retain an eccentric moment when the loads vary independently", () => {
  const equal = postEndDemand([
    { force: 900, minimum: 900, offset: { width: -1, depth: 0 } },
    { force: 900, minimum: 900, offset: { width: 1, depth: 0 } },
  ]);
  assert.equal(equal.moments.width, 0);
  const bounded = postEndDemand([
    { force: 900, minimum: 500, offset: { width: -1, depth: 0 } },
    { force: 900, minimum: 600, offset: { width: 1, depth: 0 } },
  ]);
  assert.equal(bounded.force, 1800);
  assert.equal(bounded.moments.width, 400);
  assert.equal(bounded.bounded, true);
  assert.deepEqual(postBendingRequirements([equal, bounded]), { width: true, depth: false, biaxial: false });
});

test("a shared post combines matching beam reactions and checks both buckling directions", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const elevated = elevateReceivers(project, [first.id, last.id]);
  const rightBeam = elevated.pieces.find(({ id }) => id === last.id)!;
  const pieces = elevated.pieces.filter(({ name, position }) => name !== "End bearing block" || position[0] !== rightBeam.position[0]);
  const copy = pieces.filter(({ name, position }) => name !== "End bearing block" || position[0] !== -rightBeam.position[0])
    .map((piece) => ({ ...piece,
      id: part(piece.name, piece.material, piece.size, piece.position, piece.stepId, piece.assembly).id,
      position: [piece.position[0] + 120, piece.position[1], piece.position[2]] as V3,
    }));
  const otherPanel = copy.find(({ name }) => name === panel.name)!;
  const otherBeam = copy.find(({ name }) => name === first.name)!;
  const shared = [-35.5, 35.5].map((z) => part("Shared floor post", "two-six", [3, 8, 3], [60, 4, z],
    elevated.steps[0].id, "Bearing"));
  const withPosts = { ...elevated, pieces: [...pieces, ...copy, ...shared] };
  const one = saveSubfloorJoists(withPosts, panel.id, { load: uniformFloorLoad });
  const both = saveSubfloorJoists(one, otherPanel.id, { load: uniformFloorLoad });
  const receivers = (p: Project) => floorReceiverLoadReviews(p, subfloorJoistReviews(p));
  const sharedPost = (p: Project) => floorPostReviews(p, receivers(p)).find(({ postId }) => postId === shared[0].id)!;
  const beamValues = { stock: "Synthetic sawn beam", source: "Synthetic beam design",
    bendingPsi: 1800, shearPsi: 200, modulusPsi: 1_600_000, weightPlf: 3 };
  const withBeamWeights = [rightBeam.id, otherBeam.id].reduce((p, beamId) =>
    saveFloorBeamEvidence(p, receivers(p).find(({ pieceId }) => pieceId === beamId)!, beamValues), both);
  const original = sharedPost(withBeamWeights);
  assert.equal(original.status, "missing");
  assert.equal(original.bearings.length, 2);
  assert.ok(Math.abs(original.totals.force - 2418.5) < 1e-9);
  assert.ok(original.totals.eccentricity < 1e-9);
  assert.equal(original.supportedBy, "modeled floor");
  const input = { stock: "Synthetic sawn post", source: "Synthetic effective length detail S-5",
    compressionPsi: 1000, stabilityPsi: 450000, effectiveWidthIn: 8, effectiveDepthIn: 12, selfWeightLbf: 2 };
  const saved = saveFloorPostEvidence(withBeamWeights, original, input);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  const result = sharedPost(reopened);
  assert.equal(result.status, "within");
  assert.equal(result.check?.governing, "depth");
  assert.ok(Math.abs(result.check!.axialPsi - 2420.5 / 9) < 1e-9);
  assert.match(guideMarkdown(reopened), /Post design basis · Synthetic sawn post · Synthetic effective length detail S-5/);

  const slender = saveFloorPostEvidence(reopened, result, { ...input, effectiveDepthIn: 151 });
  assert.equal(sharedPost(slender).status, "exceeded");
  assert.match(sharedPost(slender).detail, /above the NDS limit of 50/);
  const overstressed = saveFloorPostEvidence(reopened, result, { ...input, compressionPsi: 200 });
  assert.equal(sharedPost(overstressed).status, "exceeded");
  assert.ok(validate(overstressed).some(({ id, pieceId }) => id.startsWith("floor-post-load-") && pieceId === result.postId));
  const question = buildQuestion(`Check post buckling for ${partLabel(reopened, result.postId)}`)!;
  assert.match(answerBuildQuestion(overstressed, question, []).rows![0].detail, /axial demand exceeds/);

  const offCenter = { ...reopened, pieces: reopened.pieces.map((piece) => piece.id === result.postId
    ? { ...piece, size: [4, 8, 3] as V3, position: [60.25, 4, -35.5] as V3 } : piece) };
  assert.equal(sharedPost(offCenter).status, "missing");
  assert.match(sharedPost(offCenter).detail, /reactions land off center/);
  const loaded = sharedPost(offCenter);
  assert.ok(loaded.bending?.required.width);
  assert.ok(!loaded.bending?.required.depth);
  assert.ok(Math.abs(loaded.bending!.cases[0].demand.moments.width - 604.625) < 1e-9);
  assert.equal(reviewFloorFooting(offCenter, loaded).canRecord, true);
  assert.equal(reviewFloorFooting(offCenter, loaded).status, "missing");
  assert.throws(() => saveFloorFootingEvidence(offCenter, loaded, footingInput), /combined axial load and moment/);
  const withBending = saveFloorPostEvidence(offCenter, loaded, { ...input, bending: { widthPsi: 800, confirmed: true } });
  const checked = sharedPost(projectSchema.parse(JSON.parse(JSON.stringify(withBending))));
  assert.equal(checked.status, "within");
  assert.ok(checked.bending?.results?.every(({ ratio }) => ratio !== undefined && ratio < 1));
  assert.match(guideMarkdown(withBending), /NDS compression–bending interaction/);
  const actions = {
    source: "Synthetic footing service reactions",
    deadOnly: { axialLbf: 850, widthMomentLbfIn: 1000, lengthMomentLbfIn: -600 },
    deadPlusLive: { axialLbf: 2500, widthMomentLbfIn: 2400, lengthMomentLbfIn: 1200 },
  };
  const documented = { ...footingInput, bearingOffset: { widthIn: 1, lengthIn: -1 }, actions };
  const withFooting = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorFootingEvidence(withBending, checked, documented))));
  const review = reviewFloorFooting(withFooting, sharedPost(withFooting));
  assert.equal(review.status, "within", review.detail);
  assert.match(guideMarkdown(withFooting), /Dead plus live · 1050 psf peak vs 1500 psf documented allowable/);
  const footingQuestion = buildQuestion(`Check footing under ${partLabel(withFooting, checked.postId)}`)!;
  assert.match(answerBuildQuestion(withFooting, footingQuestion, []).rows![0].detail, /Synthetic footing service reactions/);

  const partialDeadCase = { ...actions, deadOnly: { axialLbf: 850, widthMomentLbfIn: 6930, lengthMomentLbfIn: 6930 } };
  const partialFooting = saveFloorFootingEvidence(withFooting, checked, { ...documented, actions: partialDeadCase });
  const rocking = reviewFloorFooting(partialFooting, checked);
  assert.equal(rocking.status, "partial");
  assert.match(rocking.detail, /Part of the footing loses soil contact/);
  assert.deepEqual(rocking.eccentricCases?.map(({ pressure }) => pressure.status), ["partial-contact", "full-contact"]);
  const overloaded = saveFloorFootingEvidence(partialFooting, checked, { ...documented,
    grossAllowablePsf: 1100, actions: { ...actions, deadOnly: { ...actions.deadOnly, widthMomentLbfIn: 11880 } } });
  assert.equal(reviewFloorFooting(overloaded, checked).status, "exceeded");
  assert.match(reviewFloorFooting(overloaded, checked).issues!.join(" "), /Dead only peak gross pressure/);
  const priorityReview = answerStructuralReview(overloaded, validate(overloaded), { label: partLabel(overloaded, checked.postId) });
  assert.match(priorityReview.detail, /Start with Footing under/);
  assert.deepEqual(priorityReview.rows?.[0].link?.action, { kind: "floor-post-loads", reviewId: checked.id, footing: true });
  const footChanges = floorRevisionChanges(withFooting, overloaded);
  assert.equal(footChanges.filter(({ priority }) => priority === "exceeded").length, 1, "shared footing stage is counted once");
  assert.equal(floorRevisionChanges(withFooting, { ...withFooting, name: "Renamed floor" }).length, 0);
  const detached = { ...withFooting, pieces: withFooting.pieces.map((piece) => piece.id === checked.postId
    ? { ...piece, position: [piece.position[0] + 6, piece.position[1], piece.position[2]] as V3 } : piece) };
  const affected = floorRevisionChanges(withFooting, detached);
  assert.equal(affected.filter(({ title, priority, detail }) => title === `Footing under ${partLabel(withFooting, checked.postId)}` &&
    priority === "lost" && /no longer reaches this comparison/.test(detail)).length, 1);
  const unsizedFloor = { ...withFooting, floorBeamEvidence: [], floorPostEvidence: [], floorFootingEvidence: [] };
  const detachedWithoutDesign = { ...unsizedFloor, pieces: detached.pieces };
  assert.ok(floorRevisionChanges(unsizedFloor, detachedWithoutDesign).some(({ priority, detail }) =>
    priority === "lost" && /previous model could trace the load/.test(detail)));
  const skewed = saveFloorFootingEvidence(withFooting, checked, { ...documented, bearingOffset: { widthIn: 9, lengthIn: 0 } });
  assert.match(reviewFloorFooting(skewed, checked).issues!.join(" "), /Projection is below the 2 in reference/);
  const underspecified = saveFloorFootingEvidence(withFooting, checked, { ...documented,
    actions: { ...actions, deadPlusLive: { ...actions.deadPlusLive, axialLbf: 2000 } } });
  assert.match(reviewFloorFooting(underspecified, checked).detail, /lower than the corresponding modeled service load/);

  const changedLoading = { ...checked, baseLoad: { ...checked.baseLoad!, force: checked.baseLoad!.force + 1 } };
  assert.equal(reviewFloorFooting(withFooting, changedLoading).status, "stale");
  const otherCase = { ...checked, caseKey: "Other service basis" };
  assert.equal(reviewFloorFooting(withFooting, otherCase).status, "missing");
  const bothCases = saveFloorFootingEvidence(withFooting, otherCase, documented);
  assert.equal(reviewFloorFooting(bothCases, checked).status, "within");
  assert.equal(reviewFloorFooting(bothCases, otherCase).status, "within");
  const changedFooting = saveFloorFootingEvidence(bothCases, otherCase, { ...documented, thicknessIn: 13 });
  assert.equal(reviewFloorFooting(changedFooting, checked).status, "stale");
  const weakPost = saveFloorPostEvidence(offCenter, loaded, { ...input, bending: { widthPsi: 40, confirmed: true } });
  assert.equal(sharedPost(weakPost).status, "exceeded");
  const bendingQuestion = buildQuestion(`Check post eccentricity for ${partLabel(weakPost, loaded.postId)}`)!;
  assert.match(answerBuildQuestion(weakPost, bendingQuestion, []).rows![0].detail, /bending demand exceeds/);
  const rotatedPost = { ...offCenter, pieces: offCenter.pieces.map((piece) => piece.id === result.postId
    ? { ...piece, size: [4, 8, 4] as V3, position: [60.25, 4, -35] as V3, rotation: [0, Math.PI / 2, 0] as V3 } : piece) };
  assert.deepEqual(sharedPost(rotatedPost).bending?.required, { width: false, depth: true, biaxial: false });
  const wider = { ...reopened, pieces: reopened.pieces.map((piece) => piece.id === result.postId
    ? { ...piece, size: [4, 8, 3] as V3 } : piece) };
  assert.equal(sharedPost(wider).status, "stale");
  const withoutWeights = saveFloorPostEvidence(both, sharedPost(both), input);
  assert.equal(sharedPost(withoutWeights).status, "partial");
});

const footingInput: FloorFootingInput = {
  widthIn: 24, lengthIn: 24, thicknessIn: 12, contactWidthIn: 4, contactLengthIn: 4, concretePcf: 150,
  extraPermanentLbf: 200, grossAllowablePsf: 1500, siteSource: "Synthetic soil report and footing detail",
  depth: { type: "interior" },
};

test("isolated footing pressure and required soil area both account for concrete self-weight", () => {
  const bearing = floorFootingBearing(footingInput, 3600);
  assert.equal(bearing.areaFt2, 4);
  assert.equal(bearing.padWeightLbf, 600);
  assert.equal(bearing.grossForceLbf, 4400);
  assert.equal(bearing.pressurePsf, 1100);
  assert.equal(bearing.minimumAreaFt2, 3800 / (1500 - 150));
  assert.equal(floorFootingBearing({ ...footingInput, grossAllowablePsf: 150 }, 3600).minimumAreaFt2, null);
});

test("floor footing concrete uses the modeled dead and live reactions and carries the limits into Workshop", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const loaded = saveSubfloorJoists(elevateReceivers(project, [first.id, last.id]), panel.id, { load: uniformFloorLoad });
  const beam = floorLoadPathAnalyses(loaded).receivers.find(({ pieceId }) => pieceId === first.id)!;
  const postId = beam.solution!.supports[0].supportId;
  const postAt = (model: Project) => floorLoadPathAnalyses(model).posts.find((row) => row.postId === postId)!;
  const withinBeam = saveFloorBeamEvidence(loaded, beam, { stock: "Synthetic beam", source: "Synthetic beam design",
    bendingPsi: 1800, shearPsi: 200, modulusPsi: 1_600_000, weightPlf: 3 });
  const weighed = saveFloorPostEvidence(withinBeam, postAt(withinBeam), { stock: "Synthetic post", source: "Synthetic post design",
    compressionPsi: 1000, stabilityPsi: 450_000, effectiveWidthIn: 8, effectiveDepthIn: 8, selfWeightLbf: 2 });
  const post = postAt(weighed);
  const input: FloorFootingConcreteInput = { concretePsi: 4000, pedestalTravelIn: 8, pedestalAcrossIn: 8, aggregateIn: 0.75,
    travel: { size: "4", count: 4 }, across: { size: "4", count: 4 }, bottomLayer: "travel", confirmed: true,
    development: { method: "documented", source: "Synthetic hook detail CD-1" }, source: "Synthetic concrete pad C-8" };
  assert.match(reviewFloorFootingConcrete(weighed, post).detail, /Save the footing and soil dimensions/);
  const measured = saveFloorFootingEvidence(weighed, post, footingInput);
  assert.equal(reviewFloorFootingConcrete(measured, post).status, "missing");
  const shallow = saveFloorFootingEvidence(weighed, post, { ...footingInput, thicknessIn: 8 });
  const inadequate = saveFloorFootingConcrete(shallow, post, input);
  assert.equal(reviewFloorFootingConcrete(inadequate, post).status, "exceeded");
  assert.ok(validate(inadequate).some(({ id, detail }) => id.endsWith("/footing-concrete") && /6 in ACI minimum/.test(detail)));
  const label = partLabel(inadequate, postId);
  const thicknessQuestion = buildQuestion(`Compare footing thickness for ${label}`)!;
  const thickness = answerBuildQuestion(inadequate, thicknessQuestion, []);
  assert.match(thickness.detail, /10 in is the first thicker whole-inch option/);
  assert.match(thickness.rows![0].detail, /452\.81 psf gross soil pressure.*Pad weight 400 lbf.*6 in ACI minimum/);
  assert.match(thickness.rows![1].detail, /477\.81 psf gross soil pressure.*Pad weight 500 lbf.*within the calculated flexure and shear limits/);
  assert.equal(inadequate.floorFootingEvidence?.[0].thicknessIn, 8);
  assert.match(answerBuildQuestion(shallow, thicknessQuestion, []).rows![0].detail, /Record the concrete strength/);
  const soilLimited = saveFloorFootingEvidence(inadequate, post, { ...footingInput, thicknessIn: 8, grossAllowablePsf: 465 });
  const soilLimitedAnswer = answerBuildQuestion(soilLimited, thicknessQuestion, []);
  assert.match(soilLimitedAnswer.detail, /No thicker whole-inch option through 9 in.*further exceed the soil allowance/);
  assert.match(soilLimitedAnswer.rows![1].detail, /465\.31 psf gross soil pressure vs 465 psf recorded allowable/);
  const sizes = answerBuildQuestion(soilLimited, buildQuestion(`Compare footing sizes under ${label}`)!, []);
  assert.match(sizes.detail, /25 in square × 11 in thick uses the least concrete/);
  assert.match(sizes.rows![1].detail, /462\.65 psf gross soil pressure vs 465 psf/);
  const widerOnly = answerBuildQuestion(soilLimited, buildQuestion(`Preview a 28-inch square footing under ${label}`)!, []);
  assert.match(widerOnly.rows![1].title, /Trial 28 in square × 8 in thick/);
  assert.match(widerOnly.rows![1].detail, /359\.21 psf gross soil pressure.*Projection exceeds footing thickness.*7\.167 in on center/);
  const widerAndDeeper = answerBuildQuestion(soilLimited,
    buildQuestion(`Preview a 28-inch square by 12-inch-thick footing under ${label}`)!, []);
  assert.match(widerAndDeeper.rows![1].title, /Trial 28 in square × 12 in thick/);
  assert.match(widerAndDeeper.rows![1].detail, /409\.21 psf gross soil pressure.*within the calculated flexure and shear limits/);
  const steelLimited = saveFloorFootingConcrete(soilLimited, post, { ...input, travel: { size: "3", count: 4 }, across: { size: "3", count: 4 } });
  assert.match(answerBuildQuestion(steelLimited, buildQuestion(`Compare footing sizes under ${label}`)!, []).detail, /No whole-inch enlargement/);
  const overextended = answerBuildQuestion(steelLimited,
    buildQuestion(`Preview a 28-inch square by 12-inch-thick footing under ${label}`)!, []);
  assert.match(overextended.rows![1].detail, /reinforcement is below the minimum steel area/);
  const rebarQuestion = buildQuestion(`Compare footing rebar for a 25-inch square by 11-inch-thick footing under ${label}`)!;
  const rebar = answerBuildQuestion(steelLimited, rebarQuestion, []);
  assert.match(rebar.detail, /5 #3 bars each way uses the least steel area.*Bar development needs a documented detail/);
  assert.match(rebar.rows![1].detail, /0\.55 in² steel, 0\.495 in² minimum.*straight bars lack full development/);
  assert.doesNotMatch(rebar.rows![1].detail, /Synthetic hook detail CD-1/);
  const action = rebar.rows![1].link?.action;
  if (action?.kind !== "floor-footing-trial") throw Error("Expected a reviewable trial.");
  const trial = action.trial;
  const prepared = prepareFloorFootingTrial(steelLimited, post, trial)!;
  assert.deepEqual([prepared.footing.widthIn, prepared.footing.thicknessIn, prepared.footing.siteSource], [25, 11, ""]);
  assert.deepEqual(prepared.concrete.travel, { size: "3", count: 5 });
  assert.deepEqual(prepared.concrete.across, prepared.concrete.travel);
  assert.equal(prepared.concrete.source, "");
  assert.equal(prepared.concrete.development.method, "straight");
  const reviewedSite = { ...footingInput, ...trial.pad, grossAllowablePsf: 465, siteSource: "Synthetic reviewed trial and soil D-2" };
  const reviewedSteel = { ...prepared.concrete, source: "Synthetic revised reinforcement D-3",
    development: { method: "documented" as const, source: "Synthetic revised hook D-3" } };
  const accepted = saveFloorFootingTrial(steelLimited, post, trial, reviewedSite, reviewedSteel);
  assert.equal(accepted.floorFootingEvidence?.[0].widthIn, 25);
  assert.equal(accepted.floorFootingEvidence?.[0].concreteCases?.[0]?.source, reviewedSteel.source);
  assert.equal(reviewFloorFootingConcrete(accepted, postAt(accepted)).status, "within");
  assert.throws(() => saveFloorFootingTrial(accepted, post, trial, reviewedSite, reviewedSteel), /footing or load case changed/);
  const changedTrialLoads = { ...post, baseLoad: { ...post.baseLoad!, force: post.baseLoad!.force + 20 } };
  assert.equal(prepareFloorFootingTrial(steelLimited, changedTrialLoads, trial), undefined);
  assert.equal(steelLimited.floorFootingEvidence?.[0].widthIn, 24);
  const excessiveBars = answerBuildQuestion(steelLimited,
    buildQuestion(`Preview a 25-inch square by 11-inch-thick footing with 20 #3 bars each way under ${label}`)!, []);
  assert.match(excessiveBars.rows![1].detail, /bar layout provides less than the required 1 in clear spacing/);
  const straight = answerBuildQuestion(steelLimited,
    buildQuestion(`Compare footing rebar for a 60-inch square by 28-inch-thick footing under ${label}`)!, []);
  assert.match(straight.detail, /7 #6 bars each way uses the least steel area.*with straight development/);
  assert.match(straight.rows!.at(-1)!.detail, /23 in available versus 21\.345 in required/);
  assert.match(answerBuildQuestion(steelLimited, buildQuestion(`Preview 5 #9 bars each way under ${label}`)!, []).detail, /Choose #3 through #8 bars/);
  assert.deepEqual(steelLimited.floorFootingEvidence?.[0].concreteCases?.[0].travel, { size: "3", count: 4 });
  assert.equal(soilLimited.floorFootingEvidence?.[0].widthIn, 24);
  assert.equal(soilLimited.floorFootingEvidence?.[0].thicknessIn, 8);
  const exterior = saveFloorFootingEvidence(inadequate, post, { ...footingInput, thicknessIn: 8, depth: {
    type: "exterior-below-frost", belowUndisturbedIn: 11, belowFinishedIn: 27, localFrostMinimumIn: 30, source: "Synthetic local frost depth",
  } });
  const exact = buildQuestion(`Preview a 12-inch-thick footing under ${label}`)!;
  assert.match(answerBuildQuestion(exterior, exact, []).rows![0].detail, /footing, site or gravity reaction changed/);
  const confirmedExterior = saveFloorFootingConcrete(exterior, post, input);
  const exactAnswer = answerBuildQuestion(confirmedExterior, exact, []);
  assert.match(exactAnswer.rows![1].detail, /Bottom 15 in below undisturbed ground and 31 in below finished grade/);
  assert.match(exactAnswer.rows![1].detail, /502\.81 psf gross soil pressure/);
  assert.equal(confirmedExterior.floorFootingEvidence?.[0].depth.type, "exterior-below-frost");

  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorFootingConcrete(measured, post, input))));
  const review = reviewFloorFootingConcrete(saved, post);
  assert.equal(review.status, "within", review.detail);
  assert.match(floorFootingConcreteLines(review).join("\n"), /1\.2D \+ 1\.6L governs · 2013\.5 lbf[\s\S]+Along footing width flexure[\s\S]+Along footing length one-way shear[\s\S]+Two-way punching shear/);
  assert.match(guideMarkdown(saved), /Synthetic concrete pad C-8[\s\S]+Two-way punching shear/);
  const answer = answerBuildQuestion(saved, buildQuestion(`Check concrete footing under ${label}`)!, []);
  assert.match(answer.rows![0].detail, /Synthetic hook detail CD-1/);
  assert.deepEqual(answer.rows![0].link?.action, { kind: "floor-post-loads", reviewId: post.id, connection: "footing-concrete" });
  assert.ok(floorLoadPathAnalyses(saved).paths.flatMap(({ stages }) => stages).some(({ title, status }) =>
    title === `Concrete pad under ${label}` && status === "matched"));
  const changed = saveFloorFootingEvidence(saved, post, { ...footingInput, thicknessIn: 10 });
  assert.equal(reviewFloorFootingConcrete(changed, post).status, "stale");
  assert.equal(reviewFloorFootingConcrete(saved, { ...post, baseLoad: { ...post.baseLoad!, force: post.baseLoad!.force + 10 } }).status, "stale");
  const eccentric = reviewFloorFootingConcrete(saved, { ...post, baseLoad: { ...post.baseLoad!, eccentric: true } });
  assert.equal(eccentric.status, "unavailable");
  assert.throws(() => saveFloorFootingConcrete(saveFloorFootingEvidence(saved, post, { ...footingInput, lengthIn: 26 }), post, input), /square pad/);
});

test("isolated footing reviews inherit loads, preserve two depth datums and revalidate site evidence", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const p = saveSubfloorJoists(elevateReceivers(project, [first.id, last.id]), panel.id, { load: uniformFloorLoad });
  const receivers = (model: Project) => floorReceiverLoadReviews(model, subfloorJoistReviews(model));
  const firstBeam = receivers(p).find(({ pieceId }) => pieceId === first.id)!;
  const postId = firstBeam.solution!.supports[0].supportId;
  const post = (model: Project) => floorPostReviews(model, receivers(model)).find((row) => row.postId === postId)!;
  const measured = { ...footingInput, widthIn: 16, lengthIn: 16, thicknessIn: 8, contactWidthIn: 3, contactLengthIn: 3,
    extraPermanentLbf: 100, depth: { type: "exterior-below-frost" as const, belowUndisturbedIn: 14, belowFinishedIn: 30,
      localFrostMinimumIn: 30, source: "Synthetic jurisdiction site sheet" } };
  const partial = saveFloorFootingEvidence(p, post(p), measured);
  assert.equal(reviewFloorFooting(partial, post(partial)).status, "partial");

  const beam = saveFloorBeamEvidence(partial, firstBeam, {
    stock: "Synthetic beam", source: "Synthetic beam design", bendingPsi: 1800, shearPsi: 200,
    modulusPsi: 1_600_000, weightPlf: 3,
  });
  const saved = saveFloorPostEvidence(beam, post(beam), {
    stock: "Synthetic post", source: "Synthetic post design", compressionPsi: 1000, stabilityPsi: 450000,
    effectiveWidthIn: 8, effectiveDepthIn: 8, selfWeightLbf: 2,
  });
  const restored = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  const qualified = reviewFloorFooting(restored, post(restored));
  assert.equal(qualified.status, "within");
  assert.ok(Math.abs(qualified.loadLbf! - 1211.25) < 1e-9);
  assert.ok(Math.abs(qualified.bearing!.pressurePsf - (1311.25 / (256 / 144) + 100)) < 1e-9);
  assert.match(guideMarkdown(restored), /Isolated footings and soil bearing[\s\S]+30 in below finished grade vs 30 in local minimum/);
  const { paths } = floorLoadPathAnalyses(restored);
  const fullPath = paths.find(({ panelId }) => panelId === panel.id)!;
  assert.ok(fullPath.memberIds.includes(postId));
  assert.ok(fullPath.stages.some(({ title, status }) => title === `Footing under ${partLabel(restored, postId)}` && status === "matched"));
  assert.ok(fullPath.stages.some(({ title, status }) => title === "Joist-to-beam connections" && status === "inputs"));
  assert.match(guideMarkdown(restored), /## Floor load path[\s\S]+Enter the adjusted direct-bearing limits for both pieces/);


  const deficient = saveFloorFootingEvidence(restored, post(restored), {
    ...measured, grossAllowablePsf: 800, depth: { ...measured.depth, belowUndisturbedIn: 10, belowFinishedIn: 28 },
  });
  const review = reviewFloorFooting(deficient, post(deficient));
  assert.equal(review.status, "exceeded");
  assert.equal(review.issues?.length, 3);
  assert.match(review.issues!.join(" "), /below undisturbed ground/);
  assert.match(review.issues!.join(" "), /local frost depth/);
  assert.ok(validate(deficient).some(({ id, pieceId }) => id.startsWith("floor-footing-load-") && pieceId === postId));
  const question = buildQuestion(`Check footing under ${partLabel(restored, postId)}`)!;
  assert.match(answerBuildQuestion(deficient, question, []).rows![0].detail, /Gross pressure exceeds the documented soil allowance/);

  const movedSite = { ...restored, projectCode: { ...blankProjectCode(), siteReference: "Other building lot" } };
  assert.equal(reviewFloorFooting(movedSite, post(movedSite)).status, "stale");
  const alternative = saveFloorFootingEvidence(restored, post(restored), {
    ...measured, depth: { type: "exterior-alternative", belowUndisturbedIn: 14, source: "Synthetic frost protection detail" },
  });
  assert.equal(reviewFloorFooting(alternative, post(alternative)).status, "partial");

  const oversizedProjection = saveFloorFootingEvidence(restored, post(restored), { ...measured, widthIn: 24 });
  assert.match(reviewFloorFooting(oversizedProjection, post(oversizedProjection)).issues!.join(" "), /Projection exceeds footing thickness/);
});

test("the floor load path finds unsaved sheets and opens the first check for the requested floor", () => {
  const { project, panel } = supportedFloor(120);
  const untracked = { ...project, subfloorChecks: [], subfloorJoistPlans: [] };
  const { paths, receivers, posts } = floorLoadPathAnalyses(untracked);
  assert.equal(paths.length, 1);
  assert.equal(paths[0].panelId, panel.id);
  assert.equal(receivers.length, 0);
  assert.equal(posts.length, 0);
  assert.equal(paths[0].stages.length, 3);
  assert.equal(paths[0].stages[1].status, "inputs");
  assert.match(paths[0].stages[1].detail, /Enter the design loads/);
  const question = buildQuestion(`Trace the floor load path for ${partLabel(untracked, panel.id)}`)!;
  assert.equal(question.kind, "floor-load-path");
  const [row] = answerBuildQuestion(untracked, question, []).rows!;
  assert.deepEqual(row.link?.action, { kind: "floor-load-path", panelId: panel.id });
  assert.match(row.detail, /First open check/);
});

test("floor paths select receiving reviews by saved load case even when adjacent sheets share joists", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const elevated = elevateReceivers(project, [first.id, last.id]);
  const original = elevated.pieces.find(({ id }) => id === panel.id)!;
  const adjacent = { ...part("Next floor sheet", original.material, original.size,
    [original.position[0] + original.size[0], original.position[1], original.position[2]], original.stepId, original.assembly),
    stockLengthAxis: original.stockLengthAxis, rotation: original.rotation };
  const one = saveSubfloorJoists({ ...elevated, pieces: [...elevated.pieces, adjacent] }, panel.id, { load: uniformFloorLoad });
  const both = saveSubfloorJoists(one, adjacent.id, { load: { ...uniformFloorLoad, basis: "Separate recorded case" } });
  const { paths, receivers } = floorLoadPathAnalyses(both);
  const selected = paths.find(({ panelId }) => panelId === adjacent.id)!;
  assert.match(selected.title, /Separate recorded case/);
  const reviews = selected.stages.flatMap(({ link }) => link.action.kind === "floor-receiver-loads" ? [link.action.reviewId] : []);
  assert.ok(reviews.length >= 2);
  assert.ok(reviews.every((id) => receivers.find((row) => row.id === id)?.load.basis === "Separate recorded case"));
  assert.equal(answerBuildQuestion(both, buildQuestion("Trace floor load path for P99999")!, []).rows!.length, 0);
});

test("direct joist seats compare both wood limits and refresh after bearing geometry changes", () => {
  const { project, panel, first } = supportedFloor(120);
  const loaded = saveSubfloorJoists(project, panel.id, { load: uniformFloorLoad });
  const sheet = (p: Project) => subfloorJoistReviews(p)[0];
  const seat = (p: Project, key?: string) => reviewFloorJoistSeats(p, sheet(p)).find((row) =>
    key ? row.key === key : row.supportId === first.id)!;
  const original = seat(loaded);
  assert.equal(original.state, "missing");
  assert.equal(original.grain, "perpendicular");
  assert.equal(original.demand?.area, 2.25);
  assert.ok(Math.abs(original.demand!.pressure - 600 / 2.25) < 1e-9);
  const inputs = { loadedPsi: 300, supportPsi: 240, source: "Synthetic joist bearing detail S-7" };
  const evidence = saveFloorJoistSeatEvidence(loaded, sheet(loaded), original.key, inputs);
  const restored = projectSchema.parse(JSON.parse(JSON.stringify(evidence)));
  const checked = seat(restored, original.key);
  assert.equal(checked.state, "exceeded");
  assert.equal(checked.comparison?.loadedExceeded, false);
  assert.equal(checked.comparison?.supportExceeded, true);
  assert.ok(Math.abs(checked.comparison!.requiredLength - 600 / (1.5 * 240)) < 1e-9);
  assert.ok(validate(restored).some(({ id, pieceIds }) =>
    id.startsWith("subfloor-joist-seat-") && pieceIds?.includes(first.id) && pieceIds?.includes(original.joistId)));
  assert.match(guideMarkdown(restored), /Synthetic joist bearing detail S-7/);
  const path = floorLoadPathAnalyses(restored).paths[0].stages.find(({ id }) => id === "joist-ends");
  assert.equal(path?.status, "exceeded");
  assert.match(path!.detail, /Average bearing pressure exceeds/);
  assert.ok(path?.link.action.kind === "subfloor-support" && path.link.action.joistSeat === original.key);
  const answer = answerBuildQuestion(restored, buildQuestion(`Check joist bearing for ${partLabel(restored, original.joistId)}`)!, []);
  assert.equal(answer.rows?.length, 2);
  assert.match(answer.rows!.map(({ detail }) => detail).join(" "), /Support perpendicular to grain · 240 psi allowable · Exceeds limit/);

  const expanded = { ...restored, pieces: restored.pieces.map((piece) => piece.id === first.id ? {
    ...piece, size: [piece.size[0] + 1, piece.size[1], piece.size[2]] as V3,
    position: [piece.position[0] + 0.5, piece.position[1], piece.position[2]] as V3,
  } : piece) };
  assert.equal(seat(expanded, original.key).state, "stale");
  assert.ok(seat(expanded, original.key).demand!.area > original.demand!.area);
  const resolved = saveFloorJoistSeatEvidence(expanded, sheet(expanded), original.key, inputs);
  assert.equal(seat(resolved, original.key).state, "within");

  const removed = { ...restored, pieces: restored.pieces.filter(({ id }) => id !== first.id) };
  assert.equal(seat(removed, original.key).state, "unavailable");
  const cleared = saveFloorJoistSeatEvidence(removed, sheet(removed), original.key, null);
  assert.equal(cleared.floorJoistSeatEvidence?.length, 0);
});

test("a shared joist seat uses one record and withholds it when tributary widths conflict", () => {
  const { project, panel } = supportedFloor(120);
  const original = project.pieces.find(({ id }) => id === panel.id)!;
  const adjacent = { ...part("Neighbor floor sheet", original.material, original.size,
    [original.position[0] + original.size[0], original.position[1], original.position[2]], original.stepId, original.assembly),
    stockLengthAxis: original.stockLengthAxis, rotation: original.rotation };
  const one = saveSubfloorJoists({ ...project, pieces: [...project.pieces, adjacent] }, panel.id, { load: uniformFloorLoad });
  const both = saveSubfloorJoists(one, adjacent.id, { load: uniformFloorLoad });
  const [first, second] = subfloorJoistReviews(both);
  const choice = reviewFloorJoistSeats(both, first)[0];
  const input = { loadedPsi: 400, supportPsi: 400, source: "Synthetic limits for shared joist" };
  const saved = saveFloorJoistSeatEvidence(both, first, choice.key, input);
  assert.equal(saved.floorJoistSeatEvidence?.length, 1);
  assert.equal(reviewFloorJoistSeats(saved, second).find(({ key }) => key === choice.key)?.state, "within");

  const changed = saveSubfloorJoists(saved, adjacent.id, { load: { ...uniformFloorLoad, widthIn: 25 } });
  const reviews = subfloorJoistReviews(changed);
  const conflicts = floorJoistSeatConflicts(reviews);
  for (const review of reviews) {
    const contested = reviewFloorJoistSeats(changed, review, conflicts).find(({ key }) => key === choice.key);
    assert.equal(contested?.state, "conflict");
    assert.equal(contested?.comparison, undefined);
  }
  assert.throws(() => saveFloorJoistSeatEvidence(changed, reviews[0], choice.key, input, conflicts), /Restore a current modeled wood seat/);
  assert.ok(floorLoadPathAnalyses(changed).paths.every(({ stages }) =>
    stages.some(({ id, status, detail }) => id === "joist-ends" && status === "review" && /different tributary widths/.test(detail))));
});

test("pressure within documented limits does not clear the minimum bearing length screen", () => {
  const { project, panel } = supportedFloor(120, 1);
  const loaded = saveSubfloorJoists(project, panel.id, { load: uniformFloorLoad });
  const [review] = subfloorJoistReviews(loaded);
  const short = reviewFloorJoistSeats(loaded, review).find(({ short }) => short)!;
  const saved = saveFloorJoistSeatEvidence(loaded, review, short.key, {
    loadedPsi: 1000, supportPsi: 1200, source: "Synthetic bearing limits",
  });
  const checked = reviewFloorJoistSeats(saved, review).find(({ key }) => key === short.key)!;
  assert.equal(checked.state, "within");
  assert.equal(checked.short, true);
  assert.equal(checked.comparison?.requiredLength, 1.5);
  assert.match(floorLoadPathAnalyses(saved).paths[0].stages.find(({ id }) => id === "joist-ends")!.detail,
    /Below the 1½ in wood bearing reference/);
});

test("joist restraint finds full-depth rim and nominal 2-inch blocking only at the modeled ends", () => {
  const { project, panel } = supportedFloor(120);
  const [one, two] = project.pieces.filter(({ name }) => name.startsWith("Joist "));
  const [x, y, z] = one.position;
  const gap = two.position[2] - z - 1.5;
  const center = (two.position[2] + z) / 2;
  const step = project.steps[0].id;
  const block = part("End restraint block", "two-eight", [1.5, 7.25, gap], [x - 59.25, y, center], step, "Floor");
  const rim = part("Full-depth rim", "two-eight", [1.5, 7.25, 74], [x + 60.75, y, 0], step, "Floor");
  const withFrame = { ...project, pieces: [...project.pieces, block, rim] };
  const checks = (p: Project) => floorJoistRestraintChecks(p,
    subfloorJoistReviews(p, undefined, floorReviewPanels(p))).get(panel.id)!;
  const end = (p: Project, label: "start" | "far") => checks(p).find(({ joistId, end }) => joistId === one.id && end === label)!;
  const start = end(withFrame, "start");
  const far = end(withFrame, "far");
  assert.equal(start.state, "inputs");
  assert.equal(far.state, "inputs");
  const blockPlan = start.options.find(({ method }) => method === "blocking")!;
  assert.deepEqual(blockPlan.memberIds, [block.id, two.id]);
  assert.deepEqual(far.options.find(({ method }) => method === "rim")?.memberIds, [rim.id]);
  assert.match(start.detail, /Record the attachment detail/);

  const saved = saveFloorJoistRestraint(withFrame, start, { optionKey: blockPlan.key, source: "Synthetic end-block attachments S-8" });
  const restored = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  assert.equal(end(restored, "start").state, "documented");
  assert.equal(end(restored, "far").state, "inputs");
  assert.match(guideMarkdown(restored), /Joist-end rotation restraint[\s\S]+Synthetic end-block attachments S-8/);
  const answer = answerBuildQuestion(restored, buildQuestion(`Check joist restraint for ${partLabel(restored, one.id)}`)!, []);
  assert.equal(answer.rows?.length, 2);
  assert.ok(answer.rows![0].link?.action.kind === "subfloor-support" && answer.rows![0].link.action.joistRestraint === start.key);

  const shallow = { ...restored, pieces: restored.pieces.map((part) => part.id === block.id
    ? { ...part, size: [1.5, 6, gap] as V3 } : part) };
  assert.equal(end(shallow, "start").state, "stale");
  assert.ok(validate(shallow).some(({ id, pieceId }) => id.startsWith("floor-joist-restraint-") && pieceId === one.id));
  const thin = { ...withFrame, pieces: withFrame.pieces.map((part) => part.id === block.id
    ? { ...part, size: [1, 7.25, gap] as V3 } : part) };
  assert.equal(end(thin, "start").state, "missing");
  const inboard = { ...withFrame, pieces: withFrame.pieces.map((part) => part.id === block.id
    ? { ...part, position: [-20, y, center] as V3 } : part) };
  assert.equal(end(inboard, "start").state, "missing");
  const openGap = { ...withFrame, pieces: withFrame.pieces.map((part) => part.id === block.id
    ? { ...part, size: [1.5, 7.25, gap - 0.25] as V3 } : part) };
  assert.equal(end(openGap, "start").state, "missing");
  const other = saveFloorJoistRestraint(thin, end(thin, "start"), { optionKey: "other", source: "Synthetic engineered restraint" });
  assert.equal(end(other, "start").state, "alternative");
  const path = floorLoadPathAnalyses(restored).paths.find(({ panelId }) => panelId === panel.id)!;
  assert.match(path.stages.find(({ id }) => id === "joist-restraint")!.detail, /1 of 8 ends/);
});

test("simultaneous post actions need an applicable interaction rule even when each direction is within limits", () => {
  const input = {
    name: "Synthetic wind case",
    demand: { uplift: 60, width: -60, depth: 0 },
    allowable: { uplift: 100, width: 100, depth: null },
    interaction: "unverified" as const,
  };
  const pending = comparePostConnectionCase(input);
  assert.equal(pending.state, "pending");
  assert.equal(pending.unity, null);
  assert.equal(pending.directions[1].demand, -60);
  assert.equal(pending.directions[1].ratio, 0.6);
  const combined = comparePostConnectionCase({ ...input, interaction: "linear" });
  assert.equal(combined.state, "exceeded");
  assert.equal(combined.unity, 1.2);
  assert.equal(comparePostConnectionCase({ ...input, allowable: { ...input.allowable, width: 50 } }).state, "exceeded");
  const single = comparePostConnectionCase({ ...input, demand: { ...input.demand, width: 0 } });
  assert.equal(single.state, "within");
  assert.equal(comparePostConnectionCase({ ...input, interaction: "linear", allowable: { ...input.allowable, width: null } }).state, "pending");
});

test("post top and base connections keep independent evidence and refresh after site or geometry changes", () => {
  const { project, panel, first, last } = supportedFloor(120);
  const loaded = saveSubfloorJoists(elevateReceivers(project, [first.id, last.id]), panel.id, { load: uniformFloorLoad });
  const posts = (p: Project) => floorPostReviews(p, floorReceiverLoadReviews(p, subfloorJoistReviews(p)));
  const post = posts(loaded).find(({ bearings }) => bearings.some(({ beamId }) => beamId === first.id))!;
  const joints = (p: Project) => floorPostConnectionReviews(p, posts(p)).get(post.postId)!;
  const [top, base] = joints(loaded);
  assert.equal(top.otherId, first.id);
  assert.equal(top.status, "missing");
  assert.equal(base.jointKey, "base");
  assert.equal(base.status, "missing");
  assert.ok(base.signature);
  const topInput = {
    detail: "Synthetic post cap with specified wood fasteners", source: "Synthetic joint design S-9",
    cases: [{
      name: "Wind with uplift and lateral",
      demand: { uplift: 120, width: -80, depth: 0 }, allowable: { uplift: 200, width: 160, depth: null },
      interaction: "linear" as const,
    }],
  };
  const topSaved = saveFloorPostConnection(loaded, top, topInput);
  assert.equal(joints(topSaved)[1].status, "missing");
  const baseSaved = saveFloorPostConnection(topSaved, joints(topSaved)[1], {
    detail: "Synthetic base connector and concrete anchor", source: "Synthetic base load design S-10",
    cases: [{ name: "Longitudinal case", demand: { uplift: 0, width: 70, depth: 0 },
      allowable: { width: 100, uplift: null, depth: null }, interaction: "unverified" }],
  });
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(baseSaved)));
  assert.equal(joints(reopened)[0].status, "exceeded");
  assert.equal(joints(reopened)[1].status, "within");
  assert.ok(validate(reopened).some(({ id, detail }) => id.startsWith("floor-post-connection-") && /110%/.test(detail)));
  assert.match(guideMarkdown(reopened), /Positive connections at floor posts[\s\S]+Synthetic joint design S-9/);
  const path = floorLoadPathAnalyses(reopened).paths[0];
  assert.equal(path.stages.find(({ id }) => id.startsWith("post-connections/"))?.status, "exceeded");
  const answer = answerBuildQuestion(reopened, buildQuestion(`Check post connections for ${partLabel(reopened, post.postId)}`)!, []);
  assert.equal(answer.rows?.length, 2);
  assert.match(answer.rows![0].detail, /Lateral along post width · -80 lbf demand/);

  const newSite = { ...reopened, projectCode: { ...blankProjectCode(), siteReference: "Moved to a new site" } };
  assert.ok(joints(newSite).every(({ status }) => status === "stale"));
  const newTimber = { ...reopened, pieces: reopened.pieces.map((piece) => piece.id === first.id
    ? { ...piece, material: "treated" as const } : piece) };
  assert.equal(joints(newTimber)[0].status, "stale");
  assert.equal(joints(newTimber)[1].status, "within");
});
