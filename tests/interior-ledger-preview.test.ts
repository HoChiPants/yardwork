import assert from "node:assert/strict";
import { test } from "node:test";
import { validate } from "../src/engine";
import { floorBaseConnections } from "../src/floorBaseConnections";
import { floorHangerFit, saveFloorHangerPlan } from "../src/floorHangerPlans";
import { floorLoadPathAnalyses } from "../src/floorLoadPaths";
import { fittingBaseBoards } from "../src/homeDepotTreatedLumber";
import { interiorLedgerPreviewRequest, previewInteriorLedger } from "../src/interiorLedgerPreview";
import { applyCommand, blank, part, type Piece, type Project } from "../src/model";
import { partLabel } from "../src/partLabels";
import { newWorkspaceThread } from "../src/workspaceChat";
import { workshopTurn, type WorkshopProposal } from "../src/workshopPlanning";
import { interiorLedgerFixture } from "./fixtures/interiorLedger";

function target() {
  const { project, ledger, ...parts } = interiorLedgerFixture();
  return { ...parts, project: { ...project, pieces: project.pieces.filter(({ id }) => id !== ledger.id) } };
}

function chat(project: Project, prompt: string, proposal?: WorkshopProposal, selected: string[] = []) {
  return workshopTurn({ project, prompt, proposal, selected, thread: newWorkspaceThread(prompt, []),
    stepId: project.steps[0].id, findings: validate(project), selectedSectionId: null, signal: new AbortController().signal });
}

test("Workshop drafts a ledger from the modeled joist widths and calculates its backing demand", async () => {
  const { project, panel, backing } = target();
  const prompt = `Preview a 2x2 ledger under ${partLabel(project, panel.id)} on ${partLabel(project, backing.id)} with 2 in past each end`;
  const result = await chat(project, prompt);
  assert.ok(result.proposal && !result.proposal.blocked);
  const trial = result.proposal.interiorLedgerSites?.[0]!;
  assert.equal(trial.backingId, backing.id);
  assert.equal(trial.joistIds.length, 3);
  const ledger = result.proposal.project.pieces.find(({ id }) => id === trial.ledgerId)!;
  assert.equal(ledger.material, "two-two");
  assert.deepEqual(ledger.size, [43.5, 1.5, 1.5]);
  assert.deepEqual(ledger.position, [-47.25, 14.5, 1]);
  assert.ok(result.proposal.structuralReview?.requiresReview);
  assert.ok(result.answer?.kind === "build");
  assert.match(result.answer.value.rows?.[0].detail ?? "", /1200 lbf vertical shear.*900 lbf·in roll/);
  const moved = await chat(project, "Move the selected ledger 1 inch along X", result.proposal, [ledger.id]);
  assert.match(moved.proposal?.blocked ?? "", /Restore continuous wood contact|Restore the full-width ledger seat/);
  const revised = await chat(project, prompt.replace("2x2 ledger", "2x4 ledger flat"), moved.proposal);
  assert.ok(revised.proposal && !revised.proposal.blocked);
  assert.deepEqual(revised.proposal.interiorLedgerSites?.map(({ ledgerId }) => ledgerId), [ledger.id]);
  assert.deepEqual(revised.proposal.project.pieces.find(({ id }) => id === ledger.id)?.size, [43.5, 1.5, 3.5]);
});

test("an on-edge and a flat ledger use different modeled projections, and blocked placements have no preview", () => {
  const { project, panel, backing } = target();
  const request = { target: partLabel(project, panel.id), backing: partLabel(project, backing.id), nominal: 4,
    flat: true, extensionIn: 2, replaceHangers: false };
  const trial = previewInteriorLedger(project, request);
  assert.ok(!("problem" in trial));
  assert.deepEqual(trial.ledger.size, [43.5, 1.5, 3.5]);
  const analysis = floorLoadPathAnalyses(trial.project);
  const receiver = analysis.receivers.find(({ pieceId }) => pieceId === trial.ledger.id)!;
  assert.ok(analysis.interiorLedgers.get(receiver.id)?.demand?.rollLbfIn! > 2_000);
  const onEdge = previewInteriorLedger(project, { ...request, flat: false });
  assert.ok(!("problem" in onEdge));
  assert.deepEqual(onEdge.ledger.size, [43.5, 3.5, 1.5]);
  const overrun = previewInteriorLedger(project, { ...request, extensionIn: 10 });
  assert.match(overrun.problem ?? "", /past the continuous backing/);
  const block = part("Ledger obstruction", "stud", [1.5, 3.5, 8], [-46, 14.5, 0], backing.stepId, "Floor");
  const blocked = previewInteriorLedger({ ...project, pieces: [...project.pieces, block] }, request);
  assert.match(blocked.problem ?? "", /ledger needs clearance/);
  const accidental = previewInteriorLedger(project, { ...request, target: partLabel(project,
    project.pieces.find(({ name, position }) => name === "Floor joist" && position[2] === 0)!.id), extensionIn: 21 });
  assert.match(accidental.problem ?? "", /outside the selected joists/);
  const shallow: Project = { ...project, pieces: project.pieces.map((piece): Piece => piece.id !== backing.id ? piece
    : { ...piece, position: [piece.position[0], 17, piece.position[2]], size: [piece.size[0], 3.5, piece.size[2]] }) };
  assert.match(previewInteriorLedger(shallow, { ...request, flat: false }).problem ?? "", /backing reaches 0 in/);
});

test("explicit replacement removes only the named joist end from the draft hanger schedule", () => {
  const dimensions = { type: "foundation", width: 108, depth: 48, height: 48, spacing: 16 } as const;
  const floor = applyCommand(blank("Hanger alternative"), { ...dimensions, baseStock: fittingBaseBoards(dimensions) });
  const rimIds = new Set(floorBaseConnections(floor, [])[0].rows.map(({ rim }) => rim!.id));
  const raised: Project = { ...floor, pieces: floor.pieces.map((piece): Piece => {
    const rim = rimIds.has(piece.id);
    return { ...piece, position: [piece.position[0], piece.position[1] + 8 - (rim ? 1.875 : 0), piece.position[2]],
      ...(rim && { material: "two-ten", cutStock: null, size: [piece.size[0], 9.25, piece.size[2]] }) };
  }) };
  const base = floorBaseConnections(raised, [])[0];
  const plan = { productId: "simpson-lus26z" as const, flangeReach: 1.25, checkedAt: "2026-11-20T19:00:00.000Z",
    ends: base.rows.filter((row) => !floorHangerFit(base, row, "simpson-lus26z", 1.25)).map(({ rim, joist }) =>
      ({ joistId: joist.id, rimId: rim!.id })) };
  assert.ok(plan.ends.length > 2);
  const saved: Project = saveFloorHangerPlan(raised, base.id, plan);
  const [exact, ...others] = plan.ends;
  const prompt = `Try a 2×4 ledger on edge under ${partLabel(saved, exact.joistId)} against ${partLabel(saved, exact.rimId)} with 2 inches past each end`;
  const declined = previewInteriorLedger(saved, interiorLedgerPreviewRequest(prompt)!);
  assert.match(declined.problem ?? "", /instead of the hangers/);
  const replacement = previewInteriorLedger(saved, interiorLedgerPreviewRequest(`${prompt} instead of the hangers`)!);
  assert.ok(!("problem" in replacement), replacement.problem);
  assert.equal(replacement.hangerEnds, 1);
  assert.deepEqual(replacement.project.sections[0].floorHangerPlan?.ends, others);
  assert.deepEqual(saved.sections[0].floorHangerPlan?.ends, plan.ends);
});
