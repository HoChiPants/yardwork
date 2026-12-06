import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { guideMarkdown, validate } from "../src/engine";
import { floorBeamRollEffects, floorBeamRollLoad, reviewFloorBeamRoll, saveFloorBeamRoll } from "../src/floorBeamRoll";
import { floorLoadPathAnalyses } from "../src/floorLoadPaths";
import { projectSchema, type Project } from "../src/model";
import { partLabel } from "../src/partLabels";
import { floorReceiverLoadReviews } from "../src/floorReceiverLoads";
import { saveSdwsStrength } from "../src/sdwsStrength";
import { subfloorJoistReviews } from "../src/subfloorJoists";
import { floorBeamBlockingFixture } from "./fixtures/floorBeamBlocking";
import { checkedHangerReversalFixture } from "./fixtures/partitionFloor";

const point = (station: number, torque: number) => ({ station: [station, station] as [number, number],
  torque: [torque, torque] as [number, number] });
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7,
  `Expected ${expected}, received ${actual}`);

test("beam roll resolves constant-rigidity restraints and internal torque, including balanced opposite actions", () => {
  const single = floorBeamRollEffects(12, [point(3, 80), point(8, -80)], [1]);
  assert.deepEqual(single, { restraints: [[0, 0]], member: { lbfIn: 80, at: [3, 8] } });
  const two = floorBeamRollEffects(12, [point(5, 100)], [1, 11]);
  assert.deepEqual(two, { restraints: [[60, 60], [40, 40]], member: { lbfIn: 60, at: [1, 5] } });
  const overhang = floorBeamRollEffects(12, [point(0, 60), point(11, -80)], [1, 10]);
  assert.deepEqual(overhang, { restraints: [[60, 60], [-80, -80]], member: { lbfIn: 80, at: [10, 11] } });
  const three = floorBeamRollEffects(12, [point(3.5, 100), point(8.5, 200)], [1, 6, 11]);
  assert.deepEqual(three.restraints, [[50, 50], [150, 150], [100, 100]]);
  assert.equal(three.member.lbfIn, 100);
});

test("signed moving reactions bound each possible restraint demand and cut torque", () => {
  const resolved = floorBeamRollLoad({ joistId: "test", kind: "hanger", station: 6, stationRange: [2, 10],
    transverse: 0.25, transverseRange: [-1, 1.5], force: 100, minimumForce: -20, deadForce: 30 }, 0.75);
  assert.deepEqual(resolved, { station: [2, 10], torque: [-100, 150] });
  const positions = [1, 6, 11];
  const loads = [resolved, point(3, -25), point(9, 50)];
  const bounded = floorBeamRollEffects(12, loads, positions);
  for (let station = 2; station <= 10; station += 0.25) {
    for (const torque of [resolved.torque[0], 0, resolved.torque[1]]) {
      const actual = floorBeamRollEffects(12, [...loads.slice(1), point(station, torque)], positions);
      assert.ok(actual.member.lbfIn <= bounded.member.lbfIn + 1e-7);
      assert.ok(actual.restraints.every(([low, high], i) => low >= bounded.restraints[i][0] - 1e-7 &&
        high <= bounded.restraints[i][1] + 1e-7));
    }
  }
});

test("the floor path and guide compare a side-loaded beam independently of its vertical reactions", () => {
  const { project } = checkedHangerReversalFixture();
  const original = floorLoadPathAnalyses(project).receivers[0];
  const beam = (model: Project) => floorLoadPathAnalyses(model).receivers.find(({ pieceId }) => pieceId === original.pieceId)!;
  const roll = (model: Project) => reviewFloorBeamRoll(model, beam(model))!;
  const input = { source: "Synthetic combined-torsion and bracing design", memberLbfIn: 1000, confirmed: true as const,
    restraints: original.solution!.supports.map(({ supportId }) => ({ supportId, clockwiseLbfIn: 1000, counterclockwiseLbfIn: 1000 })) };
  const first = roll(project);
  assert.equal(first.status, "missing");
  near(first.net[1], 729.1666666666666);
  assert.ok(validate(project).some(({ id }) => id === `floor-receiver-roll-${original.id}`));
  assert.throws(() => saveFloorBeamRoll(project, original, { ...input,
    restraints: [{ ...input.restraints[0], supportId: original.pieceId }] }), /modeled seats/);
  const weakSection = saveFloorBeamRoll(project, original, { ...input, memberLbfIn: 300 });
  assert.match(roll(weakSection).detail, /internal beam torque exceeds/);
  const weakRestraint = saveFloorBeamRoll(project, original, { ...input, restraints: input.restraints.map((seat) =>
    ({ ...seat, clockwiseLbfIn: 100 })) });
  assert.match(roll(weakRestraint).detail, /rotation restraint exceeds/);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorBeamRoll(project, original, input))));
  const checked = roll(saved);
  assert.equal(checked.status, "within");
  assert.ok("member" in checked && checked.member);
  const { points, section } = original.solution!;
  const expectedFarRoll = points.reduce((sum, { force, transverse, station }) =>
    sum + force * transverse * (station - section.start) / (section.end - section.start), 0);
  near(checked.member.lbfIn, expectedFarRoll);
  const analysis = floorLoadPathAnalyses(saved);
  assert.ok(analysis.paths[0].stages.some(({ id, status, transfersLoad }) =>
    id === `beam-roll/${original.id}` && status === "matched" && transfersLoad));
  assert.match(guideMarkdown(saved), /Peak internal torque 412\.28 lbf·in/);
  const answer = answerBuildQuestion(saved, buildQuestion(`Check beam roll for ${partLabel(saved, original.pieceId)}`)!, []);
  assert.match(answer.rows![0].detail, /within the documented allowances/);
  assert.equal(answer.rows?.length, 1);
  const changed = { ...saved, pieces: saved.pieces.map((piece): typeof piece => piece.id === input.restraints[0].supportId
    ? { ...piece, material: "two-eight" } : piece) };
  assert.equal(roll(changed).status, "stale");
  assert.ok(beam(changed).solution);
});

