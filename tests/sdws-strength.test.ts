import assert from "node:assert/strict";
import { test } from "node:test";
import { answerConnectionQuestion, connectionQuestion } from "../src/connectionQuestions";
import { previewFastenerContactRow } from "../src/fastenerContactRow";
import { captureFastenerReference } from "../src/fastenerReferences";
import { addFastenerLocation, fastenerReviews, retainFastenerLabelHistory, saveFastenerPlan } from "../src/fastenings";
import { guideMarkdown, validate } from "../src/engine";
import { part, projectSchema, type V3 } from "../src/model";
import { partLabel } from "../src/partLabels";
import { blankProjectCode } from "../src/projectCodeSchema";
import { compareSdwsLayoutsUnderLoad, draftSdwsLoadFromArchive, findSdwsLayoutCounts, previewSdwsLayoutRevision } from "../src/sdwsLayoutLoadComparison";
import { pryingAnchorReview } from "../src/sdwsPryingTension";
import { reviewSdwsPlacement } from "../src/sdwsPlacement";
import { evaluateSdwsStrength, reviewSdwsStrength, saveSdwsStrength, sdwsCombinedAllowable } from "../src/sdwsStrength";
import type { SdwsStrengthInput } from "../src/sdwsStrengthSchema";
import { rotate } from "../src/spatial";
import { screenWoodBeamConnectionShear } from "../src/woodBeamConnectionShear";
import { sdwsGroupFixture, sdwsPryingAnchorFixture, sdwsSharedAnchorFixture, sdwsSharedBearingFixture, sdwsStrengthFixture, staggeredSdwsPoints } from "./fixtures/sdwsStrength";

