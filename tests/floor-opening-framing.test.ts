import assert from "node:assert/strict";
import { test } from "node:test";
import { subfloorPanel } from "../src/bottomPlateSealReference";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { guideMarkdown, validate } from "../src/engine";
import { floorOpeningCheckId, floorOpeningHold, floorOpeningReviews } from "../src/floorOpeningFraming";
import { floorLoadPathAnalyses } from "../src/floorLoadPaths";
import { floorBeamLiveDeflection, receiverPointLoadEffects } from "../src/floorBeamAnalysis";
import { reviewFloorBeam, saveFloorBeamEvidence } from "../src/floorBeamChecks";
import { floorOpeningExceeded, floorOpeningJointTransfers, floorOpeningLoadLines, saveFloorOpeningAllowance, saveFloorOpeningLoad } from "../src/floorOpeningLoads";
import { floorReceiverLoadReviews, floorReceiverLoadSummary } from "../src/floorReceiverLoads";
import { blank, part, projectSchema, type V3 } from "../src/model";
import { partLabel } from "../src/partLabels";
import { rotate } from "../src/spatial";
import { saveSubfloorJoists, subfloorJoistReviews } from "../src/subfloorJoists";

function frame(span: number, plies = 1, trimmerLength = 80) {
  const project = blank();
  const step = project.steps[0].id;
  const axisX: V3 = [0, Math.PI / 2, 0];
  const sheet = {
    ...part("Floor sheet", subfloorPanel.id, [40, 0.703, 90], [0, 14.8515, 0], step, "Floor"),
    rectangularOpenings: [{ axis: 1 as const, center: [0, 0] as [number, number], spans: [span, 18] as [number, number] }],
  };
  const headers = [-1, 1].flatMap((sign) => Array.from({ length: plies }, (_, ply) =>
    part("Header", "two-eight", [1.5, 7.25, span], [sign * (9.75 + ply * 1.5), 10.875, 0], step, "Floor")));
  const trimmers = [-1, 1].flatMap((sign) => Array.from({ length: plies }, (_, ply) => ({
    ...part("Trimmer", "two-eight", [1.5, 7.25, trimmerLength], [0, 10.875, sign * (span / 2 + 0.75 + ply * 1.5)], step, "Floor"),
    rotation: axisX,
  })));
  const stubEnd = 9 + plies * 1.5;
  const stubLength = trimmerLength / 2 - stubEnd;
  const stubs = [-1, 1].map((sign) => ({
    ...part("Interrupted joist", "two-eight", [1.5, 7.25, stubLength], [sign * (stubEnd + stubLength / 2), 10.875, 0], step, "Floor"),
    rotation: axisX,
  }));
  const seats = [-1, 1].map((sign) => part("End support", "two-eight", [1.5, 7.25, span + 12],
    [sign * (trimmerLength / 2 - 0.75), 3.625, 0], step, "Floor"));
  const model = projectSchema.parse({ ...project, pieces: [sheet, ...headers, ...trimmers, ...stubs, ...seats] });
  return { model, sheet, headers, trimmers, stubs, seats };
}

