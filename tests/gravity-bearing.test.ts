import assert from "node:assert/strict";
import test from "node:test";
import { beamLateralStability } from "../src/beamLateralStability";
import { elasticFastenerGroup } from "../src/elasticFastenerGroup";
import { fastenerReviews } from "../src/fastenings";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { validate, guideMarkdown } from "../src/engine";
import {
  gravityBearingFootprint,
  gravityBearingFindingId,
  gravityBearingLines,
  inspectGravityBearing,
  previewGravityBearing,
  reviewGravityBearingCases,
  saveGravityBearing,
} from "../src/gravityBearing";
import { designFingerprint } from "../src/guide";
import { blank, part, projectSchema } from "../src/model";
import { ensurePartLabels } from "../src/partLabels";
import { proposalRevisionChanges } from "../src/proposalStructure";
import { reconcileSections } from "../src/sections";
import { reviewSdwsStrength, saveSdwsStrength } from "../src/sdwsStrength";
import { rotate } from "../src/spatial";
import { answerStructuralReview } from "../src/structuralReview";
import {
  gravityBearingBeamFixture,
  gravityBearingFixture,
  gravityPressureFixture,
  gravitySeatRestraintFixture,
  gravityRestraintScrewsFixture,
  gravityTwoSeatFixture,
  gravityUpliftFixture,
} from "./fixtures/gravityBearing";

const loadsAt = (xIn: number, zIn = 0) => ({
  basis: "Synthetic concurrent gravity test",
  loads: [
    { name: "Member weight", lbf: 25, xIn: 0, zIn: 0 },
    { name: "Payload", lbf: 100, xIn, zIn },
  ],
});

test("bearing check combines concurrent vertical loads and computes the overturning moment from the actual edge", () => {
  const { project, top } = gravityBearingFixture();
  const geometry = gravityBearingFootprint(project, top.id);
  assert.ok("hull" in geometry);
  assert.deepEqual(geometry.hull, [
    [-6, -2.75],
    [6, -2.75],
    [6, 2.75],
    [-6, 2.75],
  ]);
  const outside = gravityBearingLines(geometry, loadsAt(10));
  assert.equal(outside.state, "outside");
  assert.match(
    outside.lines.join(" "),
    /125 lbf resultant · X 8 in, Z 0 in.*2 in beyond a bearing edge · 250 lbf·in overturning moment/,
  );
  assert.equal(gravityBearingLines(geometry, loadsAt(7.5)).state, "edge");
  const inside = gravityBearingLines(geometry, loadsAt(7));
  assert.equal(inside.state, "inside");
  assert.match(inside.lines[1], /0.4 in inside/);
  assert.equal(gravityBearingLines(geometry, loadsAt(0)).state, "inside"); // The load can balance between separated pads.
});

test("rotated supports use the actual footprint, and open support branches withhold the comparison", () => {
  const { project, top, right, left } = gravityBearingFixture();
  for (const piece of project.pieces) {
    piece.rotation = [0, Math.PI / 4, 0];
    piece.position = rotate(piece.position, piece.rotation);
  }
  const geometry = gravityBearingFootprint(project, top.id);
  assert.ok("hull" in geometry);
  assert.equal(
    gravityBearingLines(geometry, loadsAt(6.25, 6.25)).state,
    "outside",
  );
  assert.equal(
    gravityBearingLines(gravityBearingFootprint(project, left.id), loadsAt(0))
      .state,
    "inside",
  );
  right.size = [4, 2.5, 5.5];
  right.position[1] += 0.5;
  const interrupted = gravityBearingFootprint(project, top.id);
  assert.ok("problem" in interrupted);
  assert.match(interrupted.problem, /interrupted contact/);
});

test("saved bearing cases reach checks, Workshop and exports and become stale when a support moves", () => {
  const { project, top, right } = gravityBearingFixture();
  const saved = saveGravityBearing(project, top.id, loadsAt(10));
  const loaded = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  assert.notEqual(designFingerprint(saved), designFingerprint(project));
  assert.equal(reviewGravityBearingCases(loaded)[0].state, "outside");
  assert.match(
    guideMarkdown(loaded),
    /Vertical bearing loads[\s\S]*250 lbf·in/,
  );
  const findings = validate(loaded);
  assert.match(
    findings.find(({ id }) => id.startsWith("wood-support-bearing-load-"))
      ?.detail ?? "",
    /250 lbf·in/,
  );
  assert.match(
    answerStructuralReview(loaded, findings, { label: "P001" })
      .rows?.map(({ detail }) => detail)
      .join(" ") ?? "",
    /250 lbf·in/,
  );
  const question = buildQuestion("Check bearing footprint for P001");
  assert.ok(question);
  assert.match(
    answerBuildQuestion(loaded, question, findings).detail,
    /125 lbf resultant/,
  );

  right.position[0] += 1;
  assert.equal(reviewGravityBearingCases(saved)[0].state, "stale");
  assert.doesNotMatch(guideMarkdown(saved), /250 lbf·in/);
  const updated = saveGravityBearing(saved, top.id, loadsAt(0));
  assert.equal(reviewGravityBearingCases(updated)[0].state, "inside");
  assert.equal(
    validate(updated).some(({ id }) =>
      id.startsWith("wood-support-bearing-load-"),
    ),
    false,
  );
  assert.deepEqual(
    reconcileSections({
      ...updated,
      pieces: updated.pieces.filter(({ id }) => id !== top.id),
    }).gravityBearingCases,
    [],
  );
  assert.deepEqual(
    saveGravityBearing(updated, top.id, null).gravityBearingCases,
    [],
  );
});

const pressureInput = (xIn: number, supportPsi = 250, zIn = 0) => ({
  basis: "Synthetic concurrent service case",
  loads: [{ name: "Combined downward load", lbf: 4400, xIn, zIn }],
  pressure: {
    loadedPsi: 300,
    supportPsi,
    source: "Synthetic adjusted bearing design values",
  },
});

