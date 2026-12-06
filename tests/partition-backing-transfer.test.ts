import assert from "node:assert/strict";
import { test } from "node:test";
import { guideMarkdown, validate } from "../src/engine";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { saveFloorHangerCapacity, saveFloorHangerPlan } from "../src/floorHangerPlans";
import { addPartitionReactions } from "../src/floorJoistElastic";
import { floorJoistDemand } from "../src/floorJoistLoads";
import { saveFloorJoistUplift } from "../src/floorJoistUplift";
import { floorLoadPathAnalyses } from "../src/floorLoadPaths";
import { floorReceiverLoadReviews, floorServiceCaseKey } from "../src/floorReceiverLoads";
import { projectSchema } from "../src/model";
import { partLabel } from "../src/partLabels";
import { saveBackingBlockLoad } from "../src/partitionBackingLoads";
import type { BackingJoistTransferInput } from "../src/partitionBackingLoadsSchema";
import { saveBackingNails, savedBackingNails } from "../src/partitionBackingNails";
import { backingTransferId, backingTransferReviews, saveBackingTransfer, saveSharedBackingRestraint } from "../src/partitionBackingTransfer";
import { saveSubfloorJoists, subfloorJoistReviews } from "../src/subfloorJoists";
import { floorWithBackingLoads, hangerReversalFixture, sharedBackingRestraintFixture } from "./fixtures/partitionFloor";

function transferFixture() {
  const setup = floorWithBackingLoads();
  const input: BackingJoistTransferInput = { caseKey: floorServiceCaseKey(setup.floorLoad), basis: "Load additional to the floor area loading",
    uniformKind: "dead", pointKinds: ["live"], restraint: setup.record.joistIds.map((joistId) => ({
      joistId, allowableLbfIn: 60, basis: "Synthetic local restraint for this connection",
    })) };
  return { ...setup, input };
}

test("opposing blocks share one directional restraint across the partial live loading envelope", () => {
  const { project, leftId, rightId, sharedId, leftLoad } = sharedBackingRestraintFixture();
  const cases = backingTransferReviews(project);
  const shared = cases[0].ends.find(({ joistId }) => joistId === sharedId)!.shared!;
  assert.deepEqual(shared.blockIds, [leftId, rightId].sort());
  assert.equal(shared.state, "inputs");
  assert.deepEqual([shared.dead, shared.concurrent, shared.clockwise, shared.counterclockwise], [0, 0, 50.625, 50.625]);
  assert.ok(cases.every(({ status }) => status === "review"));
  assert.match(guideMarkdown(project), /0 lbf·in with all live load.*50\.625 lbf·in clockwise and 50\.625 lbf·in counterclockwise/);
  const low = { clockwiseLbfIn: 50, counterclockwiseLbfIn: 60, basis: "Synthetic shared restraint in each direction" };
  const exceeded = saveSharedBackingRestraint(project, shared.id, low);
  assert.ok(backingTransferReviews(exceeded).every(({ status }) => status === "exceeded"));
  assert.ok(subfloorJoistReviews(exceeded)[0].rows.find(({ id }) => id === sharedId)?.backingHold);

  const current = projectSchema.parse(JSON.parse(JSON.stringify(saveSharedBackingRestraint(project, shared.id, { ...low, clockwiseLbfIn: 55 }))));
  assert.ok(backingTransferReviews(current).every(({ status }) => status === "ready"));
  assert.equal(current.sharedBackingRestraints?.length, 1);
  const row = subfloorJoistReviews(current)[0].rows.find(({ id }) => id === sharedId)!;
  assert.equal(row.reactionHold, undefined);
  assert.equal(row.demand?.wallPoints?.length, 2);
  assert.equal(row.demand?.wallPoints?.reduce((sum, { deadLbf, liveLbf }) => sum + deadLbf + liveLbf, 0), 145);
  const heavier = saveBackingBlockLoad(current, leftId, { ...leftLoad, points: [{ ...leftLoad.points[0], forceLbf: 180 }] });
  const changed = backingTransferReviews(heavier)[0].ends.find(({ joistId }) => joistId === sharedId)!.shared!;
  assert.equal(changed.signature, shared.signature);
  assert.equal(changed.clockwise, 67.5);
  assert.equal(changed.concurrent, 16.875);
  assert.equal(changed.state, "exceeded");

  let moved = { ...current, pieces: current.pieces.map((piece) => [leftId, rightId].includes(piece.id)
    ? { ...piece, position: [piece.position[0], piece.position[1], 1] as typeof piece.position } : piece) };
  for (const record of current.sections[0].partitionFloorBacking!) {
    moved = saveBackingBlockLoad(moved, record.blockId, record.load!.input);
    moved = saveBackingTransfer(moved, record.blockId, record.transfer!.input);
  }
  const shifted = backingTransferReviews(moved)[0].ends.find(({ joistId }) => joistId === sharedId)!.shared!;
  assert.equal(shifted.id, shared.id);
  assert.notEqual(shifted.signature, shared.signature);
  assert.equal(shifted.state, "stale");
});

