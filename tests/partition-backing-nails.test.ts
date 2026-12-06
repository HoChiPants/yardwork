import assert from "node:assert/strict";
import { test } from "node:test";
import { backingNailYield } from "../src/backingNailYield";
import { guideMarkdown, validate } from "../src/engine";
import { floorServiceCaseKey } from "../src/floorReceiverLoads";
import { part, projectSchema } from "../src/model";
import { partLabel } from "../src/partLabels";
import { backingNailFindingId, compareBackingNailDemand, fitBackingNails, saveBackingNails, savedBackingNails } from "../src/partitionBackingNails";
import { backingBlockLoadId, backingPlateMarks, backingReactionForEnd, evaluateBackingBlockLoad, saveBackingBlockLoad, savedBackingBlockLoad } from "../src/partitionBackingLoads";
import type { BackingBlockLoad } from "../src/partitionBackingLoadsSchema";
import { fitPartitionFloorNails, partitionFloorFasteningId, savePartitionFloorNails } from "../src/partitionFloorFastening";
import { trialBackingNails } from "../src/partitionBackingNailsSchema";
import { backingTransferReviews, saveBackingTransfer } from "../src/partitionBackingTransfer";
import { previewPartitionFloorBacking } from "../src/partitionFloorBacking";
import { trialFloorNailLayout } from "../src/partitionFloorFasteningSchema";
import { reviewPartitions } from "../src/partitionFraming";
import { proposalRevisionChanges } from "../src/proposalStructure";
import { answerBackingNails } from "../src/structuralReview";
import { adjacentBackingFixture, floorWithBackingLoads, partitionFloorFixture } from "./fixtures/partitionFloor";

function backed(stations = [4, 20, 52, 68, 76]) {
  const { project } = partitionFloorFixture(stations);
  const candidate = previewPartitionFloorBacking(project, reviewPartitions(project)[0], trialFloorNailLayout);
  if (!candidate.project) throw Error(candidate.detail);
  return { project: candidate.project, record: candidate.project.sections[0].partitionFloorBacking![0] };
}

test("saved toe-nail rows on both sides of one joist cannot occupy the same wood", () => {
  const { project, rightId, leftId, sharedId } = adjacentBackingFixture();
  const input = { ...trialBackingNails, method: "toe-first",
    action: "lateral", demandLbf: 45, allowableLbf: 100, basis: "Synthetic complete left end allowance" } as const;
  const expected = `A nail shaft conflicts with the saved backing row ${partLabel(project, rightId)} to ${partLabel(project, sharedId)}.`;
  assert.deepEqual(fitBackingNails(project, leftId, sharedId, input).issues, [expected]);
  assert.throws(() => saveBackingNails(project, leftId, sharedId, input), /conflicts with the saved backing row/);
  assert.deepEqual(fitBackingNails(project, leftId, sharedId, { ...input, rowRiseIn: 0.05 }).issues, [expected]);
  assert.deepEqual(fitBackingNails(project, leftId, sharedId, { ...input, method: "toe-opposite" }).issues, []);
  const lifted = saveBackingNails(project, leftId, sharedId, { ...input, rowRiseIn: 0.5 });
  assert.match(guideMarkdown(lifted), /Row center 0\.5 in above the block center/);
  for (const record of lifted.sections[0].partitionFloorBacking!) {
    assert.equal(savedBackingNails(lifted, record, sharedId)?.current, true);
  }
  assert.match(answerBackingNails(project, [partLabel(project, leftId), partLabel(project, sharedId)], []).rows?.[1]?.detail ?? "", /conflicts with the saved backing row/);
});

