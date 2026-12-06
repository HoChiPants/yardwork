import assert from "node:assert/strict";
import { test } from "node:test";
import { braceBoltLayouts } from "../src/braceBoltLayout";
import type { BraceBoltLayoutInput, SteelTensionPlateInput } from "../src/floorPostLateralSchema";
import { steelTensionPlate } from "../src/steelTensionPlate";

const row: BraceBoltLayoutInput = {
  boltCount: 2, diameterIn: 0.5, holeIn: 0.55, spacingIn: 2, endIn: 1.75, edgeIn: 1, fullGeometryLateralLbf: 50_000,
};
const plate: SteelTensionPlateInput = {
  count: 1, thicknessIn: 0.25, widthIn: 4, effectiveWidthIn: 4, shearLag: 1,
  loadedEndIn: 1.25, oppositeEndIn: 1, yieldKsi: 36, tensileKsi: 58, confirmedDetail: true,
};
const stock = { stockLengthIn: 12, widthIn: 3.5, depthIn: 1.5 };

test("steel plate bearing and tear-out use individual hole limits before summing", () => {
  const result = steelTensionPlate(row, plate);
  assert.ok(!("problem" in result));
  assert.equal(result.holeIn, 0.5625);
  assert.equal(result.netHoleIn, 0.625);
  assert.equal(result.endClearIn, 0.96875);
  assert.equal(result.rowClearIn, 1.4375);
  assert.equal(result.limits[0].lbf, 36_000 / 1.67);
  assert.equal(result.limits[1].lbf, 24_468.75);
  assert.equal(result.allowableLbf, 17_128.125);
  assert.equal(result.governing.label, "bolt-hole bearing and tear-out");
});

test("one-inch steel holes use the standard size and the effective net area accounts for shear lag", () => {
  const result = steelTensionPlate({ ...row, diameterIn: 1, boltCount: 1, spacingIn: undefined },
    { ...plate, loadedEndIn: 1.25, oppositeEndIn: 1.25, effectiveWidthIn: 2, shearLag: 0.75 });
  assert.ok(!("problem" in result));
  assert.equal(result.holeIn, 1.125);
  assert.equal(result.netHoleIn, 1.1875);
  assert.equal(result.netAreaIn2, 0.15234375);
  assert.equal(result.governing.label, "effective net-section rupture");
  assert.equal(result.allowableLbf, 4_417.96875);
  assert.deepEqual(result.problems, []);
});

test("matching plates add their block shear allowances without wood geometry adjustment", () => {
  const upper = { ...row, steelPlate: { ...plate, count: 2 as const,
    blockShear: { grossShearIn2: 1, netShearIn2: 0.7, netTensionIn2: 0.1, stressFactor: 0.5 as const },
  } };
  const result = braceBoltLayouts(stock, 30_000, { species: "softwood", upper });
  assert.ok(!("problem" in result));
  assert.equal(result.upper?.factor, 0.5);
  assert.equal(result.upper?.lateralLbf, 25_000);
  assert.equal(result.upper?.steelPlate?.governing.label, "documented block shear path");
  assert.equal(result.upper?.governingLbf, 24_500);
});

test("a separate supporting group can govern the brace through its own steel tension plate", () => {
  const upper: BraceBoltLayoutInput = { ...row, support: { group: "separate",
    layout: { grain: "parallel", species: "softwood", bearing: "toward-end", endIn: 3.5, edgeIn: 1 },
    row: { ...row, steelPlate: plate },
  } };
  const support = { label: "Test beam", grain: "parallel", stockLengthIn: 24, crossSpanIn: 3.5, sharedAxisFits: true } as const;
  const result = braceBoltLayouts(stock, 18_000, { species: "softwood", upper }, undefined, { upper: support, lower: support });
  assert.ok(!("problem" in result));
  assert.equal(result.upper?.steelPlate, undefined);
  assert.equal(result.upper?.support?.layout.steelPlate?.allowableLbf, 17_128.125);
  assert.equal(result.upper?.governingLbf, 17_128.125);
});

test("a short plate end or incompatible per-bolt yield detail cannot supply a joint allowance", () => {
  const upper = { ...row, steelPlate: { ...plate, loadedEndIn: 0.5 } };
  const result = braceBoltLayouts(stock, 100, { species: "softwood", upper });
  assert.ok(!("problem" in result));
  assert.equal(result.exceeded, true);
  assert.equal(result.upper?.governingLbf, undefined);
  assert.match(result.upper?.steelPlate?.problems.join() ?? "", /loaded end distance is below/);
  assert.ok("problem" in braceBoltLayouts(stock, -100, { species: "softwood", upper }));
  const incompatible: BraceBoltLayoutInput = { ...row, yieldDesign: {
    shear: "symmetric-double",
    main: { material: "wood", bearingIn: 1.5, specificGravity: 0.5, grainAngleDegrees: 0 },
    side: { material: "steel", bearingIn: 0.25, bearingPsi: 87000 },
    boltYieldPsi: 45_000, otherAsdFactors: 1, confirmedFit: true,
  } };
  assert.match(steelTensionPlate(incompatible, plate).problem ?? "", /count and thickness/);
});