test("partial backing live loading can lift the shared joist and hold its downstream reactions", () => {
  const { project, sharedId } = sharedBackingRestraintFixture("up");
  const group = backingTransferReviews(project)[0].ends.find(({ joistId }) => joistId === sharedId)!.shared!;
  const linked = saveSharedBackingRestraint(project, group.id, { clockwiseLbfIn: 200, counterclockwiseLbfIn: 200,
    basis: "Synthetic shared restraint capacities" });
  assert.ok(backingTransferReviews(linked).every(({ status }) => status === "ready"));
  const reviews = subfloorJoistReviews(linked);
  const row = reviews[0].rows.find(({ id }) => id === sharedId)!;
  assert.equal(row.backingHold, true);
  const allLive = 10 * 32 * 32 / 144 / 2 + (5 + 67.5 - 82.5) / 2;
  assert.ok(allLive > 0);
  assert.ok(row.demand!.ends.every(({ minimumForce }) => Math.abs(minimumForce! - (allLive - 67.5 / 2)) < 1e-8));
  assert.ok(floorReceiverLoadReviews(linked, reviews).every(({ heldJoistIds }) => heldJoistIds?.includes(sharedId)));
  assert.match(guideMarkdown(linked), /Up to 3\.19 lbf uplift from this joist/);
});

test("current joist ties release signed beam reactions only after all required seats have enough capacity", () => {
  const { project, sharedId } = sharedBackingRestraintFixture("up");
  const group = backingTransferReviews(project)[0].ends.find(({ joistId }) => joistId === sharedId)!.shared!;
  const linked = saveSharedBackingRestraint(project, group.id, { clockwiseLbfIn: 200, counterclockwiseLbfIn: 200,
    basis: "Synthetic shared restraint capacities" });
  const ties = (p: typeof linked) => subfloorJoistReviews(p)[0].rows.flatMap(({ uplift }) => uplift ?? []);
  const required = ties(linked);
  assert.equal(required.length, 4);
  assert.ok(required.every(({ state }) => state === "missing"));
  const shared = required.find(({ joistId }) => joistId === sharedId)!;
  const input = { allowableLbf: 10, source: "Synthetic installed tie detail", engagesAtSeat: true as const };
  let checked = saveFloorJoistUplift(linked, subfloorJoistReviews(linked)[0], shared.key, { ...input, allowableLbf: 2 });
  assert.equal(ties(checked).find(({ key }) => key === shared.key)?.state, "exceeded");
  assert.ok(floorReceiverLoadReviews(checked, subfloorJoistReviews(checked)).every(({ solution }) => !solution));
  for (const { key } of required) checked = saveFloorJoistUplift(checked, subfloorJoistReviews(checked)[0], key, input);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(checked)));
  const reviews = subfloorJoistReviews(reopened);
  assert.ok(reviews[0].rows.every(({ reactionHold }) => reactionHold === undefined));
  assert.ok(ties(reopened).every(({ state }) => state === "within"));
  const receivers = floorReceiverLoadReviews(reopened, reviews);
  assert.equal(receivers.length, 2);
  for (const receiver of receivers) {
    const point = receiver.solution!.points.find(({ joistId }) => joistId === sharedId)!;
    assert.ok(Math.abs(point.minimumForce! - (-3.194444444444443)) < 1e-8);
  }
  const path = floorLoadPathAnalyses(reopened).paths[0];
  assert.equal(path.stages.find(({ id }) => id === `joist-uplift/${shared.key}`)?.status, "matched");
  assert.match(guideMarkdown(reopened), /-3\.19–[\d.]+ lbf by wood seat and documented uplift tie/);
  const beam = reopened.pieces.find(({ id }) => id === shared.supportId)!;
  const moved = { ...reopened, pieces: reopened.pieces.map((piece) => piece.id === beam.id
    ? { ...beam, position: [beam.position[0] + 0.25, beam.position[1], beam.position[2]] as typeof beam.position } : piece) };
  assert.equal(ties(moved).find(({ key }) => key === shared.key)?.state, "stale");
  assert.ok(floorReceiverLoadReviews(moved, subfloorJoistReviews(moved)).every(({ solution }) => !solution));
});