test("detect a joist crossing the sheathing opening and route it to review from chat and the guide", () => {
  const { model, sheet, trimmers, stubs } = frame(32);
  const crossing = { ...stubs[0], size: [1.5, 7.25, 80] as V3, position: [0, 10.875, 0] as V3 };
  const draft = { ...model, pieces: [sheet, crossing, ...trimmers] };
  const review = floorOpeningReviews(draft)[0];
  assert.equal(review.state, "conflict");
  assert.equal(review.checks[0].label, "Framing crosses the opening");
  assert.ok(review.memberIds.includes(crossing.id));
  assert.ok(validate(draft).some(({ id, pieceId }) => id === floorOpeningCheckId(review.id) && pieceId === sheet.id));
  assert.match(guideMarkdown(draft), /## Floor opening framing[\s\S]*Framing crosses the opening/);
  assert.ok(guideMarkdown(draft).includes(floorOpeningHold));
  const question = buildQuestion(`Check floor opening framing for ${partLabel(draft, sheet.id)}`)!;
  const answer = answerBuildQuestion(draft, question, []);
  assert.deepEqual(answer.rows?.[0].link?.action, { kind: "floor-opening-framing", id: review.id });
  const path = floorLoadPathAnalyses(draft).paths.find(({ panelId }) => panelId === sheet.id);
  assert.equal(path?.stages.find(({ id }) => id === `opening/${review.id}`)?.status, "review");
});

test("measure exact span and bearing limits, and require load-transfer evidence at each modeled joint", () => {
  const { model, sheet, stubs } = frame(48, 1, 93);
  const review = floorOpeningReviews(model)[0];
  assert.equal(review.state, "review");
  assert.equal(review.checks.filter(({ state }) => state === "conflict").length, 0);
  assert.equal(review.checks.filter(({ label, state }) => label.includes("bearing distance") && state === "matched").length, 4);
  assert.equal(review.joints.length, 6);
  assert.ok(review.joints.every(({ detail }) => detail.includes("Full end contact")));
  const removedSupport = { ...model, pieces: model.pieces.filter(({ name, position }) => name !== "End support" || position[0] < 0) };
  assert.ok(floorOpeningReviews(removedSupport)[0].checks.some(({ label, detail }) =>
    label === "Trimmer 1" && detail.includes("end bearings")));
  const missingFit = { ...model, pieces: model.pieces.map((piece) => piece.id === stubs[0].id
    ? { ...piece, position: [piece.position[0] - 0.3, piece.position[1], piece.position[2]] as V3 } : piece) };
  assert.match(floorOpeningReviews(missingFit)[0].joints.find(({ from }) => from === stubs[0].id)!.detail, /lacks full contact/);
  const beyond = floorOpeningReviews(frame(48, 1, 93.02).model)[0];
  assert.ok(beyond.checks.some(({ label, detail, state }) => label.includes("bearing distance") && state === "conflict" && detail.includes("36.01 in")));
  assert.equal(review.panelId, sheet.id);
});

test("require doubled framing above 48 inches and show the hanger checks above 72 inches", () => {
  const short = floorOpeningReviews(frame(48.01).model)[0];
  assert.equal(short.checks.filter(({ label, state }) => /^(Header|Trimmer) [12]$/.test(label) && state === "conflict").length, 4);
  const at = floorOpeningReviews(frame(72, 2).model)[0];
  assert.equal(at.checks.filter(({ state }) => state === "conflict").length, 0);
  assert.ok(at.checks.some(({ label }) => label === "Built-up member design"));
  assert.equal(at.joints.some(({ detail }) => detail.includes("over a 72 in span")), false);
  const over = floorOpeningReviews(frame(72.01, 2).model)[0];
  assert.ok(over.joints.some(({ detail }) => detail.includes("over a 72 in span")));
});

test("recognize a small cut between continuous joists in a rotated floor, and keep sheet-edge openings open for review", () => {
  const { model, sheet, trimmers } = frame(20);
  const rotated = { ...model, pieces: [sheet, ...trimmers].map((piece) => ({
    ...piece, position: rotate(piece.position, [0, 0.47, 0]),
    rotation: [0, piece.rotation[1] + 0.47, 0] as V3,
  })) };
  assert.equal(floorOpeningReviews(rotated)[0].state, "bay");
  assert.ok(!validate(rotated).some(({ id }) => id.startsWith("floor-opening-")));
  const edge = { ...sheet, rectangularOpenings: [{ ...sheet.rectangularOpenings[0], center: [0, 15] as [number, number] }] };
  assert.match(floorOpeningReviews({ ...model, pieces: [edge, ...trimmers] })[0].checks[0].detail, /adjoining sheets/);
});

const serviceLoad = { livePsf: 40, deadPsf: 10, widthIn: 18, basis: "Modeled test tributary strips" };
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `Expected ${b}, got ${a}`);

