import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import type { LandingSoilPost } from "../src/deckLandingLateralSchema";
import { landingSoilResponse } from "../src/deckLandingSoilChecks";
import { evaluateStairLanding, saveStairLanding } from "../src/deckStairLandingChecks";
import { deckStairLandingInputSchema } from "../src/deckStairLandingSchema";
import { guideMarkdown, validate } from "../src/engine";
import { projectSchema } from "../src/model";
import { partLabel } from "../src/partLabels";
import { landingSoilFixture } from "./fixtures/landingLateral";

const pad = { widthIn: 12, lengthIn: 12, thicknessIn: 6 };
const friction: Omit<LandingSoilPost, "postId"> = { shearHeightIn: 6, sliding: { method: "friction", coefficient: 0.2 } };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`);

test("simultaneous biaxial shear and centered loads equilibrate at the soil plane", () => {
  const result = landingSoilResponse(pad, 150, 1, { travelLbf: 40, crossLbf: -30, netDownLbf: 225 }, friction);
  assert.equal(result.status, "full-contact");
  assert.ok("pressure" in result);
  near(result.factoredPadWeightLbf, 75);
  near(result.averagePsf, 300);
  near(result.pressure.peakPsf, 510);
  assert.deepEqual(result.pressure.eccentricityIn, [0.8, -0.6]);
  near(result.slidingDemandLbf, 50);
  near(result.slidingAllowableLbf, 60);

  const reduced = landingSoilResponse(pad, 150, 0.6, { travelLbf: 40, crossLbf: -30, netDownLbf: 225 },
    { ...friction, sliding: { method: "documented", allowableLbf: 45 } },
    { extraDownwardLbf: 10, travelMomentLbfIn: -120, crossMomentLbfIn: 90 });
  assert.ok("pressure" in reduced);
  near(reduced.grossLbf, 280);
  near(reduced.travelMomentLbfIn, 120);
  near(reduced.crossMomentLbfIn, -90);
  near(reduced.pressure.peakPsf, 385);
  near(reduced.slidingAllowableLbf, 45);
});

test("partial contact reflects the unloaded heel and unstable pads earn no sliding resistance", () => {
  const partial = landingSoilResponse(pad, 150, 1, { travelLbf: 150, crossLbf: 0, netDownLbf: 225 }, friction);
  assert.equal(partial.status, "partial-contact");
  assert.ok("pressure" in partial);
  near(partial.pressure.contactFraction, 0.75);
  near(partial.pressure.peakPsf, 800);
  const outside = landingSoilResponse(pad, 150, 1, { travelLbf: 300, crossLbf: 0, netDownLbf: 225 }, friction);
  assert.equal(outside.status, "outside-footprint");
  assert.ok(!("slidingAllowableLbf" in outside));
  const uplift = landingSoilResponse(pad, 150, 1, { travelLbf: 50, crossLbf: 0, netDownLbf: -80 }, friction);
  assert.equal(uplift.status, "no-compression");
  assert.ok(!("slidingAllowableLbf" in uplift));
});

test("landing reports soil failures independently of the passing connector compare and persists the evidence", () => {
  const { project, input, upper, middle, lower } = landingSoilFixture();
  const result = evaluateStairLanding(project, input);
  assert.match(result.lines.join(" "), /base · 200 lbf travel shear/);
  assert.ok(result.issues.length > 0);
  assert.ok(result.issues.every((issue) => issue.includes("soil plane")), result.issues.join("\n"));
  assert.match(result.issues.join(" "), /partial soil contact.*peak bearing exceeds.*sliding demand exceeds/);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveStairLanding(project, upper.id, middle.id, lower.id, input))));
  assert.match(guideMarkdown(saved), /Synthetic soil design SOIL-1[\s\S]*peak bearing exceeds the documented site allowable/);
  assert.ok(validate(saved).some(({ id, detail }) => id.startsWith("deck-stair-landing-") && detail.includes("sliding demand exceeds")));
  const [base, deck, platform] = [lower, upper, middle].map(({ id }) => partLabel(project, id));
  const query = buildQuestion(`Check stair landing soil bearing and sliding from ${base} to ${deck} via ${platform}`);
  assert.deepEqual(query, { kind: "deck-stair-landing", lowerLabel: base, upperLabel: deck, landingLabel: platform, soil: true });
  assert.match(answerBuildQuestion(project, query!, []).detail, /enable the soil contact and sliding comparison/);
  assert.match(answerBuildQuestion(saved, query!, []).rows![0].detail, /partial soil contact/);
  const implicitLanding = buildQuestion(`Check stair landing sliding from ${base} to ${deck}`);
  assert.match(answerBuildQuestion(saved, implicitLanding!, []).rows![0].detail, /partial soil contact/);
});

test("soil-plane loads require modeled posts, actual concurrent axial data and the case weight factor", () => {
  const { project, input, lateral, upper } = landingSoilFixture();
  const [action] = lateral.cases;
  const altered = (cases: typeof lateral.cases) => ({ ...input, capacity: { ...input.capacity, lateral: { ...lateral, cases } } });
  assert.match(evaluateStairLanding(project, altered([{ ...action, soil: undefined }])).issues.join(" "), /needs the effective footing self-weight factor/);
  assert.match(evaluateStairLanding(project, altered([{ ...action, axial: [] }])).issues.join(" "), /soil plane needs an explicit concurrent post axial force/);
  assert.match(evaluateStairLanding(project, altered([{ ...action, soil: { padWeightFactor: 1, padActions: [] } }])).issues.join(" "), /needs the concurrent below-post load/);
  assert.equal(deckStairLandingInputSchema.safeParse(altered([{ ...action, soil: { padWeightFactor: 1, padActions: [{
    postId: upper.id, extraDownwardLbf: 0, travelMomentLbfIn: 100, crossMomentLbfIn: 0,
  }] } }])).success, false);
});