test("a load inside the footprint can unload the seat and exceed one wood bearing allowable", () => {
  const { project, top } = gravityPressureFixture();
  const geometry = gravityBearingFootprint(project, top.id);
  assert.ok("hull" in geometry);
  assert.ok(geometry.pressure);
  assert.deepEqual(
    [geometry.pressure.width, geometry.pressure.length],
    [8, 5.5],
  );
  const centered = gravityBearingLines(geometry, pressureInput(0));
  assert.equal(centered.state, "inside");
  assert.match(
    centered.lines.join(" "),
    /100 psi estimated peak bearing pressure · 100%/,
  );
  const exceeded = gravityBearingLines(geometry, pressureInput(2));
  assert.equal(exceeded.state, "pressure-exceeded");
  assert.match(
    exceeded.lines.join(" "),
    /266.67 psi estimated peak bearing pressure · 75%/,
  );
  assert.match(
    exceeded.lines.join(" "),
    /entered allowable for supporting wood/,
  );
  const unloaded = gravityBearingLines(geometry, pressureInput(2, 300));
  assert.equal(unloaded.state, "pressure-review");
  assert.match(unloaded.lines.join(" "), /Part of the seat unloads/);
  assert.equal(gravityBearingLines(geometry, pressureInput(4)).state, "edge");
});

test("rotated seats retain their pressure result and separated seats withhold the estimate", () => {
  const { project, top } = gravityPressureFixture();
  const rotation: [number, number, number] = [0, Math.PI / 4, 0];
  for (const piece of project.pieces) {
    piece.rotation = rotation;
    piece.position = rotate(piece.position, rotation);
  }
  const [x, , z] = rotate([2, 0, 0], rotation);
  const result = gravityBearingLines(
    gravityBearingFootprint(project, top.id),
    pressureInput(x, 250, z),
  );
  assert.equal(result.state, "pressure-exceeded");
  assert.match(
    result.lines.join(" "),
    /266.67 psi estimated peak bearing pressure · 75%/,
  );
  const separate = gravityBearingFixture();
  const geometry = gravityBearingFootprint(separate.project, separate.top.id);
  assert.ok("hull" in geometry);
  assert.equal(geometry.pressure, undefined);
  assert.throws(
    () =>
      saveGravityBearing(separate.project, separate.top.id, pressureInput(0)),
    /one rectangular/,
  );
});

test("saved pressure findings reach construction checks and grain changes withhold the documented comparison", () => {
  const { project, top } = gravityPressureFixture();
  const saved = saveGravityBearing(project, top.id, pressureInput(2));
  const loaded = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  assert.equal(reviewGravityBearingCases(loaded)[0].state, "pressure-exceeded");
  assert.match(
    validate(loaded).find(({ id }) =>
      id.startsWith("wood-support-bearing-load-"),
    )?.detail ?? "",
    /266.67 psi estimated peak/,
  );
  assert.match(
    guideMarkdown(loaded),
    /266.67 psi estimated peak[\s\S]*Synthetic adjusted bearing design values/,
  );
  const revised = {
    ...loaded,
    pieces: loaded.pieces.map((piece) =>
      piece.id === top.id ? { ...piece, stockLengthAxis: 1 as const } : piece,
    ),
  };
  const [review] = reviewGravityBearingCases(revised);
  assert.equal(review.state, "pressure-review");
  assert.match(
    review.lines.join(" "),
    /Reconfirm both adjusted bearing allowables/,
  );
  assert.doesNotMatch(review.lines.join(" "), /250 psi adjusted allowable/);
});

const linkedUplift = (planId: string, caseName = "Concurrent design") => ({
  basis: "Synthetic gravity resultant for the test joint",
  loads: [{ name: "Combined gravity", lbf: 25, xIn: 6, zIn: 0 }],
  pressure: {
    loadedPsi: 20,
    supportPsi: 20,
    source: "Synthetic bearing allowables",
  },
  uplift: {
    planId,
    caseName,
    basis: "Synthetic concurrent design screw force",
  },
});

test("one linked SDWS case balances overturning through the actual seat and checks screw and wood separately", (context) => {
  context.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-11-24T16:00:00Z"),
  });
  const { project, top, plan } = gravityUpliftFixture();
  const geometry = gravityBearingFootprint(project, top.id);
  assert.ok("hull" in geometry);
  assert.equal(geometry.upliftOptions.length, 3);
  const input = linkedUplift(plan.id);
  const result = gravityBearingLines(geometry, input);
  assert.equal(result.state, "inside");
  const lines = result.lines.join(" ");
  assert.match(lines, /9.0909 lbf is the static tension lower bound/);
  assert.match(
    lines,
    /60 lbf withdrawal versus 90.805 lbf adjusted withdrawal allowable/,
  );
  assert.match(lines, /85 lbf compression at X 0.70588 in/);
  assert.match(lines, /2.9545 psi estimated peak bearing pressure · 100%/);
  const weak = gravityBearingLines(
    geometry,
    linkedUplift(plan.id, "Insufficient restraint"),
  );
  assert.equal(weak.state, "uplift-exceeded");
  assert.match(weak.lines.join(" "), /at or beyond a bearing edge/);
  const overloaded = gravityBearingLines(
    geometry,
    linkedUplift(plan.id, "Excess screw demand"),
  );
  assert.equal(overloaded.state, "uplift-exceeded");
  assert.match(
    overloaded.lines.join(" "),
    /demand exceeds the adjusted screw allowable/,
  );
  const overstressed = gravityBearingLines(geometry, {
    ...input,
    pressure: { ...input.pressure, loadedPsi: 2.5 },
  });
  assert.equal(overstressed.state, "uplift-exceeded");
  assert.match(
    overstressed.lines.join(" "),
    /entered allowable for loaded wood/,
  );
  assert.equal(
    gravityBearingLines(geometry, { ...input, pressure: undefined }).state,
    "uplift-review",
  );
});