test("the end nail and bottom plate layouts each hold a shaft conflict regardless of which plan was saved first", () => {
  const { project, record, floorLoad } = floorWithBackingLoads();
  const { blockId, joistIds: [joistId] } = record;
  const raised = { ...savedBackingNails(project, record, joistId)!.input, rowRiseIn: 2.75, count: 1 };
  const floorInput = { ...trialFloorNailLayout, basis: "Synthetic reference for this plate row" };
  const wall = (p = project) => reviewPartitions(p)[0];
  const plateFirst = savePartitionFloorNails(project, wall(), floorInput);
  assert.match(fitBackingNails(plateFirst, blockId, joistId, raised).issues.join(" "), /saved P\d+ bottom plate nail at 20\.32812 in/);
  assert.throws(() => saveBackingNails(plateFirst, blockId, joistId, raised), /bottom plate nail/);
  const clearance = saveBackingNails(plateFirst, blockId, joistId, { ...raised, rowRiseIn: 1.75 });
  assert.ok(fitPartitionFloorNails(clearance, wall(clearance), floorInput).signature);

  const backingFirst = saveBackingNails(project, blockId, joistId, raised);
  const blocked = fitPartitionFloorNails(backingFirst, wall(backingFirst), floorInput);
  assert.equal(blocked.blockedByBacking, true);
  assert.equal(blocked.marks, undefined);
  assert.throws(() => savePartitionFloorNails(backingFirst, wall(backingFirst), floorInput), /conflicts with the saved backing row/);
  const legacy = { ...backingFirst, sections: backingFirst.sections.map((section) => section.id === wall().section.id
    ? { ...section, partitionFloorFastening: plateFirst.sections[0].partitionFloorFastening } : section) };
  const issues = validate(legacy);
  assert.match(issues.find(({ id }) => id === partitionFloorFasteningId(wall().section.id))?.detail ?? "", /conflicts with the saved backing row/);
  assert.match(issues.find(({ id }) => id === backingNailFindingId(blockId, joistId))?.detail ?? "", /conflicts with the saved .*bottom plate nail/);
  const routed = saveBackingTransfer(legacy, blockId, { caseKey: floorServiceCaseKey(floorLoad),
    basis: "Supplemental fixture load", uniformKind: "dead", pointKinds: ["live"],
    restraint: record.joistIds.map((id) => ({ joistId: id, allowableLbfIn: 100, basis: "Synthetic restraint for each end" })) });
  const [transfer] = backingTransferReviews(routed);
  assert.equal(transfer.status, "review");
  assert.match(transfer.ends[0].issues.join(" "), /conflicts with the saved .*bottom plate nail/);
});

test("backing nail routes compare end-grain entry, toe-nail penetration, breakthrough and tool access", () => {
  const { project, record } = backed();
  const { blockId, joistIds: [joistId] } = record;
  const end = fitBackingNails(project, blockId, joistId, trialBackingNails);
  assert.deepEqual(end.issues, []);
  assert.equal(end.headId, joistId);
  assert.equal(end.receiverId, blockId);
  assert.equal(end.marks.length, 2);
  assert.ok(end.marks.every(({ penetration }) => Math.abs(penetration - 1) < 1e-8));

  const toeLayout = { ...trialBackingNails, method: "toe-first" } as const;
  const toe = fitBackingNails(project, blockId, joistId, toeLayout);
  assert.deepEqual(toe.issues, []);
  assert.equal(toe.receiverId, joistId);
  assert.ok(toe.marks.every(({ penetration }) => Math.abs(penetration - (2.5 - (2.5 / 3) / Math.cos(Math.PI / 6))) < 1e-8));
  const tooLong = fitBackingNails(project, blockId, joistId, { ...toeLayout, nail: "16d-common" });
  assert.ok(tooLong.issues.some((issue) => issue.includes("far receiver face")));

  const obstacle = part("Existing joist-side backing", "stud", [1, 5, 1.5], [17.5, 3.625, 0], project.steps[0].id, "Floor");
  const possible = { ...project, pieces: [...project.pieces, obstacle] };
  assert.match(fitBackingNails(possible, blockId, joistId, trialBackingNails).issues.join(" "), /blocked straight approach/);
  assert.deepEqual(fitBackingNails(possible, blockId, joistId, toeLayout).issues, []);
});

test("the single-shear model reproduces the reference yield value and uses the actual nail grip", () => {
  const input = { blockGravity: 0.50, joistGravity: 0.50, dowelYieldPsi: 100_000, otherFactors: 1 };
  const marks = Array.from({ length: 2 }, () => ({ sideBearingIn: 1.5, penetration: 1.31 }));
  const standard = backingNailYield(trialBackingNails, { issues: [], marks }, input)!;
  // 2018 NDS Table 12N, .131 in nail, 1-1/2 in side, 10D penetration, G = .50.
  assert.equal(Math.round(standard.nails[0].referenceLbf), 97);
  assert.equal(standard.nails[0].mode, "IV");
  assert.ok(Math.abs(standard.nails[0].mainBearingIn - 1.179) < 1e-8);
  assert.equal(standard.methodFactor, 0.67);
  const thinner = backingNailYield(trialBackingNails, { issues: [], marks: marks.map((mark) => ({ ...mark, sideBearingIn: 0.75 })) }, input)!;
  assert.equal(Math.round(thinner.nails[0].referenceLbf), 90);
  assert.equal(thinner.nails[0].mode, "IIIs");
  assert.equal(backingNailYield(trialBackingNails, { issues: [], marks: marks.map((mark) => ({ ...mark, penetration: 0.78 })) }, input), undefined);

  const { project, record: { blockId, joistIds: [joistId] } } = backed();
  const layout = { ...trialBackingNails, method: "toe-first" } as const;
  const toe = backingNailYield(layout, fitBackingNails(project, blockId, joistId, layout), input)!;
  assert.equal(toe.methodFactor, 0.83);
  assert.ok(Math.abs(toe.nails[0].sideBearingIn - 2.5 / 3) < 1e-8);
  assert.ok(Math.abs(toe.nails[0].mainBearingIn - (2.5 - (2.5 / 3) / Math.cos(Math.PI / 6) - 0.131)) < 1e-8);
});

