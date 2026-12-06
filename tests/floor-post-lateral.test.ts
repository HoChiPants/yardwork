import assert from "node:assert/strict";
import { test } from "node:test";
import { floorPostBeamColumn } from "../src/floorPostLateral";
import { floorPostLateralInputSchema, type FloorPostLateralInput } from "../src/floorPostLateralSchema";
import { floorPostMomentEffects } from "../src/floorPostMomentPattern";
import { receiverPointLoadEffects } from "../src/floorBeamAnalysis";

const section = { width: 5.5, depth: 3.5 };
const input: FloorPostLateralInput = { axialCompressionLbf: 800, widthMomentLbfIn: 2400, depthMomentLbfIn: -900,
  compressionPsi: 1250, stabilityPsi: 550_000, widthBendingPsi: 1100, depthBendingPsi: 950,
  effectiveWidthIn: 96, effectiveDepthIn: 84, effectiveBendingIn: 100, source: "Synthetic beam-column fixture", confirmed: true };

test("NDS beam-column interaction uses signed moments, column stability and biaxial beam stability", () => {
  const result = floorPostBeamColumn(section, input);
  assert.ok(Math.abs(result.axialPsi - 41.55844156) < 1e-8);
  assert.ok(Math.abs(result.adjustedCompressionPsi - 646.42947436) < 1e-8);
  assert.ok(Math.abs(result.ratio! - 0.22043213239784792) < 1e-10);
  assert.ok(Math.abs(result.stability! - 0.053033321708919036) < 1e-10);
  const reversed = floorPostBeamColumn(section, { ...input, widthMomentLbfIn: -2400, depthMomentLbfIn: 900 });
  assert.deepEqual(reversed, result);
  const rotated = floorPostBeamColumn({ width: 3.5, depth: 5.5 }, { ...input, widthMomentLbfIn: -900, depthMomentLbfIn: 2400,
    widthBendingPsi: 950, depthBendingPsi: 1100, effectiveWidthIn: 84, effectiveDepthIn: 96 });
  assert.equal(rotated.ratio, result.ratio);
  assert.match(floorPostBeamColumn(section, { ...input, axialCompressionLbf: 30_000 }).issue ?? "", /elastic buckling/);
  assert.match(floorPostBeamColumn(section, { ...input, effectiveDepthIn: 176 }).issue ?? "", /slenderness.*50/);
  assert.match(floorPostBeamColumn(section, { ...input, effectiveBendingIn: 5000, widthMomentLbfIn: 20_000 }).issue ?? "", /combined|weak-axis/);
  assert.equal(floorPostLateralInputSchema.safeParse({ ...input, effectiveBendingIn: null }).success, false);
  assert.equal(floorPostLateralInputSchema.safeParse({ ...input, axialCompressionLbf: -1 }).success, false);
  assert.ok(floorPostLateralInputSchema.safeParse({ ...input, depthMomentLbfIn: 0, depthBendingPsi: null, effectiveBendingIn: null }).success);
  const square = { width: 3.5, depth: 3.5 };
  const second = floorPostBeamColumn(square, { ...input, widthMomentLbfIn: -900, depthMomentLbfIn: 2400,
    widthBendingPsi: 950, depthBendingPsi: 1100, effectiveWidthIn: 84, effectiveDepthIn: 96 });
  assert.equal(floorPostBeamColumn(square, input).ratio, second.ratio);
});

test("pinned-post patterns recover signed moments and balance both support reactions", () => {
  const context = { heightIn: 100, baseShear: { width: 120, depth: -50 } };
  const uniform = floorPostMomentEffects(context, { distribution: "uniform", spanIn: 96 });
  assert.ok(!("problem" in uniform));
  assert.equal(uniform.peakStationIn, 48);
  assert.equal(uniform.widthMomentLbfIn, 2880);
  assert.equal(uniform.depthMomentLbfIn, -1200);
  assert.deepEqual(uniform.upper, context.baseShear);
  assert.deepEqual(uniform.applied, { width: 240, depth: -100 });
  assert.equal(receiverPointLoadEffects(0, 96, [], 96, 30).peakMoment * 12, uniform.widthMomentLbfIn);
  const point = floorPostMomentEffects(context, { distribution: "point", spanIn: 96, heightIn: 32 });
  assert.ok(!("problem" in point));
  assert.deepEqual(point.upper, { width: 60, depth: -25 });
  assert.deepEqual(point.applied, { width: 180, depth: -75 });
  assert.equal(point.widthMomentLbfIn, 3840);
  assert.equal(point.depthMomentLbfIn, -1600);
  assert.equal(point.effectiveWidthIn, 96);
  assert.equal(point.effectiveDepthIn, 96);
  const forward = receiverPointLoadEffects(0, 96, [{ station: 32, force: point.applied.width }]);
  assert.equal(forward.nearForce, context.baseShear.width);
  assert.equal(forward.farForce, point.upper.width);
  assert.equal(forward.peakMoment * 12, point.widthMomentLbfIn);
  assert.ok("problem" in floorPostMomentEffects(context, { distribution: "point", spanIn: 96, heightIn: 96 }));
  assert.ok("problem" in floorPostMomentEffects(context, { distribution: "uniform", spanIn: 101 }));
});