test("carry asymmetric interrupted-joist reactions through the headers and trimmer end bearings", () => {
  const { model, stubs } = frame(32);
  const moved = { ...model, pieces: model.pieces.map((piece) => piece.id !== stubs[0].id && piece.id !== stubs[1].id
    ? piece : { ...piece, position: [piece.position[0], piece.position[1], piece.id === stubs[0].id ? -8 : 4] as V3 }) };
  const review = floorOpeningReviews(moved)[0];
  const saved = projectSchema.parse(saveFloorOpeningLoad(moved, review.load, serviceLoad));
  const demands = floorOpeningReviews(saved)[0].load;
  assert.ok(demands.solution, demands.issue);
  const { stubs: reactions, headers, trimmers } = demands.solution;
  const endReaction = 50 * 18 * 29.5 / 144 * 14 / 28.75;
  close(reactions[0].force, endReaction);
  close(reactions[1].force, endReaction);
  close(headers[0].effects.nearForce, endReaction * 0.75);
  close(headers[0].effects.farForce, endReaction * 0.25);
  close(headers[1].effects.nearForce, endReaction * 0.375);
  close(headers[1].effects.farForce, endReaction * 0.625);
  close(trimmers[0].effects.total, endReaction * 1.125);
  close(trimmers[0].effects.farForce, endReaction * (0.75 * 29.5 + 0.375 * 49) / 78.5);
  close(trimmers.flatMap(({ transfers }) => transfers).reduce((total, { force }) => total + force, 0), 2 * endReaction);
  assert.match(guideMarkdown(saved), /Trimmer 1 to bearing.*lbf/);
  assert.equal(floorOpeningReviews(saveFloorOpeningLoad(saved, demands, null))[0].load.saved, undefined);
});

test("withhold reactions for narrow tributary width, changed joists, or missing bearings", () => {
  const { model, seats, stubs } = frame(32);
  const load = floorOpeningReviews(model)[0].load;
  const narrow = saveFloorOpeningLoad(model, load, { ...serviceLoad, widthIn: 16 });
  assert.match(floorOpeningReviews(narrow)[0].load.issue!, /below the modeled 16.75 in/);
  const saved = saveFloorOpeningLoad(model, load, serviceLoad);
  const shift = { ...saved, pieces: saved.pieces.map((piece) => piece.id === stubs[0].id
    ? { ...piece, position: [piece.position[0], piece.position[1], 0.3] as V3 } : piece) };
  assert.match(floorOpeningReviews(shift)[0].load.issue!, /interrupted joists changed/);
  const open = { ...saved, pieces: saved.pieces.filter(({ id }) => id !== seats[0].id) };
  assert.match(floorOpeningReviews(open)[0].load.issue!, /one full-width wood seat/);
  assert.equal(floorOpeningReviews(open)[0].load.solution, undefined);
});

test("report one resultant for aligned double-ply members and rebind a reordered cut", () => {
  const { model, sheet } = frame(52, 2);
  const review = floorOpeningReviews(model)[0];
  const saved = saveFloorOpeningLoad(model, review.load, { ...serviceLoad, widthIn: 28 });
  const wide = floorOpeningReviews(saved)[0].load;
  assert.ok(wide.solution, wide.issue);
  assert.ok(wide.solution.headers.every(({ memberIds }) => memberIds.length === 2));
  assert.ok(wide.solution.trimmers.every(({ memberIds }) => memberIds.length === 2));
  assert.ok(wide.solution.headers.flatMap(({ transfers }) => transfers).every(({ allowance }) => allowance === undefined));
  const extra = { ...sheet.rectangularOpenings[0], center: [32, 12] as [number, number], spans: [3, 3] as [number, number] };
  const reordered = { ...saved, pieces: saved.pieces.map((piece) => piece.id === sheet.id
    ? { ...piece, rectangularOpenings: [extra, ...sheet.rectangularOpenings] } : piece) };
  const [newHole, original] = floorOpeningReviews(reordered);
  assert.equal(newHole.load.saved, undefined);
  assert.deepEqual(original.load.solution, wide.solution);
});