test("a close backing nail row needs larger pitch, a compliant pilot, or a project placement detail", () => {
  const { project, record: { blockId, joistIds: [joistId] } } = backed();
  const input = { ...trialBackingNails, spacingIn: 1, action: "lateral", demandLbf: 70, allowableLbf: 100,
    basis: "Synthetic allowable for the complete connection" } as const;
  const dryFit = fitBackingNails(project, blockId, joistId, input);
  assert.deepEqual(dryFit.issues, []);
  assert.deepEqual(dryFit.placement, { edge: 0.75, minimumEdge: 0.3275, pitch: 1, minimumPitch: 1.31, below: true });
  assert.equal(compareBackingNailDemand(input, dryFit).state, "hold");
  assert.throws(() => saveBackingNails(project, blockId, joistId, input), /project-specific placement detail/);

  const pilot = { diameterIn: 0.1, blockGravity: 0.65, joistGravity: 0.6 };
  assert.match(fitBackingNails(project, blockId, joistId, { ...input, pilot }).issues[0], /exceeds the 0.09825 in NDS limit/);
  const prebored = { ...input, method: "toe-first", pilot } as const;
  const fit = fitBackingNails(project, blockId, joistId, prebored);
  assert.deepEqual(fit.issues, []);
  assert.equal(fit.placement?.minimumPitch, 0.655);
  assert.equal(fit.placement?.below, false);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveBackingNails(project, blockId, joistId, prebored))));
  assert.equal(savedBackingNails(saved, saved.sections[0].partitionFloorBacking![0], joistId)?.current, true);
  assert.match(guideMarkdown(saved), /1 in across-grain pitch versus 0\.655 in recommended.*0\.1 in pilot/);

  const alternate = saveBackingNails(project, blockId, joistId, { ...input, placementBasis: "Synthetic connection-specific placement detail" });
  assert.match(guideMarkdown(alternate), /Project-specific placement detail.*Below the placement recommendation/s);
});

test("a saved backing end compares its documented load and reopening detects lost working access", () => {
  const { project, record } = backed();
  const { blockId, joistIds: [joistId] } = record;
  const plan = { ...trialBackingNails, action: "lateral", demandLbf: 70, allowableLbf: 100,
    basis: "Synthetic adjusted allowable for the complete end-nail connection" } as const;
  assert.equal(compareBackingNailDemand({ ...plan, action: "withdrawal" }).state, "hold");
  assert.throws(() => saveBackingNails(project, blockId, joistId, { ...plan, action: "withdrawal" }), /load direction/);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveBackingNails(project, blockId, joistId, plan))));
  const current = saved.sections[0].partitionFloorBacking![0];
  assert.equal(savedBackingNails(saved, current, joistId)?.current, true);
  assert.match(guideMarkdown(saved), /70 lbf lateral demand versus 100 lbf adjusted allowable.*70% used/);
  assert.match(answerBackingNails(saved, [partLabel(saved, joistId), partLabel(saved, blockId)], []).detail, /70% used/);

  const overloaded = saveBackingNails(saved, blockId, joistId, { ...plan, demandLbf: 125 });
  const findingId = backingNailFindingId(blockId, joistId);
  assert.match(validate(overloaded).find(({ id }) => id === findingId)?.detail ?? "", /125% used/);
  const blocker = part("Service backing", "stud", [1, 5, 1.5], [17.5, 3.625, 0], project.steps[0].id, "Floor");
  const revised = { ...saved, pieces: [...saved.pieces, blocker] };
  assert.equal(savedBackingNails(revised, current, joistId)?.current, false);
  assert.ok(proposalRevisionChanges(saved, revised).partitions.some(({ findingId: id }) => id === findingId));
  assert.match(guideMarkdown(revised), /Recheck the saved backing nails/);
  assert.doesNotMatch(guideMarkdown(revised), /70 lbf lateral demand versus 100 lbf/);
});

