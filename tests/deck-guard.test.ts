import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { deckGuardParts, evaluateDeckGuard, modeledGuardRoutes, reviewDeckGuard, saveDeckGuard } from "../src/deckGuardChecks";
import { guardSideDemand } from "../src/deckGuardDemand";
import { guideMarkdown, validate } from "../src/engine";
import { generateBuildGuide } from "../src/guide";
import { part, projectSchema } from "../src/model";
import { partLabel } from "../src/partLabels";
import { isStructuralFinding } from "../src/structuralReview";
import { deckGuardFixture } from "./fixtures/deckGuard";

test("deck guard side mount resultants balance force and moment on both faces", () => {
  const outer = guardSideDemand(36, 2, 7, true)!;
  const inner = guardSideDemand(36, 7, 2, false)!;
  assert.deepEqual(outer, { armIn: 5, tensionLbf: 1720, compressionLbf: 1520 });
  assert.deepEqual(inner, { armIn: 5, tensionLbf: 1520, compressionLbf: 1720 });
  assert.equal(outer.tensionLbf - outer.compressionLbf, 200);
  assert.equal(inner.compressionLbf - inner.tensionLbf, 200);
  assert.equal(outer.compressionLbf * 7 - outer.tensionLbf * 2, 200 * 36);
  assert.equal(inner.tensionLbf * 7 - inner.compressionLbf * 2, 200 * 36);
  assert.equal(guardSideDemand(36, 2, 7, false), undefined);
  assert.equal(guardSideDemand(36, 2, 2, true), undefined);
});

test("a deck guard comparison round-trips and reaches Chat and the build guide", () => {
  const { project, post, decking, rim, joist, input } = deckGuardFixture();
  assert.deepEqual(modeledGuardRoutes(project, decking.id, rim.id), [{ joistId: joist.id }]);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveDeckGuard(project, post.id, input))));
  assert.equal(reviewDeckGuard(saved, post.id).status, "within");
  assert.deepEqual(generateBuildGuide(saved).deckGuardEvidence, saved.deckGuardEvidence);
  assert.match(guideMarkdown(saved), /Deck guard attachments[\s\S]*Tension demand 1720 lbf[\s\S]*Synthetic test G-1/);
  const label = partLabel(saved, post.id);
  const question = buildQuestion(`Check deck guard post for ${label}`);
  assert.deepEqual(question, { kind: "deck-guard", partLabel: label });
  const answer = answerBuildQuestion(saved, question!, []);
  assert.match(answer.rows![0].detail!, /Compression demand 1520 lbf/);
  assert.deepEqual(answer.rows![0].link?.action, { kind: "deck-guard", postId: post.id });
  const renamed = { ...saved, pieces: saved.pieces.map((piece) => piece.id === rim.id ? { ...piece, name: "Renamed rim" } : piece) };
  assert.equal(reviewDeckGuard(renamed, post.id).status, "within");
  const changed = { ...saved, pieces: saved.pieces.filter(({ id }) => id !== joist.id) };
  assert.equal(reviewDeckGuard(changed, post.id).status, "stale");
  const finding = validate(changed).find(({ id }) => id === `deck-guard-${post.id}`);
  assert.ok(finding && isStructuralFinding(finding));
  assert.ok(finding.pieceIds?.includes(joist.id));
  assert.equal(reviewDeckGuard(saveDeckGuard(changed, post.id, null), post.id).status, "missing");
});

test("side mounting flags insufficient load allowances, force centers, notching and end-grain-only connections", () => {
  const { project, post, input, joist, decking, rim } = deckGuardFixture();
  assert.equal(input.method, "side");
  const under = { ...input, heightIn: 35, downwardLbf: 199, tensionBelowIn: 0, compressionBelowIn: 3, tensionLbf: 100, compressionLbf: 100,
    routes: [{ ...input.routes[0], method: "end-grain-withdrawal" as const }] };
  const review = reviewDeckGuard(saveDeckGuard(project, post.id, under), post.id);
  assert.equal(review.status, "exceeded");
  assert.match(review.result!.issues.join(" "), /below 36 in.*downward.*force centers.*tension.*compression.*End-grain withdrawal/);
  const opening = { axis: 0 as const, center: [-22, 1.75] as [number, number], spans: [1, 1] as [number, number] };
  const notched = { ...project, pieces: project.pieces.map((piece) => piece.id === post.id ? { ...piece, rectangularOpenings: [opening] } : piece) };
  assert.match(evaluateDeckGuard(notched, post.id, input).issues.join(" "), /R507\.10\.2/);
  const bored = { ...project, pieces: project.pieces.map((piece) => piece.id === post.id ? {
    ...piece, roundOpenings: [{ axis: 2 as const, center: [0, -18] as [number, number], diameter: 0.625 }],
  } : piece) };
  assert.doesNotMatch(evaluateDeckGuard(bored, post.id, input).issues.join(" "), /R507\.10\.2/);
  const gap = { ...project, pieces: project.pieces.map((piece) => piece.id === joist.id ? {
    ...piece, position: [0, 3.625, 24.125] as typeof piece.position,
  } : piece) };
  assert.deepEqual(modeledGuardRoutes(gap, decking.id, rim.id), []);
  assert.match(evaluateDeckGuard(gap, post.id, input).issues.join(" "), /Restore face contact/);
});

test("top mounting needs the documented guard height, bearing footprint and a route through blocking", () => {
  const { project, post, input, joist, decking, rim } = deckGuardFixture("top");
  assert.equal(input.method, "top");
  assert.equal(reviewDeckGuard(saveDeckGuard(project, post.id, input), post.id).status, "within");
  const revised = { ...input, ratedHeightIn: 35, outwardLbf: 199 };
  assert.match(evaluateDeckGuard(project, post.id, revised).issues.join(" "), /outward assembly allowable.*applicability limit/);
  const shifted = { ...project, pieces: project.pieces.map((piece) => piece.id === post.id ? {
    ...piece, position: [0, 32, 4] as typeof piece.position,
  } : piece) };
  assert.match(evaluateDeckGuard(shifted, post.id, input).issues.join(" "), /framing under its footprint/);
  const block = { ...part("Blocking", "two-eight", [1.5, 7.25, 3], [0, 3.625, 2.25], rim.stepId, rim.assembly), stockLengthAxis: 2 as const };
  const blocked = { ...project, pieces: [...project.pieces.map((piece) => piece.id === joist.id ? {
    ...piece, size: [1.5, 7.25, 43.5] as typeof piece.size, position: [0, 3.625, 25.5] as typeof piece.position,
  } : piece), block] };
  assert.ok(deckGuardParts(blocked).framing.some(({ id }) => id === block.id));
  assert.ok(modeledGuardRoutes(blocked, decking.id, rim.id).some(({ joistId, blockId }) => joistId === joist.id && blockId === block.id));
  const withBlocking = { ...input, routes: [{ ...input.routes[0], blockId: block.id }] };
  assert.equal(reviewDeckGuard(saveDeckGuard(blocked, post.id, withBlocking), post.id).status, "within");
});