test("a reversing hanger transfers signed reactions only with its current upward and downward allowables", () => {
  const { project, sharedId, sectionId, sheet, floorLoad } = hangerReversalFixture();
  const review = (model = project) => subfloorJoistReviews(model)[0];
  const ties = (model = project) => review(model).rows.flatMap(({ uplift }) => uplift ?? []);
  const required = ties();
  assert.equal(required.length, 2);
  assert.ok(required.every(({ state, hanger }) => state === "missing" && hanger?.model === "LUS28Z"));
  const [first, far] = required;
  const gravityOnly = saveFloorHangerCapacity(project, sectionId, `${first.supportId}/${first.joistId}`,
    { source: "esr-3096-table-20", basis: "Synthetic downward schedule", confirmed: true });
  assert.equal(ties(gravityOnly)[0].state, "missing");
  const input = { allowableLbf: 10, hangerDownwardLbf: 250, source: "Synthetic direction-specific allowable and duration basis", engagesAtSeat: true as const };
  const save = (model: typeof project, key: string, values = input) => saveFloorJoistUplift(model, review(model), key, values);
  assert.throws(() => saveFloorJoistUplift(gravityOnly, review(gravityOnly), first.key,
    { allowableLbf: 10, source: input.source, engagesAtSeat: true }), /downward allowable/);
  const lowUp = save(gravityOnly, first.key, { ...input, allowableLbf: 3 });
  assert.equal(ties(lowUp)[0].state, "exceeded");
  assert.match(ties(lowUp)[0].detail, /upward reaction exceeds/);
  const lowDown = save(lowUp, first.key, { ...input, hangerDownwardLbf: 200 });
  assert.match(ties(lowDown)[0].detail, /downward reaction exceeds/);
  const half = save(lowDown, first.key);
  assert.ok(floorReceiverLoadReviews(half, [review(half)]).every(({ solution }) => !solution));
  const checked = projectSchema.parse(JSON.parse(JSON.stringify(save(half, far.key))));
  assert.ok(ties(checked).every(({ state }) => state === "within"));
  const receivers = floorReceiverLoadReviews(checked, [review(checked)]);
  assert.equal(receivers.length, 2);
  for (const receiver of receivers) {
    const point = receiver.solution!.points.find(({ joistId }) => joistId === sharedId)!;
    assert.equal(point.kind, "hanger");
    assert.ok(Math.abs(point.minimumForce! + 3.19444444444444) < 1e-8);
    assert.ok(Math.abs(point.force - 214.02777777777777) < 1e-8);
  }
  assert.match(guideMarkdown(checked), /-3\.19–214\.03 lbf by hanger with documented directional allowables/);
  assert.match(guideMarkdown(checked), /214\.03 lbf peak downward reaction · 250 lbf documented downward allowable/);
  const answer = answerBuildQuestion(checked, buildQuestion(`Check hanger uplift for ${partLabel(checked, sharedId)}`)!, []);
  assert.equal(answer.rows?.length, 2);
  assert.ok(answer.rows?.every(({ detail }) => /recorded directional hanger allowables/.test(detail)));

  const plan = checked.sections.find(({ id }) => id === sectionId)!.floorHangerPlan!;
  const reconfigured = saveFloorHangerPlan(checked, sectionId, { ...plan, headerFastener: "SD9212" });
  assert.ok(ties(reconfigured).every(({ state }) => state === "stale"));
  assert.ok(floorReceiverLoadReviews(reconfigured, [review(reconfigured)]).every(({ solution }) => !solution));
  const differentDuration = saveSubfloorJoists(checked, sheet.id, { load: { ...floorLoad, normalDuration: undefined } });
  assert.ok(ties(differentDuration).every(({ state }) => state === "stale"));
});

