import assert from "node:assert/strict";
import { test } from "node:test";
import { buildQuestion, answerBuildQuestion } from "../src/buildQuestions";
import { connect, validate } from "../src/engine";
import { floorLoadPathAnalyses, floorLoadPathLines } from "../src/floorLoadPaths";
import { generateBuildGuide } from "../src/guide";
import { detachedInteriorLedgerEvidence, reviewInteriorLedger, saveInteriorLedger } from "../src/interiorLedgerChecks";
import { reviewInteriorLedgerScrews } from "../src/interiorLedgerScrews";
import { projectSchema, type Project } from "../src/model";
import { partLabel } from "../src/partLabels";
import { saveSdwsStrength } from "../src/sdwsStrength";
import { interiorLedgerFixture, interiorLedgerScrewFixture } from "./fixtures/interiorLedger";

test("the modeled ledger transfers explicit shear and both moment components to the backing only after evidence compares within limits", () => {
  const { project, ledger, backing, panel } = interiorLedgerFixture();
  const analysis = floorLoadPathAnalyses(project);
  const receiver = analysis.receivers.find(({ pieceId }) => pieceId === ledger.id)!;
  const comparison = analysis.interiorLedgers.get(receiver.id)!;
  assert.equal(comparison.status, "missing");
  assert.equal(comparison.geometry?.backingId, backing.id);
  assert.equal(comparison.geometry?.seats.length, 3);
  assert.deepEqual(comparison.demand, { verticalLbf: 1200, rollLbfIn: 900, inPlaneMinLbfIn: 800, inPlaneMaxLbfIn: 800 });
  assert.equal(analysis.paths.find(({ panelId }) => panelId === panel.id)?.stages.find(({ id }) => id === receiver.id)?.transfersLoad, false);
  const input = { backingId: backing.id, centeredDeadLbf: 40, verticalLbf: 1300, rollLbfIn: 920, inPlaneLbfIn: 900,
    source: "Synthetic combined ledger attachment detail", confirmedCombined: true as const };
  const underprovided = saveInteriorLedger(project, receiver, input);
  assert.equal(reviewInteriorLedger(underprovided, receiver)?.status, "exceeded");
  assert.ok(validate(underprovided).some(({ id, title }) => id === `floor-receiver-interior-ledger-${receiver.id}` && title.includes("limit exceeded")));
  const revised = saveInteriorLedger(underprovided, receiver, { ...input, rollLbfIn: 960 });
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(generateBuildGuide(revised))));
  assert.deepEqual(reopened.interiorLedgerEvidence, revised.interiorLedgerEvidence);
  const complete = floorLoadPathAnalyses(reopened);
  assert.equal(complete.interiorLedgers.get(receiver.id)?.status, "within");
  assert.equal(complete.interiorLedgers.get(receiver.id)?.demand?.rollLbfIn, 930);
  assert.equal(complete.paths.find(({ panelId }) => panelId === panel.id)?.stages.find(({ id }) => id === receiver.id)?.transfersLoad, true);
  assert.equal(complete.paths[0].stages.find(({ id }) => id.startsWith("interior-ledger-backing/"))?.status, "review");
  assert.match(floorLoadPathLines(reopened).join(" "), /1240 lbf vertical shear.*930 lbf·in roll.*800 lbf·in in-plane/);
  const question = buildQuestion(`Check interior ledger ${partLabel(reopened, ledger.id)}`)!;
  assert.equal(question.kind, "interior-ledger");
  const answer = answerBuildQuestion(reopened, question, []);
  assert.match(answer.rows?.[0].detail ?? "", /within the recorded simultaneous allowances/);
});