const date = Date.parse("2026-11-24T16:00:00Z");
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} vs ${b}`);

test("an aligned four-screw group applies the report row factor once and checks the whole-joint wood allowable", () => {
  const { project, input } = sdwsGroupFixture();
  const [review] = fastenerReviews(project, date);
  const checked = evaluateSdwsStrength(project, review, input, date);
  assert.deepEqual(checked.issues, []);
  assert.equal(checked.state, "within");
  const result = checked.lines.join(" ");
  assert.match(result, /4 screws · documented equal shares/);
  assert.match(result, /4 in along grain · 1\.5 in across grain/);
  assert.match(result, /60 lbf lateral parallel to receiving grain versus 95\.55 lbf adjusted shear allowable.*40 lbf withdrawal.*Table 26 spacing factor 0\.91/);
  assert.match(result, /288\.444 lbf resultant versus 300 lbf documented local wood allowable/);
  assert.match(result, /300 lbf allowable for the centered joint · local wood allowable governs/);
  const weakerWood = evaluateSdwsStrength(project, review, { ...input, cases: [{ ...input.cases[0], woodAllowableLbf: 285 }] }, date);
  assert.equal(weakerWood.state, "exceeded");
  assert.match(weakerWood.issues.join(" "), /exceeds the documented local wood allowable for the group/);
});

test("group geometry identifies the in-row direction, withdrawal spacing and partial rows", () => {
  const { project, input } = sdwsGroupFixture();
  const cross = evaluateSdwsStrength(project, fastenerReviews(project, date)[0], { ...input,
    cases: [{ ...input.cases[0], lateralDirection: "perpendicular" }] }, date);
  assert.equal(cross.state, "verify");
  assert.match(cross.issues.join(" "), /needs at least 2 in along the load within each row/);

  const row = sdwsGroupFixture([[-2, 0], [2, 0]]);
  const along = evaluateSdwsStrength(row.project, fastenerReviews(row.project, date)[0], row.input, date);
  assert.doesNotMatch(along.lines.join(" "), /Table 26 spacing factor/);
  const across = evaluateSdwsStrength(row.project, fastenerReviews(row.project, date)[0], { ...row.input,
    cases: [{ ...row.input.cases[0], lateralDirection: "perpendicular" }] }, date);
  assert.match(across.lines.join(" "), /Table 26 spacing factor 0\.91/);

  const close = sdwsGroupFixture([[-2, -0.375], [2, -0.375], [-2, 0.375], [2, 0.375]]);
  const short = evaluateSdwsStrength(close.project, fastenerReviews(close.project, date)[0], close.input, date);
  assert.match(short.issues.join(" "), /Table 26.*Table 39/);
  const partial = sdwsGroupFixture([[-2, -0.75], [2, -0.75], [0, 0.75]]);
  const reviewed = evaluateSdwsStrength(partial.project, fastenerReviews(partial.project, date)[0], { ...partial.input,
    cases: [{ ...partial.input.cases[0], lateralLbf: 120, withdrawalLbf: 60 }] }, date);
  assert.equal(reviewed.state, "within");
  assert.match(reviewed.lines.join(" "), /2 in along grain · 1\.5 in across grain/);
});

test("Figure 20 staggers require 7/16 in in both projections and keep the withdrawal and row reduction checks", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, input, head, receiver, plan } = sdwsGroupFixture(staggeredSdwsPoints);
  const [review] = fastenerReviews(project, date);
  for (const lateralDirection of ["parallel", "perpendicular"] as const) {
    const action = { ...input.cases[0], lateralDirection, withdrawalLbf: 0 };
    const checked = evaluateSdwsStrength(project, review, { ...input, cases: [action] }, date);
    assert.equal(checked.state, "within");
    assert.match(checked.lines.join(" "), /0\.4375 in along the load · 0\.4375 in between rows/);
    assert.match(checked.lines.join(" "), /95\.55 lbf adjusted shear allowable.*Table 26 spacing factor 0\.91/);
    assert.equal(reviewSdwsPlacement(project, review, lateralDirection, date)?.state, "within");
  }
  const combined = evaluateSdwsStrength(project, review, input, date);
  assert.equal(combined.state, "verify");
  assert.match(combined.issues.join(" "), /withdrawal \(Table 39\)/);
  assert.equal(reviewSdwsPlacement(project, review, "all", date)?.state, "short");

  const datedInput = { ...input, cases: [{ ...input.cases[0], withdrawalLbf: 0 }] };
  const saved = saveSdwsStrength(project, plan.id, datedInput);
  assert.match(guideMarkdown(saved), /minimum stagger · 0\.4375 in along the load · 0\.4375 in between rows/);
  const prompt = `Check screw spacing parallel to grain between ${partLabel(project, head.id)} and ${partLabel(project, receiver.id)}`;
  const question = connectionQuestion(project, prompt);
  assert.equal(question?.placement, "parallel");
  const answer = answerConnectionQuestion(project, question!);
  assert.ok("pairs" in answer);
  assert.equal(answer.pairs[0].plans[0].placement?.state, "within");

  const shortAlong = sdwsGroupFixture(staggeredSdwsPoints.map(([x, y], i) => [i >= 4 ? x - 0.0625 : x, y]));
  const shortAcross = sdwsGroupFixture(staggeredSdwsPoints.map(([x, y], i) => [x, i >= 4 ? y - 0.0625 : y]));
  const nonadjacent = sdwsGroupFixture([[0, 0], [0.65, 0.45], [0.1, 0.9]]);
  for (const invalid of [shortAlong, shortAcross, nonadjacent]) {
    const [candidate] = fastenerReviews(invalid.project, date);
    const evaluated = evaluateSdwsStrength(invalid.project, candidate, datedInput, date);
    assert.equal(evaluated.state, "verify");
    assert.match(evaluated.issues.join(" "), /7\/16 in of offset along the load and 7\/16 in between rows/);
    assert.equal(reviewSdwsPlacement(invalid.project, candidate, "parallel", date)?.state, "short");
  }
});

test("documented screw force bounds check each envelope corner and require an explicit wood limit", () => {
  const { project, input } = sdwsGroupFixture();
  const [review] = fastenerReviews(project, date);
  const envelope: typeof input = { ...input, threadPenetrationIn: 0.3, group: { ...input.group!, distribution: "documented" },
    cases: [{ ...input.cases[0], lateralLbf: 40, withdrawalLbf: 100, screwLateralLbf: 40, screwWithdrawalLbf: 25 }] };
  const checked = evaluateSdwsStrength(project, review, envelope, date);
  assert.equal(checked.state, "exceeded");
  assert.match(checked.lines.join(" "), /25 lbf resultant versus 24\.765 lbf allowable.*Envelope governs at withdrawal only/);
  const low = evaluateSdwsStrength(project, review, { ...envelope, cases: [{ ...envelope.cases[0], screwWithdrawalLbf: 24 }] }, date);
  assert.equal(low.state, "verify");
  assert.match(low.issues.join(" "), /at least the average share and at most the joint total/);
  assert.throws(() => saveSdwsStrength(project, review.plan.id, { ...envelope, cases: [{ ...envelope.cases[0], woodAllowableLbf: undefined }] }), /local wood allowable/);
});

test("ER-192 and NDS evaluate wet-service shear and withdrawal against one concurrent resultant", () => {
  const { project, input } = sdwsStrengthFixture();
  const [review] = fastenerReviews(project, date);
  assert.equal(review.state, "path-reviewed");
  near(review.locations[0].penetration!, 1.4);
  const checked = evaluateSdwsStrength(project, review, input, date);
  assert.deepEqual(checked.issues, []);
  assert.equal(checked.state, "within");
  assert.match(checked.lines.join(" "), /105 lbf adjusted shear allowable.*90\.805 lbf adjusted withdrawal allowable.*72\.111 lbf resultant versus 100\.181 lbf allowable under NDS/);
  near(sdwsCombinedAllowable(30, 40, 100, 200), 1 / (0.36 / 100 + 0.64 / 200));
  near(sdwsCombinedAllowable(30, 0, 100, 0), 100);
  near(sdwsCombinedAllowable(0, 40, 0, 200), 200);
  const high = evaluateSdwsStrength(project, review, { ...input, cases: [{ ...input.cases[0], lateralLbf: 80, withdrawalLbf: 75 }] }, date);
  assert.equal(high.state, "exceeded");
  assert.match(high.issues.join(" "), /demand exceeds the adjusted screw allowable/);
});

test("crossed grain uses each member’s own load direction and multiple screws require a group check", () => {
  const { project, plan, input } = sdwsStrengthFixture("simpson-sdws16212qr50", 1.5, true);
  const sideEdge = saveFastenerPlan(project, { ...plan, locations: [{ ...plan.locations[0], entranceLocal: [0, 2, 0.75] }] });
  const [review] = fastenerReviews(sideEdge, date);
  const lateral = { ...input, cases: [{ ...input.cases[0], withdrawalLbf: 0 }] };
  const checked = evaluateSdwsStrength(sideEdge, review, lateral, date);
  assert.equal(checked.state, "verify");
  assert.match(checked.issues.join(" "), /P001 needs 1 in edge and 3\.5 in end distance for load perpendicular to grain/);
  const group = saveFastenerPlan(project, addFastenerLocation(plan));
  assert.match(evaluateSdwsStrength(group, fastenerReviews(group, date)[0], lateral, date).issues.join(" "), /multiple-screw connection needs a group design/);
});

test("the review enforces applicable table rows, penetrations, both wood faces and report validity", () => {
  const { project, plan, receiver, input } = sdwsStrengthFixture();
  const [review] = fastenerReviews(project, date);
  assert.match(evaluateSdwsStrength(project, review, { ...input, threadPenetrationIn: 1.5 }, date).issues.join(" "), /fit within the measured tip penetration/);
  const short = saveFastenerPlan(project, { ...plan, measurements: { ...plan.measurements, surfaceToTipDepth: 2.85 } });
  assert.match(evaluateSdwsStrength(short, fastenerReviews(short, date)[0], input, date).issues.join(" "), /Table 24 requires 1\.4 in tip penetration/);
  const edge = saveFastenerPlan(project, { ...plan, locations: [{ ...plan.locations[0], entranceLocal: [10.5, 0, 0.75] }] });
  const edgeReview = evaluateSdwsStrength(edge, fastenerReviews(edge, date)[0], input, date);
  assert.equal(edgeReview.state, "verify");
  assert.match(edgeReview.issues.join(" "), /P001 needs .* end distance.*P002 needs .* end distance/);
  const crossed = { ...project, pieces: project.pieces.map((piece) => piece.id === receiver.id ? { ...piece, rotation: [0, 0, 0.2] as V3 } : piece) };
  assert.equal(evaluateSdwsStrength(crossed, fastenerReviews(crossed, date)[0], input, date).state, "verify");
  assert.match(evaluateSdwsStrength(project, review, input, Date.parse("2027-03-01")).issues.join(" "), /Verify the current ER-192 revision/);
  const thick = sdwsStrengthFixture("simpson-sdws16300qr150", 2);
  const lateral = { ...thick.input, wetService: false, cases: [{ ...thick.input.cases[0], withdrawalLbf: 0 }] };
  assert.match(evaluateSdwsStrength(thick.project, fastenerReviews(thick.project, date)[0], lateral, date).lines.join(" "), /129 lbf adjusted shear allowable/);
  assert.match(evaluateSdwsStrength(thick.project, fastenerReviews(thick.project, date)[0], { ...lateral, woodGroup: "SP" }, date).issues.join(" "), /Table 24 has no applicable row/);
  const small = sdwsStrengthFixture("simpson-sdws16212qr50");
  assert.match(evaluateSdwsStrength(small.project, fastenerReviews(small.project, date)[0], { ...lateral, woodGroup: "SPF/HF" }, date).lines.join(" "), /99 lbf adjusted shear allowable/);
  const overlong = saveFastenerPlan(small.project, { ...small.plan, measurements: { ...small.plan.measurements, surfaceToTipDepth: 2.55 } });
  assert.match(evaluateSdwsStrength(overlong, fastenerReviews(overlong, date)[0], { ...small.input, threadPenetrationIn: 0.95 }, date).issues.join(" "),
    /evaluated under-head reach/);
});

test("saved screw comparison round-trips into the guide, Chat and findings and stales when the seated detail changes", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, head, receiver, plan, input } = sdwsStrengthFixture();
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveSdwsStrength(project, plan.id, input))));
  assert.equal(reviewSdwsStrength(saved, fastenerReviews(saved, date)[0], date)?.state, "within");
  assert.match(guideMarkdown(saved), /SDWS service load comparison · within.*Synthetic wood, seating and loads/);
  const answer = answerConnectionQuestion(saved, { first: partLabel(saved, head.id), second: partLabel(saved, receiver.id) });
  assert.ok("pairs" in answer);
  assert.equal(answer.pairs[0].plans[0].strength?.state, "within");
  const edited = saved.fastenerPlans[0];
  const revised = saveFastenerPlan(saved, { ...edited, measurements: { ...edited.measurements, surfaceToTipDepth: 2.85 } });
  assert.equal(fastenerReviews(revised, date)[0].state, "path-reviewed");
  assert.equal(reviewSdwsStrength(revised, fastenerReviews(revised, date)[0], date)?.state, "stale");
  assert.ok(validate(revised).some(({ id, detail }) => id === `wood-screw-strength-${plan.id}` && detail.includes("Reconfirm the service load comparison")));
});

test("an eccentric screw row checks the peak screw and the two concurrent moment paths", () => {
  const { project, input } = sdwsGroupFixture([[0, -0.75], [0, 0.75]]);
  const [review] = fastenerReviews(project, date);
  const eccentric = { offsetIn: [0, 1.5, 0] as V3, loadSense: "positive" as const,
    inPlaneMomentAllowableLbfIn: 180, independentMomentAllowableLbfIn: 0, source: "Synthetic concurrent limits" };
  const action = { ...input.cases[0], name: "Offset shelf load", withdrawalLbf: 0, lateralLbf: 90, eccentric };
  const centered = { ...input.cases[0], lateralLbf: 100, withdrawalLbf: 60 };
  const checked = evaluateSdwsStrength(project, review, { ...input, wetService: false, cases: [action, centered] }, date);
  assert.equal(checked.state, "within");
  assert.match(checked.lines.join(" "), /90 lbf group shear · 135 lbf·in.*F001 · 45 lbf calculated shear.*F002 · 135 lbf calculated shear/);
  assert.match(checked.lines.join(" "), /Offset shelf load · peak screw · 135 lbf lateral.*136\.5 lbf adjusted shear allowable/);
  assert.match(checked.lines.join(" "), /Concurrent service case · [\d.]+ lbf allowable for the centered joint/);
  assert.doesNotMatch(checked.lines.join(" "), /Offset shelf load · \d+ lbf allowable for the centered joint/);

  const wet = evaluateSdwsStrength(project, review, { ...input, cases: [action] }, date);
  assert.equal(wet.state, "exceeded");
  assert.match(wet.issues.join(" "), /Offset shelf load demand exceeds the adjusted screw allowable/);
  const outside = evaluateSdwsStrength(project, review, { ...input, cases: [{ ...action, eccentric: {
    ...eccentric, offsetIn: [0, 1.5, 0.5], loadSense: "negative", inPlaneMomentAllowableLbfIn: 130,
  } }] }, date);
  assert.equal(outside.state, "exceeded");
  assert.match(outside.lines.join(" "), /negative load parallel to receiving grain.*90 lbf group shear · -135 lbf·in.*45 lbf·in out-of-plane moment/);
  assert.match(outside.issues.join(" "), /In-plane moment exceeds.*Out-of-plane moment exceeds/);
});

test("eccentric loads round-trip into the guide, Workshop and checks with unsupported grain directions held for review", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, input, plan, head, receiver } = sdwsGroupFixture();
  const eccentric: SdwsStrengthInput = { ...input, group: { ...input.group!, distribution: "documented" },
    cases: [{ ...input.cases[0], withdrawalLbf: 0, lateralLbf: 80, eccentric: { offsetIn: [0, 1, 0], loadSense: "positive",
      inPlaneMomentAllowableLbfIn: 80, independentMomentAllowableLbfIn: 0, source: "Concurrent wood and restraint calculation" } }] };
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveSdwsStrength(project, plan.id, eccentric))));
  const result = reviewSdwsStrength(saved, fastenerReviews(saved, date)[0], date);
  assert.equal(result?.state, "verify");
  assert.equal(result?.lines.filter((line) => line.includes("lbf calculated shear")).length, 4);
  assert.doesNotMatch(result?.lines.join(" ") ?? "", /adjusted shear allowable/);
  assert.match(result?.lines.join(" ") ?? "", /° to head-side grain · .*° to receiving grain.*Required off-axis per-screw allowable/);
  assert.match(guideMarkdown(saved), /Concurrent wood and restraint calculation.*\n.*80 lbf group shear/);
  assert.match(guideMarkdown(saved), /Fastener Design Manual.*https:\/\/ntrs\.nasa\.gov/);
  const answer = answerConnectionQuestion(saved, { first: partLabel(saved, head.id), second: partLabel(saved, receiver.id) });
  assert.ok("pairs" in answer);
  assert.equal(answer.pairs[0].plans[0].strength?.state, "verify");
  assert.ok(validate(saved).some(({ id, detail }) => id === `wood-screw-strength-${plan.id}` && detail.includes("actual grain directions")));
  const updated = saved.fastenerPlans[0];
  const revised = saveFastenerPlan(saved, { ...updated, measurements: { ...updated.measurements, surfaceToTipDepth: 2.85 } });
  assert.equal(reviewSdwsStrength(revised, fastenerReviews(revised, date)[0], date)?.state, "stale");
  assert.throws(() => saveSdwsStrength(project, plan.id, { ...eccentric, cases: [{ ...eccentric.cases[0], withdrawalLbf: 10 }] }), /lateral-only/);
});

test("alternative layout comparison carries the same service load without transferring the local wood allowable", () => {
  const { project, input, plan } = sdwsGroupFixture();
  const action = { ...input.cases[0], woodAllowableLbf: 100 };
  const saved = saveSdwsStrength(project, plan.id, { ...input, cases: [action] });
  const before = JSON.stringify(saved);
  const [review] = fastenerReviews(saved, date);
  assert.equal(reviewSdwsStrength(saved, review, date)?.state, "exceeded");
  const result = compareSdwsLayoutsUnderLoad(saved, review, action.name, 4, date);
  const [single, aligned, staggered] = result.alternatives!;
  assert.equal(JSON.stringify(saved), before);
  for (const { strength } of [single, aligned, staggered]) {
    assert.equal(strength?.state, "verify");
    near(strength!.proposedScrewCheck!.demandLbf, Math.hypot(60, 40));
    assert.doesNotMatch(strength!.lines.join(" "), /100 lbf documented local wood allowable/);
    assert.match(strength!.issues.join(" "), /revised screw seating, load sharing, local wood strength/);
  }
  assert.ok(single.strength!.proposedScrewCheck!.allowableLbf > aligned.strength!.proposedScrewCheck!.allowableLbf);
  near(aligned.strength!.proposedScrewCheck!.allowableLbf, staggered.strength!.proposedScrewCheck!.allowableLbf);
  const shifted = compareSdwsLayoutsUnderLoad(saved, review, action.name, 5, date).alternatives!;
  assert.ok(shifted[0].strength?.proposedScrewCheck);
  assert.match(shifted[1].issue ?? "", /moves off the saved withdrawal load line/);
  assert.match(shifted[2].issue ?? "", /moves off the saved withdrawal load line/);

  const documented = saveSdwsStrength(saved, plan.id, { ...input, group: { ...input.group!, distribution: "documented" },
    cases: [{ ...action, screwLateralLbf: 65, screwWithdrawalLbf: 45 }] });
  assert.match(compareSdwsLayoutsUnderLoad(documented, fastenerReviews(documented, date)[0], action.name, 4, date).issue ?? "", /each revised layout needs its own load distribution/i);
  const short = saveFastenerPlan(saved, { ...saved.fastenerPlans[0], measurements: { ...plan.measurements, surfaceToTipDepth: 2.85 } });
  assert.match(compareSdwsLayoutsUnderLoad(short, fastenerReviews(short, date)[0], action.name, 4, date).issue ?? "", /reconfirm the saved load case/i);
});

test("eccentric layout comparison preserves the load line and recalculates screw forces without reusing moment limits", () => {
  const { project, input, plan } = sdwsGroupFixture([[0, -0.75], [0, 0.75]]);
  const action: SdwsStrengthInput["cases"][number] = { ...input.cases[0], lateralLbf: 90, withdrawalLbf: 0,
    eccentric: { offsetIn: [0, 1.5, 0.5], loadSense: "positive", inPlaneMomentAllowableLbfIn: 0,
      independentMomentAllowableLbfIn: 0, source: "Old restraint limits" } };
  const saved = saveSdwsStrength(project, plan.id, { ...input, cases: [action] });
  const [review] = fastenerReviews(saved, date);
  assert.equal(reviewSdwsStrength(saved, review, date)?.state, "exceeded");
  const sameCenter = compareSdwsLayoutsUnderLoad(saved, review, action.name, 4, date).alternatives!;
  assert.match(sameCenter[1].strength!.lines.join(" "), /135 lbf·in moment in the attachment plane · 45 lbf·in out-of-plane moment/);
  assert.match(sameCenter[1].strength!.issues.join(" "), /actual grain directions/);
  assert.doesNotMatch(sameCenter[1].strength!.lines.join(" "), /Old restraint limits/);
  const shifted = compareSdwsLayoutsUnderLoad(saved, review, action.name, 5, date).alternatives!;
  assert.match(shifted[1].strength!.lines.join(" "), /103\.5 lbf·in moment in the attachment plane · 45 lbf·in out-of-plane moment/);
  assert.equal(shifted[1].strength?.state, "verify");
});

test("a staged layout revision preserves the history and reserves new marks while clearing active installation evidence", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, input, plan } = sdwsGroupFixture();
  const action = { ...input.cases[0], lateralLbf: 400, withdrawalLbf: 0 };
  const recorded = saveSdwsStrength(project, plan.id, { ...input, cases: [action] });
  const before = recorded.fastenerPlans[0];
  const snapshot = JSON.stringify(recorded);
  assert.throws(() => previewSdwsLayoutRevision(recorded, plan.id, action.name, 4, "aligned", date), /within its adjusted allowable/);
  const preview = previewSdwsLayoutRevision(recorded, plan.id, action.name, 6, "aligned", date);
  assert.equal(JSON.stringify(recorded), snapshot);
  assert.equal(preview.plan.id, before.id);
  assert.equal(preview.plan.label, before.label);
  assert.deepEqual(preview.plan.locations.map(({ label }) => label), ["F005", "F006", "F007", "F008", "F009", "F010"]);
  assert.equal(preview.review.state, "needs-measurements");
  assert.equal(preview.plan.measurements.surfaceToTipDepth, null);
  assert.equal(preview.plan.sdwsStrength, undefined);
  assert.throws(() => saveFastenerPlan(recorded, { ...preview.plan, measurements: before.measurements }), /blank measurements/);
  assert.throws(() => saveFastenerPlan(recorded, { ...preview.plan, locations: preview.plan.locations.slice(1) }), /Preview the layout revision again/);

  const next = projectSchema.parse(JSON.parse(JSON.stringify(saveFastenerPlan(recorded, preview.plan))));
  const archive = next.fastenerPlans[0].referenceHistory[0];
  assert.equal(archive.kind, "layout");
  assert.deepEqual(archive.previous.sdwsStrength, before.sdwsStrength);
  assert.deepEqual(archive.previous.locations, before.locations);
  assert.deepEqual(archive.previous.measurements, before.measurements);
  assert.deepEqual(archive.next.layoutLocations, next.fastenerPlans[0].locations);
  assert.match(guideMarkdown(next), /Screw layout revision.*Two aligned rows/);

  const undone = retainFastenerLabelHistory(recorded, next);
  assert.deepEqual(undone.fastenerPlans[0].locations, before.locations);
  assert.deepEqual(undone.fastenerPlans[0].referenceHistory, [archive]);
  assert.equal(addFastenerLocation(undone.fastenerPlans[0]).locations.at(-1)?.label, "F011");
  assert.equal(reviewSdwsStrength(undone, fastenerReviews(undone, date)[0], date)?.state, "exceeded");
});

test("an archived force draft preserves the application point and waits for the revised seating evidence", () => {
  const { project, input, plan } = sdwsGroupFixture([[2, -1.125], [2, 1.125]]);
  const action: SdwsStrengthInput["cases"][number] = { ...input.cases[0], lateralLbf: 90, withdrawalLbf: 0,
    lateralDirection: "perpendicular", eccentric: { offsetIn: [1, 0, 0.5], loadSense: "negative", inPlaneMomentAllowableLbfIn: 250,
      independentMomentAllowableLbfIn: 75, source: "Synthetic historical restraint",
      pryingCouple: { tensionPoint: [2, 2, 0], compressionPoint: [2, 6, -2], tensionAllowableLbf: 20, compressionAllowableLbf: 20,
        source: "Synthetic independent tie and bearing reaction" } } };
  const original = saveSdwsStrength(project, plan.id, { ...input, cases: [action] });
  const revised = saveFastenerPlan(original, previewSdwsLayoutRevision(original, plan.id, action.name, 2, "single", date).plan);
  assert.match(draftSdwsLoadFromArchive(revised, plan.id, action.name, date).issue ?? "", /save the revised seating measurements/i);
  const measured = saveFastenerPlan(revised, { ...revised.fastenerPlans[0], measurements: { ...plan.measurements, basis: "Rechecked the revised screw positions" } });
  const before = JSON.stringify(measured);
  const draft = draftSdwsLoadFromArchive(measured, plan.id, action.name, date);
  assert.deepEqual(draft.load, { name: action.name, lateralLbf: 90, withdrawalLbf: 0,
    lateralDirection: "perpendicular", elasticLoad: { offsetIn: [3, 0, 0.5], loadSense: "negative" } });
  assert.equal(JSON.stringify(measured), before);
  assert.match(draftSdwsLoadFromArchive(measured, plan.id, action.name, Date.parse("2027-03-01")).issue ?? "", /current ER-192 revision/);
  const newCode = { ...measured, projectCode: { ...blankProjectCode(), buildingAuthority: "New test authority" } };
  assert.match(draftSdwsLoadFromArchive(newCode, plan.id, action.name, date).issue ?? "", /project code basis/);

  const rotation: V3 = [0, 0.2, 0];
  const turned = { ...measured, pieces: measured.pieces.map((piece) => ({ ...piece, position: rotate(piece.position, rotation), rotation })) };
  assert.match(draftSdwsLoadFromArchive(turned, plan.id, action.name, date).issue ?? "", /after the members rotate/);
  const translated = { ...measured, pieces: measured.pieces.map((piece) => ({ ...piece,
    position: [piece.position[0] + 12, piece.position[1], piece.position[2]] as V3 })) };
  assert.deepEqual(draftSdwsLoadFromArchive(translated, plan.id, action.name, date).load, draft.load);
  const active = measured.fastenerPlans[0];
  const movedMark = saveFastenerPlan(measured, { ...active, locations: active.locations.map((location, index) => index === 0
    ? { ...location, entranceLocal: [-7.5, 0, 0.75] } : location) });
  assert.match(draftSdwsLoadFromArchive(movedMark, plan.id, action.name, date).issue ?? "", /match the current screw paths/i);
});

test("screw-count search checks the center and capacity at each count, including odd withdrawal layouts and a single fitting screw", async () => {
  const { project, input, plan } = sdwsGroupFixture();
  const action = { ...input.cases[0], lateralLbf: 370, withdrawalLbf: 200 };
  const saved = saveSdwsStrength(project, plan.id, { ...input, cases: [action] });
  const [review] = fastenerReviews(saved, date);
  const before = JSON.stringify(saved);
  const checked: string[] = [];
  const result = await findSdwsLayoutCounts(saved, review, action.name, { now: date, onProgress: (pattern, count) => checked.push(`${pattern}/${count}`) });
  assert.deepEqual(result.alternatives?.map(({ count }) => count), [5, 6, 6]);
  assert.ok(checked.includes("aligned/5") && checked.includes("aligned/6"));
  assert.match(compareSdwsLayoutsUnderLoad(saved, review, action.name, 5, date).alternatives?.[1].issue ?? "", /withdrawal load line/);
  assert.ok(result.alternatives?.every(({ check }) => check && check.demandLbf <= check.allowableLbf));
  assert.equal(JSON.stringify(saved), before);

  const light = saveSdwsStrength(project, plan.id, { ...input, cases: [{ ...action, lateralLbf: 60, withdrawalLbf: 0 }] });
  const centered = await findSdwsLayoutCounts(light, fastenerReviews(light, date)[0], action.name, { now: date });
  assert.equal(centered.alternatives?.[0].count, 1);
  assert.deepEqual(centered.alternatives?.[0].check, { demandLbf: 60, allowableLbf: 105, peak: false });
  const revision = previewSdwsLayoutRevision(light, plan.id, action.name, 1, "single", date);
  assert.equal(revision.plan.locations.length, 1);
  assert.deepEqual(revision.plan.locations[0].entranceLocal, [0, 0, 0.75]);
  assert.equal(revision.plan.referenceHistory[0].next.layoutLocations?.length, 1);

  const controller = new AbortController();
  await assert.rejects(findSdwsLayoutCounts(saved, review, action.name, {
    now: date, signal: controller.signal, onProgress: (_pattern, count) => { if (count === 2) controller.abort(); },
  }), { name: "AbortError" });
});

test("count search holds eccentric single screws and reports when fitting counts cannot qualify", async () => {
  const { project, input, plan } = sdwsGroupFixture([[0, -1.125], [0, 1.125]]);
  const action: SdwsStrengthInput["cases"][number] = { ...input.cases[0], lateralLbf: 200, withdrawalLbf: 0,
    lateralDirection: "perpendicular", eccentric: { offsetIn: [3, 0, 0], loadSense: "positive", inPlaneMomentAllowableLbfIn: 600,
      independentMomentAllowableLbfIn: 0, source: "Synthetic moment basis" } };
  const saved = saveSdwsStrength(project, plan.id, { ...input, cases: [action] });
  const review = fastenerReviews(saved, date)[0];
  assert.match(compareSdwsLayoutsUnderLoad(saved, review, action.name, 1, date).alternatives?.[0].issue ?? "", /single screw needs the lateral load line/);
  const search = await findSdwsLayoutCounts(saved, review, action.name, { now: date });
  assert.equal(search.alternatives?.[0].count, 4);
  near(search.alternatives![0].check!.demandLbf, 83.75);

  const heavy = saveSdwsStrength(project, plan.id, { ...input, cases: [{ ...action, lateralLbf: 5000, eccentric: undefined }] });
  const heavyReview = fastenerReviews(heavy, date)[0];
  const none = await findSdwsLayoutCounts(heavy, heavyReview, action.name, { now: date });
  assert.ok(none.alternatives?.every(({ count, maxCount, issue }) => !count && maxCount && issue));
  assert.match((await findSdwsLayoutCounts(heavy, heavyReview, action.name, { now: Date.parse("2027-03-01") })).issue ?? "", /current ER-192 revision/);
});

test("all-case comparison fits one geometry and searches for a count that covers each independent load", async () => {
  const { project, input, plan } = sdwsGroupFixture();
  const parallel = { ...input.cases[0], name: "Gravity shear", lateralLbf: 400, withdrawalLbf: 0 };
  const across = { ...parallel, name: "Cross-grain wind", lateralDirection: "perpendicular" as const, lateralLbf: 460 };
  const uplift = { ...parallel, name: "Uplift", lateralLbf: 0, withdrawalLbf: 430 };
  const saved = saveSdwsStrength(project, plan.id, { ...input, cases: [parallel, across, uplift] });
  const [review] = fastenerReviews(saved, date);
  const separate = compareSdwsLayoutsUnderLoad(saved, review, parallel.name, 4, date).alternatives![0];
  assert.ok(separate.layout);
  assert.equal(separate.layout.locations[0].entranceLocal?.[0], -9);
  const allFour = compareSdwsLayoutsUnderLoad(saved, review, null, 4, date).alternatives![0];
  assert.equal(allFour.layout, undefined);
  assert.equal(allFour.governingCase, "Cross-grain wind");
  assert.deepEqual(allFour.cases?.map(({ strength }) => strength?.state), ["verify", "exceeded", "exceeded"]);
  const allFive = compareSdwsLayoutsUnderLoad(saved, review, null, 5, date).alternatives!;
  assert.equal(allFive[0].layout?.locations[0].entranceLocal?.[0], -8);
  assert.deepEqual(allFive[0].cases?.map(({ strength }) => strength?.proposedScrewCheck?.demandLbf), [80, 92, 86]);
  assert.match(allFive[1].cases?.[2].issue ?? "", /moves off the saved withdrawal load line/);
  assert.equal(allFive[1].layout, undefined);

  const results = (await findSdwsLayoutCounts(saved, review, null, { now: date })).alternatives!;
  assert.deepEqual(results.map(({ count, governingCase }) => [count, governingCase]), [
    [5, "Cross-grain wind"], [6, "Cross-grain wind"], [6, "Cross-grain wind"],
  ]);
  assert.throws(() => previewSdwsLayoutRevision(saved, plan.id, null, 4, "single", date), /every selected case/);
  const revised = previewSdwsLayoutRevision(saved, plan.id, null, 5, "single", date);
  assert.match(revised.plan.referenceHistory[0].basis, /all 3 saved cases/);
  assert.deepEqual(revised.plan.referenceHistory[0].previous.sdwsStrength?.input.cases.map(({ name }) => name), ["Gravity shear", "Cross-grain wind", "Uplift"]);

  const lateralOnly = saveSdwsStrength(project, plan.id, { ...input, cases: [parallel, across] });
  const lateralFit = compareSdwsLayoutsUnderLoad(lateralOnly, fastenerReviews(lateralOnly, date)[0], null, 12, date).alternatives![2];
  assert.ok(lateralFit.layout);
  assert.match(lateralFit.layout.notes, /Lateral parallel and perpendicular to receiving grain/);
  assert.equal(compareSdwsLayoutsUnderLoad(saved, review, null, 12, date).alternatives![2].layout, undefined);
});

test("net-section tension screens both members and can rule out a layout whose screws have capacity", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, input, plan } = sdwsGroupFixture();
  const head = { side: "head" as const, demandLbf: 275, adjustedFtPsi: 40, affectedWidthIn: 0.5, additionalLossIn2: 0.25 };
  const receiver = { ...head, side: "receiver" as const, adjustedFtPsi: 100, additionalLossIn2: 0 };
  const action = { ...input.cases[0], withdrawalLbf: 0, netTension: { members: [head, receiver], source: "Synthetic axial member forces and revised section dimensions" } };
  const saved = saveSdwsStrength(project, plan.id, { ...input, cases: [action] });
  const current = fastenerReviews(saved, date)[0];
  const strength = reviewSdwsStrength(saved, current, date);
  assert.equal(strength?.state, "exceeded");
  assert.match(strength?.lines.join(" ") ?? "", /P001 · net-section tension · 8\.25 in² gross · 1\.5 in² projected screw loss · 0\.25 in² other loss · 6\.5 in² net × 40 psi adjusted Ft · 275 lbf demand versus 260 lbf screened allowable/);
  assert.match(strength?.lines.join(" ") ?? "", /P002 · net-section tension.*275 lbf demand versus 675 lbf screened allowable/);
  assert.doesNotMatch(strength?.issues.join(" ") ?? "", /exceeds the adjusted screw allowable/);
  assert.match(guideMarkdown(saved), /\[AWC 2024 NDS\].*awc\.org/);

  const [single, aligned, stagger] = compareSdwsLayoutsUnderLoad(saved, current, action.name, 4, date).alternatives!;
  assert.ok(single.layout);
  assert.match(single.strength!.lines.join(" "), /7\.25 in² net.*275 lbf demand versus 290 lbf screened allowable/);
  for (const option of [aligned, stagger]) {
    assert.ok(option.strength?.proposedScrewCheck);
    assert.equal(option.strength?.state, "exceeded");
    assert.equal(option.layout, undefined);
  }
  const searched = (await findSdwsLayoutCounts(saved, current, action.name, { now: date })).alternatives!;
  assert.deepEqual(searched.map(({ count }) => count), [3, undefined, undefined]);
  assert.match(searched[1].issue ?? "", /net-section tension demand exceeds/);

  const invalid = saveSdwsStrength(project, plan.id, { ...input, cases: [{ ...action,
    netTension: { ...action.netTension, members: [{ ...head, affectedWidthIn: 0.2 }] }, }] });
  const unchecked = compareSdwsLayoutsUnderLoad(invalid, fastenerReviews(invalid, date)[0], action.name, 4, date).alternatives![0];
  assert.equal(unchecked.layout, undefined);
  assert.equal(unchecked.strength?.netTensionPending, true);
  assert.match(unchecked.strength!.issues.join(" "), /0\.216 in to cover the screw thread/);
});

test("wood tear-out uses the marked row spacing and effective depth in the current and proposed layouts", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, input, plan } = sdwsGroupFixture();
  const head = { side: "head" as const, adjustedFvPsi: 30, adjustedFtPsi: 30, effectiveDepthIn: 1, affectedWidthIn: 0.5, additionalLossIn2: 0.25 };
  const action = { ...input.cases[0], withdrawalLbf: 0, tearOut: { members: [head], source: "Synthetic two-plane shear depth and lumber values" } };
  const saved = saveSdwsStrength(project, plan.id, { ...input, cases: [action] });
  const review = fastenerReviews(saved, date)[0];
  const checked = reviewSdwsStrength(saved, review, date);
  assert.equal(checked?.state, "exceeded");
  assert.match(checked!.lines.join(" "), /P001 · row tear-out at row 1 · 120 lbf demand versus 210 lbf screened allowable/);
  assert.match(checked!.lines.join(" "), /P001 · group tear-out at rows 1–2 · 240 lbf demand versus 232\.5 lbf screened allowable · 0\.75 in² net group area/);
  assert.doesNotMatch(checked!.lines.join(" "), /allowable for the centered joint/);
  assert.doesNotMatch(checked!.issues.join(" "), /adjusted screw allowable/);
  assert.match(guideMarkdown(saved), /Row and group tear-out under parallel-to-grain lateral load/);
  const changed = compareSdwsLayoutsUnderLoad(saved, review, action.name, 4, date).alternatives![1];
  assert.ok(changed.layout);
  assert.match(changed.strength!.lines.join(" "), /group tear-out at rows 1–2 · 240 lbf demand versus 247\.5 lbf screened allowable/);
  const higherScrewDemand = { ...action, name: "Higher screw demand", lateralLbf: 300, tearOut: undefined };
  const twoCases = saveSdwsStrength(project, plan.id, { ...input, cases: [action, higherScrewDemand] });
  const compared = compareSdwsLayoutsUnderLoad(twoCases, fastenerReviews(twoCases, date)[0], null, 4, date).alternatives![1];
  assert.equal(compared.governingCase, action.name);
  assert.equal(compared.cases?.[1].strength?.proposedScrewCheck?.demandLbf, 75);
  near(compared.strength!.proposedWoodUtilization!, 240 / 247.5);

  const tooDeep = { ...action, tearOut: { ...action.tearOut, members: [{ ...head, side: "receiver" as const, effectiveDepthIn: 1.45 }] } };
  const deep = evaluateSdwsStrength(project, fastenerReviews(project, date)[0], { ...input, cases: [tooDeep] }, date);
  assert.equal(deep.state, "verify");
  assert.match(deep.issues.join(" "), /effective shear depth within the reviewed 1\.4 in member reach/);
  const across = { ...action, lateralDirection: "perpendicular" as const };
  const acrossSaved = saveSdwsStrength(project, plan.id, { ...input, cases: [across] });
  const proposed = compareSdwsLayoutsUnderLoad(acrossSaved, fastenerReviews(acrossSaved, date)[0], action.name, 4, date).alternatives![0];
  assert.equal(proposed.strength?.tearOutPending, true);
  assert.equal(proposed.layout, undefined);
});

test("wood tear-out checks an interior subset and uses the individual forces in an eccentric row", () => {
  const { project, input } = sdwsGroupFixture([[-2, -1.55], [2, -1.55], [-1.5, -1.1], [2.5, -1.1], [-2, 1.5], [2, 1.5]]);
  const action: SdwsStrengthInput["cases"][number] = { ...input.cases[0], lateralLbf: 330, withdrawalLbf: 0, woodAllowableLbf: 400,
    tearOut: { members: [{ side: "head", adjustedFvPsi: 30, adjustedFtPsi: 100, effectiveDepthIn: 1, affectedWidthIn: 0.5, additionalLossIn2: 0 }], source: "Synthetic staggered rows and effective depth" } };
  const subset = evaluateSdwsStrength(project, fastenerReviews(project, date)[0], { ...input, cases: [action] }, date);
  assert.match(subset.lines.join(" "), /group tear-out at rows 1–2 · 220 lbf demand versus 210 lbf screened allowable · 0 in² net group area/);
  assert.equal(subset.state, "exceeded");

  const eccentric = sdwsGroupFixture([[0, -0.75], [0, 0.75]]);
  const ranged = { ...action, lateralLbf: 90, eccentric: { offsetIn: [0, 0.75, 0] as V3, loadSense: "positive" as const,
    inPlaneMomentAllowableLbfIn: 75, independentMomentAllowableLbfIn: 0, source: "Synthetic seated restraint basis" } };
  const result = evaluateSdwsStrength(eccentric.project, fastenerReviews(eccentric.project, date)[0], { ...eccentric.input, cases: [ranged] }, date);
  assert.match(result.lines.join(" "), /row tear-out at row [12] · 90 lbf demand/);
  assert.match(result.lines.join(" "), /group tear-out at rows 1–2 · 90 lbf demand/);
});

test("beam connection shear uses the loaded edge, near-end reduction and the five-depth boundary", () => {
  const { receiver } = sdwsGroupFixture();
  const beam = { ...receiver, size: [80, 5.5, 1.5] as V3, rotation: [Math.PI, 0, 0] as V3 };
  const depth = 5.5, endStation = 40 - 5 * depth;
  const drive = rotate([0, 0, -1], beam.rotation);
  const pick = (station: number) => [-0.5, 1.25].map((height) =>
    rotate([station, -height, 0.75], beam.rotation).map((value, i) => value + beam.position[i]) as V3);
  const member = { side: "receiver" as const, demandLbf: 120, adjustedFvPsi: 60, load: "downward" as const };
  const atBoundary = screenWoodBeamConnectionShear(beam, drive, pick(endStation), member);
  assert.equal(atBoundary.nearEnd, false);
  near(atBoundary.allowableLbf!, 240);
  const nearEnd = screenWoodBeamConnectionShear(beam, drive, pick(endStation + 0.001), member);
  assert.equal(nearEnd.nearEnd, true);
  near(nearEnd.effectiveDepth!, 4);
  near(nearEnd.allowableLbf!, 240 * (4 / 5.5) ** 2);
  const upward = screenWoodBeamConnectionShear(beam, drive, pick(endStation), { ...member, load: "upward" });
  near(upward.effectiveDepth!, 3.25);
  near(upward.allowableLbf!, 195);
  const reverse = screenWoodBeamConnectionShear(beam, drive, pick(-endStation), { ...member, load: "reversing" });
  near(reverse.allowableLbf!, 195);
  const suspension = { ...member, load: "suspended" as const };
  assert.equal(screenWoodBeamConnectionShear(beam, drive, pick(endStation), suspension).belowNeutralAxis, true);
  assert.equal(screenWoodBeamConnectionShear(beam, drive, pick(endStation).slice(1), suspension).belowNeutralAxis, false);
  const tippedBeam = { ...beam, rotation: [0, 0, Math.PI / 2] as V3 };
  assert.match(screenWoodBeamConnectionShear(tippedBeam, [0, 0, -1], pick(endStation), member).issue ?? "", /horizontal beam/);
});

test("beam shear can govern a screw layout and below-mid-depth suspension holds its revision", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, plan, input } = sdwsGroupFixture([[-2, -1], [2, -1], [-2, 1], [2, 1]]);
  const member = { side: "receiver" as const, demandLbf: 100, adjustedFvPsi: 50, load: "downward" as const };
  const action: SdwsStrengthInput["cases"][number] = { ...input.cases[0], lateralLbf: 100, lateralDirection: "perpendicular", withdrawalLbf: 0,
    beamShear: { members: [member], source: "Synthetic full connection region shear and applicable effective depth" } };
  const saved = saveSdwsStrength(project, plan.id, { ...input, cases: [action] });
  const [review] = fastenerReviews(saved, date);
  const checked = reviewSdwsStrength(saved, review, date)!;
  assert.equal(checked.state, "exceeded");
  assert.match(checked.lines.join(" "), /3\.75 in effective depth · 10 in to the nearest end · 100 lbf induced shear versus 87\.164 lbf screened allowable under NDS 3\.4-8/);
  assert.match(checked.lines.join(" "), /25 lbf lateral perpendicular to receiving grain versus 95\.55 lbf adjusted shear allowable/);
  assert.deepEqual(checked.issues, ["Concurrent service case · P002 · beam shear at the connection demand exceeds the screened allowable."]);
  assert.match(guideMarkdown(saved), /AWC 2024 NDS equations and errata/);
  const compared = compareSdwsLayoutsUnderLoad(saved, review, action.name, 4, date).alternatives!;
  assert.equal(compared[0].layout, undefined);
  assert.ok(compared[1].layout);
  assert.match(compared[1].strength!.lines.join(" "), /4\.5 in effective depth.*100 lbf induced shear versus 150\.62 lbf screened allowable/);
  const minimums = await findSdwsLayoutCounts(saved, review, action.name, { now: date });
  assert.equal(minimums.alternatives?.[0].count, undefined);
  assert.ok(minimums.alternatives?.[1].count);

  const suspended = { ...action, beamShear: { ...action.beamShear!, members: [{ ...member, demandLbf: 80, load: "suspended" as const }] } };
  const held = saveSdwsStrength(project, plan.id, { ...input, cases: [suspended] });
  const [heldReview] = fastenerReviews(held, date);
  const heldStrength = reviewSdwsStrength(held, heldReview, date)!;
  assert.equal(heldStrength.state, "verify");
  assert.equal(heldStrength.beamShearPending, true);
  assert.match(heldStrength.issues.join(" "), /below beam mid-depth.*cross-grain reinforcement/);
  const splitting = connectionQuestion(held, "Check splitting between P001 and P002");
  assert.ok(splitting?.woodSplitting);
  const answer = answerConnectionQuestion(held, splitting);
  assert.ok("pairs" in answer && answer.pairs[0].woodSplitting);
  const heldAligned = compareSdwsLayoutsUnderLoad(held, heldReview, action.name, 4, date).alternatives![1];
  assert.equal(heldAligned.strength?.beamShearPending, true);
  assert.equal(heldAligned.layout, undefined);
});

test("upper staggered rows fit a suspended beam and preserve the distribution check on other saved load lines", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, plan, input, head, receiver } = sdwsGroupFixture([[-2, -1], [2, -1], [-2, 1], [2, 1]]);
  const gravity: SdwsStrengthInput["cases"][number] = { ...input.cases[0], name: "Suspended gravity",
    lateralLbf: 100, lateralDirection: "perpendicular", withdrawalLbf: 0,
    beamShear: { members: [{ side: "receiver", demandLbf: 80, adjustedFvPsi: 50, load: "suspended" }],
      source: "Synthetic connection-region shear and applicability of the effective-depth model" } };
  const saved = saveSdwsStrength(project, plan.id, { ...input, cases: [gravity] });
  const [review] = fastenerReviews(saved, date);
  const height = "above-beam-mid-depth";
  const compared = compareSdwsLayoutsUnderLoad(saved, review, null, 4, date, height);
  assert.equal(compared.minimumHeight, receiver.position[1]);
  const [single, aligned, staggered] = compared.alternatives!;
  assert.match(single.strength!.lines.join(" "), /80 lbf induced shear versus 78\.735 lbf screened allowable/);
  assert.equal(single.layout, undefined);
  assert.match(aligned.issue ?? "", /needed between the aligned rows/);
  assert.ok(staggered.layout);
  assert.ok(staggered.layout.locations.every(({ entranceLocal }) => entranceLocal && entranceLocal[1] + head.position[1] >= receiver.position[1]));
  assert.match(staggered.strength!.lines.join(" "), /80 lbf induced shear versus 150\.62 lbf screened allowable/);
  assert.equal(staggered.strength?.beamShearPending, undefined);
  const minimum = (await findSdwsLayoutCounts(saved, review, null, { now: date, height })).alternatives![2];
  assert.equal(minimum.count, 3);
  const revision = previewSdwsLayoutRevision(saved, plan.id, null, 3, "staggered", date, height);
  assert.equal(revision.review.state, "needs-measurements");
  assert.equal(revision.plan.sdwsStrength, undefined);
  assert.equal(revision.plan.referenceHistory[0].previous.sdwsStrength?.input.cases[0].beamShear?.members[0].load, "suspended");
  assert.match(revision.plan.referenceHistory[0].basis, /above beam mid-depth/);
  assert.ok(revision.review.locations.every(({ entranceWorld }) => entranceWorld && entranceWorld[1] >= receiver.position[1]));

  const question = connectionQuestion(saved, "Find screw layouts above beam mid-depth between P001 and P002");
  assert.ok(question?.upperScrewLayouts);
  const answer = answerConnectionQuestion(saved, question);
  assert.ok("pairs" in answer);
  assert.equal(answer.pairs[0].plans[0].upperLayout?.results?.[2].fitted, true);
  assert.equal(saved.fastenerPlans[0].locations.length, 4);

  const horizontal = { ...gravity, name: "Horizontal service", lateralDirection: "parallel" as const, lateralLbf: 30, beamShear: undefined };
  const both = saveSdwsStrength(project, plan.id, { ...input, cases: [gravity, horizontal] });
  const [bothReview] = fastenerReviews(both, date);
  const held = compareSdwsLayoutsUnderLoad(both, bothReview, null, 4, date, height).alternatives![2];
  assert.equal(held.layout, undefined);
  assert.match(held.cases![1].strength!.lines.join(" "), /-26\.25 lbf·in moment in the attachment plane/);
  assert.match(held.cases![1].strength!.issues.join(" "), /actual grain directions/);
  assert.match(held.cases![1].strength!.lines.join(" "), /Required off-axis per-screw allowable · 7\.793 lbf/);
  const offAxis = { allowableLbf: 8, fittedMomentAllowableLbfIn: 30,
    source: "Synthetic full-angle screw and concurrent local wood and moment limits covering both fitted rows" };
  function compareWithEvidence(obliqueShear: typeof offAxis | Omit<typeof offAxis, "fittedMomentAllowableLbfIn">) {
    const evaluated = saveSdwsStrength(project, plan.id, { ...input, cases: [gravity, { ...horizontal, obliqueShear }] });
    return compareSdwsLayoutsUnderLoad(evaluated, fastenerReviews(evaluated, date)[0], null, 4, date, height).alternatives![2];
  }
  const qualified = compareWithEvidence(offAxis);
  assert.ok(qualified.layout);
  assert.match(qualified.cases![1].strength!.lines.join(" "), /26\.25 lbf·in in-plane moment versus 30 lbf·in.*7\.793 lbf off-axis shear versus 8 lbf adjusted shear allowable/);
  const momentGoverns = compareWithEvidence({ ...offAxis, allowableLbf: 100 });
  assert.equal(momentGoverns.governingCase, horizontal.name);
  const fittedLocations = momentGoverns.layout!.locations;
  const raisedCentroid = fittedLocations.reduce((sum, { entranceLocal }) => sum + entranceLocal![1], 0) / fittedLocations.length;
  near(momentGoverns.strength!.proposedMomentUtilization!, raisedCentroid * horizontal.lateralLbf / offAxis.fittedMomentAllowableLbfIn);
  const shortMoment = compareWithEvidence({ ...offAxis, fittedMomentAllowableLbfIn: 25 });
  assert.equal(shortMoment.layout, undefined);
  assert.match(shortMoment.cases![1].strength!.issues.join(" "), /In-plane moment exceeds the documented limit for fitted off-axis layouts/);
  const shortScrew = compareWithEvidence({ ...offAxis, allowableLbf: 7 });
  assert.equal(shortScrew.layout, undefined);
  assert.match(shortScrew.cases![1].strength!.issues.join(" "), /demand exceeds the adjusted screw allowable/);
  const unverifiedFit = compareWithEvidence({ source: offAxis.source, allowableLbf: 8 });
  assert.equal(unverifiedFit.layout, undefined);
  assert.match(unverifiedFit.cases![1].strength!.issues.join(" "), /needs a documented concurrent in-plane moment limit/);
  assert.match(compareSdwsLayoutsUnderLoad(both, bothReview, horizontal.name, 4, date, height).issue ?? "", /Select a saved beam shear case with a suspended concentrated load/);
  assert.throws(() => previewFastenerContactRow(project, head.id, receiver.id, {
    count: 3, endInset: NaN, beforeFloorPlacement: false, placement: "perpendicular", minimumHeight: 7,
  }, { productId: plan.productId }, date), /no contact above/);
});

test("off-axis screw strength uses both members’ grain directions and retains the ER-192 capacity and geometry ceilings", () => {
  const { project, input } = sdwsGroupFixture([[-1.5, -1], [1.5, -1], [-1.5, 1], [1.5, 1]], true);
  const eccentric = { offsetIn: [1, 0, 0] as V3, loadSense: "positive" as const, inPlaneMomentAllowableLbfIn: 80,
    independentMomentAllowableLbfIn: 0, source: "Synthetic concurrent local wood and restraint design" };
  const action = { ...input.cases[0], name: "Oblique reactions", lateralLbf: 80, withdrawalLbf: 0, eccentric,
    obliqueShear: { allowableLbf: 200, source: "Synthetic adjusted allowable for both lumber directions" } };
  const checked = evaluateSdwsStrength(project, fastenerReviews(project, date)[0], { ...input, cases: [action] }, date);
  assert.equal(checked.state, "within");
  const angles = checked.lines.flatMap((line) => {
    const values = /([\d.]+)° to head-side grain · ([\d.]+)° to receiving grain/.exec(line);
    return values ? [[Number(values[1]), Number(values[2])]] : [];
  });
  assert.equal(angles.length, 4);
  for (const [head, receiver] of angles) assert.ok(Math.abs(head + receiver - 90) < 0.002 && head > 0 && receiver > 0);
  assert.match(checked.lines.join(" "), /95\.55 lbf Table 24\/26 adjusted ceiling.*off-axis shear versus 95\.55 lbf adjusted shear allowable/);

  const tooClose = sdwsGroupFixture([[-9, -1], [9, -1], [-9, 1], [9, 1]]);
  const nearEnd = { ...action, eccentric: { ...eccentric, offsetIn: [0, 1, 0] as V3 } };
  const spacing = evaluateSdwsStrength(tooClose.project, fastenerReviews(tooClose.project, date)[0], { ...input, cases: [nearEnd] }, date);
  assert.equal(spacing.state, "verify");
  assert.match(spacing.issues.join(" "), /needs 1 in edge and 4 in end distance for load perpendicular to grain.*3 in/);
  assert.doesNotMatch(spacing.lines.join(" "), /off-axis shear versus/);
});

test("a documented tension and compression pair balances prying and governs layout acceptance", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, plan, input } = sdwsGroupFixture([[-2, -1], [2, -1], [-2, 1], [2, 1]]);
  const couple = { tensionPoint: [-2, 4, 0] as V3, compressionPoint: [2, 4, -2] as V3, tensionAllowableLbf: 12, compressionAllowableLbf: 11,
    source: "Synthetic adjusted tie and compression bearing path" };
  const action: SdwsStrengthInput["cases"][number] = { ...input.cases[0], lateralLbf: 80, withdrawalLbf: 0,
    eccentric: { offsetIn: [0, 1, 0.5], loadSense: "positive", inPlaneMomentAllowableLbfIn: 90, independentMomentAllowableLbfIn: 0,
      source: "Synthetic in-plane moment design", pryingCouple: couple },
    obliqueShear: { allowableLbf: 35, fittedMomentAllowableLbfIn: 90, source: "Synthetic concurrent off-axis design" } };
  const saved = saveSdwsStrength(project, plan.id, { ...input, cases: [action] });
  const [review] = fastenerReviews(saved, date);
  const checked = reviewSdwsStrength(saved, review, date)!;
  assert.equal(checked.state, "within");
  assert.match(checked.lines.join(" "), /40 lbf·in out-of-plane moment ÷ 4 in effective lever arm = 10 lbf on each reaction line/);
  assert.match(guideMarkdown(saved), /Engineering Statics: Couples.*Chapter_04-couples/);
  const question = connectionQuestion(saved, "Check joint prying between P001 and P002");
  assert.ok(question);
  const chat = answerConnectionQuestion(saved, question);
  assert.ok("pairs" in chat);
  assert.match(chat.pairs[0].plans[0].strength!.lines.join(" "), /10 lbf on each reaction line/);
  const proposed = compareSdwsLayoutsUnderLoad(saved, review, action.name, 4, date).alternatives![2];
  assert.ok(proposed.layout);
  near(proposed.strength!.proposedMomentUtilization!, 10 / 11);

  const eccentric = action.eccentric!;
  const assess = (update: NonNullable<SdwsStrengthInput["cases"][number]["eccentric"]>) => {
    const next = saveSdwsStrength(project, plan.id, { ...input, cases: [{ ...action, eccentric: update }] });
    const [current] = fastenerReviews(next, date);
    return { current: reviewSdwsStrength(next, current, date)!, candidate: compareSdwsLayoutsUnderLoad(next, current, action.name, 4, date).alternatives![2] };
  };
  const weak = assess({ ...eccentric, pryingCouple: { ...couple, compressionAllowableLbf: 9 } });
  assert.equal(weak.current.state, "exceeded");
  assert.match(weak.current.issues.join(" "), /independent compression path exceeds its documented allowable/);
  assert.equal(weak.candidate.layout, undefined);
  const reverse = assess({ ...eccentric, loadSense: "negative" });
  assert.equal(reverse.current.pryingCouplePending, true);
  assert.match(reverse.current.issues.join(" "), /would reverse the documented tension and compression reactions/);
  const skewed = assess({ ...eccentric, pryingCouple: { ...couple, tensionPoint: [-2, 5, 0] } });
  assert.match(skewed.current.issues.join(" "), /9\.7014 lbf·in of out-of-plane moment unbalanced/);
  assert.equal(skewed.candidate.layout, undefined);
  const coincident = assess({ ...eccentric, pryingCouple: { ...couple, tensionPoint: [2, 4, 0] } });
  assert.match(coincident.current.issues.join(" "), /need separation in the attachment plane/);
  const scalarOnly = assess({ ...eccentric, pryingCouple: undefined, independentMomentAllowableLbfIn: 50 });
  assert.equal(scalarOnly.current.state, "within");
  assert.equal(scalarOnly.candidate.strength?.pryingCouplePending, true);
  assert.equal(scalarOnly.candidate.layout, undefined);
});

test("modeled prying bearing checks two wood faces, rejects separation and expires when the stop moves", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const seed = sdwsGroupFixture([[-8, -1], [-4, -1], [-8, 1], [-4, 1]]);
  const receiver = { ...seed.receiver, size: [12, 5.5, 1.5] as V3, position: [-6, 4, -1.5] as V3 };
  const stop = { ...part("Compression stop", "two-six", [4, 2, 1.5], [4, 4, -1.5], seed.project.steps[0].id, "Joint"), stockLengthAxis: 0 as const };
  const assembly = { ...seed.project, pieces: [seed.head, receiver, stop], fastenerPlans: [] };
  const plan = { ...seed.plan, receiver: captureFastenerReference(assembly, receiver) };
  const project = saveFastenerPlan(assembly, plan);
  const action = (x: number, supportPsi: number): SdwsStrengthInput["cases"][number] => ({ ...seed.input.cases[0], lateralLbf: 80, withdrawalLbf: 0,
    eccentric: { offsetIn: [0, 0, 1], loadSense: "positive", inPlaneMomentAllowableLbfIn: 0, independentMomentAllowableLbfIn: 0,
      source: "Synthetic design basis for an independent anchor and stop",
      pryingCouple: { tensionPoint: [x - 4, 4, 0], compressionPoint: [x, 4, -0.75], tensionAllowableLbf: 50, compressionAllowableLbf: 50,
        source: "Synthetic grain-specific wood bearing allowables", compressionBearing: { supportId: stop.id, loadedPsi: 100, supportPsi } } } });
  const check = (caseInput: ReturnType<typeof action>) => {
    const saved = saveSdwsStrength(project, plan.id, { ...seed.input, cases: [caseInput] });
    const [review] = fastenerReviews(saved, date);
    return { saved, strength: reviewSdwsStrength(saved, review, date)!, candidate: compareSdwsLayoutsUnderLoad(saved, review, caseInput.name, 4, date).alternatives![1] };
  };
  const centered = check(action(4, 4));
  assert.equal(centered.strength.state, "within");
  assert.match(centered.strength.lines.join(" "), /2\.5 psi estimated peak bearing pressure · 100% of the 4 in × 2 in seat/);
  assert.match(guideMarkdown(centered.saved), /AWC 2024 NDS bearing values/);
  assert.ok(centered.candidate.layout);
  near(centered.candidate.strength!.proposedMomentUtilization!, 2.5 / 4);

  const eccentric = check(action(4.5, 3));
  assert.match(eccentric.strength.lines.join(" "), /20 lbf on each reaction line.*4\.375 psi estimated peak bearing pressure/);
  assert.match(eccentric.strength.issues.join(" "), /Peak bearing pressure exceeds a documented allowable/);
  assert.equal(eccentric.strength.state, "exceeded");
  assert.equal(eccentric.candidate.layout, undefined);
  const lifting = check(action(5.5, 100));
  assert.match(lifting.strength.lines.join(" "), /13\.333 psi estimated peak bearing pressure · 37\.5%/);
  assert.match(lifting.strength.issues.join(" "), /Part of the contact lifts/);
  assert.equal(lifting.candidate.strength?.pryingCouplePending, true);
  assert.equal(lifting.candidate.layout, undefined);
  const edge = check(action(6, 100));
  assert.match(edge.strength.issues.join(" "), /compression reaction line falls on or beyond/);

  const moved = { ...centered.saved, pieces: centered.saved.pieces.map((piece) => piece.id === stop.id
    ? { ...piece, position: [4, 4, -1.625] as V3 } : piece) };
  const [movedReview] = fastenerReviews(moved, date);
  assert.equal(reviewSdwsStrength(moved, movedReview, date)?.state, "stale");
  assert.match(reviewSdwsStrength(moved, movedReview, date)!.issues.join(" "), /modeled compression bearing/);
  assert.match(evaluateSdwsStrength(moved, movedReview, { ...seed.input, cases: [action(4, 4)] }, date).issues.join(" "), /needs one uninterrupted contact patch/);
});

test("a linked prying anchor is checked at the actual reaction with current paths, wood limits and a centered load line", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, plan, anchor, anchorInput, support, receiver, input, name } = sdwsPryingAnchorFixture(2);
  const couple = { tensionPoint: [-6, 4, -0.75] as V3, compressionPoint: [6, 4, -0.75] as V3,
    tensionAllowableLbf: 50, compressionAllowableLbf: 50, source: "Synthetic downstream anchor and bearing design",
    tensionAnchor: { planId: anchor.id, caseName: name }, compressionBearing: { supportId: receiver.id, loadedPsi: 100, supportPsi: 100 } };
  const action: SdwsStrengthInput["cases"][number] = { ...input.cases[0], lateralLbf: 80, withdrawalLbf: 0,
    eccentric: { offsetIn: [0, 0, 3], loadSense: "positive", inPlaneMomentAllowableLbfIn: 0, independentMomentAllowableLbfIn: 0,
      source: "Synthetic lateral load at a three-inch depth offset", pryingCouple: couple } };
  const assess = (model = project, selected = couple) => {
    const next = saveSdwsStrength(model, plan.id, { ...input, cases: [{ ...action, eccentric: { ...action.eccentric!, pryingCouple: selected } }] });
    const review = fastenerReviews(next, date).find(({ plan: item }) => item.id === plan.id)!;
    return { next, check: reviewSdwsStrength(next, review, date)!, fitted: compareSdwsLayoutsUnderLoad(next, review, action.name, 4, date).alternatives![1] };
  };
  const active = assess();
  assert.equal(active.check.state, "within");
  assert.match(active.check.lines.join(" "), /20 lbf applied to the linked withdrawal check.*120 lbf adjusted total anchor allowable/);
  assert.match(active.check.lines.join(" "), /10 lbf withdrawal versus 90\.805 lbf adjusted withdrawal allowable/);
  assert.match(active.check.lines.join(" "), /Compression bearing.*0\.30303 psi estimated peak bearing pressure/);
  assert.ok(active.fitted.layout);
  assert.match(guideMarkdown(active.next), /Rechecks the calculated tension reaction on a separate SDWS plan/);

  const weakWood = saveSdwsStrength(project, anchor.id, { ...anchorInput, cases: [{ ...anchorInput.cases[0], woodAllowableLbf: 18 }] });
  const overloadedWood = assess(weakWood);
  assert.equal(overloadedWood.check.state, "exceeded");
  assert.match(overloadedWood.check.issues.join(" "), /Tension anchor.*exceeds the documented local wood allowable/);
  assert.equal(overloadedWood.fitted.layout, undefined);
  const weakScrews = saveSdwsStrength(project, anchor.id, { ...anchorInput, withdrawalFactor: 0.1 });
  const withdrawal = assess(weakScrews);
  assert.equal(withdrawal.check.state, "exceeded");
  assert.match(withdrawal.check.lines.join(" "), /18\.161 lbf adjusted total anchor allowable/);
  assert.match(withdrawal.check.issues.join(" "), /Tension anchor.*exceeds the adjusted screw allowable/);

  const offCenter = assess(project, { ...couple, tensionPoint: [-6, 4.5, -0.75], compressionPoint: [6, 4.5, -0.75] });
  assert.equal(offCenter.check.pryingCouplePending, true);
  assert.match(offCenter.check.issues.join(" "), /0\.5 in off the tension reaction line/);
  assert.equal(offCenter.fitted.layout, undefined);
  const self = assess(project, { ...couple, tensionAnchor: { ...couple.tensionAnchor, planId: plan.id } });
  assert.match(self.check.issues.join(" "), /Link a separate screw plan/);
  const opposed = pryingAnchorReview(project, plan, anchor.id, couple.tensionPoint, [0, 0, 1], date);
  assert.ok("issue" in opposed);
  assert.match(opposed.issue, /pulls in a different direction/);

  const revisedAnchor = saveSdwsStrength(active.next, anchor.id, { ...anchorInput, withdrawalFactor: 0.5 });
  const changedCase = fastenerReviews(revisedAnchor, date).find(({ plan: item }) => item.id === plan.id)!;
  assert.equal(reviewSdwsStrength(revisedAnchor, changedCase, date)?.state, "stale");
  const moved = { ...active.next, pieces: active.next.pieces.map((piece) => piece.id === support.id
    ? { ...piece, position: [-6, 4, -1.625] as V3 } : piece) };
  const movedReview = fastenerReviews(moved, date).find(({ plan: item }) => item.id === plan.id)!;
  assert.match(reviewSdwsStrength(moved, movedReview, date)!.issues.join(" "), /linked tension anchor/);
  assert.match(assess(moved).check.issues.join(" "), /needs reviewed, parallel screw paths and current seating measurements/);
});

test("shared tension anchors combine joint reactions by load set and use the controlling anchor case", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, plan, anchor, other, name, ownerCase, otherCase, sideSupport, input, anchorInput } = sdwsSharedAnchorFixture();
  const linkCase = (action: typeof ownerCase, loadSet?: string, caseName = name) => {
    const eccentric = action.eccentric!;
    return { ...action, eccentric: { ...eccentric, pryingCouple: { ...eccentric.pryingCouple!,
      tensionAnchor: { planId: anchor.id, caseName, loadSet } } } };
  };
  const assess = (primary = ownerCase, peers = [otherCase], assembly = project) => {
    const peersSaved = saveSdwsStrength(assembly, other.id, { ...input, cases: peers });
    const saved = saveSdwsStrength(peersSaved, plan.id, { ...input, cases: [primary] });
    const review = fastenerReviews(saved, date).find(({ plan: item }) => item.id === plan.id)!;
    return { saved, strength: reviewSdwsStrength(saved, review, date)!, layout: compareSdwsLayoutsUnderLoad(saved, review, primary.name, 4, date).alternatives![1] };
  };
  const simultaneous = assess();
  assert.equal(simultaneous.strength.state, "exceeded");
  assert.match(simultaneous.strength.lines.join(" "), /Conservative load envelope · 20 lbf from this joint · 40 lbf combined demand/);
  assert.match(simultaneous.strength.lines.join(" "), /35 lbf adjusted total anchor allowable/);
  assert.equal(simultaneous.layout.layout, undefined);
  const otherReview = fastenerReviews(simultaneous.saved, date).find(({ plan: item }) => item.id === other.id)!;
  assert.equal(reviewSdwsStrength(simultaneous.saved, otherReview, date)?.state, "exceeded");
  const question = connectionQuestion(simultaneous.saved, "Check shared prying anchor between P001 and P002");
  assert.ok(question);
  const answer = answerConnectionQuestion(simultaneous.saved, question);
  assert.ok("pairs" in answer);
  assert.match(answer.pairs[0].plans[0].strength!.lines.join(" "), /40 lbf combined demand/);

  const alternate = { ...otherCase, name: "Second joint alternate", eccentric: { ...otherCase.eccentric!, offsetIn: [0, 0, 6.05] as V3 } };
  const named = assess(linkCase(ownerCase, "Wind and gravity"), [linkCase(otherCase, "wind AND gravity"), linkCase(alternate, "Wind and gravity")]);
  assert.match(named.strength.lines.join(" "), /Wind and gravity · 20 lbf from this joint · 42 lbf combined demand.*Second joint alternate · 22 lbf added/);
  const separate = assess(linkCase(ownerCase, "Snow"), [linkCase(otherCase, "Wind")]);
  assert.equal(separate.strength.state, "within");
  assert.ok(separate.layout.layout);
  assert.doesNotMatch(separate.strength.lines.join(" "), /combined demand/);
  const unspecified = assess(linkCase(ownerCase, "Wind"), [otherCase]);
  assert.match(unspecified.strength.lines.join(" "), /40 lbf combined demand/);
  assert.equal(unspecified.strength.state, "exceeded");

  const stricter = "Reduced anchor wood allowable";
  const assembly = saveSdwsStrength(project, anchor.id, { ...anchorInput,
    cases: [anchorInput.cases[0], { ...anchorInput.cases[0], name: stricter, woodAllowableLbf: 32 }] });
  const controlling = assess(ownerCase, [linkCase(otherCase, undefined, stricter)], assembly);
  assert.match(controlling.strength.lines.join(" "), /32 lbf adjusted total anchor allowable/);
  assert.match(controlling.strength.issues.join(" "), /Reduced anchor wood allowable demand exceeds/);

  const moved = { ...simultaneous.saved, pieces: simultaneous.saved.pieces.map((piece) => piece.id === sideSupport.id
    ? { ...piece, position: [20, 4, -1.625] as V3 } : piece) };
  const movedReview = fastenerReviews(moved, date).find(({ plan: item }) => item.id === plan.id)!;
  const uncertain = reviewSdwsStrength(moved, movedReview, date)!;
  assert.equal(uncertain.state, "verify");
  assert.match(uncertain.issues.join(" "), /stale load case on the shared anchor|resolve the screw paths and out-of-plane reaction/i);
  assert.equal(compareSdwsLayoutsUnderLoad(moved, movedReview, ownerCase.name, 4, date).alternatives![1].layout, undefined);
});

test("shared bearing checks resultant location, alternative reactions and potential lift-off", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: date });
  const { project, plan, other, ownerCase, otherCase, sideSupport, input, makeCase } = sdwsSharedBearingFixture();
  const withSet = (action: typeof ownerCase, loadSet: string) => ({
    ...action, eccentric: { ...action.eccentric, pryingCouple: { ...action.eccentric.pryingCouple, loadSet } },
  });
  const assess = (primary = ownerCase, alternatives = [otherCase]) => {
    const peers = saveSdwsStrength(project, other.id, { ...input, cases: alternatives });
    const saved = saveSdwsStrength(peers, plan.id, { ...input, cases: [primary] });
    const review = fastenerReviews(saved, date).find(({ plan: item }) => item.id === plan.id)!;
    return { saved, strength: reviewSdwsStrength(saved, review, date)!,
      layout: compareSdwsLayoutsUnderLoad(saved, review, primary.name, 4, date).alternatives![1] };
  };
  const simultaneous = assess();
  assert.equal(simultaneous.strength.state, "exceeded");
  assert.match(simultaneous.strength.lines.join(" "), /40 lbf combined compression.*Second joint · 20 lbf added.*5 psi estimated peak bearing pressure/);
  assert.match(simultaneous.strength.issues.join(" "), /Peak bearing pressure exceeds a documented allowable/);
  assert.equal(simultaneous.layout.layout, undefined);
  const separate = assess(withSet(ownerCase, "Wind"), [withSet(otherCase, "Separate service")]);
  assert.equal(separate.strength.state, "within");
  assert.match(separate.strength.lines.join(" "), /4 psi estimated peak bearing pressure/);
  assert.doesNotMatch(separate.strength.lines.join(" "), /combined compression/);
  assert.ok(separate.layout.layout);

  // The alternate force is smaller but its eccentricity produces a larger pressure.
  const small = { ...makeCase(otherCase, 29.6, 18), name: "Off-center alternate" };
  const envelope = assess(makeCase(ownerCase, 29, 20), [makeCase(otherCase, 29, 20), small]);
  assert.match(envelope.strength.lines.join(" "), /38 lbf combined compression.*Off-center alternate · 18 lbf added.*6\.775 psi estimated peak bearing pressure/);
  const lifts = assess(makeCase(ownerCase, 29, 20, 100), [makeCase(otherCase, 30.8, 20, 100)]);
  assert.equal(lifts.strength.state, "verify");
  assert.match(lifts.strength.lines.join(" "), /40 lbf combined compression in the lift-off check.*82\.5%/);
  assert.match(lifts.strength.issues.join(" "), /Part of the contact lifts/);
  assert.equal(lifts.layout.layout, undefined);
  const moved = { ...simultaneous.saved, pieces: simultaneous.saved.pieces.map((piece) => piece.id === sideSupport.id
    ? { ...piece, position: [20, 4, -1.625] as V3 } : piece) };
  const review = fastenerReviews(moved, date).find(({ plan: item }) => item.id === plan.id)!;
  const pending = reviewSdwsStrength(moved, review, date)!;
  assert.equal(pending.state, "verify");
  assert.match(pending.issues.join(" "), /stale load case on the shared bearing|resolve the screw paths and compression reaction/i);
});