test("compare documented capacity with transferred demand and invalidate it when the joint changes", () => {
  const { model, headers } = frame(32);
  const saved = saveFloorOpeningLoad(model, floorOpeningReviews(model)[0].load, { ...serviceLoad, normalDuration: true });
  const initial = floorOpeningReviews(saved)[0].load;
  const [pair] = floorOpeningJointTransfers(initial);
  const withAllowance = saveFloorOpeningAllowance(saved, initial, pair.pairKey!, pair.jointKey!,
    { basis: "Test detail at header side 1", allowableLbf: 45, confirmed: true });
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(withAllowance)));
  const review = floorOpeningReviews(reopened)[0];
  assert.equal(review.state, "conflict");
  assert.equal(floorOpeningExceeded(review.load)[0].allowance, 45);
  assert.match(guideMarkdown(reopened), /exceeds the recorded 45 lbf allowance/);

  const replacement = { ...reopened, pieces: reopened.pieces.map((piece) => piece.id === headers[0].id
    ? { ...piece, material: "hd-syp-2x8-10" as const } : piece) };
  const changed = floorOpeningReviews(replacement)[0].load;
  assert.ok(changed.solution, changed.issue);
  assert.equal(floorOpeningExceeded(changed).length, 0);
  assert.match(floorOpeningLoadLines(changed).join(" "), /Reconfirm the recorded allowance/);

  const noDuration = saveFloorOpeningLoad(reopened, review.load, serviceLoad);
  assert.equal(floorOpeningExceeded(floorOpeningReviews(noDuration)[0].load).length, 0);
  assert.equal(noDuration.floorOpeningLoadPlans?.[0].allowances?.length, 1);
});

function sharedReceiver(plies = 1) {
  const floor = frame(plies === 1 ? 32 : 52, plies);
  const floorLift = 8;
  const { model, sheet, seats } = floor;
  const step = model.steps[0].id;
  const receiverIds = seats.map(({ id }) => id);
  const supported = model.pieces.map((piece) => ({
    ...piece,
    ...(receiverIds.includes(piece.id) ? { size: [1.5, 7.25, 160] as V3 } : {}),
    position: [piece.position[0], piece.position[1] + floorLift, receiverIds.includes(piece.id) ? 20 : piece.position[2]] as V3,
  }));
  const posts = seats.flatMap((seat) => [-58.25, 98.25].map((z) =>
    part("Receiving beam post", "post", [3.5, 8, 3.5], [seat.position[0], 4, z], step, "Floor")));
  const ordinary = part("Adjacent subfloor", subfloorPanel.id, [32, 0.703, 42], [0, 22.8515, 68], step, "Floor");
  const fullJoists = [48, 66, 88].map((z) => ({
    ...part("Ordinary joist", "two-eight", [1.5, 7.25, 80], [0, 18.875, z], step, "Floor"),
    rotation: [0, Math.PI / 2, 0] as V3,
  }));
  const bare = { ...model, pieces: [...supported, ...posts, ordinary, ...fullJoists] };
  const normal = saveSubfloorJoists(bare, ordinary.id, { load: { ...serviceLoad, widthIn: 24 } });
  const opening = floorOpeningReviews(normal, sheet.id)[0];
  const withOpening = saveFloorOpeningLoad(normal, opening.load, { ...serviceLoad, widthIn: plies === 1 ? 18 : 28 });
  return { ...floor, normal, withOpening, ordinary, posts };
}

test("sum matching ordinary, outer-stub, and trimmer reactions on the same downstream beam", () => {
  const { normal, withOpening, seats, sheet, posts } = sharedReceiver();
  const base = floorReceiverLoadReviews(normal, subfloorJoistReviews(normal)).find(({ pieceId }) => pieceId === seats[0].id)!;
  assert.ok(base.solution, base.problem);
  close(base.solution.effects.total, 1000);
  const recorded = saveFloorBeamEvidence(normal, base, {
    stock: "Test sawn stock", source: "Test beam details", bendingPsi: 900, shearPsi: 160, modulusPsi: 1_400_000, weightPlf: 3,
  });
  const combined = { ...withOpening, floorBeamEvidence: recorded.floorBeamEvidence };
  const { paths, receivers, posts: postReviews } = floorLoadPathAnalyses(combined);
  const receiving = receivers.find(({ pieceId }) => pieceId === seats[0].id)!;
  assert.equal(receiving.count, 6);
  assert.ok(receiving.solution, receiving.problem);
  close(receiving.solution.effects.total, 1184.375);
  assert.equal(receiving.solution.points.filter(({ kind }) => kind === "opening-joist").length, 1);
  assert.equal(receiving.solution.points.filter(({ kind }) => kind === "opening-trimmer").length, 2);
  assert.equal(reviewFloorBeam(combined, receiving).state, "stale");
  const openingPath = paths.find(({ panelId }) => panelId === sheet.id)!;
  assert.ok(openingPath.stages.some(({ id, detail }) => id === receiving.id && detail.includes("1184.38 lbf")));
  assert.ok(postReviews.some(({ postId }) => postId === posts[0].id));
  assert.match(guideMarkdown(combined), /1184\.38 lbf from 6 floor reactions/);
});

