import assert from "node:assert/strict";
import test from "node:test";
import { addAduGap, reviewAduGaps, saveAduGap } from "../src/aduGaps";
import { aduUtilityRecordId, blankAduUtilities, reviewAduUtilities, saveAduUtilities } from "../src/aduUtilities";
import { addAduWorkflow, detachedAduStarter, reopenAduEvidence, reviewAduWorkflow, saveAduDrawingRevision, saveAduEvidence } from "../src/aduWorkflow";
import { guideMarkdown } from "../src/engine";
import { generateBuildGuide } from "../src/guide";
import { part, projectSchema, uid, type Project, type V3 } from "../src/model";
import { readProjectImports } from "../src/projectImport";
import { projectRoughInRecords } from "../src/roughInRecords";
import { kitchenetteWithSupplies } from "./helpers/plumbingRoughIn";

function configure(project: Project) {
  const draft = addAduWorkflow(project);
  return saveAduDrawingRevision({ ...draft, projectCode: {
    ...draft.projectCode!, region: "utah", projectDate: "2026-12-01", siteReference: "Example parcel",
    buildingAuthority: "Example building department", codePath: "irc",
  } }, "Drawing set A");
}

function recordNext(project: Project) {
  const next = reviewAduWorkflow(project)?.next;
  assert.ok(next);
  return saveAduEvidence(project, next.id, `Test reference for ${next.id}`, next.basis, "2026-12-01T12:00:00Z");
}

test("ADU holds progress until inputs and ordered evidence are recorded and reopened", async () => {
  const starter = projectSchema.parse(detachedAduStarter());
  assert.ok(reviewAduWorkflow(starter)?.next?.blocker);
  assert.throws(() => recordNext(starter), /parcel reference/);
  const configured = configure(starter);
  assert.throws(() => saveAduEvidence(configured, "permit", "test", "unused"), /earlier ADU milestone/);
  assert.throws(() => saveAduEvidence(configured, "site", "test", "stale"), /project changed/);
  const withBuildingModel = { ...configured, pieces: [part("Example part", "stud", [1.5, 3.5, 48], [0, 24, 0], configured.steps[0].id, "Example")] };
  let finished = withBuildingModel;
  for (let i = 0; i < 14; i++) finished = recordNext(finished);
  assert.equal(reviewAduWorkflow(finished)?.next, undefined);
  const exported = generateBuildGuide(finished);
  assert.equal(reviewAduWorkflow(exported)?.next, undefined);
  const { candidates } = await readProjectImports([new File([JSON.stringify(exported)], "adu.yardwork.json")]);
  assert.equal(reviewAduWorkflow(candidates[0].project)?.next, undefined);
  assert.equal(reviewAduWorkflow({ ...finished, notes: "Field note only" })?.next, undefined);
  const revised = saveAduDrawingRevision(finished, "Drawing set B");
  assert.equal(reviewAduWorkflow(revised)?.next?.id, "building");
  assert.equal(reviewAduWorkflow(revised)?.rows.at(-1)?.state, "waiting");
  const moved = { ...finished, pieces: [{ ...finished.pieces[0], position: [2, 24, 0] as V3 }] };
  assert.equal(reviewAduWorkflow(moved)?.next?.state, "recheck");
  const reopened = reopenAduEvidence(finished, "rough-in");
  assert.equal(reviewAduWorkflow(reopened)?.next?.saved?.reference, "Test reference for rough-in");
  assert.equal(reviewAduWorkflow(reopened)?.rows.at(-1)?.state, "waiting");
});