test("changing the source screw case invalidates the saved bearing comparison until it is confirmed again", (context) => {
  context.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-11-24T16:00:00Z"),
  });
  const { project, top, plan, input } = gravityUpliftFixture();
  const saved = projectSchema.parse(
    JSON.parse(
      JSON.stringify(
        saveGravityBearing(project, top.id, linkedUplift(plan.id)),
      ),
    ),
  );
  assert.equal(reviewGravityBearingCases(saved)[0].state, "inside");
  assert.match(
    guideMarkdown(saved),
    /85 lbf compression[\s\S]*IAPMO ER-192 SDWS evaluation/,
  );
  const revised = saveSdwsStrength(saved, plan.id, {
    ...input,
    cases: input.cases.map((action) =>
      action.name === "Concurrent design"
        ? { ...action, withdrawalLbf: 65 }
        : action,
    ),
  });
  assert.equal(reviewGravityBearingCases(revised)[0].state, "uplift-review");
  assert.match(
    validate(revised).find(({ id }) =>
      id.startsWith("wood-support-bearing-load-"),
    )?.detail ?? "",
    /linked withdrawal case/,
  );
  assert.doesNotMatch(guideMarkdown(revised), /90 lbf compression/);
  const confirmed = saveGravityBearing(revised, top.id, linkedUplift(plan.id));
  assert.match(
    reviewGravityBearingCases(confirmed)[0].lines.join(" "),
    /90 lbf compression/,
  );
});

const supportedCase = (lbf: number, incoming: string[]) => ({
  basis: "Synthetic concurrent weights and incoming cases",
  loads: [{ name: "Supporting member weight", lbf, xIn: 0, zIn: 0 }],
  incoming,
});

test("successive bearings carry the net load and moment through the screw joint and flag a weak seat below", (context) => {
  context.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-11-24T16:00:00Z"),
  });
  const { project, top, support, base, plan } = gravityUpliftFixture(true);
  const upper = saveGravityBearing(project, top.id, linkedUplift(plan.id));
  const inspection = inspectGravityBearing(upper, support.id);
  assert.equal(inspection.incoming.length, 1);
  const transfer = inspection.incoming[0];
  assert.ok("load" in transfer);
  assert.deepEqual(transfer.load, {
    name: "From P001",
    lbf: 25,
    xIn: 6,
    zIn: 0,
  });
  assert.match(
    reviewGravityBearingCases(upper)[0].lines.join(" "),
    /85 lbf compression/,
  );
  const weak = previewGravityBearing(
    inspection.geometry,
    supportedCase(5, [top.id]),
    inspection.incoming,
  );
  assert.equal(weak.state, "outside");
  assert.match(weak.lines.join(" "), /30 lbf resultant · X 5 in/);
  const middle = saveGravityBearing(
    upper,
    support.id,
    supportedCase(75, [top.id]),
  );
  const lower = saveGravityBearing(
    middle,
    base.id,
    supportedCase(25, [support.id]),
  );
  const reloaded = projectSchema.parse(JSON.parse(JSON.stringify(lower)));
  const checks = new Map(
    reviewGravityBearingCases(reloaded).map((entry) => [
      entry.entry.pieceId,
      entry,
    ]),
  );
  assert.equal(checks.get(support.id)?.state, "inside");
  assert.match(
    checks.get(base.id)?.lines.join(" ") ?? "",
    /P003 transfers 100 lbf at X -0.5 in.*125 lbf resultant · X -0.4 in/,
  );
  assert.match(guideMarkdown(reloaded), /Force and moment reference/);
  const revised = saveGravityBearing(reloaded, top.id, {
    ...linkedUplift(plan.id),
    loads: [{ name: "Updated gravity", lbf: 26, xIn: 6, zIn: 0 }],
  });
  assert.equal(
    reviewGravityBearingCases(revised).filter(({ state }) => state === "stale")
      .length,
    2,
  );
  assert.doesNotMatch(
    inspectGravityBearing(revised, base.id).review?.lines.join(" ") ?? "",
    /125 lbf resultant/,
  );
  const reconfirmed = saveGravityBearing(
    revised,
    support.id,
    supportedCase(75, [top.id]),
  );
  assert.equal(
    inspectGravityBearing(reconfirmed, base.id).review?.state,
    "stale",
  );
  const final = saveGravityBearing(
    reconfirmed,
    base.id,
    supportedCase(25, [support.id]),
  );
  assert.match(
    inspectGravityBearing(final, base.id).review?.lines.join(" ") ?? "",
    /126 lbf resultant/,
  );
});

test("a source carried by several members cannot transfer its whole case to one support", () => {
  const { project, top, left } = gravityBearingFixture();
  const saved = saveGravityBearing(project, top.id, loadsAt(0));
  assert.equal(reviewGravityBearingCases(saved)[0].state, "inside");
  const [source] = inspectGravityBearing(saved, left.id).incoming;
  assert.ok("problem" in source);
  assert.match(source.problem, /sole direct bearing path/);
  assert.throws(
    () => saveGravityBearing(saved, left.id, supportedCase(5, [top.id])),
    /sole direct bearing path/,
  );
});

test("two independent upper cases preserve both moments at the shared receiving member", () => {
  const project = blank("Two gravity sources on one receiving member");
  const base = part(
    "Receiver",
    "two-six",
    [16, 1.5, 5.5],
    [1, 0.75, 0],
    project.steps[0].id,
    "Bearing",
  );
  const first = part(
    "First upper member",
    "two-six",
    [6, 1.5, 5.5],
    [-4, 2.25, 0],
    base.stepId,
    base.assembly,
  );
  const second = part(
    "Second upper member",
    "two-six",
    [6, 1.5, 5.5],
    [4, 2.25, 0],
    base.stepId,
    base.assembly,
  );
  const labeled = ensurePartLabels({
    ...project,
    pieces: [base, first, second],
  });
  const left = saveGravityBearing(labeled, first.id, {
    basis: "First concurrent load",
    loads: [{ name: "First weight", lbf: 50, xIn: 0, zIn: 0 }],
  });
  const both = saveGravityBearing(left, second.id, {
    basis: "Second concurrent load",
    loads: [{ name: "Second weight", lbf: 20, xIn: 0, zIn: 0 }],
  });
  const saved = saveGravityBearing(
    both,
    base.id,
    supportedCase(10, [first.id, second.id]),
  );
  const result = inspectGravityBearing(saved, base.id).review;
  assert.equal(result?.state, "inside");
  assert.match(result?.lines.join(" ") ?? "", /80 lbf resultant · X -2.375 in/);
  assert.throws(
    () =>
      saveGravityBearing(
        saved,
        base.id,
        supportedCase(10, [first.id, first.id]),
      ),
    /Link each upper member once/,
  );
});