test("retain separate saved scenarios and keep the center of double-ply transfer uncertain", () => {
  const { withOpening, ordinary, seats } = sharedReceiver(2);
  const receiving = floorReceiverLoadReviews(withOpening, subfloorJoistReviews(withOpening))
    .find(({ pieceId }) => pieceId === seats[0].id)!;
  assert.ok(receiving.solution?.effects.bounds, receiving.problem);
  assert.ok(receiving.solution.points.some(({ stationRange }) => stationRange?.[1] && stationRange[1] - stationRange[0] > 1.49));
  assert.ok(receiving.solution.supports.every(({ minimumForce, force }) => minimumForce !== undefined && minimumForce < force));
  const separate = saveSubfloorJoists(withOpening, ordinary.id, { load: { ...serviceLoad, widthIn: 24, basis: "Alternative occupancy case" } });
  const cases = floorReceiverLoadReviews(separate, subfloorJoistReviews(separate)).filter(({ pieceId }) => pieceId === seats[0].id);
  assert.equal(cases.length, 2);
  assert.ok(cases.every(({ otherOpeningCases }) => otherOpeningCases));
  assert.match(floorReceiverLoadSummary(separate, cases[0]), /different case/);
});

test("reaction, moment, shear, and deflection bounds contain sampled built-up load distributions", () => {
  const fixed = { station: 44, force: 380 };
  const group = { station: 20, stationRange: [10, 30] as [number, number], force: 520, minimumForce: 480 };
  const effects = receiverPointLoadEffects(2, 102, [fixed, group], 104, 4);
  const deflection = floorBeamLiveDeflection(2, 102, [fixed, group], 15_000_000);
  for (const force of [480, 500, 520]) for (const station of [10, 14, 18, 22, 26, 30]) {
    const points = [fixed, { station, force }];
    const sample = receiverPointLoadEffects(2, 102, points, 104, 4);
    assert.ok(sample.nearForce <= effects.nearForce + 1e-8 && sample.nearForce >= effects.bounds!.nearMin - 1e-8);
    assert.ok(sample.farForce <= effects.farForce + 1e-8 && sample.farForce >= effects.bounds!.farMin - 1e-8);
    assert.ok(sample.peakShear <= effects.peakShear + 1e-8 && sample.peakMoment <= effects.peakMoment + 1e-8);
    assert.ok(floorBeamLiveDeflection(2, 102, points, 15_000_000) <= deflection + 1e-8);
  }
});

test("count a matching outer bearing once and require review for conflicting or duplicate opening inputs", () => {
  const { withOpening, seats } = sharedReceiver();
  const opening = floorOpeningReviews(withOpening)[0];
  const stub = opening.load.solution!.bearings.find(({ kind, supportId }) => kind === "opening-joist" && supportId === seats[0].id)!;
  const [sheet] = subfloorJoistReviews(withOpening);
  const row = sheet.rows.find(({ demand }) => demand)!;
  const end = row.demand!.ends.find(({ supportId }) => supportId === stub.supportId)!;
  const copies = (force: number) => [{ ...sheet, rows: [...sheet.rows, { ...row, id: stub.fromIds[0],
    demand: { ...row.demand!, ends: [{ ...end, force, point: [stub.points[0][0], end.point[1], stub.points[0][2]] as V3 }] } }] }];
  const beam = (force: number) => floorReceiverLoadReviews(withOpening, copies(force))
    .find(({ pieceId }) => pieceId === stub.supportId)!;
  assert.equal(beam(stub.force).count, 6);
  assert.deepEqual(beam(stub.force).conflicts, []);
  assert.ok(beam(stub.force).solution);
  assert.deepEqual(beam(stub.force + 5).conflicts, stub.fromIds);
  assert.equal(beam(stub.force + 5).solution, undefined);
  const twice = floorReceiverLoadReviews(withOpening, [sheet], undefined, [opening, { ...opening, id: "duplicate-opening" }]);
  assert.ok(twice.every(({ solution, conflicts }) => !solution && conflicts.includes(stub.fromIds[0])));
});
