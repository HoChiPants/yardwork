import assert from "node:assert/strict";
import test from "node:test";
import { fastenerScheduleCsv } from "../src/fastenerCsv";
import { compareFastenerContactRows, previewFastenerContactRow } from "../src/fastenerContactRow";
import {
  addMissingFastenerPacks,
  fastenerPurchaseSummary,
} from "../src/fastenerPurchases";
import { fastenerReviews, saveFastenerPlan } from "../src/fastenings";
import { guideMarkdown } from "../src/engine";
import { homeDepotShoppingList } from "../src/handoff";
import { blank, part, projectSchema, type V3 } from "../src/model";
import { rotate } from "../src/spatial";
import { reviewSdwsPlacement } from "../src/sdwsPlacement";
import { sdwsGroupFixture, sdwsStrengthFixture } from "./fixtures/sdwsStrength";

const options = { productId: "grk-cabinet-114069" as const };
const inputs = { count: 3, endInset: 2, beforeFloorPlacement: false };
function cabinet() {
  const project = blank("Cabinet joint");
  const make = (name: string, size: V3, position: V3) =>
    part(name, "plywood", size, position, project.steps[0].id, "Casework");
  const top = make("Shelf", [36, 0.75, 15], [0, 17.125, 0]);
  const bottom = make("Base", [36, 0.75, 15], [0, 0.375, 0]);
  const divider = make("Divider", [0.75, 16, 15], [0, 8.75, 0]);
  divider.stockLengthAxis = 1;
  project.pieces.push(top, bottom, divider);
  return { project, top, bottom, divider };
}