test("moving the backing or replacing the service case invalidates saved ledger attachment evidence", () => {
  const { project, ledger, backing } = interiorLedgerFixture();
  const receiver = floorLoadPathAnalyses(project).receivers.find(({ pieceId }) => pieceId === ledger.id)!;
  const confirmed = saveInteriorLedger(project, receiver, { backingId: backing.id, centeredDeadLbf: 25,
    verticalLbf: 1300, rollLbfIn: 960, inPlaneLbfIn: 900, source: "Synthetic attachment limits", confirmedCombined: true });
  const reattached = connect(confirmed, ledger.id, backing.id, ledger.stepId);
  assert.equal(floorLoadPathAnalyses(reattached).interiorLedgers.get(receiver.id)?.status, "stale");
  const moved: Project = { ...confirmed, pieces: confirmed.pieces.map((part) =>
    part.id === backing.id ? { ...part, position: [part.position[0] - 1, part.position[1], part.position[2]] } : part) };
  const movedAnalysis = floorLoadPathAnalyses(moved);
  assert.equal(movedAnalysis.interiorLedgers.get(receiver.id)?.status, "stale");
  assert.equal(movedAnalysis.interiorLedgers.get(receiver.id)?.ratio, undefined);
  const changedCase: Project = { ...confirmed, subfloorJoistPlans: confirmed.subfloorJoistPlans?.map((plan) =>
    ({ ...plan, load: plan.load && { ...plan.load, basis: "Replacement service loads" } })) };
  const altered = floorLoadPathAnalyses(changedCase);
  assert.equal(detachedInteriorLedgerEvidence(changedCase, altered.receivers)[0]?.caseKey, receiver.caseKey);
  assert.ok(validate(changedCase).some(({ id }) => id.startsWith("interior-ledger-detached-")));
});

test("a linked SDWS group recomputes actual screw forces and can govern despite sufficient whole-ledger allowables", () => {
  const { project, ledger, backing, plan, input } = interiorLedgerScrewFixture();
  const original = floorLoadPathAnalyses(project);
  const receiver = original.receivers.find(({ pieceId }) => pieceId === ledger.id)!;
  const shell = { backingId: backing.id, centeredDeadLbf: 0, verticalLbf: 1500, rollLbfIn: 1200, inPlaneLbfIn: 1000,
    source: "Synthetic whole attachment envelope", confirmedCombined: true as const };
  assert.equal(reviewInteriorLedger(saveInteriorLedger(project, receiver, shell), receiver)?.status, "within");
  const link = { planId: plan.id, caseName: input.cases[0].name };
  const saved = saveInteriorLedger(project, receiver, { ...shell, screws: link });
  const analysis = floorLoadPathAnalyses(saved);
  const review = analysis.interiorLedgers.get(receiver.id);
  assert.equal(review?.ratio, 0.8);
  assert.equal(review?.status, "exceeded");
  assert.equal(review?.screws?.state, "exceeded");
  assert.match(review?.screws?.lines.join(" ") ?? "", /1200 lbf maximum vertical shear.*900 lbf·in roll.*666\.67 lbf calculated shear/);
  assert.match(review?.screws?.lines.join(" ") ?? "", /demand exceeds the adjusted screw allowable/);
  assert.equal(analysis.paths[0].stages.find(({ id }) => id === receiver.id)?.transfersLoad, false);
  assert.ok(validate(saved).some(({ id }) => id === `floor-receiver-interior-ledger-${receiver.id}`));
  assert.deepEqual(projectSchema.parse(generateBuildGuide(saved)).interiorLedgerEvidence?.[0].screws, link);
});

