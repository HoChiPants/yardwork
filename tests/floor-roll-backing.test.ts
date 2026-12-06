import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { guideMarkdown, validate } from "../src/engine";
import { saveFloorBeamRoll } from "../src/floorBeamRoll";
import { floorLoadPathAnalyses } from "../src/floorLoadPaths";
import { floorRollActionAbout, floorRollBackingEnvelope, saveFloorRollBacking } from "../src/floorRollBacking";
import type { FloorRollBackingInput } from "../src/floorRollBackingSchema";
import { projectSchema } from "../src/model";
import { partLabel } from "../src/partLabels";
import { floorBeamBlockingFixture } from "./fixtures/floorBeamBlocking";

test("opposed block forces leave a couple when applied on different lines", () => {
  const common = { backingId: "test", moment: [0, 0, 0] as [number, number, number] };
  const upper = floorRollActionAbout({ ...common, point: [2, 3, 0], force: [0, 0, 100] }, [1, 1, 0]);
  const lower = floorRollActionAbout({ ...common, point: [2, -3, 0], force: [0, 0, -100] }, [1, 1, 0]);
  assert.deepEqual(upper, [0, 0, 100, 200, -100, 0]);
  assert.deepEqual(lower, [0, 0, -100, 400, 100, 0]);
  const couple = upper.map((value, i) => value + lower[i]) as typeof upper;
  const result = floorRollBackingEnvelope([{ clockwise: couple }], [null, null, null, 750, null, null]);
  assert.deepEqual(result.bounds, [[0, 0], [0, 0], [0, 0], [0, 600], [0, 0], [0, 0]]);
  assert.ok(Math.abs(result.utilization! - 0.8) < 1e-10);
});

test("linear interaction preserves alternate directions and combines independent seats", () => {
  const cases = [
    { clockwise: [80, 0, 0, 0, 0, 0] as const, counterclockwise: [0, 0, 0, 80, 0, 0] as const },
    { clockwise: [-20, 0, 0, 25, 0, 0] as const, counterclockwise: [15, 0, 0, -10, 0, 0] as const },
  ];
  const groups = cases.map(({ clockwise, counterclockwise }) => ({ clockwise: [...clockwise] as [...typeof clockwise],
    counterclockwise: [...counterclockwise] as [...typeof counterclockwise] }));
  const result = floorRollBackingEnvelope(groups, [100, null, null, 100, null, null]);
  assert.deepEqual(result.bounds[0], [-20, 95]);
  assert.deepEqual(result.bounds[3], [-10, 105]);
  let peak = 0;
  for (const [fx, , , mx] of [[0, 0, 0, 0], cases[0].clockwise, cases[0].counterclockwise])
    for (const [nextFx, , , nextMx] of [[0, 0, 0, 0], cases[1].clockwise, cases[1].counterclockwise])
      peak = Math.max(peak, (Math.abs(fx + nextFx) + Math.abs(mx + nextMx)) / 100);
  assert.equal(result.utilization, peak);
  assert.ok(result.utilization! < 2, "separate component peaks are not one simultaneous case");
});

test("roll backing distinguishes a screw group from its independent moment and closes the combined comparison", () => {
  const { project, beamId, seatId, upper, lower, backer, plan } = floorBeamBlockingFixture();
  const receiver = floorLoadPathAnalyses(project).receivers.find(({ pieceId }) => pieceId === beamId)!;
  const limit = (pieceId: string) => ({ pieceId, beamPsi: 200, blockPsi: 200, attachmentLbf: 300 });
  const screws = { planId: plan.id, caseName: "Blocking shear", inPlaneMomentAllowableLbfIn: 100,
    independentMomentAllowableLbfIn: 150, source: "Synthetic independent contact restraint and screw design" };
  const input = (complete: boolean) => ({ memberLbfIn: 1000, source: "Synthetic beam and rotation restraint", confirmed: true as const,
    restraints: [{ supportId: seatId, blocking: { clockwise: {
      upper: { ...limit(upper.id), screws: { ...screws, momentReceiverId: complete ? backer.id : undefined } },
      lower: { ...limit(lower.id), backingId: complete ? backer.id : undefined }, source: "Synthetic complete block attachment path",
    } } }] });
  const onlyScrew = saveFloorBeamRoll(project, receiver, input(false));
  const trial = floorLoadPathAnalyses(onlyScrew).rollBacking[0];
  assert.equal(trial.routes.length, 1);
  assert.equal(trial.routes[0].backingId, backer.id);
  assert.equal(Math.abs(trial.routes[0].moment[1]), 0, "independent prying moment stays separate");
  assert.ok(trial.routes[0].trial);
  assert.match(guideMarkdown(onlyScrew), /Link the independent out-of-plane moment to its receiving member/);

  const routed = saveFloorBeamRoll(onlyScrew, receiver, input(true));
  const combined = floorLoadPathAnalyses(routed).rollBacking[0];
  assert.equal(combined.routes.length, 3);
  assert.ok(combined.routes.every(({ trial }) => !trial));
  assert.ok("demand" in combined && combined.demand);
  assert.deepEqual(combined.demand.loadDirections.map(({ i }) => i), [3]);
  assert.ok(Math.abs(combined.demand.bounds[3][1] - 729.1666666666666) < 1e-8);
  const values: FloorRollBackingInput = { allowables: [null, null, null, 800, null, null], interaction: "linear",
    source: "Synthetic case-specific backing and onward anchorage", confirmed: true };
  const inadequate = saveFloorRollBacking(routed, combined, { ...values, allowables: [null, null, null, 700, null, null] });
  assert.equal(floorLoadPathAnalyses(inadequate).rollBacking[0].status, "exceeded");
  assert.ok(validate(inadequate).some(({ id }) => id === `floor-roll-backing-${combined.id}`));
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorRollBacking(routed, combined, values))));
  const result = floorLoadPathAnalyses(saved);
  assert.equal(result.rollBacking[0].status, "within");
  assert.ok(result.paths[0].stages.some(({ id, status, transfersLoad }) =>
    id === `beam-roll-backing/${combined.id}` && status === "matched" && transfersLoad));
  assert.match(guideMarkdown(saved), /Moment about X · 0 to 729\.17 lbf·in · 800 lbf·in allowable magnitude/);
  const answer = answerBuildQuestion(saved, buildQuestion(`Check roll backing for ${partLabel(saved, backer.id)}`)!, []);
  assert.match(answer.rows![0].detail, /combined linked actions are within/);

  const unloaded = saveFloorBeamRoll(saved, receiver, input(false));
  assert.equal(floorLoadPathAnalyses(unloaded).rollBacking[0].status, "stale");
});
