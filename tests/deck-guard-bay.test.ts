import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { equalGuardSpacing, evaluateGuardBayGeometry, guardBayMembers, suggestedGuardBay } from "../src/deckGuardBayGeometry";
import { evaluateGuardBay, reviewGuardBay, saveGuardBay } from "../src/deckGuardBayReview";
import { saveDeckGuard } from "../src/deckGuardChecks";
import { guideMarkdown, validate } from "../src/engine";
import { generateBuildGuide } from "../src/guide";
import { projectSchema, type V3 } from "../src/model";
import { partLabel } from "../src/partLabels";
import { rotate } from "../src/spatial";
import { isStructuralFinding } from "../src/structuralReview";
import { deckGuardBayFixture } from "./fixtures/deckGuard";

const capacity = { source: "Synthetic assembly R-7", detail: "Fixture only, rail and infill fastening", maxSpanIn: 48,
  outwardLbf: 200, downwardLbf: 200, infillLbf: 50 };

test("guard bay suggestion identifies members, measures the end and lower gaps, and calculates a balanced layout", () => {
  const { project, input, upper, balusters } = deckGuardBayFixture();
  const { balusterIds, ...layout } = input;
  assert.deepEqual(suggestedGuardBay(project, upper.id), layout);
  assert.deepEqual(guardBayMembers(project, layout).candidates.map(({ piece }) => piece.id), balusterIds);
  const result = evaluateGuardBayGeometry(project, input);
  assert.equal(result.error, undefined);
  assert.ok(Math.abs(result.spanIn! - 48) < 1e-9);
  assert.equal(result.heightIn, 36);
  assert.equal(result.openings![0].heightIn, 3.5);
  assert.equal(result.openings!.length, balusters.length + 2);
  assert.deepEqual(result.issues, []);
  assert.equal(result.commonBalusterWidthIn, 1.5);
  const spacing = equalGuardSpacing(result.spanIn!, 1.5)!;
  assert.equal(spacing.count, 9);
  assert.ok(Math.abs(spacing.gapIn - 3.45) < 1e-9);
  assert.ok(Math.abs(spacing.centersIn[0] - 4.2) < 1e-9);
  assert.ok(Math.abs(spacing.centersIn.at(-1)! - 43.8) < 1e-9);
  assert.equal(equalGuardSpacing(48, 1.5, 4), undefined);
  assert.deepEqual(equalGuardSpacing(3, 1.5), { count: 0, gapIn: 3, centersIn: [] });
});

test("guard bay flags a 4 in end opening, missing picket and excessive bottom gap", () => {
  const { project, input, lower, upper, balusters } = deckGuardBayFixture();
  const shifted = project.pieces.map((piece) => piece.id === balusters[0].id ? {
    ...piece, position: [-19.25, piece.position[1], piece.position[2]] as V3,
  } : piece);
  const endGap = evaluateGuardBayGeometry({ ...project, pieces: shifted }, input);
  assert.match(endGap.issues!.join(" "), /starting 0 in.*pass a 4 in sphere/);
  const missing = evaluateGuardBayGeometry(project, { ...input, balusterIds: input.balusterIds.slice(1) });
  assert.match(missing.issues!.join(" "), /starting 0 in.*pass a 4 in sphere/);
  const raised = project.pieces.map((piece) => piece.id === lower.id ? { ...piece, position: [0, 12.75, 0] as V3 } : piece);
  const bottomGap = evaluateGuardBayGeometry({ ...project, pieces: raised }, input);
  assert.match(bottomGap.issues!.join(" "), /opening below the lower rail.*pass a 4 in sphere/);
  const floatingRail = { ...project, pieces: project.pieces.map((piece) => piece.id === upper.id ? { ...piece, position: [0.2, 43.25, 0] as V3 } : piece) };
  assert.match(evaluateGuardBayGeometry(floatingRail, input).error!, /meet the inside post faces/);
});

test("bay measurement is rotation invariant and rejects infill that does not share a single plane", () => {
  const { project, input, balusters } = deckGuardBayFixture();
  const rotation: V3 = [0, Math.PI / 6, 0];
  const moved = { ...project, pieces: project.pieces.map((piece) => ({ ...piece, position: rotate(piece.position, rotation), rotation })) };
  const geometry = evaluateGuardBayGeometry(moved, input);
  assert.deepEqual(geometry.issues, []);
  assert.ok(Math.abs(geometry.spanIn! - 48) < 1e-9);
  const staggered = { ...project, pieces: project.pieces.map((piece) => [balusters[0].id, balusters[1].id].includes(piece.id)
    ? { ...piece, position: [piece.position[0], piece.position[1], piece.id === balusters[0].id ? -1.2 : 1.2] as V3 } : piece) };
  assert.match(evaluateGuardBayGeometry(staggered, input).error!, /single solid cross-section/);
});

test("bay load evidence checks both rail directions, infill and each connection to the deck joists", () => {
  const { project, input, attachment } = deckGuardBayFixture();
  const layoutOnly = saveGuardBay(project, input.topId, input);
  assert.equal(reviewGuardBay(layoutOnly, input.topId).status, "evidence");
  const overloaded = evaluateGuardBay(project, { ...input,
    capacity: { ...capacity, maxSpanIn: 47, outwardLbf: 199, downwardLbf: 199, infillLbf: 49 } });
  assert.match(overloaded.issues.join(" "), /span exceeds.*below the outward.*below the downward.*below the normal infill/);
  assert.match(overloaded.comparisons.join(" "), /2400 lbf·in.*783\.673 psi outward and 1828\.571 psi downward/);
  assert.equal(overloaded.missing.length, 2);
  const complete = input.postIds.reduce((current, id) => saveDeckGuard(current, id, attachment), layoutOnly);
  const rated = saveGuardBay(complete, input.topId, { ...input, capacity });
  assert.equal(reviewGuardBay(rated, input.topId).status, "within");
  const mismatched = saveDeckGuard(rated, input.postIds[0], { ...attachment, heightIn: 37,
    ...(attachment.method === "top" && { ratedHeightIn: 37 }) });
  assert.match(reviewGuardBay(mismatched, input.topId).result!.missing.join(" "), /attachment height differs/);
});

test("guard bay report persists and becomes stale when the modeled infill changes", () => {
  const { project, input, upper, balusters } = deckGuardBayFixture();
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveGuardBay(project, upper.id, { ...input, capacity }))));
  assert.deepEqual(generateBuildGuide(saved).deckGuardBays, saved.deckGuardBays);
  assert.match(guideMarkdown(saved), /Deck guard rails and infill[\s\S]*Synthetic assembly R-7/);
  const label = partLabel(saved, upper.id);
  const question = buildQuestion(`Check deck guard infill for ${label}`);
  assert.deepEqual(question, { kind: "deck-guard-bay", partLabel: label });
  assert.match(answerBuildQuestion(project, question!, []).rows![0].detail, /Confirm the inferred rails.*largest modeled sphere 3\.5 in/);
  const answer = answerBuildQuestion(saved, question!, []);
  assert.deepEqual(answer.rows![0].link?.action, { kind: "deck-guard-bay", topId: upper.id });
  const changed = { ...saved, pieces: saved.pieces.filter(({ id }) => id !== balusters[0].id) };
  const review = reviewGuardBay(changed, upper.id);
  assert.equal(review.status, "stale");
  assert.match(review.result!.issues.join(" "), /4 in sphere/);
  assert.doesNotMatch(review.result!.comparisons.join(" "), /Synthetic assembly R-7/);
  assert.ok(validate(changed).some((finding) => finding.id === `deck-guard-bay-${upper.id}` && isStructuralFinding(finding)));
});