test("backing loads reach both joist stations and supporting members after both connection checks", () => {
  const { project, record: { blockId, joistIds }, rails, input, blockLoad, floorLoad, sheet } = transferFixture();
  const checkedRows = (p = project) => subfloorJoistReviews(p)[0].rows.filter(({ id }) => joistIds.includes(id));
  const unlinked = checkedRows();
  assert.equal(unlinked.length, 2);
  assert.ok(unlinked.every(({ demand, backingHold }) => demand && backingHold));
  const pending = saveBackingTransfer(project, blockId, { ...input, restraint: [] });
  assert.equal(backingTransferReviews(pending)[0].status, "review");
  assert.ok(checkedRows(pending).every(({ backingHold }) => backingHold));
  assert.ok(validate(pending).some(({ id }) => id === backingTransferId(blockId)));

  const linked = projectSchema.parse(JSON.parse(JSON.stringify(saveBackingTransfer(pending, blockId, input))));
  const [transfer] = backingTransferReviews(linked);
  assert.equal(transfer.status, "ready");
  assert.ok(transfer.ends.every(({ point }) => Math.abs(point.station - 16) < 1e-8));
  assert.deepEqual(transfer.ends.map(({ point, torqueLbfIn }) => [point.deadLbf, point.liveLbf, torqueLbfIn]),
    [[5, 67.5, 54.375], [5, 22.5, 20.625]]);
  for (const [index, joistId] of joistIds.entries()) {
    const before = unlinked.find(({ id }) => id === joistId)!;
    const row = checkedRows(linked).find(({ id }) => id === joistId)!;
    const point = transfer.ends[index].point;
    assert.equal(row.reactionHold, undefined);
    assert.deepEqual(row.demand?.wallPoints, [point]);
    assert.ok(Math.abs(row.demand!.total - before.demand!.total - point.deadLbf - point.liveLbf) < 1e-8);
  }
  const baseline = saveBackingBlockLoad(project, blockId, null);
  const beforeReceivers = floorReceiverLoadReviews(baseline, subfloorJoistReviews(baseline));
  const receivers = floorReceiverLoadReviews(linked, subfloorJoistReviews(linked));
  assert.deepEqual(receivers.map(({ pieceId }) => pieceId).sort(), rails.map(({ id }) => id).sort());
  for (const receiver of receivers) {
    const before = beforeReceivers.find(({ pieceId }) => pieceId === receiver.pieceId)!;
    assert.ok(receiver.solution && before.solution);
    assert.ok(Math.abs(receiver.solution.effects.total - before.solution.effects.total - 50) < 1e-8);
  }
  assert.equal(floorLoadPathAnalyses(linked).paths[0].stages.find(({ id }) => id === `backing/${blockId}`)?.status, "matched");
  assert.match(guideMarkdown(linked), /54\.375 lbf·in peak local torsional demand from this block\. 60 lbf·in adjusted allowable/);

  const exceeded = saveBackingBlockLoad(linked, blockId, { ...blockLoad, points: [{ ...blockLoad.points[0], forceLbf: 120 }] });
  assert.equal(backingTransferReviews(exceeded)[0].status, "exceeded");
  assert.ok(checkedRows(exceeded).every(({ backingHold }) => backingHold));
  assert.ok(floorReceiverLoadReviews(exceeded, subfloorJoistReviews(exceeded)).every(({ problem }) => /backing load transfer/.test(problem ?? "")));

  const moved = saveBackingBlockLoad(linked, blockId, { ...blockLoad, points: [{ ...blockLoad.points[0], stationIn: 8 }] });
  assert.match(backingTransferReviews(moved)[0].detail, /Reconfirm load classification and restraint/);
  const updatedFloor = saveSubfloorJoists(linked, sheet.id, { load: { ...floorLoad, livePsf: 45 } });
  assert.match(backingTransferReviews(updatedFloor)[0].detail, /Select a current floor service case/);
  assert.ok(checkedRows(updatedFloor).every(({ backingHold }) => backingHold));
});

