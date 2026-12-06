import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { evaluateDeckStair, reviewDeckStair, saveDeckStair, stairKey } from "../src/deckStairChecks";
import { stairLayoutOptions, stairSection } from "../src/deckStairLayout";
import { surveyDeckStair, surveyStairHeadroom } from "../src/deckStairSurvey";
import { guideMarkdown, validate } from "../src/engine";
import { generateBuildGuide } from "../src/guide";
import { projectSchema, type V3 } from "../src/model";
import { partLabel } from "../src/partLabels";
import { rotate } from "../src/spatial";
import { isStructuralFinding } from "../src/structuralReview";
import { deckStairFixture } from "./fixtures/deckStair";

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} vs ${expected}`);

test("equal flights count the upper landing as the last rise and measure the notch perpendicular to pitch", () => {
  const options = stairLayoutOptions(56, 70);
  assert.equal(options.minimumRisers, 8);
  assert.equal(options.minimumRunIn, 70);
  assert.equal(options.options.length, 1);
  const section = options.options[0];
  assert.equal(section.riserIn, 7);
  assert.equal(section.treadIn, 10);
  assert.equal(section.treads, 7);
  near(section.notchDepthIn, 70 / Math.sqrt(149));
  near(section.nosingLineIn, Math.hypot(70, 49));
  assert.equal(stairSection(56, 70, 9).treadIn, 8.75);
  assert.deepEqual(stairLayoutOptions(56, 69).options, []);
  assert.equal(stairLayoutOptions(62, 70).options[0].riserIn, 7.75);
});

test("a modeled flight compares measured landing depth and shared width with minimum tread and riser rules", () => {
  const { project, input, lower, upper } = deckStairFixture();
  const frame = surveyDeckStair(project, upper.id, lower.id).frame!;
  near(frame.runIn, 70);
  near(frame.riseIn, 56);
  near(frame.lowerDepthIn, 36);
  near(frame.upperDepthIn, 48);
  near(frame.right - frame.left, 48);
  const review = evaluateDeckStair(project, { ...input, risers: 9, clearWidthIn: 35, nosingIn: 0.5, handrail: undefined, framing: undefined });
  assert.match(review.issues.join(" "), /shallower than 10 in.*clear width is below 36 in.*nosing projection is outside/);
  assert.match(review.missing.join(" "), /Four or more risers require a handrail/);
  assert.match(evaluateDeckStair(project, { ...input, risers: 7 }).issues.join(" "), /Use at least 8 equal risers/);
  const narrow = { ...project, pieces: project.pieces.map((piece) => piece.id === lower.id ? { ...piece,
    size: [24, 1, 30] as V3, position: [-12, -0.5, 0] as V3 } : piece) };
  assert.match(evaluateDeckStair(narrow, { ...input, framing: undefined }).issues.join(" "), /do not share enough width.*lower landing provides less/);
  assert.match(surveyDeckStair(project, lower.id, upper.id).error!, /higher than the lower landing/);
  assert.deepEqual(evaluateDeckStair(project, input).plan!.positions.at(-1), { stationIn: 70, riseIn: 56 });
  assert.deepEqual(evaluateDeckStair(project, { ...input, treadThicknessIn: 1.5 }).plan!.positions[0], { stationIn: 0, riseIn: 7, seatIn: 5.5 });
});

test("modeled headroom follows the nosings and landing surfaces, including after a rotated placement", () => {
  const { project, lower, upper, overhead, input, member } = deckStairFixture();
  const boundary = member("Overhead at exactly 80 in", "stud", [4, 1, 48], [-12, 80.5, 0]);
  const landingHit = member("Low headroom over lower landing", "stud", [4, 1, 48], [-25, 80, 0]);
  const withBeam = { ...project, pieces: [...project.pieces, overhead, boundary, landingHit] };
  const frame = surveyDeckStair(withBeam, upper.id, lower.id).frame!;
  assert.deepEqual(surveyStairHeadroom(withBeam, frame, 7, 36).map(({ pieceId, location }) => [pieceId, location]),
    [[overhead.id, "flight"], [landingHit.id, "lower landing"]]);
  const rotation: V3 = [0, Math.PI / 4, 0];
  const rotated = { ...withBeam, pieces: withBeam.pieces.map((piece) => ({ ...piece, position: rotate(piece.position, rotation), rotation })) };
  const assessment = evaluateDeckStair(rotated, input);
  assert.deepEqual(assessment.obstructions.map(({ pieceId }) => pieceId), [overhead.id, landingHit.id]);
  near(assessment.plan!.treadIn, 10);
  assert.match(assessment.issues.join(" "), /intrudes into the 80 in flight clearance/);
});

test("AWC framing comparisons distinguish support span, cut throat and hanger capacity", () => {
  const { project, input, rim } = deckStairFixture();
  const framing = input.framing!;
  assert.equal(framing.method, "cut");
  const current = evaluateDeckStair(project, input);
  assert.deepEqual(current.issues, []);
  assert.deepEqual(current.missing, []);
  assert.match(current.comparisons.join(" "), /5\.515 in of throat.*625 lbf/);
  const failed = evaluateDeckStair(project, { ...input, framing: { ...framing, spacingIn: 19, count: 2, spanIn: 73, throatIn: 4.9, hangerLbf: 624 } });
  assert.match(failed.issues.join(" "), /exceeds the 72 in.*at least 3 stringers.*5 in minimum throat.*625 lbf vertical minimum/);
  const short = evaluateDeckStair(project, { ...input, framing: { ...framing, spanIn: 68, throatIn: 5.8 } });
  assert.match(short.issues.join(" "), /span is shorter than.*throat exceeds the ideal/);
  const { throatIn: _throat, ...common } = framing;
  const solid = evaluateDeckStair(project, { ...input, framing: { ...common, method: "solid", spacingIn: 36, count: 2 } });
  assert.deepEqual(solid.issues, []);
  assert.match(solid.comparisons.join(" "), /full-depth 2×4 ledger/);
  const shifted = { ...project, pieces: project.pieces.map((piece) => piece.id === rim.id ? { ...piece, position: [70.75, 51.125, 0] as V3 } : piece) };
  assert.match(evaluateDeckStair(shifted, input).issues.join(" "), /modeled contact beneath the upper decking/);
});

test("stairs round-trip through Chat, structural findings and the generated build guide", () => {
  const { project, input, lower, upper, overhead } = deckStairFixture();
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveDeckStair(project, upper.id, lower.id, input))));
  assert.equal(reviewDeckStair(saved, upper.id, lower.id).status, "within");
  assert.deepEqual(generateBuildGuide(saved).deckStairFlights, saved.deckStairFlights);
  assert.match(guideMarkdown(saved), /Deck stair flights[\s\S]*Synthetic stair detail S-1[\s\S]*Upper edge · station 70 in · elevation 56 in/);
  const lowerLabel = partLabel(saved, lower.id), upperLabel = partLabel(saved, upper.id);
  const question = buildQuestion(`Plan deck stairs from ${lowerLabel} to ${upperLabel}`);
  assert.deepEqual(question, { kind: "deck-stair", lowerLabel, upperLabel });
  const answer = answerBuildQuestion(project, question!, []);
  assert.match(answer.rows![0].detail, /8 equal risers at 7 in.*7 treads at 10 in/);
  assert.deepEqual(answer.rows![0].link?.action, { kind: "deck-stair", upperId: upper.id, lowerId: lower.id });
  const blocked = { ...saved, pieces: [...saved.pieces, overhead] };
  assert.equal(reviewDeckStair(blocked, upper.id, lower.id).status, "exceeded");
  const finding = validate(blocked).find(({ id }) => id === `deck-stair-${stairKey(upper.id, lower.id)}`);
  assert.ok(finding && isStructuralFinding(finding) && finding.pieceIds?.includes(overhead.id));
  const changed = { ...saved, pieces: saved.pieces.map((piece) => piece.id === lower.id ? { ...piece, position: [-25, -0.5, 0] as V3 } : piece) };
  const stale = reviewDeckStair(changed, upper.id, lower.id);
  assert.equal(stale.status, "stale");
  assert.match(stale.result!.comparisons.join(" "), /run 77 in/);
  assert.doesNotMatch(stale.result!.comparisons.join(" "), /Synthetic stair detail/);
});
