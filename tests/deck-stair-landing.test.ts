import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { saveDeckStair } from "../src/deckStairChecks";
import { evaluateStairLanding, reviewStairLanding, saveStairLanding, stairLandingKey } from "../src/deckStairLandingChecks";
import { landingGravityDemand, matchLandingFlights, proposeStairLanding } from "../src/deckStairLandingLayout";
import { guideMarkdown, validate } from "../src/engine";
import { generateBuildGuide } from "../src/guide";
import { part, projectSchema, type V3 } from "../src/model";
import { partLabel } from "../src/partLabels";
import { rotate } from "../src/spatial";
import { isStructuralFinding } from "../src/structuralReview";
import { stairLandingFixture } from "./fixtures/stairLanding";

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} vs ${expected}`);

test("a proposed landing splits the measured footprint into whole riser counts and respects the selected span limit", () => {
  const cut = proposeStairLanding(96, 156, 36, "cut");
  const first = cut.proposals[0];
  assert.equal(cut.minimumFootprintIn, 146);
  assert.equal(first.lowerRisers, 6);
  assert.equal(first.upperRisers, 7);
  near(first.lowerRunIn + first.upperRunIn + first.depthIn, 156);
  near(first.landingRiseIn, first.lowerRisers * (96 / 13));
  near(first.treadIn, 120 / 11);
  assert.ok(first.lowerRunIn < 72 && first.upperRunIn < 72);
  assert.deepEqual(proposeStairLanding(120, 190, 36, "cut").proposals, []);
  assert.equal(proposeStairLanding(120, 190, 36, "solid").proposals[0].upperRunIn, 77);
  assert.equal(proposeStairLanding(128, 170, 36, "cut").minimumFootprintIn, undefined);
  assert.equal(proposeStairLanding(96, 156, 35, "cut").proposals.length, 0);
});

test("modeled flights match feasible riser counts and preserve previously recorded counts", () => {
  const lower = { riseIn: 42, runIn: 60 }, upper = { riseIn: 56, runIn: 80 };
  const matched = matchLandingFlights(lower, upper);
  assert.deepEqual([matched.lower.risers, matched.upper.risers], [6, 8]);
  near(matched.riseDifferenceIn, 0);
  const fixed = matchLandingFlights(lower, upper, 7);
  assert.deepEqual([fixed.lower.risers, fixed.upper.risers], [7, 9]);
  assert.ok(fixed.riseDifferenceIn > 0);
});

test("the landing demand combines half of each flight with the full platform area", () => {
  const loads = { stairDeadPsf: 10, landingDeadPsf: 10, livePsf: 40 };
  assert.deepEqual(landingGravityDemand(60, 60, 36, 36 * 48, loads), {
    lowerLbf: 375, upperLbf: 375, landingLbf: 600, deadLbf: 270, totalLbf: 1350, landingAreaSqFt: 12,
  });
  const asym = landingGravityDemand(48, 72, 36, 36 * 48, { ...loads, landingDeadPsf: 15 });
  assert.equal(asym.lowerLbf, 300);
  assert.equal(asym.upperLbf, 450);
  assert.equal(asym.totalLbf, 1410);
});

test("landing comparison finds undersized capacities, an off-contact route and misaligned flights", () => {
  const { project, input, firstPost, upper } = stairLandingFixture();
  const current = evaluateStairLanding(project, input);
  assert.deepEqual(current.issues, []);
  assert.match(current.lines.join(" "), /375 lbf from the lower flight.*375 lbf from the upper flight.*1350 lbf combined/);
  assert.match(current.missing.join(" "), /Lower flight needs.*Upper flight needs/);
  assert.equal(current.layout!.lower.risers, 7);
  const under = evaluateStairLanding(project, { ...input, capacity: { ...input.capacity!, lowerEdgeLbf: 374, totalLbf: 1349 } });
  assert.match(under.issues.join(" "), /lower flight reaction exceeds.*combined uniform gravity demand exceeds/);
  const gap = { ...project, pieces: project.pieces.map((piece) => piece.id === firstPost.id ? { ...piece, position: [60.75, 19, 0] as V3 } : piece) };
  assert.match(evaluateStairLanding(gap, input).issues.join(" "), /bearing route needs modeled face contact/);
  const beam = part("Intermediate bearing beam", "two-six", [1.5, 5.5, 48], [60.75, 37, 0], firstPost.stepId, firstPost.assembly);
  const withBeam = { ...project, pieces: [...project.pieces.map((piece) => piece.id === firstPost.id
    ? { ...piece, size: [3.5, 34.25, 3.5] as V3, position: [60.75, 17.125, 0] as V3 } : piece), beam] };
  const capacity = input.capacity!;
  const bearing = evaluateStairLanding(withBeam, { ...input, capacity: { ...capacity,
    routes: [{ ...capacity.routes[0], beamId: beam.id }, capacity.routes[1]],
  } });
  assert.deepEqual(bearing.issues, []);
  assert.match(bearing.lines.join(" "), /Modeled landing bearing route.*→.*→.*→/);
  const skew = { ...project, pieces: project.pieces.map((piece) => piece.id === upper.id ? { ...piece, position: [180, 95.5, 8] as V3 } : piece) };
  assert.match(evaluateStairLanding(skew, input).issues.join(" "), /centered flight paths do not align/);
  const rotation: V3 = [0, Math.PI / 4, 0];
  const rotated = { ...project, pieces: project.pieces.map((piece) => ({ ...piece, position: rotate(piece.position, rotation), rotation })) };
  assert.deepEqual(evaluateStairLanding(rotated, input).issues, []);
});

test("saved landings require both flight reviews and preserve current support evidence in Chat and guides", () => {
  const { project, input, lowerFlight, upperFlight, upper, lower, middle, firstPost } = stairLandingFixture();
  const flightReviews = [lowerFlight, upperFlight].reduce((current, flight) => saveDeckStair(current, flight.upperId, flight.lowerId, flight), project);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveStairLanding(flightReviews, upper.id, middle.id, lower.id, input))));
  assert.equal(reviewStairLanding(saved, upper.id, middle.id, lower.id).status, "within");
  assert.deepEqual(generateBuildGuide(saved).deckStairLandings, saved.deckStairLandings);
  assert.match(guideMarkdown(saved), /Intermediate stair landings[\s\S]*1350 lbf combined[\s\S]*Synthetic platform source L-1/);
  const [lowerLabel, upperLabel, landingLabel] = [lower.id, upper.id, middle.id].map((id) => partLabel(saved, id));
  const question = buildQuestion(`Plan deck stairs from ${lowerLabel} to ${upperLabel} via ${landingLabel}`);
  assert.deepEqual(question, { kind: "deck-stair-landing", lowerLabel, upperLabel, landingLabel });
  const answer = answerBuildQuestion(saved, question!, []);
  assert.match(answer.rows![0].detail, /1350 lbf combined/);
  assert.deepEqual(answer.rows![0].link?.action, { kind: "deck-stair-landing", upperId: upper.id, landingId: middle.id, lowerId: lower.id });
  const proposal = answerBuildQuestion(project, buildQuestion(`Plan split deck stairs from ${lowerLabel} to ${upperLabel}`)!, []);
  assert.match(proposal.rows![0].detail, /54\.545 to 90\.545 in along the run/);
  const changed = { ...saved, pieces: saved.pieces.filter(({ id }) => id !== firstPost.id) };
  assert.equal(reviewStairLanding(changed, upper.id, middle.id, lower.id).status, "stale");
  assert.ok(validate(changed).some((finding) => finding.id === `deck-stair-landing-${stairLandingKey(upper.id, middle.id, lower.id)}` && isStructuralFinding(finding)));
});