test("ledger shear envelope handles variable seats, and an edited screw case must be reconfirmed", () => {
  const { project, ledger, backing, plan, input } = interiorLedgerScrewFixture(4, 2);
  const analysis = floorLoadPathAnalyses(project);
  const receiver = analysis.receivers.find(({ pieceId }) => pieceId === ledger.id)!;
  const geometry = analysis.interiorLedgers.get(receiver.id)!.geometry!;
  const link = { planId: plan.id, caseName: input.cases[0].name };
  const linked = saveInteriorLedger(project, receiver, { backingId: backing.id, centeredDeadLbf: 0,
    verticalLbf: 200, rollLbfIn: 200, inPlaneLbfIn: 200, source: "Synthetic combined attachment design",
    confirmedCombined: true, screws: link });
  const checked = reviewInteriorLedger(linked, receiver);
  assert.equal(checked?.status, "within");
  assert.match(checked.screws?.lines.join(" ") ?? "", /120 lbf maximum vertical shear.*90 lbf·in roll.*66\.667 lbf calculated shear/);
  const variable = reviewInteriorLedgerScrews(project, ledger.id, { ...geometry, seats: geometry.seats.map((seat) =>
    ({ ...seat, minimumForce: 0 })) }, 0, link);
  assert.match(variable.lines.join(" "), /Variable seats use a conservative shear and moment envelope.*Ledger envelope 1.*Ledger envelope 2/);
  assert.match(variable.lines.join(" "), /-720 to 800 lbf·in in-plane moment.*126\.67 lbf calculated shear/);
  const changed = saveSdwsStrength(linked, plan.id, { ...input, lateralFactor: 0.9 });
  assert.equal(reviewInteriorLedger(changed, receiver)?.status, "stale");
  const [caseInput] = input.cases;
  const weakerRoll = saveSdwsStrength(project, plan.id, { ...input, cases: [{
    ...caseInput, eccentric: { ...caseInput.eccentric!, independentMomentAllowableLbfIn: 60 },
  }] });
  const held = reviewInteriorLedgerScrews(weakerRoll, ledger.id, geometry, 0, link);
  assert.equal(held.state, "exceeded");
  assert.match(held.lines.join(" "), /Out-of-plane moment exceeds the documented independent path limit of 60/);
});

test("a shared restraint stays open when a second linked ledger uses the same compression support", () => {
  const fixture = interiorLedgerScrewFixture(4, 2);
  const peer = interiorLedgerScrewFixture(4, 2);
  const [action] = fixture.input.cases;
  const eccentric = { ...action.eccentric!, pryingCouple: {
    tensionPoint: [-48, 14.5, 0] as [number, number, number], compressionPoint: [-48, 12.5, 0] as [number, number, number],
    tensionAllowableLbf: 1000, compressionAllowableLbf: 1000, source: "Synthetic shared restraint",
    compressionBearing: { supportId: fixture.backing.id, loadedPsi: 120, supportPsi: 120 },
  } };
  const original = saveSdwsStrength(fixture.project, fixture.plan.id, { ...fixture.input, cases: [{ ...action, eccentric }] });
  const peerPlan = { ...peer.project.fastenerPlans[0], sdwsStrength: { ...peer.project.fastenerPlans[0].sdwsStrength!,
    input: { ...peer.input, cases: [{ ...peer.input.cases[0], eccentric }] } } };
  const project: Project = { ...original, pieces: [...original.pieces, {
    ...peer.ledger, stepId: fixture.ledger.stepId, position: [-47.25, 13.5, 100],
  }], fastenerPlans: [...original.fastenerPlans, peerPlan], interiorLedgerEvidence: [{
    ledgerId: peer.ledger.id, backingId: peer.backing.id, caseKey: "Previously recorded ledger case", signature: "previous",
    centeredDeadLbf: 0, verticalLbf: 200, rollLbfIn: 200, inPlaneLbfIn: 200, source: "Synthetic existing comparison",
    confirmedCombined: true, screws: { planId: peerPlan.id, caseName: peer.input.cases[0].name },
  }] };
  const analysis = floorLoadPathAnalyses(project);
  const receiver = analysis.receivers.find(({ pieceId }) => pieceId === fixture.ledger.id)!;
  const geometry = analysis.interiorLedgers.get(receiver.id)!.geometry!;
  const held = reviewInteriorLedgerScrews(project, fixture.ledger.id, geometry, 0, { planId: fixture.plan.id, caseName: action.name });
  assert.equal(held.state, "verify");
  assert.match(held.lines.join(" "), /combined ledger reactions on the shared restraint/);
});
