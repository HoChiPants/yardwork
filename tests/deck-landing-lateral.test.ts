import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { landingLateralForces, type BracedLandingFrame, type LandingCorner } from "../src/deckLandingLateralForces";
import { evaluateStairLanding, reviewStairLanding, saveStairLanding } from "../src/deckStairLandingChecks";
import { guideMarkdown, validate } from "../src/engine";
import { projectSchema, type V3 } from "../src/model";
import { partLabel } from "../src/partLabels";
import { rotate } from "../src/spatial";
import { landingLateralFixture } from "./fixtures/landingLateral";

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`);
const common = { spanIn: 40, heightIn: 30, stiffnessLbfPerIn: 100, directionCosine: 0.8 } as const;
const frames: BracedLandingFrame[] = [
  { ...common, face: "travel-left", axis: "travel", stationIn: 15, posts: ["a", "b"], lowerPostId: "a" },
  { ...common, face: "travel-right", axis: "travel", stationIn: -15, posts: ["c", "d"], lowerPostId: "d" },
  { ...common, face: "cross-lower", axis: "cross", stationIn: -20, spanIn: 30, posts: ["c", "a"], lowerPostId: "c" },
  { ...common, face: "cross-upper", axis: "cross", stationIn: 20, spanIn: 30, posts: ["d", "b"], lowerPostId: "b" },
];
const corners: LandingCorner[] = [
  { id: "a", travelIn: -20, crossIn: 15 }, { id: "b", travelIn: 20, crossIn: 15 },
  { id: "c", travelIn: -20, crossIn: -15 }, { id: "d", travelIn: 20, crossIn: -15 },
];

test("equal braced lines split translation and determine brace tension, compression and post overturning", () => {
  const result = landingLateralForces(frames, corners, { travelLbf: 100, crossLbf: 0, torqueLbfIn: 0,
    axial: [{ postId: "a", downwardLbf: 30 }] })!;
  near(result.travelIn, 0.5);
  near(result.twist, 0);
  assert.deepEqual(result.frames.map(({ shearLbf, diagonalLbf }) => [shearLbf, diagonalLbf]), [[50, 62.5], [50, -62.5], [0, 0], [0, -0]]);
  const a = result.bases.find(({ postId }) => postId === "a")!;
  near(a.travelLbf, 50);
  near(a.overturningLbf, -37.5);
  near(a.netDownLbf, -7.5);
  near(result.bases.reduce((sum, row) => sum + row.netDownLbf, 0), 30);
});

test("force and moment equilibrate under plan torsion and unequal effective stiffness", () => {
  const torsion = landingLateralForces(frames, corners, { travelLbf: 0, crossLbf: 0, torqueLbfIn: 2500, axial: [] })!;
  near(torsion.twist, 0.02);
  assert.deepEqual(torsion.frames.map(({ shearLbf }) => shearLbf), [-30, 30, -40, 40]);
  const mixed = [frames[0], { ...frames[1], stiffnessLbfPerIn: 170 }, frames[2], frames[3]];
  const result = landingLateralForces(mixed, corners, { travelLbf: 100, crossLbf: -25, torqueLbfIn: 300, axial: [] })!;
  near(result.bases.reduce((sum, row) => sum + row.travelLbf, 0), 100);
  near(result.bases.reduce((sum, row) => sum + row.crossLbf, 0), -25);
  near(result.frames.reduce((sum, row, index) => sum + (mixed[index].axis === "travel" ? -1 : 1) * mixed[index].stationIn * row.shearLbf, 0), 300);
  near(result.bases.reduce((sum, row) => sum + row.overturningLbf, 0), 0);
  assert.equal(landingLateralForces([frames[0], frames[1]], corners, { travelLbf: 100, crossLbf: 0, torqueLbfIn: 0, axial: [] }), undefined);
});

test("modeled diagonals calculate tail moments and compare collectors, two-way braces and base actions", () => {
  const { project, input, lateral, braces } = landingLateralFixture();
  const result = evaluateStairLanding(project, input);
  assert.deepEqual(result.issues, []);
  assert.match(result.lines.join(" "), /0.2 in peak corner displacement.*200 lbf frame shear.*lbf brace tension.*800 lbf·in peak post-end moment/);
  assert.match(result.lines.join(" "), /lbf brace compression/);
  const under = { ...lateral, driftLimitIn: 0.1, frames: lateral.frames.map((frame, i) => i === 0 ? {
    ...frame, collectorLbf: 190, tensionLbf: 200, tailMomentLbfIn: 750,
  } : frame), bases: lateral.bases.map((row) => ({ ...row, travelLbf: 180, downwardLbf: 500, combinedCompressionConfirmed: false })) };
  const weak = evaluateStairLanding(project, { ...input, capacity: { ...input.capacity, lateral: under } });
  assert.match(weak.issues.join(" "), /corner displacement limit.*diaphragm transfer allowable.*brace tension exceeds.*post-end moment exceeds.*directional action exceeds/);
  assert.match(weak.issues.join(" "), /concurrent compression and shear/);
  const gap = { ...project, pieces: project.pieces.map((piece) => piece.id === braces[0].id ? {
    ...piece, position: [78, 19.875, -21] as V3,
  } : piece) };
  assert.match(evaluateStairLanding(gap, input).issues.join(" "), /retained side contact over both post centerlines/);
  const yaw: V3 = [0, Math.PI / 6, 0];
  const turned = { ...project, pieces: project.pieces.map((piece) => ({ ...piece,
    position: rotate(piece.position, yaw), rotation: [0, piece.rotation[1] + yaw[1], piece.rotation[2]] as V3,
  })) };
  assert.deepEqual(evaluateStairLanding(turned, input).issues, []);
});

test("lateral comparisons persist in the guide and Chat and are stale after a diagonal moves", () => {
  const { project, input, upper, middle, lower, braces } = landingLateralFixture();
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveStairLanding(project, upper.id, middle.id, lower.id, input))));
  assert.match(guideMarkdown(saved), /Intermediate stair landings[\s\S]*Synthetic independent braced landing load and stiffness design LAT-1/);
  const [base, deck, platform] = [lower, upper, middle].map(({ id }) => partLabel(saved, id));
  const query = buildQuestion(`Check stair landing bracing from ${base} to ${deck} via ${platform}`);
  assert.equal(query?.kind, "deck-stair-landing");
  assert.match(answerBuildQuestion(saved, query!, []).rows![0].detail, /200 lbf frame shear/);
  const changed = { ...saved, pieces: saved.pieces.filter(({ id }) => id !== braces[0].id) };
  assert.equal(reviewStairLanding(changed, upper.id, middle.id, lower.id).status, "stale");
  assert.ok(validate(changed).some(({ id, pieceIds }) => id.startsWith("deck-stair-landing-") && pieceIds?.includes(braces[0].id)));
});
