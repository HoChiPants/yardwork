import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateStairLanding, reviewStairLanding, saveStairLanding } from "../src/deckStairLandingChecks";
import { stairLandingFoundationReview } from "../src/deckStairLandingFoundation";
import { landingPostReactions, type LandingReactionGrid, type LandingLoadZone } from "../src/deckStairLandingReactions";
import { stairLandingSupportReview } from "../src/deckStairLandingSupports";
import { surveyDeckStair } from "../src/deckStairSurvey";
import { guideMarkdown } from "../src/engine";
import { part, projectSchema, type V3 } from "../src/model";
import { rotate } from "../src/spatial";
import { fourPostStairLandingFixture } from "./fixtures/stairLanding";

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`);
const grid: LandingReactionGrid = [
  { stationIn: 0, posts: [{ id: "a", acrossIn: 0 }, { id: "b", acrossIn: 48 }] },
  { stationIn: 36, posts: [{ id: "c", acrossIn: 0 }, { id: "d", acrossIn: 48 }] },
];
const zones: LandingLoadZone[] = [
  { travel: { low: 0, high: 36 }, across: { low: 0, high: 48 }, deadLbf: 120, liveLbf: 480 },
  { travel: { low: 0, high: 0 }, across: { low: 6, high: 42 }, deadLbf: 75, liveLbf: 300 },
  { travel: { low: 36, high: 36 }, across: { low: 6, high: 42 }, deadLbf: 75, liveLbf: 300 },
];

test("four symmetric landing posts balance the whole platform and both flight reactions", () => {
  const posts = landingPostReactions(grid, zones);
  assert.equal(posts.length, 4);
  for (const post of posts) {
    near(post.deadLbf, 67.5);
    near(post.uniformLbf, 337.5);
    near(post.maxLbf, 337.5);
    near(post.minLbf, 67.5);
  }
  near(posts.reduce((sum, post) => sum + post.uniformLbf, 0), 1350);
});

test("adverse loading on overhangs envelopes full loading and can lift an opposite post", () => {
  const shifted: LandingReactionGrid = [
    { stationIn: 12, posts: [{ id: "a", acrossIn: 16 }, { id: "b", acrossIn: 32 }] },
    { stationIn: 24, posts: [{ id: "c", acrossIn: 16 }, { id: "d", acrossIn: 32 }] },
  ];
  const posts = landingPostReactions(shifted, zones);
  for (const post of posts) {
    near(post.uniformLbf, 337.5);
    const platformLive = 480 * (4 / 9 + 1 / 36);
    const nearFlightLive = 300 * 2 * (26 * (26 / 16) / (2 * 36));
    const farFlightLive = 300 * (10 * (10 / 16) / (2 * 36));
    const maxLive = platformLive + nearFlightLive + farFlightLive;
    near(post.maxLbf, 67.5 + maxLive);
    near(post.minLbf, 337.5 - maxLive);
    assert.ok(post.minLbf < 0 && post.maxLbf > post.uniformLbf);
  }
  near(posts.reduce((sum, post) => sum + post.uniformLbf, 0), 1350);
  const invalid = [{ ...grid[0] }, { ...grid[1], stationIn: 0 }] as LandingReactionGrid;
  assert.deepEqual(landingPostReactions(invalid, zones), []);
});

test("modeled landing footing review includes pad weight and checks pressure, post limits, depth and support geometry", () => {
  const { project, input, middle, lower, upper, lowerRim, farRim, posts } = fourPostStairLandingFixture();
  const low = surveyDeckStair(project, middle.id, lower.id).frame!, high = surveyDeckStair(project, upper.id, middle.id).frame!;
  const assessment = stairLandingFoundationReview(project, input, low, high, stairLandingSupportReview(project, middle, input).issues, true);
  assert.equal(assessment.reactions.length, 4);
  assert.deepEqual(assessment.issues, []);
  assert.match(assessment.lines.join(" "), /337.5 lbf with full uniform load.*psf gross including 75 lbf pad weight and 50 lbf other permanent load/);
  const capacity = input.capacity;
  const footing = capacity.footings;
  const under = evaluateStairLanding(project, { ...input, capacity: { ...capacity, footings: { ...footing, grossAllowablePsf: 300,
    pads: footing.pads.map((pad, i) => i === 0 ? { ...pad, belowUndisturbedIn: 11, belowFinishedIn: 24, postAllowableLbf: 250 } : pad),
  } } });
  assert.match(under.issues.join(" "), /post and connector allowable.*footing gross pressure exceeds.*less than 12 in.*shallower than the entered local frost depth/);
  const moved = { ...project, pieces: project.pieces.map((piece) => piece.id === posts[0].id ? { ...piece,
    position: [piece.position[0] + 0.3, piece.position[1], piece.position[2]] as V3 } : piece) };
  assert.match(evaluateStairLanding(moved, input).issues.join(" "), /Center the modeled posts beneath/);
  const enlarged = evaluateStairLanding(project, { ...input, capacity: { ...capacity, footings: { ...footing,
    pads: footing.pads.map((pad) => ({ ...pad, widthIn: 40, lengthIn: 40 })),
  } } });
  assert.match(enlarged.issues.join(" "), /pads overlap in plan/);
  const joists = [-18, 18].map((z) => part("Joist spanning both support rows", "two-eight", [36, 7.25, 1.5], [78, 43.375, z], middle.stepId, middle.assembly));
  const throughJoists = { ...project, pieces: [...project.pieces.map((piece) => {
    if ([lowerRim.id, farRim.id].includes(piece.id)) return { ...piece, position: [piece.position[0], 36.125, 0] as V3 };
    if (posts.some(({ id }) => id === piece.id)) return { ...piece, size: [3.5, 32.5, 3.5] as V3,
      position: [piece.position[0], 16.25, piece.position[2]] as V3 };
    return piece;
  }), ...joists] };
  const supported = evaluateStairLanding(throughJoists, { ...input, capacity: { ...capacity,
    routes: capacity.routes.map(({ postId, joistId }, index) => ({ postId, beamId: joistId, joistId: joists[index % 2].id })),
  } });
  assert.deepEqual(supported.issues, []);
  assert.match(supported.lines.join(" "), /337.5 lbf with full uniform load.*footing · .*psf gross/);
  const overhang = { ...project, pieces: project.pieces.map((piece) => {
    if (piece.id === lowerRim.id || piece.id === farRim.id) return { ...piece, position: [piece.id === lowerRim.id ? 72 : 84, 43.375, 0] as V3 };
    const index = posts.findIndex(({ id }) => id === piece.id);
    return index < 0 ? piece : { ...piece, position: [index < 2 ? 72 : 84, piece.position[1], index % 2 ? 8 : -8] as V3 };
  }) };
  assert.match(evaluateStairLanding(overhang, input).issues.join(" "), /lbf uplift from adverse live loading/);
});

test("footing evidence survives export, follows rotated landings, and is invalidated by footing support movement", () => {
  const { project, input, posts, upper, middle, lower } = fourPostStairLandingFixture();
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveStairLanding(project, upper.id, middle.id, lower.id, input))));
  assert.match(guideMarkdown(saved), /Centered|footing · .*gross including 75 lbf pad weight/);
  const yaw: V3 = [0, Math.PI / 5, 0];
  const turned = { ...project, pieces: project.pieces.map((piece) => ({ ...piece, position: rotate(piece.position, yaw), rotation: yaw })) };
  assert.deepEqual(evaluateStairLanding(turned, input).issues, []);
  const removed = { ...saved, pieces: saved.pieces.filter(({ id }) => id !== posts[0].id) };
  const stale = reviewStairLanding(removed, upper.id, middle.id, lower.id);
  assert.equal(stale.status, "stale");
  assert.doesNotMatch(stale.result!.lines.join(" "), /footing · .*psf gross/);
});