test("eccentric concurrent block loads calculate end reactions and drive a linked nail comparison", () => {
  const { project, record } = backed();
  const { blockId, joistIds: [nearId, farId] } = record;
  const input: BackingBlockLoad = { name: "Service", basis: "Synthetic complete vertical service case", uniformLbf: 10,
    points: [{ from: "block-end", stationIn: 7.625, direction: "down", forceLbf: 90 }],
    section: { bendingPsi: 100, shearPsi: 50, basis: "Synthetic adjusted values" } };
  const result = evaluateBackingBlockLoad(project, record, input);
  assert.ok(result.reactions);
  assert.equal(result.block.span, 30.5);
  assert.deepEqual(result.reactions, [{ joistId: nearId, demandLbf: 72.5, direction: "up" }, { joistId: farId, demandLbf: 27.5, direction: "up" }]);
  assert.ok(Math.abs(result.moment - 543.28125) < 1e-7);
  assert.equal(result.exceeded, false);

  let saved = saveBackingBlockLoad(project, blockId, input);
  const reaction = backingReactionForEnd(saved, saved.sections[0].partitionFloorBacking![0], nearId)!;
  saved = saveBackingNails(saved, blockId, nearId, { ...trialBackingNails, action: "lateral", demandLbf: 1, allowableLbf: 90,
    basis: "Synthetic design for upward reaction at the first end", blockReaction: { basisSignature: reaction.basisSignature, direction: reaction.direction } });
  assert.equal(saved.sections[0].partitionFloorBacking![0].endNails![0].input.demandLbf, 72.5);
  assert.match(guideMarkdown(saved), /72.5 lbf lateral demand versus 90 lbf adjusted allowable/);

  const larger = saveBackingBlockLoad(saved, blockId, { ...input, points: [{ ...input.points[0], forceLbf: 120 }],
    section: { bendingPsi: 30, shearPsi: 50, basis: "Synthetic adjusted values" } });
  const updated = savedBackingNails(larger, larger.sections[0].partitionFloorBacking![0], nearId)!;
  assert.equal(updated.current, true);
  assert.equal(updated.input.demandLbf, 95);
  assert.equal(updated.load.state, "exceeded");
  assert.ok(validate(larger).some(({ id }) => id === backingBlockLoadId(blockId)));
  assert.ok(proposalRevisionChanges(saved, larger).partitions.some(({ findingId, priority }) => findingId === backingNailFindingId(blockId, nearId) && priority === "exceeded"));

  const reversed = saveBackingBlockLoad(saved, blockId, { ...input, points: [{ ...input.points[0], direction: "up" }] });
  assert.equal(savedBackingNails(reversed, reversed.sections[0].partitionFloorBacking![0], nearId)?.current, false);
});

test("a load can use a saved nail station centered on the block and holds if the row moves off center", () => {
  const { project, record } = backed();
  const floorInput = { ...trialFloorNailLayout, basis: "Synthetic backed position" };
  const floor = savePartitionFloorNails(project, reviewPartitions(project)[0], floorInput);
  const mark = backingPlateMarks(floor, record).marks[0];
  assert.ok(mark);
  const input: BackingBlockLoad = { name: "Plate transfer", basis: "Synthetic load at an actual plate mark", uniformLbf: 0,
    points: [{ from: "plate-mark", stationIn: mark.plateIn, direction: "down", forceLbf: 100 }] };
  const saved = saveBackingBlockLoad(floor, record.blockId, input);
  const stored = saved.sections[0].partitionFloorBacking![0];
  const load = savedBackingBlockLoad(saved, stored)!;
  assert.equal(load.current, true);
  assert.ok(Math.abs(load.result.reactions![1].demandLbf - 100 * mark.blockIn / 30.5) < 1e-7);
  const offset = savePartitionFloorNails(saved, reviewPartitions(saved)[0], { ...floorInput, offsetIn: 0.1 });
  assert.equal(savedBackingBlockLoad(offset, stored)?.current, false);
  assert.match(guideMarkdown(offset), /Reconfirm the saved block load case/);
});