test("nail yield can hold a transfer and a fitting toe-nail path can restore it", () => {
  const { project, record, input } = transferFixture();
  const { blockId, joistIds: [joistId] } = record;
  const linked = saveBackingTransfer(project, blockId, input);
  const saved = savedBackingNails(linked, record, joistId)!;
  const lateralYield = { blockGravity: 0.50, joistGravity: 0.42, dowelYieldPsi: 100_000, otherFactors: 0.55 };
  const end = saveBackingNails(linked, blockId, joistId, { ...saved.input, lateralYield });
  const review = backingTransferReviews(end)[0];
  assert.equal(review.status, "exceeded");
  assert.match(review.ends[0].issues.join(" "), /72\.5 lbf end demand exceeds the 65\.542 lbf/);
  assert.match(guideMarkdown(end), /65\.54 lbf sum of individual yield allowables/);

  const toe = saveBackingNails(end, blockId, joistId, { ...saved.input, method: "toe-first", lateralYield });
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(toe)));
  assert.equal(backingTransferReviews(reopened)[0].status, "ready");
  assert.match(guideMarkdown(reopened), /81\.19 lbf sum of individual yield allowables/);
  const lowerDocumented = saveBackingNails(toe, blockId, joistId, { ...saved.input, method: "toe-first", lateralYield, allowableLbf: 65 });
  assert.match(backingTransferReviews(lowerDocumented)[0].ends[0].issues.join(" "), /72\.5 lbf end demand exceeds the 65 lbf/);
});

test("a signed upward backing live load can lift a joist seat under floor dead load", () => {
  const load = { deadPsf: 10, livePsf: 40, widthIn: 16, basis: "Synthetic floor case" };
  const base = floorJoistDemand(96, { kind: "wood-seat", supportId: "start", station: 2, area: 6 },
    { kind: "wood-seat", supportId: "end", station: 94, area: 6 }, load);
  const demand = addPartitionReactions(96, base, load, [{ backingBlockId: "blocking", station: 48, deadLbf: 0, liveLbf: -250 }]);
  assert.equal(demand.wallUplift, true);
  assert.ok(demand.ends.every(({ minimumForce }) => minimumForce !== undefined && Math.abs(minimumForce - (10 * 16 * 96 / 144 / 2 - 125)) < 1e-8));
});

test("a cancelling live point load does not hide the dead-only block or end connection demand", () => {
  const { project, record: { blockId }, input, blockLoad } = transferFixture();
  const extra = saveBackingBlockLoad(project, blockId, { ...blockLoad, uniformLbf: 160,
    points: [{ ...blockLoad.points[0], stationIn: 15.25, forceLbf: 100, direction: "up" }],
    section: { bendingPsi: 38, shearPsi: 50, basis: "Synthetic section comparison" } });
  const saved = saveBackingTransfer(extra, blockId, { ...input, restraint: input.restraint.map((detail) => ({ ...detail, allowableLbfIn: 100 })) });
  const [review] = backingTransferReviews(saved);
  assert.equal(review.status, "exceeded");
  assert.match(review.detail, /section limit under dead-only or combined loading/);
  assert.deepEqual(review.ends.map(({ point }) => [point.deadLbf, point.liveLbf]), [[80, -50], [80, -50]]);
});