const splitCase = (
  left: string,
  right: string,
  xIn = 1,
  zIn = 0.5,
  rightPsi = 100,
) => ({
  basis: "Synthetic eccentric gravity case",
  loads: [{ name: "Concurrent gravity", lbf: 220, xIn, zIn }],
  twoSeat: {
    source: "Synthetic equal-stiffness supports and adjusted wood allowables",
    seats: [
      { supportId: left, loadedPsi: 100, supportPsi: 100 },
      { supportId: right, loadedPsi: 100, supportPsi: rightPsi },
    ] as [
      { supportId: string; loadedPsi: number; supportPsi: number },
      { supportId: string; loadedPsi: number; supportPsi: number },
    ],
  },
});

test("two compression seats balance the vertical force and both moments, including the reaction line on each pad", () => {
  const { project, top, left, right } = gravityTwoSeatFixture();
  const geometry = gravityBearingFootprint(project, top.id);
  const result = gravityBearingLines(geometry, splitCase(left.id, right.id));
  assert.equal(result.state, "inside");
  assert.ok("reactions" in result && result.reactions);
  const close = (actual: number, expected: number) =>
    assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} ≠ ${expected}`);
  close(
    result.reactions.reduce((sum, { lbf }) => sum + lbf, 0),
    220,
  );
  close(
    result.reactions.reduce((sum, { lbf, x }) => sum + lbf * x, 0),
    220,
  );
  close(
    result.reactions.reduce((sum, { lbf, z }) => sum + lbf * z, 0),
    110,
  );
  const first = result.reactions.find(
    ({ supportId }) => supportId === left.id,
  )!;
  close(first.lbf, 110 - (220 * 4 * 22) / (44 * (16 + 16 / 12)));
  close(first.x, -3.9);
  close(first.z, 0.65);
  const failedPressure = gravityBearingLines(
    geometry,
    splitCase(left.id, right.id, 1, 0.5, 8),
  );
  assert.equal(failedPressure.state, "pressure-exceeded");
  assert.match(
    failedPressure.lines.join(" "),
    /P003 exceeds the entered bearing allowable for the support/,
  );
  const unloaded = gravityBearingLines(
    geometry,
    splitCase(left.id, right.id, 5, 0),
  );
  assert.equal(unloaded.state, "pressure-review");
  assert.match(unloaded.lines.join(" "), /P002 · 0 lbf compression/);
  assert.match(
    unloaded.lines.join(" "),
    /P003 · 220 lbf reaction at X 5 in, Z 0 in · 26.6667 psi peak · 75% in compression/,
  );
  const corner = gravityBearingLines(
    geometry,
    splitCase(left.id, right.id, -72 / 13, -27.5 / 13),
  );
  assert.match(corner.lines.join(" "), /P003 · 0 lbf compression/);
  assert.match(
    corner.lines.join(" "),
    /P002 · 220 lbf reaction at X -5.53846 in, Z -2.11538 in/,
  );
  assert.equal(
    gravityBearingLines(geometry, splitCase(left.id, right.id, 7, 0)).state,
    "outside",
  );
});

test("a rotated two-seat case sends only the reviewed reaction and preserves its offset on the receiving member", () => {
  const { project, top, left, right } = gravityTwoSeatFixture();
  const rotation: [number, number, number] = [0, Math.PI / 4, 0];
  for (const piece of project.pieces) {
    piece.rotation = rotation;
    piece.position = rotate(piece.position, rotation);
  }
  const [x, , z] = rotate([1, 0, 0.5], rotation);
  const upper = saveGravityBearing(
    project,
    top.id,
    splitCase(left.id, right.id, x, z),
  );
  const [option] = inspectGravityBearing(upper, left.id).incoming;
  assert.ok("load" in option);
  assert.ok(Math.abs(option.load.lbf - 84.615384615) < 1e-7);
  const [localX, , localZ] = rotate([0.1, 0, 0.65], rotation);
  assert.ok(
    Math.abs(option.load.xIn - localX) < 1e-7 &&
      Math.abs(option.load.zIn - localZ) < 1e-7,
  );
  const saved = saveGravityBearing(upper, left.id, supportedCase(15, [top.id]));
  const loaded = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  assert.match(
    inspectGravityBearing(loaded, left.id).review?.lines.join(" ") ?? "",
    /99.615 lbf resultant/,
  );
  assert.match(
    guideMarkdown(loaded),
    /Two-seat compression model[\s\S]*Linear contact pressure model/,
  );
  const altered = saveGravityBearing(
    loaded,
    top.id,
    splitCase(left.id, right.id, x, z, 8),
  );
  assert.equal(
    inspectGravityBearing(altered, top.id).review?.state,
    "pressure-exceeded",
  );
  assert.equal(inspectGravityBearing(altered, left.id).review?.state, "stale");
});

const beamDesign = {
  bendingPsi: 1500,
  shearPsi: 80,
  modulusPsi: 1_600_000,
  deflectionIn: 0.2,
  source: "Synthetic adjusted values and case-specific deflection limit",
};

function memberCase(left: string, right: string, lbf = 500, xIn = 0) {
  return {
    ...splitCase(left, right, xIn, 0),
    loads: [{ name: "Concurrent gravity", lbf, xIn, zIn: 0 }],
    memberDesign: beamDesign,
  };
}

test("sawn member comparison checks the centered point-load solution and carries the result through saved checks", () => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const input = memberCase(left.id, right.id);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveGravityBearing(project, top.id, input))));
  const result = inspectGravityBearing(saved, top.id).review!;
  const singleLine = result.lines.join(" ");
  const show = (value: number) => Number(value.toPrecision(5));
  const inertia = 1.5 * 5.5 ** 3 / 12;
  assert.equal(result.state, "inside");
  assert.match(singleLine, /84 in between reaction lines.*sagging moment 10500 lbf·in.*peak shear 250 lbf/);
  assert.ok(singleLine.includes(`Bending ${show(10_500 / (inertia / 2.75))} psi vs 1500 psi entered limit · within limit.`));
  assert.ok(singleLine.includes(`Shear ${show(1.5 * 250 / (1.5 * 5.5))} psi vs 80 psi entered limit · within limit.`));
  assert.ok(singleLine.includes(`Flexural deflection ${show(500 * 84 ** 3 / (48 * beamDesign.modulusPsi * inertia))} in vs 0.2 in entered limit · within limit.`));
  assert.ok("load" in inspectGravityBearing(saved, left.id).incoming[0]);
  assert.match(guideMarkdown(saved), /Sawn member comparison[\s\S]*Elastic beam calculation/);

  const failed = saveGravityBearing(saved, top.id, {
    ...input,
    memberDesign: { ...beamDesign, bendingPsi: 1200, shearPsi: 40, deflectionIn: 0.16 },
  });
  const checked = inspectGravityBearing(failed, top.id).review!;
  assert.equal(checked.state, "member-exceeded");
  assert.equal(checked.lines.filter((line) => line.endsWith("exceeds limit.")).length, 3);
  assert.ok("problem" in inspectGravityBearing(failed, left.id).incoming[0]);
  assert.ok(validate(failed).some((finding) => finding.detail.includes("Bending") && finding.detail.includes("exceeds limit")));
  assert.equal(proposalRevisionChanges(saved, failed).bearing[0]?.priority, "exceeded");
  const question = buildQuestion("Check beam bending for P001");
  assert.ok(question);
  const answer = answerBuildQuestion(failed, question, validate(failed));
  assert.match(answer.detail, /Sawn member comparison.*exceeds limit/);
  assert.match(answer.rows?.[0].detail ?? "", /Resolve the upper bearing and member comparisons/);

  const staleSignature = {
    ...saved,
    gravityBearingCases: [{ ...saved.gravityBearingCases![0], memberDesignSignature: "previous-member-basis" }],
  };
  assert.match(inspectGravityBearing(staleSignature, top.id).review?.lines.join(" ") ?? "", /Reconfirm the member design values/);
  assert.throws(() => saveGravityBearing(project, top.id, { ...input, twoSeat: undefined }), /need an intact sawn member/);
});

test("member comparison uses the shifted reaction stations on a rotated member and holds balanced off-axis loads", () => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const rotation: [number, number, number] = [0, Math.PI / 4, 0];
  for (const piece of project.pieces) {
    piece.rotation = rotation;
    piece.position = rotate(piece.position, rotation);
  }
  const geometry = gravityBearingFootprint(project, top.id);
  const [xIn, , zIn] = rotate([16, 0, 0], rotation);
  const input = memberCase(left.id, right.id, 500, xIn);
  input.loads[0].zIn = zIn;
  const result = gravityBearingLines(geometry, input);
  assert.equal(result.state, "inside");
  assert.ok("reactions" in result && result.reactions);
  const [near, far] = [left, right].map((piece) => result.reactions!.find(({ supportId }) => supportId === piece.id)!);
  const projectStation = ({ x, z }: typeof near) => x * Math.cos(Math.PI / 4) - z * Math.sin(Math.PI / 4);
  const moment = near.lbf * (16 - projectStation(near));
  assert.ok(Math.abs(moment - 500 * (16 + 42) * (42 - 16) / 84) > 0.1);
  assert.ok(result.lines.join(" ").includes(`sagging moment ${Number(moment.toPrecision(5))} lbf·in`));
  assert.ok(result.lines.join(" ").includes(`${Number((projectStation(far) - projectStation(near)).toPrecision(5))} in between reaction lines`));

  const loads = [[-10, 0.25], [10, -0.25]].map(([long, across]) => {
    const [x, , z] = rotate([long, 0, across], rotation);
    return { name: "Off-axis load", lbf: 250, xIn: x, zIn: z };
  });
  const twist = gravityBearingLines(geometry, { ...input, loads });
  assert.equal(twist.state, "member-review");
  assert.match(twist.lines.join(" "), /needs a torsion review/);
  assert.ok(!("reactions" in twist));
});

test("end-loaded overhangs produce hogging and the largest chord deflection at the member ends", () => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  top.size[0] = 20;
  left.position[0] = -4;
  right.position[0] = 4;
  const input = memberCase(left.id, right.id);
  input.loads = [-10, 10].map((xIn) => ({ name: "End load", lbf: 50, xIn, zIn: 0 }));
  const geometry = gravityBearingFootprint(project, top.id);
  const check = gravityBearingLines(geometry, input);
  const inertia = 1.5 * 5.5 ** 3 / 12;
  const tipDeflection = (50 * 6 * 8 / 2 * 6 + 50 * 6 ** 3 / 3) / (beamDesign.modulusPsi * inertia);
  assert.equal(check.state, "inside");
  assert.match(check.lines.join(" "), /sagging moment 0 lbf·in · peak hogging moment 300 lbf·in/);
  assert.ok(check.lines.join(" ").includes(`Flexural deflection ${Number(tipDeflection.toPrecision(5))} in`));
  input.loads[0].xIn = -11;
  assert.equal(gravityBearingLines(geometry, input).state, "member-review");
});

test("named bearing cases retain independent loads, design values and downstream signatures", () => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const full = memberCase(left.id, right.id);
  const service = { ...memberCase(left.id, right.id, 320), memberDesign: {
    modulusPsi: beamDesign.modulusPsi, deflectionIn: 0.15, source: beamDesign.source,
  } };
  assert.throws(() => saveGravityBearing(project, top.id, {
    ...service, memberDesign: { ...service.memberDesign, deflectionIn: undefined },
  }, "Incomplete"), /stiffness and a deflection limit/);
  const partial = saveGravityBearing(saveGravityBearing(project, top.id, full), top.id, full, "Full storage");
  const missing = inspectGravityBearing(partial, left.id, undefined, "Service use").incoming[0];
  assert.ok("problem" in missing);
  assert.match(missing.problem, /needs a saved “Service use” bearing case/);
  assert.throws(() => saveGravityBearing(partial, left.id, supportedCase(15, [top.id]), "Service use"), /needs a saved/);

  const upper = saveGravityBearing(partial, top.id, service, "Service use");
  const twoCases = saveGravityBearing(
    saveGravityBearing(upper, left.id, supportedCase(15, [top.id]), "Service use"),
    left.id, supportedCase(15, [top.id]), "FULL STORAGE",
  );
  const restored = projectSchema.parse(JSON.parse(JSON.stringify(twoCases)));
  const selected = (state: typeof restored, id: string, name?: string) => inspectGravityBearing(state, id, undefined, name);
  assert.equal(selected(restored, top.id).entry?.caseName, undefined);
  assert.equal(selected(restored, top.id, "Full storage").entry?.memberDesign?.deflectionIn, 0.2);
  assert.equal(selected(restored, top.id, "service use").entry?.memberDesign?.deflectionIn, 0.15);
  assert.match(selected(restored, top.id, "Service use").review?.lines.join(" ") ?? "", /Flexural deflection .*within limit/);
  assert.doesNotMatch(selected(restored, top.id, "Service use").review?.lines.join(" ") ?? "", /Bending .*entered limit/);
  assert.match(selected(restored, left.id, "Full storage").review?.lines.join(" ") ?? "", /265 lbf resultant/);
  assert.match(selected(restored, left.id, "Service use").review?.lines.join(" ") ?? "", /175 lbf resultant/);
  assert.match(guideMarkdown(restored), /P001 · Full storage[\s\S]*P001 · Service use/);

  const modified = saveGravityBearing(restored, top.id, memberCase(left.id, right.id, 340), " service USE ");
  assert.equal(selected(modified, top.id, "Service use").entry?.caseName, "Service use");
  assert.equal(selected(modified, left.id, "Service use").review?.state, "stale");
  assert.equal(selected(modified, left.id, "Full storage").review?.state, "inside");
  const removed = saveGravityBearing(modified, top.id, null, "SERVICE USE");
  assert.equal(selected(removed, top.id, "Service use").entry, undefined);
  assert.equal(selected(removed, top.id, "Full storage").review?.state, "inside");
  assert.equal(selected(removed, top.id).review?.state, "inside");
  const existing = upper.gravityBearingCases!.find(({ caseName }) => caseName === "Service use")!;
  assert.equal(projectSchema.safeParse({
    ...upper, gravityBearingCases: [...upper.gravityBearingCases!, { ...existing, caseName: "SERVICE USE" }],
  }).success, false);
});

test("Checks, proposal review and Chat distinguish multiple failed bearing cases on the same member", () => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const full = memberCase(left.id, right.id);
  const service = memberCase(left.id, right.id, 325);
  const first = saveGravityBearing(project, top.id, full, "Full storage");
  const before = saveGravityBearing(first, top.id, service, "Service use");
  const after = saveGravityBearing(
    saveGravityBearing(before, top.id, { ...full, memberDesign: { bendingPsi: 1200, shearPsi: 80, source: beamDesign.source } }, "Full storage"),
    top.id, { ...service, memberDesign: { ...beamDesign, deflectionIn: 0.1 } }, "Service use",
  );
  const findings = validate(after);
  const review = proposalRevisionChanges(before, after).bearing;
  assert.equal(review.length, 2);
  assert.equal(new Set(review.map(({ findingId }) => findingId)).size, 2);
  assert.ok(review.every(({ priority, findingId }) => priority === "exceeded" && findings.some(({ id }) => id === findingId)));
  const strength = findings.find(({ id }) => id === gravityBearingFindingId({ pieceId: top.id, caseName: "Full storage" }));
  assert.match(strength?.detail ?? "", /Bending .*exceeds limit/);
  assert.doesNotMatch(strength?.detail ?? "", /Flexural deflection/);
  const id = gravityBearingFindingId({ pieceId: top.id, caseName: "Service use" });
  assert.notEqual(gravityBearingFindingId({ pieceId: top.id, caseName: "Service 😀" }),
    gravityBearingFindingId({ pieceId: top.id, caseName: "Service 😁" }));
  assert.match(findings.find((finding) => finding.id === id)?.detail ?? "", /Flexural deflection .* exceeds limit/);
  const question = buildQuestion('Check beam bending for P001 in case "service use"');
  assert.ok(question);
  const answer = answerBuildQuestion(after, question, findings);
  assert.match(answer.detail, /Service use.*325 lbf resultant/);
  assert.deepEqual(answer.link?.action, { kind: "wood-support", id: top.id, bearing: true, caseName: "Service use" });
  const all = buildQuestion("Show bearing load cases for P001")!;
  assert.ok(answerBuildQuestion(after, all, findings).rows?.some(({ title }) => title === "Service use"));
});

const testRestraint = {
  adjustedMinModulusPsi: 450_000,
  saggingEffectiveLengthIn: 84,
  rotationRestraintConfirmed: true as const,
  source: "Synthetic support rotation restraint and NDS 2018 effective length",
};

test("lateral stability reproduces the Appendix D equation and changes the governing bending result", () => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const input = memberCase(left.id, right.id);
  const longRestraint = { ...testRestraint, saggingEffectiveLengthIn: 170 };
  const NDS = beamLateralStability(1.5, 5.5, 170, 450_000, 1500);
  const ratio = 1.2 * 450_000 / (170 * 5.5 / 1.5 ** 2) / 1500;
  const root = (1 + ratio) / 1.9;
  assert.ok(Math.abs(NDS.factor - (root - Math.sqrt(root ** 2 - ratio / 0.95))) < 1e-12);
  assert.equal(gravityBearingLines(gravityBearingFootprint(project, top.id), input).state, "inside");

  const checked = saveGravityBearing(project, top.id, {
    ...input, memberDesign: { ...input.memberDesign, stability: longRestraint },
  }, "Unbraced beam");
  const restored = projectSchema.parse(JSON.parse(JSON.stringify(checked)));
  const review = inspectGravityBearing(restored, top.id, undefined, "Unbraced beam").review!;
  assert.equal(review.state, "member-exceeded");
  assert.match(review.lines.join(" "), /Rᵦ 20.385 · FᵦE 1299.5 psi · Cₗ 0.75217/);
  assert.match(review.lines.join(" "), /Sagging bending 1388.4 psi vs 1128.3 psi stability-adjusted limit · exceeds limit/);
  assert.ok("problem" in inspectGravityBearing(restored, left.id, undefined, "Unbraced beam").incoming[0]);
  assert.match(guideMarkdown(restored), /2018 NDS beam stability[\s\S]*2018 NDS Appendix D beam stability/);
  const question = buildQuestion('Check beam lateral stability for P001 in case "Unbraced beam"')!;
  assert.match(answerBuildQuestion(restored, question, validate(restored)).detail, /Cₗ 0.75217/);

  const slender = gravityBearingLines(gravityBearingFootprint(project, top.id), {
    ...input, memberDesign: { ...input.memberDesign, stability: { ...testRestraint, saggingEffectiveLengthIn: 1100 } },
  });
  assert.equal(slender.state, "member-exceeded");
  assert.match(slender.lines.join(" "), /Rᵦ .* exceeds limit of 50/);
});

test("opposite compression edges require their own effective lengths when an overhang causes hogging", () => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  top.size[0] = 20;
  left.position[0] = -4;
  right.position[0] = 4;
  const input = memberCase(left.id, right.id, 200);
  input.loads.push(...[-10, 10].map((xIn) => ({ name: "End load", lbf: 50, xIn, zIn: 0 })));
  const geometry = gravityBearingFootprint(project, top.id);
  const stability = { ...testRestraint, saggingEffectiveLengthIn: 8 };
  const incomplete = gravityBearingLines(geometry, { ...input, memberDesign: { ...beamDesign, stability } });
  assert.equal(incomplete.state, "member-review");
  assert.match(incomplete.lines.join(" "), /Sagging bending .* within limit/);
  assert.match(incomplete.lines.join(" "), /Hogging puts the bottom edge in compression/);
  assert.ok(!("reactions" in incomplete));
  const full = gravityBearingLines(geometry, {
    ...input, memberDesign: { ...beamDesign, stability: { ...stability, hoggingEffectiveLengthIn: 18 } },
  });
  assert.equal(full.state, "inside");
  assert.match(full.lines.join(" "), /Sagging stability · 8 in effective length/);
  assert.match(full.lines.join(" "), /Hogging stability · 18 in effective length/);
  assert.match(full.lines.join(" "), /Hogging bending .* within limit/);
});

test("an edit to nearby restraint geometry invalidates only the saved stability evidence", () => {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const block = part("Lateral blocking", "stud", [8, 1.5, 3.5], [0, 5.75, 2.5], top.stepId, top.assembly);
  const model = ensurePartLabels({ ...project, pieces: [...project.pieces, block] });
  const input = memberCase(left.id, right.id);
  const stableInput = { ...input, memberDesign: { ...beamDesign, stability: testRestraint } };
  const withCases = saveGravityBearing(saveGravityBearing(model, top.id, input, "Manual allowable"), top.id, stableInput, "With bracing");
  assert.equal(inspectGravityBearing(withCases, top.id, undefined, "With bracing").review?.state, "inside");
  const changed = { ...withCases, pieces: withCases.pieces.filter(({ id }) => id !== block.id) };
  const invalid = inspectGravityBearing(changed, top.id, undefined, "With bracing").review!;
  assert.equal(invalid.state, "member-review");
  assert.match(invalid.lines.join(" "), /Reconfirm the lateral restraint.*nearby framing/);
  assert.equal(inspectGravityBearing(changed, top.id, undefined, "Manual allowable").review?.state, "inside");
  assert.equal(proposalRevisionChanges(withCases, changed).bearing[0]?.priority, "lost");
});

const restraintInput = (seatId: string, upper: string, lower: string) => ({
  seatId, transverseLbf: 0, rollLbfIn: 300,
  upper: { pieceId: upper, beamPsi: 70, blockPsi: 60, attachmentLbf: 120 },
  lower: { pieceId: lower, beamPsi: 70, blockPsi: 60, attachmentLbf: 120 },
  source: "Synthetic design actions, equal bearing stiffness and adjusted connection limits",
});

test("transverse seat restraint balances force and roll moment at the blocking faces", () => {
  const { project, top, left, right, upper, lower } = gravitySeatRestraintFixture();
  const gravity = splitCase(left.id, right.id, 0, 0);
  const restraint = restraintInput(left.id, upper.id, lower.id);
  const saved = saveGravityBearing(project, top.id, { ...gravity, seatRestraints: [restraint] }, "Transverse seat");
  const restored = projectSchema.parse(JSON.parse(JSON.stringify(saved)));
  const review = inspectGravityBearing(restored, top.id, undefined, "Transverse seat").review!;
  assert.equal(review.state, "inside");
  assert.ok("load" in inspectGravityBearing(restored, left.id, undefined, "Transverse seat").incoming[0]);
  const text = review.lines.join(" ");
  // With two 4 in² contacts at Y ±1.5 in and each 1 in high, ∫Y²dA = 56/3 in⁴.
  const gradient = 300 / (56 / 3);
  const positiveForce = gradient * 1.5 * 4;
  const pressureLine = 1.5 + 1 / (12 * 1.5);
  const show = (value: number) => Number(value.toPrecision(5));
  assert.ok(text.includes(`Upper block P004 receives ${show(positiveForce)} lbf transverse at Y ${show(pressureLine)} in`));
  assert.ok(text.includes(`Lower block P005 receives ${show(-positiveForce)} lbf transverse at Y ${show(-pressureLine)} in`));
  assert.ok(text.includes(`Peak bearing pressure ${show(gradient * 2)} psi`));
  assert.ok(Math.abs(2 * positiveForce * pressureLine - 300) < 1e-10);
  assert.match(guideMarkdown(restored), /Transverse restraint at P002[\s\S]*Seat restraint equilibrium/);

  const withForce = gravityBearingLines(gravityBearingFootprint(project, top.id), {
    ...gravity, seatRestraints: [{ ...restraint, transverseLbf: 40 }],
  });
  assert.equal(withForce.state, "inside");
  assert.ok(withForce.lines.join(" ").includes(`Upper block P004 receives ${show(positiveForce + 20)} lbf`));
  assert.ok(withForce.lines.join(" ").includes(`Lower block P005 receives ${show(-positiveForce + 20)} lbf`));

  const failed = saveGravityBearing(restored, top.id, {
    ...gravity, seatRestraints: [{ ...restraint,
      upper: { ...restraint.upper, attachmentLbf: 90 },
      lower: { ...restraint.lower, blockPsi: 30 },
    }],
  }, "Transverse seat");
  const bad = inspectGravityBearing(failed, top.id, undefined, "Transverse seat").review!;
  assert.equal(bad.state, "restraint-exceeded");
  assert.ok("problem" in inspectGravityBearing(failed, left.id, undefined, "Transverse seat").incoming[0]);
  assert.match(bad.lines.join(" "), /P004 exceeds its entered attachment path limit.*P005 exceeds an entered wood bearing limit/);
  assert.ok(validate(failed).some(({ pieceIds, detail }) => pieceIds?.includes(upper.id) &&
    pieceIds.includes(lower.id) && detail.includes("attachment path limit")));
  assert.equal(proposalRevisionChanges(restored, failed).bearing[0]?.priority, "exceeded");
  const question = buildQuestion('Check beam blocking for P001 in case "Transverse seat"')!;
  assert.match(answerBuildQuestion(failed, question, validate(failed)).detail, /P004 exceeds its entered attachment path limit/);
});

test("seat restraint holds reversed or misaligned blocking and stales after a block moves", () => {
  const { project, top, left, right, upper, lower } = gravitySeatRestraintFixture();
  const gravity = splitCase(left.id, right.id, 0, 0);
  const restraint = restraintInput(left.id, upper.id, lower.id);
  const input = { ...gravity, seatRestraints: [restraint] };
  const geometry = gravityBearingFootprint(project, top.id);
  const reversed = gravityBearingLines(geometry, { ...gravity, seatRestraints: [{ ...restraint, rollLbfIn: -300 }] });
  assert.equal(reversed.state, "restraint-review");
  assert.match(reversed.lines.join(" "), /unload, require tension or make partial contact/);
  assert.ok(!("reactions" in reversed));

  const offset = { ...project, pieces: project.pieces.map((piece) => piece.id === lower.id
    ? { ...piece, position: [-41.5, piece.position[1], piece.position[2]] as [number, number, number] } : piece) };
  const wrongStation = gravityBearingLines(gravityBearingFootprint(offset, top.id), input);
  assert.equal(wrongStation.state, "restraint-review");
  assert.match(wrongStation.lines.join(" "), /centers must align at the same station/);
  const saved = saveGravityBearing(project, top.id, input);
  const changed = { ...saved, pieces: offset.pieces };
  const preview = inspectGravityBearing(changed, top.id).review!;
  assert.equal(preview.state, "restraint-review");
  assert.match(preview.lines.join(" "), /Reconfirm the transverse seat restraint/);
  assert.equal(proposalRevisionChanges(saved, changed).bearing[0]?.priority, "lost");
  const swappedGrain = { ...saved, pieces: saved.pieces.map((piece) => piece.id === lower.id
    ? { ...piece, stockLengthAxis: 2 as const } : piece) };
  assert.equal(inspectGravityBearing(swappedGrain, top.id).review?.state, "restraint-review");
});

test("elastic screw loading resolves the direct force, in-plane torque and separate prying moment", () => {
  const group = elasticFastenerGroup([[0, -2, -1], [0, 2, -1], [0, -2, 1], [0, 2, 1]], [1, 0, 0], [-0.75, 1, 0], [0, 0, 100])!;
  assert.equal(group.planeMoment, 100);
  assert.equal(group.otherMoment, 75);
  assert.deepEqual(group.shear, [[0, 5, 15], [0, 5, 35], [0, -5, 15], [0, -5, 35]]);
  assert.deepEqual(elasticFastenerGroup([[0, -1, 0], [0, 1, 0]], [1, 0, 0], [0, 2, 0], [0, 0, 100])?.shear,
    [[0, 0, -50], [0, 0, 150]]);
  assert.equal(elasticFastenerGroup([[0, -2, 0], [0, 2, 0]], [1, 0, 0], [0, 0, 0], [100, 0, 0]), undefined);
});

test("seat blocking feeds eccentric shear into a reviewed screw group and checks the independent moment path", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-11-24T16:00:00Z") });
  const { project, top, left, right, upper, lower, plan, input } = gravityRestraintScrewsFixture();
  const reviewed = fastenerReviews(project).find((row) => row.plan.id === plan.id)!;
  assert.equal(reviewSdwsStrength(project, reviewed)?.state, "within");
  const gravity = splitCase(left.id, right.id, 0, 0);
  const screws = { planId: plan.id, caseName: "Blocking shear", inPlaneMomentAllowableLbfIn: 120,
    independentMomentAllowableLbfIn: 200, source: "Synthetic equal screw stiffness and independent rotation restraint at this load" };
  const restraint = restraintInput(left.id, upper.id, lower.id);
  const linked = { ...restraint, rollLbfIn: 1100, upper: { ...restraint.upper, attachmentLbf: 250, screws },
    lower: { ...restraint.lower, attachmentLbf: 250 } };
  const geometry = gravityBearingFootprint(project, top.id);
  const result = gravityBearingLines(geometry, { ...gravity, seatRestraints: [linked] });
  const text = result.lines.join(" ");
  assert.equal(result.state, "restraint-exceeded");
  assert.match(text, /181.32 lbf group shear · 96.703 lbf·in moment in the attachment plane · 135.99 lbf·in out-of-plane moment/);
  assert.match(text, /139.01 lbf calculated shear/);
  assert.match(text, /136.5 lbf adjusted shear allowable/);
  assert.match(text, /demand exceeds the adjusted screw allowable/);
  const unsupported = gravityBearingLines(geometry, { ...gravity, seatRestraints: [
    { ...linked, upper: { ...linked.upper, screws: { ...screws, independentMomentAllowableLbfIn: 0 } } },
  ] });
  assert.match(unsupported.lines.join(" "), /Out-of-plane moment exceeds the documented independent path limit/);
  const within = saveGravityBearing(project, top.id, { ...gravity, seatRestraints: [{ ...linked, rollLbfIn: 900 }] }, "Blocking transfer");
  const restored = projectSchema.parse(JSON.parse(JSON.stringify(within)));
  assert.equal(inspectGravityBearing(restored, top.id, undefined, "Blocking transfer").review?.state, "inside");
  assert.match(guideMarkdown(restored), /calculated elastic screw shear envelope[\s\S]*Elastic fastener group/);
  const changed = saveSdwsStrength(restored, plan.id, { ...input, lateralFactor: 0.8 });
  assert.equal(inspectGravityBearing(changed, top.id, undefined, "Blocking transfer").review?.state, "restraint-review");
});
