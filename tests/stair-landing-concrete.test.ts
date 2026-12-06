import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { landingConcreteActions, reviewLandingConcretePad } from "../src/deckLandingConcreteChecks";
import { evaluateStairLanding, saveStairLanding } from "../src/deckStairLandingChecks";
import { guideMarkdown, validate } from "../src/engine";
import { projectSchema } from "../src/model";
import { partLabel } from "../src/partLabels";
import { stairLandingConcreteFixture } from "./fixtures/stairLanding";

const pad = { widthIn: 24, lengthIn: 24, thicknessIn: 10, extraPermanentLbf: 0 };
const post = { widthIn: 3.5, lengthIn: 3.5 };
const reaction = { deadLbf: 200, maxLbf: 410 };

test("factored gravity cases use net reaction for two depth-dependent sections and the interior punching perimeter", () => {
  const { concrete } = stairLandingConcreteFixture();
  assert.deepEqual(landingConcreteActions(pad, reaction), { factoredLbf: 576, netPsi: 1, combination: "1.2D + 1.6L" });
  const deadOnly = landingConcreteActions({ ...pad, extraPermanentLbf: 100 }, { deadLbf: 620, maxLbf: 620 });
  assert.equal(deadOnly.combination, "1.4D");
  assert.ok(Math.abs(deadOnly.factoredLbf - 1008) < 1e-8);
  const result = reviewLandingConcretePad(pad, concrete, reaction, post);
  assert.deepEqual(result.issues, []);
  const results = result.lines.join("\n");
  assert.match(results, /Along travel.*6\.75 in effective depth/);
  assert.match(results, /Across travel.*6\.25 in effective depth/);
  assert.match(results, /Along travel flexure · 768 lbf·in demand versus 278894\.118 lbf·in design strength/);
  assert.match(results, /Along travel one-way shear at d from the pedestal face · 30 lbf demand/);
  assert.match(results, /Across travel one-way shear at d from the pedestal face · 42 lbf demand/);
  assert.match(results, /Two-way punching shear · 57 in perimeter · 372\.938 lbf demand versus 67593\.685 lbf design strength/);
});

test("depth, anchorage and applicability remain checks even at low gravity demand", () => {
  const { concrete } = stairLandingConcreteFixture();
  const straight = reviewLandingConcretePad({ ...pad, thicknessIn: 8 }, { ...concrete, development: { method: "straight" } }, reaction, post);
  assert.match(straight.issues.join(" "), /effective depth is below the 6 in ACI minimum.*straight bars lack full development/);
  assert.match(straight.lines.join(" "), /5 in available versus 14\.23 in required/);
  const rectangular = reviewLandingConcretePad({ ...pad, lengthIn: 20 }, concrete, reaction, post);
  assert.match(rectangular.issues.join(" "), /Rectangular pad reinforcement distribution needs a separate design/);
  const narrow = reviewLandingConcretePad(pad, { ...concrete, pedestalTravelIn: 18 }, reaction, post);
  assert.match(narrow.issues.join(" "), /punching perimeter reaches a pad edge/);
});

test("high factored load can exceed flexure, both shear checks and their detailing range", () => {
  const { concrete } = stairLandingConcreteFixture();
  const result = reviewLandingConcretePad(pad, concrete, { deadLbf: 10_000, maxLbf: 500_000 }, post);
  const issues = result.issues.join("\n");
  assert.match(issues, /Along travel flexure demand exceeds/);
  assert.match(issues, /Across travel one-way shear demand exceeds/);
  assert.match(issues, /Two-way punching shear demand exceeds/);
  assert.match(issues, /separate check of concentrated-load reinforcement/);
});

test("concrete strength failures are recorded even when soil pressure and the post connector compare within their allowances", () => {
  const { project, input, upper, middle, lower } = stairLandingConcreteFixture();
  const result = evaluateStairLanding(project, input);
  assert.equal(result.issues.length, 2);
  assert.ok(result.issues.every((issue) => issue.includes("pad concrete") && issue.includes("6 in ACI minimum")));
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveStairLanding(project, upper.id, middle.id, lower.id, input))));
  assert.match(guideMarkdown(saved), /Synthetic concrete pedestal and pad detail C-1[\s\S]*Two-way punching shear[\s\S]*effective depth is below the 6 in ACI minimum/);
  assert.ok(validate(saved).some(({ id, detail }) => id.startsWith("deck-stair-landing-") && detail.includes("effective depth is below")));
  const [base, deck, platform] = [lower, upper, middle].map(({ id }) => partLabel(project, id));
  const query = buildQuestion(`Check stair landing footing strength from ${base} to ${deck} via ${platform}`);
  assert.match(answerBuildQuestion(project, query!, []).detail, /enable the pad flexure and shear check/);
  assert.match(answerBuildQuestion(saved, query!, []).rows![0].detail, /effective depth is below the 6 in ACI minimum/);
});