test("modeled roll is transferred into block contact pressure and the actual screw locations", () => {
  const { project, beamId, seatId, upper, lower, plan, strength } = floorBeamBlockingFixture();
  const receiver = (model: Project) => floorReceiverLoadReviews(model, subfloorJoistReviews(model)).find(({ pieceId }) => pieceId === beamId)!;
  const original = receiver(project);
  const block = (pieceId: string) => ({ pieceId, beamPsi: 200, blockPsi: 200, attachmentLbf: 300 });
  const clockwise = {
    upper: { ...block(upper.id), screws: { planId: plan.id, caseName: "Blocking shear", inPlaneMomentAllowableLbfIn: 100,
      independentMomentAllowableLbfIn: 150, source: "Synthetic concurrent attachment and backing design" } },
    lower: block(lower.id), source: "Synthetic block bearing and attachment design",
  };
  const input = { source: "Synthetic member and blocking rigidity", memberLbfIn: 1000, confirmed: true as const,
    restraints: [{ supportId: seatId, blocking: { clockwise } }] };
  const checked = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorBeamRoll(project, original, input))));
  const roll = reviewFloorBeamRoll(checked, receiver(checked))!;
  assert.equal(roll.status, "within");
  assert.ok("member" in roll && roll.member);
  assert.equal(roll.seats[0].station, 4);
  assert.notEqual(original.solution!.section.start, roll.seats[0].station);
  const expectedCoupleArm = 2 * (1.8125 + 3.5 ** 2 / (12 * 1.8125));
  const displayedForce = Number((roll.seats[0].clockwise / expectedCoupleArm).toPrecision(5));
  const lines = roll.blockingLines.join(" ");
  assert.ok(lines.includes(`receives ${displayedForce} lbf transverse`));
  assert.match(lines, /Peak bearing pressure 57\.454 psi/);
  assert.match(lines, /134\.35 lbf calculated shear/);
  assert.match(guideMarkdown(checked), /at the blocking station 4 in[\s\S]*calculated elastic screw shear envelope/);
  assert.ok(floorLoadPathAnalyses(checked).paths[0].memberIds.includes(upper.id));

  const lowBlock = saveFloorBeamRoll(checked, receiver(checked), { ...input, restraints: [{ supportId: seatId,
    blocking: { clockwise: { ...clockwise, lower: { ...clockwise.lower, blockPsi: 55 } } } }] });
  assert.equal(reviewFloorBeamRoll(lowBlock, receiver(lowBlock))?.status, "exceeded");
  assert.ok(validate(lowBlock).some(({ pieceIds, detail }) => pieceIds?.includes(lower.id) && /entered wood bearing limit/.test(detail)));
  const changed = saveSdwsStrength(checked, plan.id, { ...strength, lateralFactor: 0.85 });
  assert.equal(reviewFloorBeamRoll(changed, receiver(changed))?.status, "stale");
  const reconfirmed = saveFloorBeamRoll(changed, receiver(changed), input);
  assert.equal(reviewFloorBeamRoll(reconfirmed, receiver(reconfirmed))?.status, "exceeded");

  const negative = { ...original, solution: { ...original.solution!,
    points: original.solution!.points.map((point) => ({ ...point, transverse: -point.transverse })) } };
  const unrestrained = saveFloorBeamRoll(project, negative, input);
  const pending = reviewFloorBeamRoll(unrestrained, negative)!;
  assert.equal(pending.status, "partial");
  assert.ok("blockingLines" in pending && pending.blockingLines?.some((line) => /Record blocking for counterclockwise roll/.test(line)));
  const wrongWay = saveFloorBeamRoll(unrestrained, negative, { ...input, restraints: [{ supportId: seatId, blocking: { counterclockwise: clockwise } }] });
  const wrongDirection = reviewFloorBeamRoll(wrongWay, negative)!;
  assert.equal(wrongDirection.status, "partial");
  assert.ok("blockingLines" in wrongDirection && wrongDirection.blockingLines?.some((line) => /would unload, require tension/.test(line)));
});