test("contact row transfers evenly spaced marks, uses explicit purchase quantities and preserves the plan in exports", () => {
  const { project, top, divider } = cabinet();
  const before = JSON.stringify(project);
  const preview = previewFastenerContactRow(
    project,
    top.id,
    divider.id,
    inputs,
    options,
  );
  assert.equal(JSON.stringify(project), before);
  assert.deepEqual(
    [preview.length, preview.width, preview.spacing],
    [15, 0.75, 5.5],
  );
  assert.deepEqual(
    preview.review.locations.map(({ entranceWorld }) => entranceWorld),
    [
      [0, 17.5, -5.5],
      [0, 17.5, 0],
      [0, 17.5, 5.5],
    ],
  );
  assert.deepEqual(
    preview.review.locations.map(
      ({ receiverEnterDepth }) => receiverEnterDepth,
    ),
    [0.75, 0.75, 0.75],
  );
  assert.equal(preview.review.state, "needs-measurements");
  assert.equal(preview.plan.measurements.surfaceToTipDepth, null);
  const saved = saveFastenerPlan(project, preview.plan);
  const purchase = fastenerPurchaseSummary(saved).products.find(
    ({ productId }) => productId === options.productId,
  );
  assert.equal(purchase?.plannedScrews, 3);
  assert.equal(purchase.requiredPacks, 1);
  assert.equal(saved.supplies.length, 0);
  const ordered = addMissingFastenerPacks(saved, options.productId);
  assert.match(homeDepotShoppingList(ordered).text, /#203556408/);
  assert.match(guideMarkdown(ordered), /Center spacing 5.5 in/);
  assert.match(fastenerScheduleCsv(ordered), /Contact row mark 3/);
  assert.deepEqual(
    projectSchema.parse(JSON.parse(JSON.stringify(ordered))).fastenerPlans,
    saved.fastenerPlans,
  );
  assert.throws(
    () => previewFastenerContactRow(saved, top.id, divider.id, inputs, options),
    /duplicate|coincident|overlap|another plan/i,
  );
});

test("a floor-side row requires explicit staged access and an intervening part blocks individual entries", () => {
  const { project, top, bottom, divider } = cabinet();
  assert.throws(
    () =>
      previewFastenerContactRow(
        project,
        bottom.id,
        divider.id,
        inputs,
        options,
      ),
    /modeled floor blocks access/,
  );
  const fromBelow = previewFastenerContactRow(
    project,
    bottom.id,
    divider.id,
    { ...inputs, beforeFloorPlacement: true },
    options,
  );
  assert.equal(fromBelow.floorAccess, true);
  assert.match(fromBelow.plan.notes, /before setting the assembly down/);
  assert.ok(
    fromBelow.review.locations.every(
      ({ entranceWorld, driveWorld }) =>
        entranceWorld?.[1] === 0 && driveWorld?.[1] === 1,
    ),
  );
  assert.throws(
    () =>
      previewFastenerContactRow(
        project,
        top.id,
        divider.id,
        { ...inputs, endInset: 7.5 },
        options,
      ),
    /too little room/,
  );
  project.pieces.push(
    part(
      "Obstacle on one entry",
      "plywood",
      [2, 0.75, 2],
      [0, 17.875, 5.5],
      top.stepId,
      "Test",
    ),
  );
  assert.throws(
    () =>
      previewFastenerContactRow(project, top.id, divider.id, inputs, options),
    /covers the centered entry face/,
  );
});

test("a pilot wider than the receiving edge becomes a conflict even while the tip centerline fits", () => {
  const { project, top, divider } = cabinet();
  const rotation: V3 = [0, 0.5, 0];
  for (const piece of project.pieces) {
    piece.position = rotate(piece.position, rotation);
    piece.rotation = rotation;
  }
  const { plan } = previewFastenerContactRow(
    project,
    top.id,
    divider.id,
    inputs,
    options,
  );
  const measurements = {
    surfaceToTipDepth: 1.25,
    pilotDepth: 1,
    pilotDiameter: 0.8,
    basis: "Synthetic fixture",
    measuredAt: new Date().toISOString(),
  };
  const saved = saveFastenerPlan(project, { ...plan, measurements });
  const [conflict] = fastenerReviews(saved);
  assert.equal(conflict.activePointCount, 0);
  assert.ok(
    conflict.locations.every(
      ({ penetration, issues }) =>
        penetration === 0.5 &&
        issues.some(({ code }) => code === "pilot-receiver-edge"),
    ),
  );
  const [cleared] = fastenerReviews(
    saveFastenerPlan(saved, {
      ...plan,
      measurements: { ...measurements, pilotDiameter: 0.125 },
    }),
  );
  assert.equal(cleared.state, "path-reviewed");
  assert.equal(cleared.activePointCount, 3);
});

test("the SDWS fitter uses different start and end insets when the member grain directions cross", () => {
  const fixture = sdwsStrengthFixture(undefined, 1.5, true);
  const head = { ...fixture.head, size: [12, 3.5, 1.5] as V3 };
  const receiver = { ...fixture.receiver, position: [2, 4, -1.5] as V3 };
  const project = {
    ...fixture.project,
    pieces: [head, receiver],
    fastenerPlans: [],
  };
  const opts = { productId: fixture.plan.productId };
  const now = Date.parse("2026-11-24T16:00:00Z");
  const input = {
    ...inputs,
    count: 2,
    endInset: NaN,
    fitToReport: true,
    placement: "parallel" as const,
  };
  const fitted = previewFastenerContactRow(
    project,
    head.id,
    receiver.id,
    input,
    opts,
    now,
  );
  assert.equal(fitted.fitted?.maxCount, 2);
  assert.ok(Math.abs(fitted.fitted!.startInset - 1) < 1e-6);
  assert.ok(Math.abs(fitted.fitted!.endInset - 2.75) < 1e-6);
  assert.ok(Math.abs(fitted.spacing - 1.75) < 1e-6);
  assert.equal(fitted.placementReview?.state, "within");
  assert.match(fitted.plan.notes, /Start inset 1 in, end inset 2.75 in/);
  assert.equal(fitted.review.state, "needs-measurements");
  const manual = previewFastenerContactRow(
    project,
    head.id,
    receiver.id,
    { ...input, fitToReport: false, endInset: 1 },
    opts,
    now,
  );
  assert.equal(manual.placementReview?.state, "short");
  assert.match(
    manual.placementReview?.issues.join(" ") ?? "",
    /edge or end distance/,
  );
  assert.throws(
    () =>
      previewFastenerContactRow(
        project,
        head.id,
        receiver.id,
        { ...input, count: 3 },
        opts,
        now,
      ),
    /fit 2 marks/,
  );
});

test("the placement-only check distinguishes load directions and asks for a current report after expiration", () => {
  const { project } = sdwsGroupFixture([
    [-2, 0],
    [-0.5, 0],
    [1, 0],
  ]);
  const [review] = fastenerReviews(project);
  const now = Date.parse("2026-11-24T16:00:00Z");
  assert.match(
    reviewSdwsPlacement(project, review, "parallel", now)?.issues.join(" ") ??
      "",
    /along grain is 1.5 in. The minimum is 2 in/,
  );
  assert.equal(
    reviewSdwsPlacement(project, review, "perpendicular", now)?.state,
    "within",
  );
  assert.equal(
    reviewSdwsPlacement(project, review, "withdrawal", now)?.state,
    "short",
  );
  assert.equal(
    reviewSdwsPlacement(
      project,
      { ...review, locations: [review.locations[0], review.locations[2]] },
      "all",
      now,
    )?.state,
    "within",
  );
  assert.match(
    reviewSdwsPlacement(project, review, "parallel", Date.parse("2027-03-01"))
      ?.issues[0] ?? "",
    /Verify the current ER-192/,
  );
});

test("fitted staggered marks use the shared contact, respect the selected load case and remain unmeasured on save", () => {
  const fixture = sdwsStrengthFixture();
  const { head, receiver } = fixture;
  const project = { ...fixture.project, fastenerPlans: [], fastenerPlanLabels: [] };
  const options = { productId: fixture.plan.productId };
  const date = Date.parse("2026-11-24T16:00:00Z");
  const input = { count: 12, endInset: NaN, beforeFloorPlacement: false, pattern: "staggered" as const, placement: "parallel" as const };
  const before = JSON.stringify(project);
  assert.throws(() => previewFastenerContactRow(project, head.id, receiver.id, { ...input, pattern: "single", fitToReport: true }, options, date), /fit 10 marks/);
  const staggered = previewFastenerContactRow(project, head.id, receiver.id, input, options, date);
  assert.equal(JSON.stringify(project), before);
  assert.equal(staggered.plan.locations.length, 12);
  assert.equal(staggered.fitted?.maxCount, 19);
  assert.equal(staggered.rowSeparation, 3.5);
  assert.equal(staggered.placementReview?.state, "within");
  assert.equal(staggered.review.state, "needs-measurements");
  assert.deepEqual(staggered.plan.locations.slice(0, 2).map(({ entranceLocal }) => entranceLocal?.[1]).sort(), [-1.75, 1.75]);
  const saved = saveFastenerPlan(project, staggered.plan);
  assert.match(guideMarkdown(saved), /12 modeled centers in two staggered rows/);
  assert.equal(saved.fastenerPlans[0].measurements.surfaceToTipDepth, null);

  const narrow = { ...project, pieces: [head, receiver].map((piece) => ({ ...piece, size: [24, 2.5, 1.5] as V3 })) };
  const lateral = previewFastenerContactRow(narrow, head.id, receiver.id, input, options, date);
  assert.equal(lateral.rowSeparation, 0.5);
  assert.equal(lateral.placementReview?.state, "within");
  assert.match(lateral.placementReview.lines.join(" "), /0\.5 in between rows/);
  assert.throws(() => previewFastenerContactRow(narrow, head.id, receiver.id, { ...input, count: 4, placement: "all" }, options, date), /0\.875 in is needed between the staggered rows.*leaves 0\.5 in/);
  assert.throws(() => previewFastenerContactRow(narrow, head.id, receiver.id, input, options, Date.parse("2027-03-01")), /current ER-192 revision/);
});

test("row comparison traces the same demand-side placement case for each layout and retains the blocking reason", () => {
  const { project: fixture, plan, head, receiver } = sdwsStrengthFixture();
  const project = { ...fixture, fastenerPlans: [], fastenerPlanLabels: [] };
  const basis = { count: 12, endInset: NaN, beforeFloorPlacement: false, placement: "parallel" as const };
  const options = { productId: plan.productId };
  const date = Date.parse("2026-11-24T16:00:00Z");
  const before = JSON.stringify(project);
  const [single, aligned, staggered] = compareFastenerContactRows(project, head.id, receiver.id, basis, options, date);
  assert.equal(JSON.stringify(project), before);
  assert.match(single.issue ?? "", /fit 10 marks/);
  assert.equal(aligned.preview?.fitted?.maxCount, 20);
  assert.equal(staggered.preview?.fitted?.maxCount, 19);
  assert.equal(aligned.preview?.placementReview?.lateralRowFactor, 0.91);
  assert.equal(aligned.preview?.rowSpacing, 3.6);
  assert.deepEqual(aligned.preview?.plan.locations.slice(0, 2).map(({ entranceLocal }) => entranceLocal?.slice(0, 2)), [[-9, 1.75], [-9, -1.75]]);

  const narrow = { ...project, pieces: project.pieces.map((piece) => ({ ...piece, size: [24, 2.5, 1.5] as V3 })) };
  const short = compareFastenerContactRows(narrow, head.id, receiver.id, { ...basis, count: 8 }, options, date);
  assert.equal(short[0].preview?.placementReview?.lateralRowFactor, 1);
  assert.match(short[1].issue ?? "", /1 in is needed between the aligned rows.*leaves 0\.5 in/);
  assert.equal(short[2].preview?.placementReview?.lateralRowFactor, 0.91);
  const odd = compareFastenerContactRows(project, head.id, receiver.id, { ...basis, count: 11 }, options, date);
  assert.equal(odd[1].preview?.plan.locations.length, 11);
  assert.equal(odd[1].preview?.placementReview?.state, "within");

  const blocker = part("Entry obstruction", "two-six", [24, 5.5, 1.5], [0, 4, 1.5], head.stepId, "Joint");
  const obstructed = compareFastenerContactRows({ ...project, pieces: [...project.pieces, blocker] }, head.id, receiver.id, { ...basis, count: 8 }, options, date);
  assert.ok(obstructed.every(({ preview, issue }) => !preview && issue?.includes("covers the centered entry face")));
});