test("a saved conflict between modeled trades holds coordination", () => {
  const { project, hotRun } = kitchenetteWithSupplies();
  const [x, y, z] = project.pieces.find(({ id }) => id === hotRun.pipeId)!.position;
  const circuit = { id: uid(), name: "Kitchen branch" };
  const from = { id: uid(), label: "Left device", kind: "receptacle" as const, position: [x - 3, y, z] as V3 };
  const to = { id: uid(), label: "Right device", kind: "switch" as const, position: [x + 3, y, z] as V3 };
  let draft = configure(projectSchema.parse({ ...project, electricalRoughIn: {
    devices: [from, to], circuits: [circuit], fieldReviews: [], routes: [{
      id: uid(), label: "Crossing", circuitId: circuit.id, waypoints: [], cable: "Measured jacket", diameter: 0.25, allowance: 0,
      endpoints: [from, to].map(({ id, position }) => ({ deviceId: id, position })),
    }],
  } }));
  for (let i = 0; i < 7; i++) draft = recordNext(draft);
  const review = reviewAduWorkflow(draft)!;
  assert.equal(review.next?.id, "coordination");
  assert.ok(review.clashes.some(({ routeKeys }) => routeKeys.length === 2));
  assert.throws(() => recordNext(draft), /modeled rough-in/);
});

test("ADU tracking keeps custom gaps, material sources and open statuses in project and guide exports", () => {
  const project = addAduGap(detachedAduStarter(), "Drainage easement drawing");
  const item = project.aduWorkflow!.customGaps![0];
  assert.throws(() => saveAduGap(project, item.id, { status: "recorded", note: "" }), /source or reason/);
  const tracked = projectSchema.parse(saveAduGap(project, item.id, { status: "in-progress", note: "Awaiting **survey**" }));
  assert.equal(reviewAduGaps(tracked.aduWorkflow!).at(-1)?.items[0].progress.status, "in-progress");
  const guide = guideMarkdown(tracked);
  assert.match(guide, /ADU missing inputs and materials/);
  assert.match(guide, /Framing and connectors schedule\*\* · Open/);
  assert.ok(guide.includes("**Drainage easement drawing** · In progress. Awaiting \\*\\*survey\\*\\*"));
});

test("assumed utilities retain open inputs and known shortfalls hold the utility milestone", () => {
  let project = configure(detachedAduStarter());
  assert.ok(Object.values(project.aduWorkflow!.utilities!).every(({ basis, point }) => basis === "assumed" && !point));
  project = recordNext(project);
  const withEvidence = recordNext(project);
  const utilities = blankAduUtilities("assumed");
  utilities.power = { basis: "drawing", point: [24, 36, 0], availableAmps: 80, designAmps: 90, reference: "Service drawing E1" };
  utilities.water = { basis: "field", point: [48, -12, 0], pipeSize: 1, designFlowGpm: 8, residualPsi: 0, minimumPsi: 30, reference: "Tested at design flow" };
  utilities.sewer = { basis: "field", point: [72, -23, 0], pipeSize: 4, startInvert: -20, horizontalFeet: 40,
    designSlope: 0.125, reference: "Surveyed connection" };
  assert.throws(() => saveAduUtilities(project, { ...utilities, water: { ...utilities.water, reference: "" } }), /source reference/);
  const checked = projectSchema.parse(saveAduUtilities(withEvidence, utilities));
  const review = reviewAduWorkflow(checked)!;
  assert.equal(review.rows[0].state, "recorded");
  assert.equal(review.next?.id, "utilities");
  assert.equal(review.next?.state, "recheck");
  assert.equal(review.utilities.shortfalls.length, 3);
  assert.match(review.next?.blocker ?? "", /3 in available · 5 in required/);
  assert.throws(() => recordNext(checked), /shortfalls/);
  const marker = projectRoughInRecords(checked).find(({ id }) => id === aduUtilityRecordId("sewer"));
  assert.deepEqual(marker?.geometry, [{ kind: "point", position: [72, -23, 0] }]);
  assert.ok(review.tradeCounts.every(({ count }) => count === 0));
  assert.match(guideMarkdown(checked), /Sanitary sewer outlet\*\*|Gravity sewer fall/);
  const fixed = saveAduUtilities(checked, {
    ...utilities, power: { ...utilities.power, availableAmps: 100 }, water: { ...utilities.water, residualPsi: 30 },
    sewer: { ...utilities.sewer, point: [72, -25, 0] },
  });
  assert.deepEqual(reviewAduUtilities(fixed.aduWorkflow!.utilities).shortfalls, []);
  assert.equal(reviewAduWorkflow(recordNext(fixed))?.next?.id, "building");
});
