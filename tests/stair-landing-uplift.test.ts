import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { evaluateStairLanding, reviewStairLanding, saveStairLanding } from "../src/deckStairLandingChecks";
import { landingTransferReactions } from "../src/deckStairLandingReactions";
import { guideMarkdown } from "../src/engine";
import { part, projectSchema, type V3 } from "../src/model";
import { partLabel } from "../src/partLabels";
import { fourPostStairLandingFixture, stairLandingUpliftFixture } from "./fixtures/stairLanding";

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`);

test("individual joist seats can lift under adverse decking overhang loading even when the beam line stays in compression", () => {
  const rows = [{ id: "a", stationIn: 0 }, { id: "b", stationIn: 36 }] as Parameters<typeof landingTransferReactions>[0];
  const zones = [{ travel: { low: 0, high: 36 }, across: { low: 0, high: 48 }, deadLbf: 0, liveLbf: 480 }];
  const direct = landingTransferReactions(rows, zones);
  assert.deepEqual(direct.map(({ minLbf }) => minLbf), [0, 0]);
  const stations = [6, 24, 42].map((acrossIn, index) => ({ id: `joist-${index}`, acrossIn }));
  const bySeat = landingTransferReactions(rows, zones, stations);
  assert.equal(bySeat.length, 6);
  near(bySeat.reduce((sum, seat) => sum + seat.uniformLbf, 0), 480);
  for (const seat of bySeat.filter(({ joistId }) => joistId === "joist-1")) {
    near(seat.uniformLbf, 80);
    near(seat.maxLbf, 90);
    near(seat.minLbf, -10);
  }
});

test("larger demands and inadequate connections are identified at the correct link on the tension path", () => {
  const { project, input, uplift } = stairLandingUpliftFixture();
  const clear = evaluateStairLanding(project, input);
  assert.deepEqual(clear.issues, []);
  assert.ok(clear.uplift!.posts.every(({ demandLbf }) => demandLbf > 250));
  assert.match(clear.lines.join(" "), /governing uplift.*450 lbf post and top.*450 lbf base.*450 lbf documented uplift resistance/);
  const inadequate = { ...uplift, posts: uplift.posts.map((post, i) => i === 0 ? {
    ...post, upperLbf: 250, baseLbf: 250, foundation: { method: "documented" as const, allowableLbf: 250 },
  } : post), transfers: uplift.transfers.map((transfer, i) => i === 0 ? { ...transfer, allowableLbf: 250 } : transfer) };
  const weak = evaluateStairLanding(project, { ...input, capacity: { ...input.capacity, uplift: inadequate } });
  assert.match(weak.issues.join(" "), /exceeds the documented transfer.*post and top connection.*base and concrete anchorage.*foundation resistance/);
  const larger = evaluateStairLanding(project, { ...input, capacity: { ...input.capacity,
    uplift: { ...uplift, gravityFactor: 0.5, posts: uplift.posts.map((row, i) => i === 0 ? { ...row, designLbf: 600 } : row) },
  } });
  assert.equal(larger.uplift!.posts.find(({ postId }) => postId === uplift.posts[0].postId)?.demandLbf, 600);
  const otherPost = uplift.posts[1].postId;
  assert.ok(larger.uplift!.posts.find(({ postId }) => postId === otherPost)!.demandLbf >
    clear.uplift!.posts.find(({ postId }) => postId === otherPost)!.demandLbf);
  assert.match(larger.issues.join(" "), /larger documented uplift case.*matching framing transfer/);
});

test("isolated pad uplift credits only effective concrete weight on current, suitable footings", () => {
  const { project, input, posts } = fourPostStairLandingFixture();
  const foundation = { method: "footing-weight" as const, effectivePcf: 120, weightFactor: 0.75 };
  const uplift = { gravityFactor: 1, source: "Synthetic centered vertical design", posts: [{ postId: posts[0].id, designLbf: 40,
    upperLbf: 300, baseLbf: 300, foundationSource: "Synthetic isolated pad and groundwater basis", foundation,
    connections: "Synthetic beam cap and anchored base",
  }], transfers: [{ bearingId: input.capacity.routes[0].joistId, designLbf: 40, allowableLbf: 300, source: "Synthetic governing transfer detail" }] };
  const result = evaluateStairLanding(project, { ...input, capacity: { ...input.capacity, uplift } });
  assert.deepEqual(result.issues, []);
  assert.match(result.lines.join(" "), /0.5 ft³ pad · 45 lbf effective concrete weight/);
  const noPad = evaluateStairLanding(project, { ...input, capacity: { ...input.capacity, footings: undefined, uplift } });
  assert.match(noPad.issues.join(" "), /needs a recorded centered, isolated pad/);
  const heavier = evaluateStairLanding(project, { ...input, capacity: { ...input.capacity, uplift: {
    ...uplift, posts: [{ ...uplift.posts[0], foundation: { ...foundation, effectivePcf: 151 } }],
  } } });
  assert.match(heavier.issues.join(" "), /unit weight exceeds the recorded gravity unit weight/);
  const larger = evaluateStairLanding(project, { ...input, capacity: { ...input.capacity, uplift: {
    ...uplift, posts: [{ ...uplift.posts[0], designLbf: 46 }],
  } } });
  assert.match(larger.issues.join(" "), /exceeds the recorded foundation resistance/);
});

test("saved uplift comparisons surface in Chat and guides and become stale after a support moves", () => {
  const { project, input, upper, middle, lower, posts } = stairLandingUpliftFixture();
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveStairLanding(project, upper.id, middle.id, lower.id, input))));
  const [base, deck, platform] = [lower, upper, middle].map(({ id }) => partLabel(saved, id));
  const question = buildQuestion(`Check stair landing uplift from ${base} to ${deck} via ${platform}`);
  assert.equal(question?.kind, "deck-stair-landing");
  assert.match(answerBuildQuestion(saved, question!, []).rows![0].detail, /Uplift design basis · Synthetic adverse live-load/);
  assert.match(guideMarkdown(saved), /Intermediate stair landings[\s\S]*Synthetic concrete and foundation design F-3/);
  const changed = { ...saved, pieces: saved.pieces.map((piece) => piece.id === posts[0].id ? { ...piece,
    position: [piece.position[0], piece.position[1], piece.position[2] + 1] as V3,
  } : piece) };
  const stale = reviewStairLanding(changed, upper.id, middle.id, lower.id);
  assert.equal(stale.status, "stale");
  assert.doesNotMatch(stale.result!.lines.join(" "), /Synthetic adverse live-load/);

  const via = fourPostStairLandingFixture();
  const joists = [-18, 0, 18].map((z) => part("Joist between transverse beams", "two-eight", [36, 7.25, 1.5], [78, 43.375, z], via.middle.stepId, via.middle.assembly));
  const throughJoists = { ...via.project, pieces: [...via.project.pieces.map((piece) => {
    if ([via.lowerRim.id, via.farRim.id].includes(piece.id)) return { ...piece, position: [piece.position[0], 36.125, 0] as V3 };
    if (via.posts.some(({ id }) => id === piece.id)) return { ...piece, size: [3.5, 32.5, 3.5] as V3,
      position: [piece.position[0], 16.25, piece.position[2]] as V3 };
    return piece;
  }), ...joists] };
  const viaInput = { ...via.input, capacity: { ...via.input.capacity,
    routes: via.input.capacity.routes.map(({ postId, joistId }, index) => ({ postId, beamId: joistId, joistId: joists[2 * (index % 2)].id })),
    uplift: { gravityFactor: 1, source: "Synthetic joist transfer basis", posts: [], transfers: [] },
  } };
  const original = saveStairLanding(throughJoists, via.upper.id, via.middle.id, via.lower.id, viaInput);
  assert.ok(evaluateStairLanding(original, viaInput).uplift?.transfers.some(({ joistId }) => joistId === joists[1].id));
  const removed = { ...original, pieces: original.pieces.filter(({ id }) => id !== joists[1].id) };
  assert.equal(reviewStairLanding(removed, via.upper.id, via.middle.id, via.lower.id).status, "stale");
});
