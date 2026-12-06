import assert from "node:assert/strict";
import { test } from "node:test";
import { connectionCoverage } from "../src/connectionCoverage";
import { saveGuardBay } from "../src/deckGuardBayReview";
import { saveDeckGuard } from "../src/deckGuardChecks";
import { saveDeckStair } from "../src/deckStairChecks";
import { saveStairLanding } from "../src/deckStairLandingChecks";
import { bounds, guideMarkdown, validate } from "../src/engine";
import { aba44Standoff, cpt44Standoff } from "../src/concretePostBaseReference";
import { cpt44AnchorageRows, cpt44PadClearance, reviewCpt44CatalogAnchor, reviewCpt44PadAnchor,
  type Cpt44CatalogAnchor, type Cpt44PadCenters } from "../src/cpt44Anchorage";
import { prepareCpt44AnchorTrial } from "../src/cpt44AnchorTrial";
import { cpt44CombinedBasis } from "../src/cpt44CombinedChecks";
import { addFastenerLocation, makeFastenerPlan, saveFastenerPlan } from "../src/fastenings";
import { floorCenterBeamRequest, previewFloorCenterBeam } from "../src/floorCenterBeamPreview";
import { braceBoltYield } from "../src/boltYield";
import { boltGroupAction } from "../src/boltGroupAction";
import { braceBoltLayout, braceBoltLayouts, supportBoltLayout } from "../src/braceBoltLayout";
import { beamDiagonalAction, beamDiagonalComparison, beamDiagonalCompression, beamDiagonalTension } from "../src/floorBeamDiagonals";
import { beamBracingEffects, reviewFloorBeamBracing, saveFloorBeamBracing } from "../src/floorBeamBracing";
import { saveFloorBeamEvidence } from "../src/floorBeamChecks";
import { previewConcretePostBase } from "../src/floorConcreteBasePreview";
import { reviewFloorConcreteBaseGravity, saveFloorConcreteBaseGravity } from "../src/floorConcreteBaseGravity";
import { floorConcreteBaseGravityInputSchema, type FloorConcreteBaseGravityInput } from "../src/floorConcreteBaseGravitySchema";
import { reviewFloorFoundationUplift, saveFloorFoundationUplift } from "../src/floorFoundationUplift";
import { floorFoundationSoilCases, saveFloorFoundationSoil } from "../src/floorFoundationSoil";
import { lateralFootingStrengthReviews, saveLateralFootingStrength } from "../src/lateralFootingStrength";
import { floorFoundationSoilInputSchema, type FloorFoundationSoilInput } from "../src/floorFoundationSoilSchema";
import { saveFloorFootingEvidence } from "../src/floorFootingChecks";
import { reviewFloorFootingAnchorage } from "../src/floorFootingAnchorage";
import { saveFloorFootingConcrete } from "../src/floorFootingConcrete";
import type { FloorFootingInput } from "../src/floorFootingSchema";
import { prepareFloorFootingTrial, saveFloorFootingTrial } from "../src/floorFootingTrial";
import { floorLoadPathAnalyses } from "../src/floorLoadPaths";
import { floorPostBaseRevision, reviewFloorPostBases } from "../src/floorPostBases";
import { floorPostLateralReviews, saveFloorPostLateral } from "../src/floorPostLateral";
import { prepareUpperPostReactionDraft, reviewUpperPostRestraint, saveUpperPostRestraint } from "../src/floorUpperPostRestraint";
import { createFloorPostWindDraft, prepareFloorPostWindDraft } from "../src/floorPostWindDraft";
import { floorPostCapRevision, reviewFloorPostCaps } from "../src/floorPostCaps";
import { saveFloorPostEvidence } from "../src/floorPostChecks";
import { floorPostConnectionReviews, saveCpt44CombinedCheck, saveFloorPostConnection } from "../src/floorPostConnections";
import { floorPostConnectionInputSchema, type FloorPostConnectionInput } from "../src/floorPostConnectionSchema";
import { inspectGravityBearing, saveGravityBearing } from "../src/gravityBearing";
import { blank, part, projectSchema, type Project, type V3 } from "../src/model";
import { ensurePartLabels, partLabel } from "../src/partLabels";
import { applyIdeaPlan, localIdeaPlan } from "../src/planning";
import { blankProjectCode } from "../src/projectCodeSchema";
import { connectionRevisionChanges, deckRevisionChanges, proposalRevisionChanges, proposalStructuralReview } from "../src/proposalStructure";
import { saveSdwsStrength, sdwsStrengthFindingId } from "../src/sdwsStrength";
import { rotate } from "../src/spatial";
import { applyWorkspaceCommand, newWorkspaceThread } from "../src/workspaceChat";
import { reviewWoodSupport } from "../src/woodSupport";
import { workshopTurn, type WorkshopProposal } from "../src/workshopPlanning";
import { landingLateralFixture } from "./fixtures/landingLateral";
import { deckGuardBayFixture, deckGuardFixture } from "./fixtures/deckGuard";
import { deckStairFixture } from "./fixtures/deckStair";
import { workshopBeamDiagonalFixture, workshopCenterBeamFixture, workshopPostCapFixture, workshopScrewFixture, workshopSupportFixture, workshopWoodPostBaseFixture } from "./fixtures/workshopStructural";
import { gravityBearingBeamFixture } from "./fixtures/gravityBearing";
import { sdwsReviewedSharedBearingFixture } from "./fixtures/sdwsStrength";

const shift = (project: Project, id: string, offset: number) => ({ ...project, pieces: project.pieces.map((piece) => piece.id === id ?
  { ...piece, position: [piece.position[0], piece.position[1], piece.position[2] + offset] as V3 } : piece) });
const chat = (project: Project, prompt: string, selected: string[], proposal?: WorkshopProposal) => workshopTurn({
  project, proposal, prompt, selected, thread: newWorkspaceThread(prompt, []), stepId: project.steps[0].id,
  findings: validate(project), selectedSectionId: null, signal: new AbortController().signal,
});

test("Workshop fits the supports to a shelf that was already moved without moving the panel again", async () => {
  const original = (await chat(blank(),
    "Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in. Bin width 16 in, bin depth 12 in, bin height 12 in, bin clearance 1 in.",
    [])).proposal!.project;
  const shelf = original.pieces.find(({ designRole }) => designRole === "shelf-1")!;
  const moved = applyWorkspaceCommand(original, { kind: "move", axis: "Y", direction: "positive", inches: 4 }, [shelf.id]).project;
  assert.ok(validate(moved).some(({ id }) => id === `support-bin-shelf-${shelf.id}`));
  const request = await chat(moved, "we need to raise up the supports for that shelf too.", [shelf.id]);
  assert.match(request.text, /current height.*10 in above the floor/);
  const followUp = await chat(moved, "all of the ones for the bottom shelf i brought up.", [shelf.id]);
  const preview = followUp.proposal;
  assert.ok(preview && !preview.blocked);
  const fixed = preview.project;
  assert.deepEqual(preview.focusAfterApply, [shelf.id]);
  assert.deepEqual(fixed.pieces.find(({ id }) => id === shelf.id), moved.pieces.find(({ id }) => id === shelf.id));
  assert.equal(fixed.sections[0].recipe?.shelfElevations?.[1], 10);
  assert.equal(fixed.pieces.filter(({ offcut }) => offcut).length, 0);
  assert.deepEqual(fixed.pieces.filter(({ designRole }) => designRole === "shelf-rail-1").map((rail) => bounds(rail).max[1]), [10, 10]);
  assert.deepEqual(fixed.pieces.filter(({ designRole }) => designRole === "shelf-2"), original.pieces.filter(({ designRole }) => designRole === "shelf-2"));
  assert.ok(!validate(fixed).some(({ id }) => id.startsWith("support-bin-shelf-")));
});

test("Workshop reviews a lost bearing seat even while another seat still carries the part", async () => {
  const project = blank("Two seats");
  const step = project.steps[0].id;
  const first = part("Left post", "stud", [3.5, 12, 1.5], [-6, 6, 0], step, "Frame");
  const second = part("Right post", "stud", [3.5, 12, 1.5], [6, 6, 0], step, "Frame");
  const rail = part("Cross rail", "stud", [18, 1.5, 3.5], [0, 12.75, 0], step, "Frame");
  project.pieces = [first, second, rail];
  const result = await chat(project, "Move this to the right 6 inches", [second.id]);
  assert.ok(result.proposal?.structuralReview?.requiresReview);
  const bearing = result.proposal.structuralReview.rows?.find(({ id }) => id === `support-contact/${rail.id}`);
  assert.match(bearing?.detail ?? "", /Bearing contact was reduced/);
  assert.equal(reviewWoodSupport(result.proposal.project).get(rail.id)?.supports.length, 1);
});

test("Workshop moves dedicated bearings with a selected part and keeps the shared post in place", async () => {
  const project = blank("Two rails and two posts");
  const step = project.steps[0].id;
  const dedicated = part("Dedicated post", "stud", [3.5, 12, 1.5], [-6, 6, 0], step, "Frame");
  const shared = part("Shared post", "stud", [3.5, 12, 1.5], [6, 6, 0], step, "Frame");
  const rail = part("Left rail", "stud", [14, 1.5, 3.5], [-1, 12.75, 0], step, "Frame");
  const other = part("Right rail", "stud", [10, 1.5, 3.5], [11, 12.75, 0], step, "Frame");
  project.pieces = [dedicated, shared, rail, other];
  const result = await chat(project, "Move this backward 4 inches with its supports", [rail.id]);
  assert.ok(result.proposal && !result.proposal.blocked);
  const final = result.proposal.project;
  assert.equal(final.pieces.find(({ id }) => id === dedicated.id)?.position[2], -4);
  assert.equal(final.pieces.find(({ id }) => id === shared.id)?.position[2], 0);
  assert.ok(reviewWoodSupport(final).get(rail.id)?.supports.some(({ pieceId }) => pieceId === dedicated.id));
  assert.match(result.text, /Shared or fixed supports stayed in place/);
});

test("Workshop translates a bound structure across its framing, ramp and screened run", async () => {
  const base = localIdeaPlan({ prompt: "Build a chicken coop" });
  const ramp = localIdeaPlan({ prompt: "Make the ramp 5 ft long", previousPlan: base });
  const withRun = localIdeaPlan({ prompt: "Add a wire mesh run 8 ft long and 5 ft wide", previousPlan: ramp });
  const project = applyIdeaPlan(blank(), withRun);
  const baseSection = project.sections[0];
  const selected = [baseSection.pieceIds[0]];
  const prompt = "Move this whole structure 12 inches to the right";
  const result = await workshopTurn({ project, prompt, selected, selectedSectionId: baseSection.id,
    thread: newWorkspaceThread(prompt, []), stepId: project.steps[0].id, findings: validate(project), signal: new AbortController().signal });
  assert.ok(result.proposal && !result.proposal.blocked);
  const next = result.proposal.project;
  assert.equal(next.ideaBindings[0].entries[0].pose.origin[0], 12);
  assert.ok(next.pieces.some(({ material }) => material === "mesh"));
  assert.ok(next.sections.length > 3);
  assert.equal(next.pieces.length, project.pieces.length);
  const previous = new Map(project.pieces.map((part) => [part.id, part]));
  for (const moved of next.pieces) {
    const original = previous.get(moved.id)!;
    assert.deepEqual(moved.position, [original.position[0] + 12, original.position[1], original.position[2]]);
    assert.deepEqual(moved.cutPlanes, original.cutPlanes);
  }
});

test("Workshop compares bearing and screw methods against the selected wood faces without recording intent", async () => {
  const { project, bearing, above } = workshopSupportFixture();
  const result = await chat(project, "How should I connect these?", [bearing.id, above.id]);
  assert.ok(result.answer?.kind === "connection" && "pairs" in result.answer.value);
  const { contact, methods } = result.answer.value.pairs[0];
  assert.equal(contact.state, "face-contact");
  assert.match(methods?.rows.find(({ id }) => id === "bearing")?.lines[0] ?? "", new RegExp(
    `${partLabel(project, above.id)} has a modeled horizontal seat on ${partLabel(project, bearing.id)} with 44 in²`));
  const screwLines = methods?.rows.find(({ id }) => id === "screws")?.lines.join(" ") ?? "";
  assert.match(screwLines, /floor blocks this entrance/);
  assert.match(screwLines, /receiving wood starts at 1\.5 in.*far face is at 3 in/);
  assert.ok(methods?.rows.some(({ id }) => id === "joinery"));
  assert.deepEqual(project.fastenerPlans, []);
});

test("Workshop fits an unapplied interior beam on modeled posts and sends the continuous-joist reactions into it", async () => {
  const { project, panel, joists, supports } = workshopCenterBeamFixture();
  const labels = [panel, ...supports].map(({ id }) => partLabel(project, id));
  const prompt = `Preview a 2x8 center beam under ${labels[0]} on ${labels[1]} and ${labels[2]}`;
  const request = floorCenterBeamRequest(prompt)!;
  const trial = previewFloorCenterBeam(project, request);
  if ("problem" in trial) throw Error(trial.problem);
  assert.deepEqual(trial.beam.size, [51.5, 7.25, 1.5]);
  assert.deepEqual(trial.beam.position, [0, 11.625, 0]);
  assert.equal(trial.comparisons.length, joists.length);
  const expectedReaction = (1.25 * 47.25 - 1.5 * 0.75 ** 2 / 47.25) * (100 / 12);
  const [receiver] = trial.receivers;
  assert.ok(receiver.solution);
  assert.ok(Math.abs(receiver.solution.effects.total - 3 * expectedReaction) < 1e-8);
  assert.ok(receiver.solution.supports.every(({ force, grounded }) => grounded && Math.abs(force - 1.5 * expectedReaction) < 1e-8));

  const reply = await chat(project, prompt, []);
  assert.equal(reply.proposal?.blocked, undefined);
  assert.equal(reply.proposal?.structuralReview?.requiresReview, true);
  assert.equal(reply.proposal?.project.pieces.length, project.pieces.length + 1);
  assert.equal(reply.answer?.kind, "build");
  if (reply.answer?.kind !== "build") throw Error("Expected trial comparisons.");
  assert.equal(reply.answer.value.rows?.[0].link?.action.kind, "floor-receiver-loads");
  assert.match(reply.answer.value.rows?.[1].detail ?? "", /Peak joist bending changes.*Interior seat receives/);

  const yaw: V3 = [0, 0.63, 0];
  const turned = { ...project, pieces: project.pieces.map((piece) => ({ ...piece, rotation: yaw, position: rotate(piece.position, yaw) })) };
  const rotated = previewFloorCenterBeam(turned, request);
  if ("problem" in rotated) throw Error(rotated.problem);
  assert.ok(Math.abs(rotated.receivers[0].solution!.effects.total - receiver.solution.effects.total) < 1e-8);

  const blocker = part("Existing crosspiece", "two-six", [8, 5.5, 1.5], [0, 11, -8], panel.stepId, "Floor");
  const obstructed = previewFloorCenterBeam({ ...project, pieces: [...project.pieces, blocker] }, request);
  assert.match(obstructed.problem ?? "", /beam needs clearance at P\d+/);
});

test("an interior beam trial rejects the wrong elevation and holds reactions when the new arrangement needs uplift ties", () => {
  const { project, panel, supports } = workshopCenterBeamFixture(0);
  const request = { nominal: 8, target: partLabel(project, panel.id), first: partLabel(project, supports[0].id), last: partLabel(project, supports[1].id) };
  assert.match(previewFloorCenterBeam(project, { ...request, nominal: 6 }).problem ?? "", /does not meet a target joist/);
  const trial = previewFloorCenterBeam(project, request);
  if ("problem" in trial) throw Error(trial.problem);
  assert.ok(trial.comparisons.every(({ detail }) => /uplift restraint.*Onward load transfer is held/.test(detail)));
  assert.ok(trial.receivers.length && trial.receivers.every(({ solution, heldJoistIds }) => !solution && heldJoistIds?.length === trial.comparisons.length));
});

test("post cap screening distinguishes continuous and end geometry and keeps rating directions and cases separate", async () => {
  const { project, beam, middle, end } = workshopPostCapFixture();
  const joint = (model: Project, postId: string) => floorLoadPathAnalyses(model).postConnections.get(postId)!
    .find(({ otherId }) => otherId === beam.id)!;
  const candidates = (model: Project, postId: string) => {
    const result = reviewFloorPostCaps(model, joint(model, postId));
    if ("problem" in result) throw Error(result.problem);
    return result.options;
  };
  assert.deepEqual(candidates(project, middle.id).filter(({ fit }) => fit).map(({ model }) => model), ["PC44-16", "PC44"]);
  assert.deepEqual(candidates(project, end.id).filter(({ fit }) => fit).map(({ model }) => model), ["EPC44-16", "EPC44"]);
  const saved = saveFloorPostConnection(project, joint(project, end.id), {
    detail: "Synthetic candidate connector", source: "Synthetic separate design actions",
    cases: [
      { name: "Independent uplift", demand: { uplift: 900, width: 0, depth: 0 }, allowable: { uplift: 900, width: null, depth: null }, interaction: "unverified" },
      { name: "Independent along beam", demand: { uplift: 0, width: 0, depth: -500 }, allowable: { uplift: null, width: null, depth: 500 }, interaction: "unverified" },
      { name: "Independent across beam", demand: { uplift: 0, width: 100, depth: 0 }, allowable: { uplift: null, width: 100, depth: null }, interaction: "unverified" },
      { name: "Concurrent wind", demand: { uplift: 100, width: 0, depth: 100 }, allowable: { uplift: 200, width: null, depth: 200 }, interaction: "linear" },
    ],
  });
  const options = candidates(saved, end.id);
  const light = options.find(({ model }) => model === "EPC44-16")!.detail;
  assert.match(light, /900 lbf uplift is .* exceeds/);
  assert.match(light, /500 lbf along-beam lateral is .*%/);
  assert.match(light, /100 lbf across the beam requires a separate lateral detail/);
  assert.match(light, /Concurrent uplift and lateral demand require a separate design/);
  assert.doesNotMatch(options.find(({ model }) => model === "EPC44")!.detail, /exceeds it/);

  const moved = { ...saved, projectCode: { ...blankProjectCode(), siteReference: "New design site" } };
  assert.match(candidates(moved, end.id).find(({ model }) => model === "EPC44-16")!.detail, /Record design actions/);
  const treated = { ...project, pieces: project.pieces.map((piece) => piece.id === end.id ? { ...piece, material: "post" as const } : piece) };
  assert.match(candidates(treated, end.id)[0].detail, /treated stock before applying the table values/);
  assert.doesNotMatch(candidates(treated, end.id)[0].detail, /890 lbf/);
  const yaw: V3 = [0, 0.61, 0];
  const rotated = { ...project, pieces: project.pieces.map((piece) => ({ ...piece, position: rotate(piece.position, yaw), rotation: yaw })) };
  assert.deepEqual(candidates(rotated, end.id), candidates(project, end.id));

  const reply = await chat(saved, `Compare post caps between ${partLabel(saved, beam.id)} and ${partLabel(saved, end.id)}`, []);
  assert.equal(reply.answer?.kind, "build");
  if (reply.answer?.kind !== "build") throw Error("Expected listed post cap comparisons.");
  assert.equal(reply.answer.value.rows?.length, 4);
  assert.match(reply.answer.value.rows![0].title, /^EPC44-16/);
  assert.deepEqual(reply.answer.value.rows![0].link?.action, {
    kind: "floor-post-loads", reviewId: `${end.id}-0`, connection: `top/${beam.id}`, caps: true,
  });
});

test("a single-ply center beam leaves the nominal 4×4 cap ratings unapplied", () => {
  const { project, panel, supports } = workshopCenterBeamFixture();
  const trial = previewFloorCenterBeam(project, { nominal: 8, target: partLabel(project, panel.id),
    first: partLabel(project, supports[0].id), last: partLabel(project, supports[1].id) });
  if ("problem" in trial) throw Error(trial.problem);
  const joint = floorLoadPathAnalyses(trial.project).postConnections.get(supports[0].id)!.find(({ otherId }) => otherId === trial.beam.id)!;
  const result = reviewFloorPostCaps(trial.project, joint);
  assert.ok("problem" in result);
  assert.match(result.problem, /nominal 4×4/);
});

test("a recorded post cap derives its own limits and preserves the service-load and geometry holds", () => {
  const { project, beam, end } = workshopPostCapFixture();
  const joint = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!
    .find(({ otherId }) => otherId === beam.id)!;
  const input: FloorPostConnectionInput = {
    detail: "Listed cap", source: "Synthetic 10-minute ASD cases S-17",
    listedCap: { model: "EPC44-16", reportRevision: floorPostCapRevision, specificGravity: 0.50,
      moisturePercent: 15, temperatureF: 92, dryServiceAndScheduleConfirmed: true },
    cases: [{ name: "Isolated design uplift", demand: { uplift: 870, width: 0, depth: 0 },
      allowable: { uplift: null, width: null, depth: null }, interaction: "unverified" },
    { name: "Isolated along-beam demand", demand: { uplift: 0, width: 0, depth: -1000 },
      allowable: { uplift: null, width: null, depth: null }, interaction: "unverified" }],
  };
  const stored = saveFloorPostConnection(project, joint(project), input);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(stored)));
  const review = joint(saved);
  assert.equal(review.status, "within");
  assert.deepEqual(review.cases?.map(({ unity, directions: [direction] }) => [unity, direction.label, direction.demand, direction.limit]),
    [[null, "Uplift", 870, 890], [null, "Along-beam lateral", -1000, 1105]]);
  assert.match(guideMarkdown(saved), /EPC44-16 · SD10112 screws · 4 in each beam flange and 4 in each post flange/);
  assert.match(guideMarkdown(saved), /Table 15 · January 2026 · 10-minute ASD/);

  const wrongCap = { ...input, listedCap: { ...input.listedCap!, model: "PC44" as const } };
  assert.throws(() => saveFloorPostConnection(project, joint(project), wrongCap), /continuous beam/);
  const cases = [{ ...input.cases[0], allowable: { uplift: 9000, width: null, depth: null }, interaction: "linear" as const }];
  assert.equal(floorPostConnectionInputSchema.safeParse({ ...input, cases }).success, false);
  assert.equal(floorPostConnectionInputSchema.safeParse({ ...input, listedCap: { ...input.listedCap, moisturePercent: 21 } }).success, false);
  assert.equal(floorPostConnectionInputSchema.safeParse({ ...input, listedCap: { ...input.listedCap, dryServiceAndScheduleConfirmed: false } }).success, false);
  const staleReport = { ...saved, floorPostConnectionEvidence: saved.floorPostConnectionEvidence?.map((record) => ({
    ...record, listedCap: { ...record.listedCap!, reportRevision: "Older report" },
  })) };
  assert.equal(joint(staleReport).status, "stale");
  assert.match(joint(staleReport).detail, /report revision changed/);
  const moved = { ...saved, projectCode: { ...blankProjectCode(), siteReference: "Different site" } };
  assert.equal(joint(moved).status, "stale");
  assert.throws(() => saveFloorPostConnection(moved, review, input), /joint changed/);

  const noPath = { ...saved, subfloorJoistPlans: [] };
  assert.equal(joint(noPath).status, "unavailable");
  assert.ok(validate(noPath).some(({ detail }) => /saved post cap no longer has an active beam-to-post load path/.test(detail)));
  assert.match(guideMarkdown(noPath), /saved post cap no longer has an active beam-to-post load path/);
  const hypotheticalUplift = floorLoadPathAnalyses(saved).posts.map((post) => post.postId !== end.id ? post : ({ ...post,
    bearings: post.bearings.map((bearing) => bearing.beamId === beam.id ? { ...bearing, minimumForce: -50 } : bearing),
  }));
  const service = floorPostConnectionReviews(saved, hypotheticalUplift).get(end.id)!.find(({ otherId }) => otherId === beam.id)!;
  assert.equal(service.uplift, 50);
  assert.equal(service.status, "pending");
  assert.match(service.detail, /modeled floor uplift needs an allowance applicable to its service load case/);
  assert.ok(service.cases?.every(({ state }) => state === "within"));

  const compare = (demand: FloorPostConnectionInput["cases"][number]["demand"]) =>
    joint(saveFloorPostConnection(saved, review, { ...input, cases: [{ ...input.cases[0], demand }] }));
  assert.equal(compare({ uplift: 900, width: 0, depth: 0 }).status, "exceeded");
  for (const demand of [{ uplift: 80, width: 0, depth: -200 }, { uplift: 0, width: 100, depth: 0 }]) {
    const open = compare(demand);
    assert.equal(open.status, "pending");
    assert.ok(open.cases?.[0].directions.every(({ limit }) => limit === null));
  }
});

test("listed wood post bases use installed flange direction and keep the supporting member and foundation checks separate", async () => {
  const { project, end, support } = workshopWoodPostBaseFixture();
  const base = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const options = (model: Project) => {
    const listed = reviewFloorPostBases(model, base(model));
    if ("problem" in listed) throw Error(listed.problem);
    return listed.options;
  };
  assert.equal(base(project).otherId, support.id);
  assert.deepEqual(options(project).map(({ model, flangeNormals }) => [model, flangeNormals]), [["BC40", ["width", "depth"]], ["BC60", []]]);
  const enlarged = { ...project, pieces: project.pieces.map((piece) => piece.id === end.id
    ? { ...piece, material: "six-six" as const, size: [5.5, piece.size[1], 5.5] as V3 } : piece) };
  assert.deepEqual(options(enlarged).filter(({ recordable }) => recordable).map(({ model }) => model), ["BC60"]);
  assert.match(options(enlarged)[0].detail, /680 lbf isolated uplift.*920 lbf isolated lateral/);
  const narrow = { ...project, pieces: project.pieces.map((piece) => piece.id === support.id ? { ...piece, size: [3.5, 1.5, 10] as V3 } : piece) };
  assert.deepEqual(options(narrow)[0].flangeNormals, ["depth"], "the 3 9/16 in base dimension only fits along the longer wood face");
  const concrete = { ...project, pieces: project.pieces.map((piece) => ({ ...piece, position: [piece.position[0], piece.position[1] - 1.5, piece.position[2]] as V3 }))
    .filter(({ assembly }) => assembly !== "Sill") };
  const concreteScreen = reviewFloorPostBases(concrete, base(concrete));
  assert.ok("problem" in concreteScreen);
  assert.match(concreteScreen.problem, /concrete needs its own connector and anchor detail/);

  const input: FloorPostConnectionInput = { detail: "Listed example", source: "Synthetic allowable stress wind case S-24",
    listedBase: { model: "BC40", supportId: support.id, flangeNormal: "width", reportRevision: floorPostBaseRevision,
      specificGravity: 0.50, moisturePercent: 14, temperatureF: 95, dryServiceAndScheduleConfirmed: true },
    cases: [{ name: "Isolated uplift", demand: { uplift: 600, width: 0, depth: 0 },
      allowable: { uplift: null, width: null, depth: null }, interaction: "unverified" },
    { name: "Isolated lateral", demand: { uplift: 0, width: -750, depth: 0 },
      allowable: { uplift: null, width: null, depth: null }, interaction: "unverified" }],
  };
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorPostConnection(project, base(project), input))));
  const current = base(saved);
  assert.equal(current.status, "within");
  assert.deepEqual(current.cases?.map(({ directions: [direction] }) => [direction.demand, direction.limit]), [[600, 805], [-750, 770]]);
  assert.match(guideMarkdown(saved), /BC40 · 6 SD10112 into the post and 4 SD10112 into the supporting wood · flanges perpendicular to post width/);
  assert.equal(reviewFloorFoundationUplift(saved, current).status, "missing");
  assert.equal(reviewFloorFoundationUplift(saved, current).anchorDemand, 600);
  assert.match(reviewFloorFoundationUplift(saved, current).weightHold ?? "", /intermediate member/);
  const noPath = { ...saved, subfloorJoistPlans: [] };
  assert.match(base(noPath).detail, /saved post base no longer has an active load path/);
  assert.ok(validate(noPath).some(({ detail }) => /saved post base no longer has an active load path/.test(detail)));
  const foundation = saveFloorFoundationUplift(saved, current, { source: "Synthetic wood transfer and foundation detail",
    designDemandLbf: 600, resistance: { method: "documented-resistance", allowableLbf: 900 } });
  assert.equal(reviewFloorFoundationUplift(foundation, base(foundation)).status, "within");
  if (input.listedBase?.model !== "BC40") throw Error("Expected a BC40 base record.");
  const flipped = saveFloorPostConnection(foundation, base(foundation), { ...input, listedBase: { ...input.listedBase, flangeNormal: "depth" } });
  assert.equal(base(flipped).status, "pending");
  assert.match(base(flipped).cases?.[1].detail ?? "", /along the flanges.*separate design/);
  assert.equal(reviewFloorFoundationUplift(flipped, base(flipped)).status, "stale");
  assert.throws(() => saveFloorPostConnection(narrow, base(narrow), input), /flange orientation does not fit/);

  const reply = await chat(saved, `Compare post bases between ${partLabel(saved, end.id)} and ${partLabel(saved, support.id)}`, []);
  assert.equal(reply.answer?.kind, "build");
  if (reply.answer?.kind !== "build") throw Error("Expected listed post base comparisons.");
  assert.match(reply.answer.value.rows?.[0].detail ?? "", /805 lbf isolated uplift.*770 lbf isolated lateral/);
  assert.deepEqual(reply.answer.value.rows?.[0].link?.action, { kind: "floor-post-loads", reviewId: `${end.id}-0`, connection: "base", bases: true });
});

test("ABA44 previews a concrete standoff at fixed beam elevation and checks the connector and anchor independently", async () => {
  const { project, end } = workshopPostCapFixture();
  const original = project.pieces.find(({ id }) => id === end.id)!;
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label);
  if ("problem" in trial) throw Error(trial.problem);
  assert.deepEqual(bounds(trial.post).max, bounds(original).max);
  assert.equal(bounds(trial.post).min[1], 1);
  assert.deepEqual(trial.base.size, [3.5, 1, 3.5]);
  assert.equal(reviewWoodSupport(trial.project).get(end.id)?.next, trial.base.id);
  const base = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const open = base(trial.project);
  assert.equal(open.otherId, trial.base.id);
  assert.equal(open.status, "missing");
  assert.ok(validate(trial.project).some(({ detail }) => /verified concrete anchor uplift allowance/.test(detail)));
  assert.match(guideMarkdown(trial.project), /verified concrete anchor uplift allowance/);

  const input: FloorPostConnectionInput = { detail: "Listed concrete base", source: "Synthetic isolated uplift cases W-24",
    listedBase: { model: "ABA44", supportId: trial.base.id, reportRevision: aba44Standoff.revision, specificGravity: 0.52,
      moisturePercent: 14, temperatureF: 92, dryServiceAndScheduleConfirmed: true, anchorUpliftLbf: 500,
      anchorSource: "Synthetic concrete anchor detail A-24" },
    cases: [{ name: "Isolated uplift", demand: { uplift: 550, width: 0, depth: 0 },
      allowable: { uplift: null, width: null, depth: null }, interaction: "unverified" }] };
  const weakAnchor = saveFloorPostConnection(trial.project, open, input);
  assert.equal(base(weakAnchor).status, "exceeded");
  assert.equal(base(weakAnchor).cases?.[0].directions[0].limit, 500);
  if (input.listedBase?.model !== "ABA44") throw Error("Expected a concrete base record.");
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorPostConnection(weakAnchor, base(weakAnchor), {
    ...input, listedBase: { ...input.listedBase, anchorUpliftLbf: 800 },
  }))));
  assert.equal(base(saved).status, "within");
  assert.equal(base(saved).cases?.[0].directions[0].limit, 610);
  const lateral = saveFloorPostConnection(saved, base(saved), { ...input, cases: [{ ...input.cases[0], demand: { uplift: 0, width: 75, depth: 0 } }] });
  assert.equal(base(lateral).status, "pending");
  assert.equal(reviewFloorFoundationUplift(saved, base(saved)).status, "missing");
  assert.equal(reviewFloorFoundationUplift(saved, base(saved)).weightHold, undefined);

  const displaced = shift(saved, trial.base.id, 1);
  assert.equal(reviewWoodSupport(displaced).get(end.id)?.next, undefined);
  assert.equal(base(displaced).status, "unavailable");
  const reply = await chat(project, `Preview ABA44 for ${label}`, []);
  assert.equal(reply.proposal?.structuralReview?.requiresReview, true);
});

test("CPT44Z Workshop preview binds the directional catalog and anchor comparison to the actual concrete joint", async () => {
  const { project, end } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const reply = await chat(project, `Preview CPT44Z for ${label}`, []);
  assert.equal(reply.proposal?.structuralReview?.requiresReview, true);
  const modeled = reply.proposal!.project;
  const support = modeled.pieces.find(({ material }) => material === cpt44Standoff.material)!;
  const modeledPart = modeled.pieces.find(({ id }) => id === end.id)!;
  const originalPart = project.pieces.find(({ id }) => id === end.id)!;
  assert.deepEqual(bounds(modeledPart).max, bounds(originalPart).max);
  assert.equal(reviewWoodSupport(modeled).get(end.id)?.next, support.id);
  const post = (model: Project) => floorLoadPathAnalyses(model).posts.find(({ postId }) => postId === end.id)!;
  const base = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const review = base(modeled);
  assert.equal(review.otherId, support.id);
  assert.equal(review.status, "missing");
  assert.match(reviewFloorConcreteBaseGravity(modeled, post(modeled))?.detail ?? "", /Confirm the CPT44Z installation.*post and concrete transfer allowances/);
  const options = reviewFloorPostBases(modeled, review);
  assert.ok("options" in options && options.options.some(({ model, detail }) => model === "CPT44Z" && /600 lbf F1.*605 lbf F2/.test(detail)));

  const listedBase = { model: "CPT44Z", supportId: support.id, reportRevision: cpt44Standoff.revision,
    f1Axis: "depth", specificGravity: 0.52, moisturePercent: 14, temperatureF: 92, dryServiceAndScheduleConfirmed: true,
    anchorUpliftLbf: null, anchorF1Lbf: 395, anchorF2Lbf: 700, anchorSource: "Synthetic concrete anchorage detail A-79" } as const;
  const allowable = { uplift: null, width: null, depth: null };
  const input: FloorPostConnectionInput = { detail: "CPT44Z", source: "Synthetic 10-minute wind reactions W-79", listedBase,
    cases: [
      { name: "Across", demand: { uplift: 0, width: 580, depth: 0 }, allowable, interaction: "unverified" },
      { name: "Along", demand: { uplift: 0, width: 0, depth: -400 }, allowable, interaction: "unverified" },
      { name: "Simultaneous lateral", demand: { uplift: 0, width: 120, depth: -150 }, allowable, interaction: "unverified" },
      { name: "Uplift", demand: { uplift: 200, width: 0, depth: 0 }, allowable, interaction: "unverified" },
      { name: "Excess uplift", demand: { uplift: 3100, width: 0, depth: 0 }, allowable, interaction: "unverified" },
    ] };
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorPostConnection(modeled, review, input))));
  const current = base(saved);
  assert.equal(current.status, "exceeded");
  assert.deepEqual(current.cases?.map(({ state, directions }) => [state, directions.map(({ limit }) => limit)]),
    [["within", [605]], ["exceeded", [395]], ["pending", [605, 395]], ["pending", [null]], ["exceeded", [null]]]);
  assert.match(current.cases?.[2].detail ?? "", /occur together/);
  assert.match(current.cases?.[3].detail ?? "", /lacks an applicable allowance/);
  assert.match(current.cases?.[4].detail ?? "", /exceeds its catalog connector limit/);
  assert.equal(floorFoundationSoilCases(saved, post(saved), current)[0].status, "missing");
  assert.equal(reviewFloorFoundationUplift(saved, current).weightHold, undefined);
  assert.match(guideMarkdown(saved), /CPT44Z documented anchorage · Uplift unrecorded · F1 395 lbf · F2 700 lbf/);
  assert.throws(() => saveFloorPostConnection(saved, current, { ...input, listedBase: {
    model: "ABA44", supportId: support.id, reportRevision: aba44Standoff.revision, specificGravity: 0.52,
    moisturePercent: 14, temperatureF: 92, dryServiceAndScheduleConfirmed: true, anchorUpliftLbf: 500, anchorSource: "Synthetic A-16",
  } }), /Restore the modeled ABA44/);

  const firstCase = input.cases[0];
  const reoriented = saveFloorPostConnection(saved, current, { ...input, listedBase: { ...listedBase, f1Axis: "width" }, cases: [
    { ...firstCase, demand: { ...firstCase.demand, width: 360 } },
  ] });
  assert.equal(base(reoriented).status, "within");
  assert.equal(base(reoriented).cases?.[0].directions[0].limit, 395);
  const withFooting = saveFloorFootingEvidence(reoriented, post(reoriented), {
    widthIn: 24, lengthIn: 24, thicknessIn: 12, contactWidthIn: 3.5, contactLengthIn: 3.5, concretePcf: 150,
    depth: { type: "interior" },
    extraPermanentLbf: 0, grossAllowablePsf: 1500, siteSource: "Synthetic isolated pad F-79",
  });
  assert.equal(base(withFooting).status, "stale");
});

test("CPT44Z catalog anchors apply the matching concrete detail to the saved connection and foundation review", () => {
  const { project, end } = workshopPostCapFixture();
  const trial = previewConcretePostBase(project, partLabel(project, end.id), cpt44Standoff);
  if ("problem" in trial) throw Error(trial.problem);
  const base = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const anchor: Cpt44CatalogAnchor = { rowId: "adhesive-flush", concrete: "cracked", seismic: "A-B", concretePsi: 2500,
    embedmentIn: 2.75, edgeIn: 1, thicknessIn: 4, pedestalDiameterIn: null, matchesCatalogDetail: true };
  const listedBase = { model: "CPT44Z", supportId: trial.base.id, reportRevision: cpt44Standoff.revision, f1Axis: "depth",
    specificGravity: 0.52, moisturePercent: 14, temperatureF: 92, dryServiceAndScheduleConfirmed: true,
    anchorUpliftLbf: null, anchorF1Lbf: null, anchorF2Lbf: null, anchorSource: "Concrete anchor plan A-79", catalogAnchor: anchor } as const;
  const allowable = { uplift: null, width: null, depth: null };
  const input: FloorPostConnectionInput = { detail: "CPT44Z", source: "Synthetic 10-minute wind reactions W-79", listedBase,
    cases: [
      { name: "Independent F2", demand: { uplift: 0, width: 400, depth: 0 }, allowable, interaction: "unverified" },
      { name: "Independent F1", demand: { uplift: 0, width: 0, depth: -300 }, allowable, interaction: "unverified" },
      { name: "Independent uplift", demand: { uplift: 450, width: 0, depth: 0 }, allowable, interaction: "unverified" },
      { name: "Concurrent", demand: { uplift: 200, width: 50, depth: 0 }, allowable, interaction: "unverified" },
    ] };
  const original = trial.project;
  assert.throws(() => saveFloorPostConnection(original, base(original), { ...input,
    listedBase: { ...listedBase, catalogAnchor: { ...anchor, concretePsi: 2400 } } }), /2,500 psi/);
  assert.throws(() => saveFloorPostConnection(original, base(original), { ...input,
    listedBase: { ...listedBase, anchorF2Lbf: 1000 } }), /uses the published limits/);
  const adhesive = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorPostConnection(original, base(original), input))));
  assert.deepEqual(base(adhesive).cases?.map(({ state, directions }) => [state, directions.map(({ limit }) => limit)]),
    [["exceeded", [395]], ["within", [395]], ["exceeded", [405]], ["pending", [405, 395]]]);
  assert.match(guideMarkdown(adhesive), /CPT44Z catalog anchorage · SET-3G · Corner, flush edge · cracked concrete/);
  assert.match(guideMarkdown(adhesive), /#page=79/);

  const foundation = saveFloorFoundationUplift(adhesive, base(adhesive), { source: "Synthetic independent foundation design",
    designDemandLbf: 450, resistance: { method: "documented-resistance", allowableLbf: 550 } });
  assert.equal(reviewFloorFoundationUplift(foundation, base(foundation)).status, "within");
  const cast = saveFloorPostConnection(foundation, base(foundation), { ...input,
    listedBase: { ...listedBase, catalogAnchor: { ...anchor, rowId: "cast-flush", concretePsi: null } } });
  assert.deepEqual(base(cast).cases?.slice(0, 3).map(({ directions: [direction] }) => direction.limit), [605, 600, 695]);
  assert.equal(reviewFloorFoundationUplift(cast, base(cast)).status, "stale");
});

test("CPT44Z checks the concrete measurements and entries for every supported catalog layout", () => {
  const design: Cpt44CatalogAnchor = { rowId: "adhesive-flush", concrete: "cracked", seismic: "A-B", concretePsi: 3000,
    embedmentIn: 2.75, edgeIn: 1, thicknessIn: 8, pedestalDiameterIn: null, matchesCatalogDetail: true };
  const limits = cpt44AnchorageRows.map((row) => {
    const input = { ...design, rowId: row.id, embedmentIn: row.embed, edgeIn: row.edge, pedestalDiameterIn: row.diameter };
    const cracked = reviewCpt44CatalogAnchor(input);
    const uncracked = reviewCpt44CatalogAnchor({ ...input, concrete: "uncracked" });
    assert.equal(cracked.problem, undefined);
    assert.equal(uncracked.problem, undefined);
    assert.match(reviewCpt44CatalogAnchor({ ...input, edgeIn: row.edge - 0.125 }).problem ?? "", /edge distance/);
    return [cracked.uplift, uncracked.uplift];
  });
  assert.deepEqual(limits, [[405, 505], [1185, 1480], [3205, 4005], [1245, 1560], [1620, 2025],
    [695, 870], [3010, 3760], [3155, 3945], [4135, 5170]]);
  assert.match(reviewCpt44CatalogAnchor({ ...design, embedmentIn: 2.5 }).problem ?? "", /effective embedment/);
  assert.match(reviewCpt44CatalogAnchor({ ...design, thicknessIn: 3 }).problem ?? "", /4 in typical detail minimum/);
  assert.match(reviewCpt44CatalogAnchor({ ...design, rowId: "adhesive-round-10", embedmentIn: 5, edgeIn: 4,
    pedestalDiameterIn: 11 }).problem ?? "", /10 in circular pedestal/);
});

test("recorded CPT44Z anchor centers govern clearance when a pad trial moves a concrete edge", async () => {
  const { project, end } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label, cpt44Standoff);
  if ("problem" in trial) throw Error(trial.problem);
  const post = (model: Project) => floorLoadPathAnalyses(model).posts.find(({ postId }) => postId === end.id)!;
  const base = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const pad: FloorFootingInput = { widthIn: 24, lengthIn: 24, thicknessIn: 10, contactWidthIn: 3.5, contactLengthIn: 3.5,
    concretePcf: 150, extraPermanentLbf: 0, grossAllowablePsf: 1500, siteSource: "Synthetic centered pad G-80", depth: { type: "interior" } };
  const centers: Cpt44PadCenters = [{ widthIn: -0.78125, lengthIn: 0.84375 }, { widthIn: 0.78125, lengthIn: -0.84375 }];
  const shifted = cpt44PadClearance({ ...pad, bearingOffset: { widthIn: 8, lengthIn: 0 } }, centers);
  assert.deepEqual(shifted.governing, { bolt: 1, side: "+width", distance: 3.21875 });
  assert.match(cpt44PadClearance({ ...pad, bearingOffset: { widthIn: 12, lengthIn: 0 } }, centers).problem ?? "", /outside/);
  assert.match(cpt44PadClearance(pad, [centers[0], centers[0]]).problem ?? "", /template centers/);

  const measured = saveFloorFootingEvidence(trial.project, post(trial.project), pad);
  const concrete = { concretePsi: 4000, pedestalTravelIn: 8, pedestalAcrossIn: 8,
    aggregateIn: 0.75, travel: { size: "4", count: 4 }, across: { size: "4", count: 4 }, bottomLayer: "travel",
    development: { method: "documented", source: "Synthetic bar detail" }, source: "Synthetic concrete design", confirmed: true } as const;
  const reinforced = saveFloorFootingConcrete(measured, post(measured), concrete);
  const anchor: Cpt44CatalogAnchor = { rowId: "adhesive-away", concrete: "cracked", seismic: "A-B", concretePsi: 4000,
    embedmentIn: 6, edgeIn: 11.15625, thicknessIn: 10, pedestalDiameterIn: null, matchesCatalogDetail: true, padCenters: centers };
  const plate = reviewCpt44PadAnchor({ ...anchor, rowId: "adhesive-flush", embedmentIn: 2.75,
    padCenters: [{ widthIn: -1.65, lengthIn: 0.84375 }, { widthIn: -0.0875, lengthIn: -0.84375 }] },
  { ...pad, widthIn: 4.2, bearingOffset: { widthIn: 1, lengthIn: 0 } });
  assert.ok(plate.governing!.distance > 1);
  assert.match(plate.problem ?? "", /bearing footprint extends outside/);
  assert.equal(plate.minimumPlan?.widthIn, 5.5);
  const listedBase = { model: "CPT44Z", supportId: trial.base.id, reportRevision: cpt44Standoff.revision, f1Axis: "width",
    specificGravity: 0.52, moisturePercent: 14, temperatureF: 92, dryServiceAndScheduleConfirmed: true,
    anchorUpliftLbf: null, anchorF1Lbf: null, anchorF2Lbf: null, anchorSource: "Synthetic direct-to-pad anchors D-80", catalogAnchor: anchor } as const;
  const input: FloorPostConnectionInput = { detail: "CPT44Z", source: "Synthetic 10-minute wind case W-80", listedBase,
    cases: [{ name: "Independent uplift", demand: { uplift: 700, width: 0, depth: 0 }, allowable: { uplift: null, width: null, depth: null },
      interaction: "unverified" }] };
  const beforeRebar = saveFloorPostConnection(measured, base(measured), input);
  const audit = await chat(beforeRebar, `Check anchor clearance under ${label}`, []);
  if (audit.answer?.kind !== "build") throw Error("Expected a direct anchor clearance review.");
  assert.match(audit.answer.value.detail, /meets the checked CPT44Z geometry limits/);
  assert.match(audit.answer.value.rows?.[0].detail ?? "", /19\.5625 in wide × 19\.6875 in long/);
  assert.equal(audit.proposal, undefined);
  const rectangular = await chat(beforeRebar, `Check anchor clearance for an 18 by 22 by 10 inch footing under ${label}`, []);
  if (rectangular.answer?.kind !== "build") throw Error("Expected a rectangular anchor clearance comparison.");
  assert.equal(rectangular.project, undefined);
  assert.match(rectangular.answer.value.rows?.[1].title ?? "", /Trial 18 × 22 in pad/);
  assert.match(rectangular.answer.value.rows?.[1].detail ?? "", /8\.2188 in nearest edge distance.*minimum edge distance.*9 in/);
  const shallow = await chat(beforeRebar, `Check anchor clearance for a 20-inch square by 5-inch-thick footing under ${label}`, []);
  if (shallow.answer?.kind !== "build") throw Error("Expected an embedment comparison before reinforcement.");
  assert.match(shallow.answer.value.rows?.[1].detail ?? "", /contain the full embedment/);
  const workable = await chat(beforeRebar, `Check anchor clearance for a 20-inch square by 10-inch-thick footing under ${label}`, []);
  if (workable.answer?.kind !== "build") throw Error("Expected clearance for the alternative pad.");
  assert.match(workable.answer.value.detail, /needs confirmation/);
  assert.match(workable.answer.value.rows?.[1].detail ?? "", /9\.1563 in nearest edge distance.*Reconfirm the installation detail/);

  const options = (width: number, load: string) => chat(beforeRebar,
    `Compare CPT44Z anchor options for an ${width} by 22 by 10 inch footing under ${label} with ${load}`, []);
  const narrow = await options(18, "1,500 lbf wind uplift");
  if (narrow.answer?.kind !== "build") throw Error("Expected isolated wind and rectangular anchor options.");
  assert.equal(narrow.project, undefined);
  assert.equal(narrow.proposal, undefined);
  assert.match(narrow.answer.value.detail, /1 catalog detail is a candidate/);
  const byId = new Map(narrow.answer.value.rows!.map((row) => [row.id, row.detail]));
  assert.match(byId.get("cast-away")!, /Candidate for confirmation\. 1500 lbf uplift demand · 3010 lbf.*5 in effective embedment/);
  assert.match(byId.get("adhesive-near")!, /1185 lbf governing catalog limit.*Demand exceeds the catalog limit/);
  assert.match(byId.get("adhesive-away")!, /3035 lbf governing catalog limit.*minimum edge distance.*9 in/);
  assert.match(byId.get("cast-flush")!, /requires a flush concrete corner/);
  const differentPad = narrow.answer.value.rows?.find(({ id }) => id === "cast-away")?.link?.action;
  if (differentPad?.kind !== "cpt44-anchor-trial") throw Error("Expected a reviewable candidate for the trial footing.");
  const pendingPad = prepareCpt44AnchorTrial(beforeRebar, base(beforeRebar), differentPad.trial);
  assert.equal(pendingPad?.samePad, false);
  assert.equal(pendingPad?.draft, undefined);
  const currentOptions = await chat(beforeRebar, `Compare CPT44Z anchor options under ${label} with 1500 lbf wind uplift`, []);
  if (currentOptions.answer?.kind !== "build") throw Error("Expected candidates on the recorded footing.");
  const currentPad = currentOptions.answer.value.rows?.find(({ id }) => id === "cast-away")?.link?.action;
  if (currentPad?.kind !== "cpt44-anchor-trial") throw Error("Expected a candidate for the recorded footing.");
  const seeded = prepareCpt44AnchorTrial(beforeRebar, base(beforeRebar), currentPad.trial)?.draft;
  assert.equal(seeded?.catalogAnchor.rowId, "cast-away");
  assert.equal(seeded?.catalogAnchor.embedmentIn, 5);
  assert.deepEqual(seeded?.cases.map(({ name, demand }) => [name, demand.uplift]), [["Independent uplift", 700], ["Candidate wind uplift", 1500]]);
  const shiftedPad = saveFloorFootingEvidence(beforeRebar, post(beforeRebar), { ...pad, widthIn: 26 });
  assert.equal(prepareCpt44AnchorTrial(shiftedPad, base(shiftedPad), currentPad.trial), undefined);
  const sameLoad = await chat(beforeRebar, `Compare CPT44Z anchor options under ${label} with 700 lbf wind uplift`, []);
  if (sameLoad.answer?.kind !== "build") throw Error("Expected candidates for an existing case.");
  const reused = sameLoad.answer.value.rows?.find(({ id }) => id === "cast-away")?.link?.action;
  if (reused?.kind !== "cpt44-anchor-trial") throw Error("Expected a candidate for the existing case.");
  assert.deepEqual(prepareCpt44AnchorTrial(beforeRebar, base(beforeRebar), reused.trial)?.draft?.cases, base(beforeRebar).evidence?.cases);

  const wide = await options(20, "1500 lbf wind uplift");
  if (wide.answer?.kind !== "build") throw Error("Expected comparison with wider edges.");
  assert.match(wide.answer.value.detail, /2 catalog details are candidates/);
  assert.match(wide.answer.value.rows?.find(({ id }) => id === "adhesive-away")?.detail ?? "", /Candidate for confirmation.*3035 lbf/);
  const f1 = await options(18, "603 lbf wind lateral along post width");
  if (f1.answer?.kind !== "build") throw Error("Expected the F1 comparison.");
  assert.match(f1.answer.value.rows?.find(({ id }) => id === "cast-away")?.detail ?? "", /603 lbf F1 demand · 600 lbf.*Demand exceeds/);
  const f2 = await options(18, "603 lbf wind lateral along post depth");
  if (f2.answer?.kind !== "build") throw Error("Expected the F2 comparison.");
  assert.match(f2.answer.value.rows?.find(({ id }) => id === "cast-away")?.detail ?? "", /Candidate for confirmation\. 603 lbf F2 demand · 605 lbf/);
  const malformed = await options(18, "500 lbf wind uplift and 200 lbf lateral");
  if (malformed.answer?.kind !== "build") throw Error("Expected axis guidance for simultaneous actions.");
  assert.match(malformed.answer.value.detail, /Specify each lateral axis/);
  assert.deepEqual(malformed.answer.value.rows, []);
  const combined = await chat(beforeRebar,
    `Compare anchor options under ${label} with 1500 lbf wind uplift, -500 lbf lateral along post width and 550 lbf lateral along post depth`, []);
  if (combined.answer?.kind !== "build") throw Error("Expected screening for a concurrent wind case.");
  assert.match(combined.answer.value.detail, /candidates for the combined-load review/);
  const castOption = combined.answer.value.rows?.find(({ id }) => id === "cast-away");
  assert.match(castOption?.detail ?? "", /Candidate for combined-load review.*3010 lbf.*-500 lbf F1 demand · 600 lbf.*550 lbf F2 demand · 605 lbf.*Confirm the applicable interaction rule/);
  const carried = castOption?.link?.action;
  if (carried?.kind !== "cpt44-anchor-trial") throw Error("Expected a reviewable candidate for the combined case.");
  const draft = prepareCpt44AnchorTrial(beforeRebar, base(beforeRebar), carried.trial)?.draft;
  const combinedDemand = { uplift: 1500, width: -500, depth: 550 };
  assert.deepEqual(draft?.cases[1].demand, combinedDemand);
  assert.equal(draft?.cases[1].name, "Candidate combined wind");
  const combinedSaved = saveFloorPostConnection(beforeRebar, base(beforeRebar), { ...input, cases: draft!.cases,
    listedBase: { ...listedBase, catalogAnchor: draft!.catalogAnchor } });
  assert.equal(base(combinedSaved).cases?.[1].state, "pending");
  assert.equal(base(combinedSaved).cases?.[1].unity, null);
  const footingLateral = floorFoundationSoilCases(combinedSaved, post(combinedSaved), base(combinedSaved));
  assert.deepEqual(footingLateral.find(({ name }) => name === "Candidate combined wind")?.demand, combinedDemand);
  const combinedBase = base(combinedSaved);
  const combinedCase = draft!.cases[1];
  const checkBasis = cpt44CombinedBasis(combinedSaved, combinedBase, combinedBase.evidence!, combinedCase);
  const check = { source: "Synthetic installed joint design D-81 / W-3", coversInstalledJoint: true, connectorRatio: 0.86, anchorRatio: 0.94 } as const;
  const anchorFails = saveCpt44CombinedCheck(combinedSaved, combinedBase, combinedCase.name, checkBasis, { ...check, anchorRatio: 1.03 });
  assert.equal(base(anchorFails).cases?.[1].state, "exceeded");
  assert.match(base(anchorFails).cases?.[1].detail ?? "", /combined-load check exceeds/);
  const checked = projectSchema.parse(JSON.parse(JSON.stringify(saveCpt44CombinedCheck(combinedSaved, combinedBase, combinedCase.name, checkBasis, check))));
  assert.equal(base(checked).cases?.[1].state, "within");
  assert.equal(base(checked).cases?.[1].unity, null);
  assert.match(guideMarkdown(checked), /connector 0\.86 · anchor group 0\.94 demand-to-capacity/);
  assert.equal(floorFoundationSoilCases(checked, post(checked), base(checked))[0].status, "missing");

  const newConcrete = saveFloorFootingConcrete(checked, post(checked), concrete);
  assert.equal(base(newConcrete).cases?.[1].state, "pending");
  assert.equal(base(newConcrete).cases?.[1].combinedCheck?.current, false);
  assert.throws(() => saveCpt44CombinedCheck(newConcrete, base(checked), combinedCase.name, checkBasis, check),
    /load case or construction detail changed/);

  const tooLarge = { ...combinedCase, demand: { ...combinedDemand, width: -601 } };
  const changedWind = saveFloorPostConnection(checked, base(checked), { ...input, cases: [draft!.cases[0], tooLarge],
    listedBase: { ...listedBase, catalogAnchor: draft!.catalogAnchor } });
  assert.equal(base(changedWind).cases?.[1].combinedCheck?.current, false);
  const changedBasis = cpt44CombinedBasis(changedWind, base(changedWind), base(changedWind).evidence!, tooLarge);
  const checkedTooLarge = saveCpt44CombinedCheck(changedWind, base(changedWind), tooLarge.name, changedBasis, check);
  assert.equal(base(checkedTooLarge).cases?.[1].state, "exceeded");
  assert.match(base(checkedTooLarge).cases?.[1].detail ?? "", /directional action exceeds/);
  const removed = saveCpt44CombinedCheck(checked, base(checked), combinedCase.name, checkBasis, null);
  assert.equal(base(removed).cases?.[1].state, "pending");

  const exceeds = await options(18, "500 lbf wind uplift and -601 lbf lateral along post width");
  if (exceeds.answer?.kind !== "build") throw Error("Expected directional exceedance for a combined case.");
  const exceededOption = exceeds.answer.value.rows?.find(({ id }) => id === "cast-away");
  assert.match(exceededOption?.detail ?? "", /-601 lbf F1 demand · 600 lbf.*Demand exceeds the catalog limit/);
  assert.equal(exceededOption?.link?.action.kind, "floor-post-loads");

  assert.throws(() => saveFloorPostConnection(reinforced, base(reinforced), { ...input, listedBase: { ...listedBase,
    catalogAnchor: { ...anchor, edgeIn: 12 } } }), /Reconfirm the calculated edge distance/);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorPostConnection(reinforced, base(reinforced), input))));
  assert.equal(base(saved).cases?.[0].directions[0].limit, 3035);
  assert.match(guideMarkdown(saved), /edge distance calculated from the recorded pad and both anchor centers/);
  const response = await chat(saved, `Preview a 18-inch square by 10-inch-thick footing under ${label}`, []);
  if (response.answer?.kind !== "build") throw Error("Expected a footing comparison.");
  const anchorRows = response.answer.value.rows?.filter(({ title }) => title.includes("CPT44Z anchor geometry"));
  assert.equal(anchorRows?.length, 2);
  assert.match(anchorRows![0].detail, /11\.156 in nearest edge distance.*meet the dimensions/);
  assert.match(anchorRows![1].detail, /8\.1563 in nearest edge distance.*minimum edge distance.*9 in/);
  const reduced = saveFloorFootingEvidence(saved, post(saved), { ...pad, widthIn: 18, lengthIn: 18 });
  assert.equal(base(reduced).status, "stale");
  assert.ok(base(reduced).padCenterSignature);
  assert.equal(base(reduced).padCenterSignature, base(saved).evidence?.padCenterSignature);
  assert.equal(base(reduced).cases, undefined);
  assert.match(guideMarkdown(reduced), /catalog capacities require review/);
  assert.throws(() => saveFloorPostConnection(reduced, base(reduced), input), /minimum edge distance.*9 in/);
  const pending = await chat(reduced, `Compare footing sizes under ${label}`, []);
  if (pending.answer?.kind !== "build") throw Error("Expected the footing review while reinforcement is stale.");
  assert.match(pending.answer.value.rows?.find(({ title }) => title.includes("CPT44Z anchor geometry"))?.detail ?? "",
    /8\.1563 in nearest edge distance.*minimum edge distance.*9 in/);
  const reducedReinforced = saveFloorFootingConcrete(reduced, post(reduced), concrete);
  const widened = await chat(reducedReinforced, `Preview a 24-inch square by 10-inch-thick footing under ${label}`, []);
  if (widened.answer?.kind !== "build") throw Error("Expected a new trial with the same anchor centers.");
  const revisedAnchorRows = widened.answer.value.rows?.filter(({ title }) => title.includes("CPT44Z anchor geometry"));
  assert.match(revisedAnchorRows?.[0].detail ?? "", /8\.1563 in nearest edge distance.*9 in/);
  assert.match(revisedAnchorRows?.[1].detail ?? "", /11\.156 in nearest edge distance.*Reconfirm the installation detail and load cases/);

  const moved = { ...base(reduced), padCenterSignature: "different-template-binding" };
  const legacy = { ...base(reduced), evidence: { ...base(reduced).evidence!, padCenterSignature: undefined } };
  for (const uncertain of [moved, legacy]) {
    const check = reviewFloorFootingAnchorage(uncertain, reduced.floorFootingEvidence?.[0]);
    assert.equal(check?.status, "open");
    assert.match(check?.lines.join(" ") ?? "", /Reconfirm the footing and both bolt centers/);
    assert.doesNotMatch(check?.lines.join(" ") ?? "", /nearest edge distance/);
  }
});

test("Workshop compares concrete bases before applying and switches the trial in place", async () => {
  const { project, end } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const prompt = `Compare concrete post bases for ${label}`;
  const info = await chat(project, prompt, []);
  assert.equal(info.project, undefined);
  assert.equal(info.proposal, undefined);
  assert.match(info.text, /lbf modeled compression/);
  assert.equal(info.answer?.kind, "build");
  if (info.answer?.kind !== "build") throw Error("Expected a concrete base comparison.");
  const [adjustable, concealed] = info.answer.value.rows!;
  assert.match(adjustable.detail, /Seat fits by reserving 1 in.*610 lbf isolated uplift.*no lateral allowance/);
  assert.match(concealed.detail, /600 lbf F1.*605 lbf F2.*knife-plate slot/);
  assert.deepEqual(adjustable.link?.action, { kind: "concrete-post-base-preview", label, model: "ABA44" });
  assert.deepEqual(concealed.link?.action, { kind: "concrete-post-base-preview", label, model: "CPT44Z" });

  const windUplift = await chat(project, `${prompt} with 900 lbf wind uplift`, []);
  if (windUplift.answer?.kind !== "build") throw Error("Expected a wind uplift comparison.");
  const [understrength, anchorReview] = windUplift.answer.value.rows!;
  assert.match(understrength.detail, /900 lbf exceeds the 610 lbf uplift connector limit/);
  assert.equal(understrength.link, undefined);
  assert.match(anchorReview.detail, /900 lbf is within the isolated uplift connector limit.*Verify the concrete anchor/);
  assert.equal(anchorReview.link?.label, "Preview CPT44Z");

  const windLateral = await chat(project, `${prompt} with 603 lbf wind lateral`, []);
  if (windLateral.answer?.kind !== "build") throw Error("Expected a wind lateral comparison.");
  const [missing, orient] = windLateral.answer.value.rows!;
  assert.match(missing.detail, /needs a separate lateral load path/);
  assert.equal(missing.link, undefined);
  assert.match(orient.detail, /603 lbf is within the F2 limit only/);

  const wind = { uplift: 900, width: -603, depth: 550 };
  const actions = "900 lbf wind uplift, -603 lbf lateral along post width and 550 lbf lateral along post depth";
  const combined = await chat(project, `${prompt} with ${actions}`, []);
  if (combined.answer?.kind !== "build") throw Error("Expected a simultaneous wind comparison.");
  const [abaWind, cptWind] = combined.answer.value.rows!;
  assert.match(abaWind.detail, /needs a separate lateral load path.*900 lbf exceeds/);
  assert.equal(abaWind.link, undefined);
  assert.match(cptWind.detail, /F1 along post width · -603 lbf along width exceeds 600 lbf.*F1 along post depth · The lateral actions are within.*documented combined-load check/);
  assert.deepEqual(cptWind.link?.action, { kind: "concrete-post-base-preview", label, model: "CPT44Z", wind });
  const screenedOut = await chat(project, `${prompt} with ${actions.replace("550", "601")}`, []);
  if (screenedOut.answer?.kind !== "build") throw Error("Expected both orientations to be screened.");
  assert.equal(screenedOut.answer.value.rows?.[1].link, undefined);
  const duplicate = await chat(project, `${prompt} with 500 lbf wind lateral along post width and -200 lbf lateral along post width`, []);
  assert.match(duplicate.text, /Enter a 10-minute ASD wind case/);
  const stagedWind = (await chat(project, `Preview CPT44Z for ${label} with ${actions}`, [])).proposal!;
  assert.deepEqual(stagedWind.concreteBaseSites?.[0].wind, wind);
  const analysis = floorLoadPathAnalyses(stagedWind.project);
  const postReview = analysis.posts.find(({ postId }) => postId === end.id)!;
  const baseReview = analysis.postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const draft = createFloorPostWindDraft(stagedWind.project, postReview.id, baseReview, wind)!;
  assert.equal(stagedWind.project.floorPostConnectionEvidence?.length ?? 0, 0);
  const prepared = prepareFloorPostWindDraft(stagedWind.project, baseReview, draft)!;
  assert.equal(prepared.f1Axis, "depth");
  assert.deepEqual(prepared.cases, [{ name: "Candidate combined wind", demand: wind,
    allowable: { uplift: null, width: null, depth: null }, interaction: "unverified" }]);
  assert.equal(prepareFloorPostWindDraft(stagedWind.project, { ...baseReview, signature: "changed" }, draft), undefined);

  const first = (await chat(project, `Preview ABA44 for ${label}`, [])).proposal!;
  const post = first.project.pieces.find(({ id }) => id === end.id)!;
  const firstBase = first.project.pieces.find(({ material }) => material === aba44Standoff.material)!;
  const mid = await chat(project, prompt, [], first);
  assert.equal(mid.proposal, undefined);
  if (mid.answer?.kind !== "build") throw Error("Expected comparison alongside the preview.");
  assert.match(mid.answer.value.rows?.[0].detail ?? "", /In the current proposal/);
  assert.equal(mid.answer.value.rows?.[0].link, undefined);
  const switched = (await chat(project, `Preview CPT44Z for ${label}`, [], first)).proposal!;
  assert.equal(switched.project.pieces.length, first.project.pieces.length);
  assert.deepEqual(switched.project.pieces.find(({ id }) => id === post.id), post);
  assert.equal(switched.project.pieces.find(({ id }) => id === firstBase.id)?.material, cpt44Standoff.material);
  assert.deepEqual(switched.concreteBaseSites, first.concreteBaseSites);
  assert.equal(switched.structuralReview?.requiresReview, true);
  assert.equal(project.pieces.some(({ material }) => material === cpt44Standoff.material), false);

  const applied = await chat(first.project, prompt, []);
  if (applied.answer?.kind !== "build") throw Error("Expected occupied seat comparison.");
  assert.equal(applied.answer.value.rows?.every(({ detail, link }) => /standoff overlaps/.test(detail) && !link), true);
});

test("ABA44 gravity checks the load path through the connector and concrete transfer independently of uplift and soil", async () => {
  const { project, end, beam } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label);
  if ("problem" in trial) throw Error(trial.problem);
  const postAt = (model: Project) => floorLoadPathAnalyses(model).posts.find(({ postId }) => postId === end.id)!;
  const withGravity = (model: Project) => reviewFloorConcreteBaseGravity(model, postAt(model));
  const input: FloorConcreteBaseGravityInput = { specificGravity: 0.52, moisturePercent: 14, temperatureF: 92,
    dryServiceAndScheduleConfirmed: true, durationFactor: 1, concreteAllowableLbf: 300,
    source: "Synthetic concrete transfer design CT-2" };
  assert.equal(withGravity(project), undefined);
  assert.equal(withGravity(trial.project)?.status, "missing");
  const post = postAt(trial.project);
  assert.equal(post.baseLoad?.complete, false);
  assert.ok(post.baseLoad!.force > 300);
  const overloaded = { ...post, baseLoad: { ...post.baseLoad!, force: 6001 } };
  assert.equal(reviewFloorConcreteBaseGravity(trial.project, overloaded)?.status, "exceeded");
  const bothOverloaded = saveFloorConcreteBaseGravity(trial.project, overloaded, { ...input, concreteAllowableLbf: 5500 });
  assert.equal(reviewFloorConcreteBaseGravity(bothOverloaded, overloaded)?.allowance, 5500);
  assert.equal(reviewFloorConcreteBaseGravity(trial.project, { ...post,
    baseLoad: { ...post.baseLoad!, eccentric: true } })?.status, "unavailable");
  const permanent = reviewFloorConcreteBaseGravity(trial.project, { ...post, load: { ...post.load, livePsf: 0 } });
  assert.equal(permanent?.status, "unavailable");
  assert.match(permanent?.detail ?? "", /permanent-load/);
  const weakTransfer = saveFloorConcreteBaseGravity(trial.project, post, input);
  assert.equal(withGravity(weakTransfer)?.status, "exceeded");
  assert.equal(withGravity(weakTransfer)?.allowance, 300);
  assert.ok(validate(weakTransfer).some(({ id, detail }) => id.endsWith("/base-gravity") && /exceeds the documented concrete transfer/.test(detail)));
  const saved = saveFloorConcreteBaseGravity(weakTransfer, post, { ...input, concreteAllowableLbf: 6500 });
  assert.equal(withGravity(saved)?.allowance, 6000);
  assert.equal(withGravity(saved)?.status, "partial");

  const receiver = floorLoadPathAnalyses(saved).receivers.find(({ pieceId }) => pieceId === beam.id)!;
  const weightedBeam = saveFloorBeamEvidence(saved, receiver, { stock: "Synthetic nominal 4×4", source: "Synthetic beam B-2",
    bendingPsi: 1500, shearPsi: 175, modulusPsi: 1_600_000, weightPlf: 5 });
  const weighted = saveFloorPostEvidence(weightedBeam, postAt(weightedBeam), { stock: "Synthetic 4×4", source: "Synthetic post P-2",
    compressionPsi: 1300, stabilityPsi: 500_000, effectiveWidthIn: 11, effectiveDepthIn: 11, selfWeightLbf: 3 });
  assert.equal(postAt(weighted).baseLoad?.complete, true);
  assert.ok(postAt(weighted).baseLoad!.force > post.baseLoad!.force + 3);
  assert.equal(withGravity(weighted)?.status, "stale");
  const final = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorConcreteBaseGravity(weighted, postAt(weighted), {
    ...input, concreteAllowableLbf: 550,
  }))));
  assert.equal(withGravity(final)?.status, "within");
  assert.equal(withGravity(final)?.allowance, 550);
  assert.equal(withGravity(shift(final, trial.base.id, 1))?.status, "stale");
  const path = floorLoadPathAnalyses(final).paths.find(({ stages }) => stages.some(({ id }) => id === `post-base-gravity/${post.id}`))!;
  assert.equal(path.stages.find(({ id }) => id === `post-base-gravity/${post.id}`)?.status, "matched");
  assert.equal(path.stages.find(({ id }) => id === `footing/${post.id}`)?.status, "inputs");
  assert.match(guideMarkdown(final), /550 lbf governing compression limit/);
  const reply = await chat(final, `Check post base compression for ${label}`, []);
  assert.equal(reply.answer?.kind, "build");
  if (reply.answer?.kind !== "build") throw Error("Expected ABA44 compression check.");
  assert.deepEqual(reply.answer.value.rows?.[0].link?.action, { kind: "floor-post-loads", reviewId: post.id, connection: "base-gravity" });
});

test("CPT44Z centered compression is governed by the ICC-ES connector, wood or concrete allowance", async () => {
  const { project, end, beam } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label, cpt44Standoff);
  if ("problem" in trial) throw Error(trial.problem);
  const postAt = (model: Project) => floorLoadPathAnalyses(model).posts.find(({ postId }) => postId === end.id)!;
  const reviewAt = (model: Project) => reviewFloorConcreteBaseGravity(model, postAt(model));
  const baseInput = { specificGravity: 0.52, moisturePercent: 14, temperatureF: 92, dryServiceAndScheduleConfirmed: true,
    durationFactor: 1, concreteAllowableLbf: 600, source: "Synthetic CPT44Z compression design C-4" } as const;
  const input: FloorConcreteBaseGravityInput = { ...baseInput, model: "CPT44Z", postAllowableLbf: 300 };
  const post = postAt(trial.project);
  assert.equal(reviewAt(trial.project)?.status, "missing");
  assert.throws(() => saveFloorConcreteBaseGravity(trial.project, post, baseInput), /transfer detail for that connector/);
  assert.equal(floorConcreteBaseGravityInputSchema.safeParse({ ...input, durationFactor: 1.15 }).success, false);
  const overReport = { ...post, baseLoad: { ...post.baseLoad!, force: 9806 } };
  const reportBound = saveFloorConcreteBaseGravity(trial.project, overReport, { ...input, postAllowableLbf: 12_000, concreteAllowableLbf: 12_000 });
  assert.equal(reviewFloorConcreteBaseGravity(reportBound, overReport)?.status, "exceeded");
  assert.equal(reviewFloorConcreteBaseGravity(reportBound, overReport)?.allowance, 9805);
  const weakWood = saveFloorConcreteBaseGravity(trial.project, post, input);
  assert.match(reviewAt(weakWood)?.detail ?? "", /exceeds the documented post compression allowance/);
  assert.equal(reviewAt(weakWood)?.allowance, 300);
  const weakConcrete = saveFloorConcreteBaseGravity(weakWood, post, { ...input, postAllowableLbf: 800, concreteAllowableLbf: 325 });
  assert.match(reviewAt(weakConcrete)?.detail ?? "", /exceeds the documented concrete transfer allowance/);
  const receiver = floorLoadPathAnalyses(weakConcrete).receivers.find(({ pieceId }) => pieceId === beam.id)!;
  const weightedBeam = saveFloorBeamEvidence(weakConcrete, receiver, { stock: "Synthetic nominal 4×4", source: "Synthetic beam B-4",
    bendingPsi: 1500, shearPsi: 175, modulusPsi: 1_600_000, weightPlf: 5 });
  const weighted = saveFloorPostEvidence(weightedBeam, postAt(weightedBeam), { stock: "Synthetic 4×4", source: "Synthetic post P-4",
    compressionPsi: 1300, stabilityPsi: 500_000, effectiveWidthIn: 11, effectiveDepthIn: 11, selfWeightLbf: 3 });
  assert.equal(reviewAt(weighted)?.status, "stale");
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorConcreteBaseGravity(weighted, postAt(weighted),
    { ...input, postAllowableLbf: 550 }))));
  assert.equal(reviewAt(saved)?.status, "within");
  assert.match(guideMarkdown(saved), /550 lbf governing compression limit/);
  assert.equal(reviewAt(shift(saved, trial.base.id, 1))?.status, "stale");
  const reply = await chat(saved, `Check CPT44Z compression for ${label}`, []);
  if (reply.answer?.kind !== "build") throw Error("Expected CPT44Z compression check.");
  assert.equal(reply.answer.value.sources?.[0].url, cpt44Standoff.evaluationReport);
  assert.deepEqual(reply.answer.value.rows?.[0].link?.action, { kind: "floor-post-loads", reviewId: postAt(saved).id, connection: "base-gravity" });
});

test("foundation soil cases follow simultaneous lateral actions and use only eligible dead load for friction", async () => {
  const { project, end } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label);
  if ("problem" in trial) throw Error(trial.problem);
  const postAt = (model: Project) => floorLoadPathAnalyses(model).posts.find(({ postId }) => postId === end.id)!;
  const baseAt = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const soilAt = (model: Project) => floorFoundationSoilCases(model, postAt(model), baseAt(model))[0];
  const pad: FloorFootingInput = { widthIn: 24, lengthIn: 30, thicknessIn: 12, contactWidthIn: 4, contactLengthIn: 4,
    extraPermanentLbf: 0, concretePcf: 150, grossAllowablePsf: 1000, siteSource: "Synthetic soil report G-3", depth: { type: "interior" } };
  const measured = saveFloorFootingEvidence(trial.project, postAt(trial.project), pad);
  const action: FloorPostConnectionInput = { detail: "Designed concrete base", source: "Synthetic joint design L-1",
    cases: [{ name: "Diagonal wind", demand: { width: 120, depth: 50, uplift: 40 },
      allowable: { width: 400, depth: 300, uplift: 250 }, interaction: "linear" },
    { name: "Wind return", demand: { width: -50, depth: 0, uplift: 0 },
      allowable: { width: 400, depth: null, uplift: null }, interaction: "unverified" }] };
  const loaded = saveFloorPostConnection(measured, baseAt(measured), action);
  assert.equal(soilAt(loaded).status, "missing");
  const input: FloorFoundationSoilInput = { padAngleDeg: 90, shearHeightIn: 12, concurrentDownwardLbf: 600, otherDownwardLbf: 0,
    widthMomentLbfIn: 0, lengthMomentLbfIn: 0, padWeightFactor: 1, bearingAllowablePsf: 450,
    sliding: { method: "friction", coefficient: 0.15, deadDownwardLbf: 100 }, source: "Synthetic simultaneous soil case G-4" };
  assert.equal(floorFoundationSoilInputSchema.safeParse({ ...input, sliding: { method: "friction", coefficient: 0.15, deadDownwardLbf: 601 } }).success, false);
  const save = (basis: FloorFoundationSoilInput) => saveFloorFoundationSoil(loaded, postAt(loaded), baseAt(loaded), "Diagonal wind", basis);
  const failed = save(input);
  const soil = soilAt(failed);
  assert.equal(soil.status, "exceeded");
  assert.equal(soil.response?.grossLbf, 1310);
  assert.ok(soil.response && "pressure" in soil.response);
  assert.ok(Math.abs(soil.response.pressure.peakPsf - 349.6) < 1e-8);
  assert.equal(soil.response.slidingDemandLbf, 130);
  assert.equal(soil.response.frictionNormalLbf, 810);
  assert.equal(soil.response.slidingAllowableLbf, 121.5);
  assert.ok(validate(failed).some(({ id, detail }) => id.endsWith("/foundation-soil") && /Sliding demand exceeds/.test(detail)));

  const alternate: FloorFoundationSoilInput = { ...input, sliding: { method: "documented", allowableLbf: 140 } };
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(save(alternate))));
  assert.equal(soilAt(saved).status, "within");
  assert.equal(soilAt(save({ ...alternate, shearHeightIn: 60, bearingAllowablePsf: 5000 })).status, "partial");
  const offset = soilAt(save({ ...alternate, shearHeightIn: 200, bearingAllowablePsf: 5000 }));
  assert.equal(offset.status, "exceeded");
  assert.match(offset.detail, /passes the footing edge/);
  assert.match(guideMarkdown(saved), /130 lbf resultant shear vs 140 lbf sliding resistance/);
  const widened = saveFloorFootingEvidence(saved, postAt(saved), { ...pad, lengthIn: 32 });
  assert.equal(soilAt(widened).status, "stale");
  const changed = saveFloorPostConnection(saved, baseAt(saved), { ...action,
    cases: action.cases.map((row) => ({ ...row, demand: { ...row.demand, width: 125 } })) });
  assert.equal(soilAt(changed).status, "stale");
  const reply = await chat(saved, `Check footing sliding under ${label}`, []);
  if (reply.answer?.kind !== "build") throw Error("Expected foundation lateral comparison.");
  assert.deepEqual(reply.answer.value.rows?.[0].link?.action, { kind: "floor-post-loads", reviewId: postAt(saved).id, connection: "foundation-soil" });

  const name = "Diagonal wind";
  const strength = (model: Project) => lateralFootingStrengthReviews(model, postAt(model), baseAt(model)).find((row) => row.name === name)!;
  const ratios = { flexureRatio: 0.95, oneWayShearRatio: 0.8, punchingShearRatio: 1.05, transferRatio: 0.77,
    source: "Synthetic factored strength design F-44", confirmed: true as const };
  assert.throws(() => saveLateralFootingStrength(loaded, postAt(loaded), baseAt(loaded), name, undefined, ratios), /Open the current lateral footing case/);
  const basis = strength(saved).signature;
  const over = saveLateralFootingStrength(saved, postAt(saved), baseAt(saved), name, basis, ratios);
  assert.equal(strength(over).status, "exceeded");
  assert.equal(soilAt(over).status, "within");
  assert.ok(validate(over).some(({ id, detail }) => id.endsWith("/lateral-footing-strength") && /exceed 1.0 for two-way punching shear/.test(detail)));
  const reviewed = projectSchema.parse(JSON.parse(JSON.stringify(saveLateralFootingStrength(over, postAt(over), baseAt(over), name, basis, { ...ratios, punchingShearRatio: 0.98 }))));
  assert.equal(strength(reviewed).status, "within");
  assert.match(guideMarkdown(reviewed), /Two-way punching shear · 0.98 demand-to-capacity.*Synthetic factored strength design F-44/);
  const trace = await chat(reviewed, `Trace wind load path for ${label} in case “diagonal wind”`, []);
  if (trace.answer?.kind !== "build") throw Error("Expected case-specific load path.");
  assert.equal(trace.answer.value.rows?.length, 5);
  assert.ok(trace.answer.value.rows?.every(({ title }) => !title.includes("Wind return")));
  const pathRows = trace.answer.value.rows;
  const stage = (suffix: string) => pathRows?.find(({ title }) => title.endsWith(suffix));
  assert.match(stage("Connector and anchors")?.detail ?? "", /120 lbf.*50 lbf/);
  assert.match(stage("Factored concrete strength")?.detail ?? "", /0.98 demand-to-capacity/);
  assert.match(stage("Soil contact and sliding")?.detail ?? "", /130 lbf resultant shear vs 140 lbf/);
  assert.deepEqual(stage("Factored concrete strength")?.link?.action, { kind: "floor-post-loads", reviewId: postAt(reviewed).id,
    connection: "lateral-footing-strength", caseName: name });
  const member = (model: Project) => floorPostLateralReviews(model, postAt(model), baseAt(model)).find((row) => row.name === name)!;
  const column = { axialCompressionLbf: 560, widthMomentLbfIn: 1800, depthMomentLbfIn: -500, compressionPsi: 1250,
    stabilityPsi: 550_000, widthBendingPsi: 1100, depthBendingPsi: 950, effectiveWidthIn: 96, effectiveDepthIn: 84,
    effectiveBendingIn: 100, source: "Synthetic frame and restraint design W-4", confirmed: true as const };
  const memberBasis = member(reviewed).basis;
  const weakPost = saveFloorPostLateral(reviewed, postAt(reviewed), baseAt(reviewed), name, memberBasis, { ...column, widthMomentLbfIn: 20_000 });
  assert.equal(member(weakPost).status, "exceeded");
  assert.equal(baseAt(weakPost).cases?.find((row) => row.name === name)?.state, "within");
  const checkedPost = projectSchema.parse(JSON.parse(JSON.stringify(saveFloorPostLateral(weakPost, postAt(weakPost), baseAt(weakPost), name, memberBasis, column))));
  assert.equal(member(checkedPost).status, "within");
  assert.match(guideMarkdown(checkedPost), /NDS beam-column interaction.*Synthetic frame and restraint design W-4/);
  const withPattern = { ...column, momentPattern: { distribution: "point" as const, spanIn: 9, heightIn: 3 } };
  const modeled = saveFloorPostLateral(checkedPost, postAt(checkedPost), baseAt(checkedPost), name, memberBasis, withPattern);
  const memberResult = member(modeled);
  assert.equal(memberResult.evidence?.widthMomentLbfIn, 360);
  assert.equal(memberResult.evidence?.depthMomentLbfIn, 150);
  assert.equal(memberResult.evidence?.effectiveWidthIn, 9);
  assert.equal(memberResult.evidence?.effectiveDepthIn, 9);
  assert.equal(memberResult.status, "within");
  assert.match(guideMarkdown(modeled), /Load delivered to the upper restraint · 60 lbf along width · 25 lbf along depth/);
  const patternTrace = await chat(modeled, `Trace wind load path for ${label} in case “Diagonal wind”`, []);
  if (patternTrace.answer?.kind !== "build") throw Error("Expected the pinned post wind case trace.");
  assert.match(patternTrace.answer.value.rows?.find(({ title }) => title.endsWith("Upper restraint demand"))?.detail ?? "", /Review needed.*60 lbf.*25 lbf/);
  assert.throws(() => saveFloorPostLateral(modeled, postAt(modeled), baseAt(modeled), name, memberBasis,
    { ...withPattern, momentPattern: { distribution: "uniform", spanIn: 200 } }), /above the modeled post/);
  const reversed = saveFloorPostConnection(modeled, baseAt(modeled), { ...action,
    cases: action.cases.map((row) => row.name === name ? { ...row, demand: { ...row.demand, width: -120 } } : row) });
  assert.equal(member(reversed).status, "stale");
  assert.equal(member(reversed).patternResult, undefined);
  assert.throws(() => saveFloorPostLateral(reversed, postAt(reversed), baseAt(reversed), name, memberBasis, column), /Open the current lateral post case/);
  const movedPlane = saveFloorFoundationSoil(reviewed, postAt(reviewed), baseAt(reviewed), name, { ...alternate, shearHeightIn: 15 });
  assert.equal(strength(movedPlane).status, "stale");
  assert.throws(() => saveLateralFootingStrength(movedPlane, postAt(movedPlane), baseAt(movedPlane), name, basis, ratios), /Open the current/);
  const redesigned = saveFloorFootingEvidence(reviewed, postAt(reviewed), { ...pad, thicknessIn: 13 });
  assert.equal(strength(redesigned).status, "stale");
  assert.equal(strength(redesigned).evidence?.source, ratios.source);
});

test("bracing point reactions balance signed force and moment with either axial restraint", () => {
  const demand = { lengthIn: 120, stationIn: 35, acrossLbf: -180, alongLbf: 90, rollLbfIn: 315, outOfPlaneLbfIn: 157.5 };
  const layout = { nearIn: 5, farIn: 95, axialAt: "near" as const };
  const result = beamBracingEffects(demand, layout);
  if ("problem" in result) throw Error(result.problem);
  assert.deepEqual(result, { nearCrossLbf: -120, farCrossLbf: -60, peakShearLbf: 120, peakMomentLbfIn: 3600,
    nearAlongLbf: 90, farAlongLbf: 0, beamAxialLbf: 90 });
  assert.deepEqual(beamBracingEffects(demand, { ...layout, axialAt: "far" }), {
    ...result, nearAlongLbf: 0, farAlongLbf: 90, beamAxialLbf: -90,
  });
  assert.deepEqual(beamBracingEffects({ ...demand, stationIn: 5 }, layout), {
    ...result, nearCrossLbf: -180, farCrossLbf: 0, peakShearLbf: 0, peakMomentLbfIn: 0, beamAxialLbf: 0,
  });
  assert.ok("problem" in beamBracingEffects(demand, { ...layout, nearIn: 40 }));
  assert.ok("problem" in beamBracingEffects(demand, { ...layout, farIn: 130 }));
  assert.ok("problem" in beamBracingEffects(demand, { ...layout, farIn: 5 }));
});

test("a diagonal delivers opposite vertical forces at its pins and reverses under reversed cross load", () => {
  const geometry = { across: -0.6, down: 0.8, upperUpIn: -1.75, upperAcrossIn: 0 };
  assert.deepEqual(beamDiagonalAction(geometry, 60), { axialLbf: 100, lowerUpLbf: 80, beamUpLbf: -80, beamRollLbfIn: 105 });
  assert.deepEqual(beamDiagonalAction(geometry, -60), { axialLbf: -100, lowerUpLbf: -80, beamUpLbf: 80, beamRollLbfIn: -105 });
  assert.deepEqual(beamDiagonalAction({ ...geometry, across: 0.6 }, 60), {
    axialLbf: -100, lowerUpLbf: -80, beamUpLbf: 80, beamRollLbfIn: 105,
  });
  assert.deepEqual(beamDiagonalAction({ ...geometry, upperUpIn: 0, upperAcrossIn: -1.75 }, 60), {
    axialLbf: 100, lowerUpLbf: 80, beamUpLbf: -80, beamRollLbfIn: -140,
  });
});

test("pin-ended solid sawn brace compression checks both NDS axes and requires actual profile capacity", () => {
  const section = { lengthIn: 60, widthIn: 3.5, depthIn: 1.5, hasProfileCuts: false };
  const nds = { grade: "Synthetic sawn grade", compressionPsi: 1000, stabilityPsi: 500_000 };
  const result = beamDiagonalCompression(section, -700, nds);
  if ("problem" in result || result.slender) throw Error("Expected an applicable sawn-column check.");
  assert.equal(result.depthSlenderness, 40);
  assert.equal(result.widthSlenderness, 60 / 3.5);
  assert.ok(Math.abs(result.allowableLbf - 1267.8598466756544) < 1e-8);
  const cut = { ...section, hasProfileCuts: true };
  assert.ok("problem" in beamDiagonalCompression(cut, -700, nds));
  const trimmed = beamDiagonalCompression(cut, -700, nds, 530);
  assert.ok(!("problem" in trimmed));
  assert.equal(trimmed.allowableLbf, 530);
  const at50 = beamDiagonalCompression({ ...section, lengthIn: 75 }, -1, nds);
  const over50 = beamDiagonalCompression({ ...section, lengthIn: 75.01 }, -1, nds);
  assert.ok(!("problem" in at50) && !at50.slender);
  assert.ok(!("problem" in over50) && over50.slender && over50.allowableLbf === null);
  assert.ok("problem" in beamDiagonalCompression(section, 700, nds));
});

test("brace tension and single-row tear-out use net wood area and twice the half-stress shear planes", () => {
  const section = { stockLengthIn: 60, widthIn: 3.5, depthIn: 1.5 };
  const tension = { grade: "Synthetic sawn grade", adjustedFtPsi: 400, netAreaIn2: 4,
    rowTearOut: { adjustedFvPsi: 150, upper: { boltCount: 3, criticalShearAreaIn2: 1.5 },
      lower: { boltCount: 2, criticalShearAreaIn2: 3 } } };
  const result = beamDiagonalTension(section, 700, tension);
  assert.ok(!("problem" in result));
  assert.equal(result.grossAreaIn2, 5.25);
  assert.equal(result.netStressPsi, 175);
  assert.equal(result.allowableLbf, 1600);
  assert.equal(result.upper?.allowableLbf, 675);
  assert.equal(result.lower?.allowableLbf, 900);
  const capped = beamDiagonalTension(section, 700, tension, 1100);
  assert.ok(!("problem" in capped));
  assert.equal(capped.allowableLbf, 1100);
  assert.ok("problem" in beamDiagonalTension(section, -700, tension));
  assert.ok("problem" in beamDiagonalTension(section, 700, { ...tension, netAreaIn2: 5.5 }));
  assert.ok("problem" in beamDiagonalTension(section, 700, { ...tension, rowTearOut: {
    ...tension.rowTearOut, lower: { boltCount: 4, criticalShearAreaIn2: 22 },
  } }));
});

test("2018 NDS brace bolt layout distinguishes outright geometry violations from proportional group reductions", () => {
  const stock = { stockLengthIn: 15, widthIn: 3.5, depthIn: 1.5 };
  const layout = { boltCount: 2, diameterIn: 0.5, holeIn: 0.55, endIn: 1.75, edgeIn: 0.75, spacingIn: 1.5, fullGeometryLateralLbf: 800 };
  const tension = braceBoltLayout(stock, true, "softwood", layout);
  assert.equal(tension.factor, 0.5);
  assert.equal(tension.lateralLbf, 400);
  assert.equal(braceBoltLayout(stock, true, "hardwood", layout).factor, 0.7);
  assert.equal(braceBoltLayout(stock, false, "softwood", layout).factor, 0.75);
  assert.equal(braceBoltLayout(stock, false, "softwood", { ...layout, endIn: 2, spacingIn: 2 }).factor, 1);
  const oneBolt = braceBoltLayout(stock, true, "softwood", { ...layout, boltCount: 1, spacingIn: undefined, endIn: 3.5 });
  assert.equal(oneBolt.factor, 1);
  assert.equal(oneBolt.distances.length, 2);
  const bad = braceBoltLayout(stock, true, "softwood", { ...layout, edgeIn: 0.7, endIn: 1.7, spacingIn: 1.25, holeIn: 0.58 });
  assert.equal(bad.lateralLbf, undefined);
  assert.match(bad.problems.join(" "), /Loaded end.*Edge.*Row spacing.*Hole diametral clearance/);
  assert.match(braceBoltLayout(stock, true, "softwood", { ...layout, edgeIn: 3 }).problems.join(" "), /available brace width/);
  assert.match(braceBoltLayout(stock, true, "softwood", { ...layout, boltCount: 20 }).problems.join(" "), /available brace stock length/);
});

test("supporting wood controls shared and separate bolt groups with direction-specific NDS distances", () => {
  const stock = { stockLengthIn: 30, widthIn: 3.5, depthIn: 1.5 };
  const beam = { label: "Beam", grain: "perpendicular" as const, stockLengthIn: 40, crossSpanIn: 6, sharedAxisFits: true };
  const support = { grain: "perpendicular" as const, endIn: 1.25, edgeIn: 2, unloadedEdgeIn: 0.875, attachedFullSpacingIn: 2 };
  const brace = { boltCount: 2, diameterIn: 0.5, holeIn: 0.55, endIn: 3.5, edgeIn: 0.875, spacingIn: 1.75, fullGeometryLateralLbf: 800 };
  const shared = { ...brace, support: { group: "shared" as const, layout: support } };
  const evaluated = braceBoltLayouts(stock, 35, { species: "softwood", upper: shared }, undefined, { upper: beam, lower: beam });
  assert.ok(!("problem" in evaluated));
  assert.equal(evaluated.upper?.factor, 0.875);
  assert.equal(evaluated.upper?.support?.layout.factor, 0.625);
  assert.equal(evaluated.upper?.governingLbf, 500);
  const invalidEdge = supportBoltLayout(beam, brace, { group: "shared", layout: { ...support, edgeIn: 1.9 } });
  assert.ok(!("problem" in invalidEdge));
  assert.match(invalidEdge.layout.problems.join(" "), /Loaded edge distance/);
  assert.ok("problem" in supportBoltLayout({ ...beam, sharedAxisFits: false }, brace, shared.support));
  assert.ok("problem" in supportBoltLayout(beam, brace, { group: "shared", layout: { ...support, attachedFullSpacingIn: 1.75 } }));
  const attached = { group: "separate" as const, layout: { ...support, endIn: 1.5, attachedFullSpacingIn: undefined },
    row: { boltCount: 1, diameterIn: 0.5, holeIn: 0.55, fullGeometryLateralLbf: 500 } };
  const separate = braceBoltLayouts(stock, 35, { species: "softwood", upper: { ...brace, support: attached } },
    undefined, { upper: { ...beam, sharedAxisFits: false }, lower: beam });
  assert.ok(!("problem" in separate));
  assert.equal(separate.upper?.governingLbf, 375);
  const parallel = { ...beam, grain: "parallel" as const };
  const bearing = { grain: "parallel" as const, species: "hardwood" as const, bearing: "toward-end" as const, endIn: 1.5, edgeIn: 0.75 };
  const parallelResult = supportBoltLayout(parallel, brace, { ...attached, layout: bearing });
  assert.ok(!("problem" in parallelResult));
  assert.equal(parallelResult.layout.factor, 0.6);
  assert.ok("problem" in supportBoltLayout(beam, brace, { ...attached, layout: bearing }));
});

test("bolt group action matches 2018 NDS wood and steel table examples, then combines with geometry", () => {
  const row = { boltCount: 8, diameterIn: 1, spacingIn: 4 };
  const wood = { materials: "wood-wood" as const, shear: "single" as const, mainModulusPsi: 1_400_000, mainAreaIn2: 10,
    sideModulusPsi: 1_400_000, sideAreaIn2: 5, perBoltLbf: 200, confirmedUniformRow: true as const };
  const woodResult = boltGroupAction(row, wood);
  assert.ok(!("problem" in woodResult));
  assert.equal(woodResult.factor.toFixed(2), "0.55");
  assert.equal(woodResult.unadjustedGroupLbf, 1600);
  const steel = { ...wood, materials: "wood-metal" as const, shear: "symmetric-double" as const,
    mainAreaIn2: 5, sideModulusPsi: 30_000_000, sideAreaIn2: 5 / 12 };
  const steelResult = boltGroupAction(row, steel);
  assert.ok(!("problem" in steelResult));
  assert.equal(steelResult.factor.toFixed(2), "0.49");
  assert.ok("problem" in boltGroupAction({ ...row, diameterIn: 1.125 }, wood));
  assert.ok("problem" in boltGroupAction({ ...row, boltCount: 1 }, wood));
  const stock = { stockLengthIn: 60, widthIn: 8, depthIn: 3.5 };
  const checked = braceBoltLayout(stock, true, "softwood", { ...row, holeIn: 1.05, endIn: 3.5, edgeIn: 2, groupAction: wood });
  assert.equal(checked.factor, 0.5);
  assert.equal(checked.group?.factor, woodResult.factor);
  assert.equal(checked.lateralLbf, woodResult.fullGeometryLbf / 2);
});

test("bolt yield matches NDS reference tables for wood and steel single and double shear", () => {
  const wood = { material: "wood" as const, bearingIn: 3.5, specificGravity: 0.5, grainAngleDegrees: 0 };
  const row = { diameterIn: 0.5 };
  const input = { shear: "single" as const, main: wood, side: wood, boltYieldPsi: 45000, otherAsdFactors: 1, confirmedFit: true as const };
  const tens = (pounds: number) => Math.round(pounds / 10) * 10;
  assert.equal(tens(braceBoltYield(row, input).referenceLbf), 720);
  assert.equal(tens(braceBoltYield(row, { ...input, main: { ...wood, grainAngleDegrees: 90 },
    side: { ...wood, grainAngleDegrees: 90 } }).referenceLbf), 430);
  const steel = { ...input, main: { ...wood, bearingIn: 1.5 }, side: { material: "steel" as const, bearingIn: 0.25, bearingPsi: 87000 } };
  assert.equal(tens(braceBoltYield(row, steel).referenceLbf), 580);
  const double = { ...steel, shear: "symmetric-double" as const };
  assert.equal(braceBoltYield(row, double).referenceLbf, 1050);
  const crossed = braceBoltYield(row, { ...double, main: { ...double.main, grainAngleDegrees: 90 } });
  assert.equal(tens(crossed.referenceLbf), 470);
  assert.equal(crossed.angleFactor, 1.25);
  const thinSteel = braceBoltYield(row, { ...steel, side: { ...steel.side, bearingIn: 0.05, bearingPsi: 15000 }, otherAsdFactors: 1.6 });
  assert.equal(thinSteel.mode, "Is");
  assert.equal(thinSteel.factor, 1);
  assert.equal(thinSteel.adjustedLbf, thinSteel.referenceLbf);
  const one = braceBoltLayout({ stockLengthIn: 15, widthIn: 3.5, depthIn: 1.5 }, true, "softwood", {
    ...row, boltCount: 1, holeIn: 0.55, endIn: 1.75, edgeIn: 0.875, yieldDesign: double,
  });
  assert.equal(one.lateralLbf, 525);
  assert.equal(one.group, undefined);
});

test("a pinned-post upper reaction uses the exact simultaneous case at its modeled receiving beam", async () => {
  const fixture = workshopPostCapFixture();
  const { end, beam } = fixture;
  const { project, brace, anchor } = workshopBeamDiagonalFixture(fixture.project, beam);
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label);
  if ("problem" in trial) throw Error(trial.problem);
  const postAt = (model: Project) => floorLoadPathAnalyses(model).posts.find(({ postId }) => postId === end.id)!;
  const jointsAt = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!;
  const baseAt = (model: Project) => jointsAt(model).find(({ jointKey }) => jointKey === "base")!;
  const upperAt = (model: Project) => jointsAt(model).find(({ otherId }) => otherId === beam.id)!;
  const name = "Diagonal wind at lower pin";
  const loaded = saveFloorPostConnection(trial.project, baseAt(trial.project), { detail: "Synthetic lower pin L-9", source: "Synthetic wind case W-9",
    cases: [{ name, demand: { width: -120, depth: 50, uplift: 0 },
      allowable: { width: 400, depth: 300, uplift: null }, interaction: "linear" }] });
  const post = postAt(loaded);
  const readMember = (model: Project) => floorPostLateralReviews(model, postAt(model), baseAt(model))[0];
  const pinned = saveFloorPostLateral(loaded, post, baseAt(loaded), name, readMember(loaded).basis, {
    axialCompressionLbf: 560, widthMomentLbfIn: 1, depthMomentLbfIn: 1, compressionPsi: 1250, stabilityPsi: 550_000,
    widthBendingPsi: 1100, depthBendingPsi: 950, effectiveWidthIn: 96, effectiveDepthIn: 84, effectiveBendingIn: 100,
    momentPattern: { distribution: "uniform", spanIn: post.section!.height }, source: "Synthetic pin-ended model W-9", confirmed: true,
  });
  const upperReview = (model: Project) => reviewUpperPostRestraint(model, postAt(model), readMember(model), jointsAt(model))!;
  assert.equal(upperReview(pinned).status, "missing");
  assert.equal(upperReview(pinned).options[0].beamId, beam.id);
  const reaction = upperReview(pinned).options[0].reactionDraft!;
  assert.equal(reaction.memberCase, name);
  assert.equal(reaction.jointKey, `top/${beam.id}`);
  assert.deepEqual([reaction.width, reaction.depth], [-120, 50]);
  assert.deepEqual(prepareUpperPostReactionDraft(pinned, postAt(pinned), jointsAt(pinned), { ...reaction, width: 5 }), reaction);
  const matchingCase = { name: "Diagonal wind at upper pin", demand: { width: -120, depth: 50, uplift: 30 },
    allowable: { width: 400, depth: 300, uplift: 250 }, interaction: "linear" as const };
  const upperInput = { detail: "Synthetic designed beam restraint U-9", source: "Synthetic upper action design W-9",
    cases: [matchingCase, { ...matchingCase, name: "Reversed width", demand: { ...matchingCase.demand, width: 120 } },
      { ...matchingCase, name: "Only width", demand: { ...matchingCase.demand, depth: 0 } }] };
  const documented = saveFloorPostConnection(pinned, upperAt(pinned), upperInput);
  assert.equal(readMember(documented).status, "within");
  assert.deepEqual(upperReview(documented).options[0].cases.map(({ name }) => name), [matchingCase.name]);
  assert.equal(upperReview(documented).options[0].reactionDraft, undefined);
  assert.equal(prepareUpperPostReactionDraft(documented, postAt(documented), jointsAt(documented), reaction), undefined);
  const link = { beamId: beam.id, caseName: matchingCase.name, source: "Synthetic common ASD combination W-9", coversSameLoadCase: true as const };
  const basis = upperReview(documented).options[0].cases[0].basis;
  assert.throws(() => saveUpperPostRestraint(documented, postAt(documented), baseAt(documented), jointsAt(documented), name, basis,
    { ...link, caseName: "Reversed width" }), /current upper-restraint comparison/);
  const linked = projectSchema.parse(JSON.parse(JSON.stringify(saveUpperPostRestraint(documented, postAt(documented), baseAt(documented), jointsAt(documented), name, basis, link))));
  assert.equal(upperReview(linked).status, "within");
  assert.ok(upperReview(linked).jointLines?.some((line) => line.includes("Linear interaction 58.667%")));
  assert.match(guideMarkdown(linked), /Upper restraint at .*Synthetic common ASD combination W-9/);
  const trace = await chat(linked, `Trace wind load path for ${label} in case “${name}”`, []);
  if (trace.answer?.kind !== "build") throw Error("Expected a linked restraint stage.");
  assert.match(trace.answer.value.rows?.find(({ title }) => title.endsWith("Upper restraint demand"))?.detail ?? "", /Within recorded limits.*-120 lbf.*50 lbf/);

  const bracingAt = (model: Project) => reviewFloorBeamBracing(model, postAt(model), readMember(model), upperReview(model))!;
  const beamReview = bracingAt(linked);
  assert.equal(beamReview.status, "missing");
  assert.deepEqual(beamReview.demand, { lengthIn: 51.5, stationIn: 1.75, alongLbf: 50, acrossLbf: 120,
    rollLbfIn: -210, outOfPlaneLbfIn: 87.5 });
  assert.equal(beamReview.upliftLbf, 30);
  const tilted = { ...linked, pieces: linked.pieces.map((piece) => piece.id === end.id
    ? { ...piece, rotation: [0, 0, 0.001] as V3 } : piece) };
  const tiltedReview = reviewFloorBeamBracing(tilted, postAt(linked), readMember(linked), upperReview(linked));
  assert.ok(tiltedReview);
  assert.equal(tiltedReview.status, "unavailable");
  assert.match(tiltedReview.detail, /plumb post/);
  const braceDesign = { nearIn: 0, farIn: 51.5, axialAt: "near" as const, nearDetail: "Brace B1 and clip", farDetail: "Brace B2 and cleat",
    beamRatio: 0.75, nearRatio: 0.85, farRatio: 1, source: "Synthetic bracing calc B-9", confirmed: true as const };
  const saveBracing = (model: Project, input: Parameters<typeof saveFloorBeamBracing>[6], currentBasis = bracingAt(model).basis) =>
    saveFloorBeamBracing(model, postAt(model), baseAt(model), jointsAt(model), name, currentBasis, input);
  assert.throws(() => saveBracing(linked, { ...braceDesign, nearIn: 2 }), /distinct restraint stations/);
  const braced = projectSchema.parse(JSON.parse(JSON.stringify(saveBracing(linked, braceDesign))));
  assert.equal(bracingAt(braced).status, "within");
  assert.equal(bracingAt(saveBracing(braced, null)).status, "missing");
  assert.match(guideMarkdown(braced), /Receiving beam to bracing at .*peak bending .*30 lbf.*|Receiving beam to bracing at .*30 lbf.*peak bending/);
  const bracingTrace = await chat(braced, `Review beam bracing from ${label} in case “${name}”`, []);
  if (bracingTrace.answer?.kind !== "build") throw Error("Expected a beam bracing stage in chat.");
  assert.match(bracingTrace.answer.value.rows?.find(({ title }) => title.endsWith("Receiving beam to bracing"))?.detail ?? "",
    /Within recorded limits.*roll -210 lbf·in.*Brace B1.*Synthetic bracing calc B-9/);
  const overstressed = saveBracing(braced, { ...braceDesign, nearRatio: 1.01 });
  assert.equal(bracingAt(overstressed).status, "exceeded");
  assert.ok(validate(overstressed).some(({ id, title }) => id.endsWith("/beam-bracing") && /Beam bracing limit exceeded/.test(title)));
  const detached = saveUpperPostRestraint(braced, postAt(braced), baseAt(braced), jointsAt(braced), name, undefined, null);
  assert.equal(bracingAt(detached).status, "stale");
  assert.equal(bracingAt(detached).demand, undefined);
  assert.throws(() => saveBracing(detached, braceDesign, beamReview.basis), /current beam bracing comparison/);

  const diagonal = bracingAt(braced).diagonalOptions?.[0];
  assert.ok(diagonal);
  assert.equal(diagonal.pieceId, brace.id);
  assert.equal(diagonal.anchorId, anchor.id);
  assert.equal(diagonal.stationIn, 40.75);
  assert.ok(Math.abs(diagonal.lengthIn - 10) < 1e-9);
  const farBrace = { pieceId: brace.id, anchorId: anchor.id, mode: "tension-only" as const, memberLbf: 50, upperJointLbf: 30, lowerJointLbf: 20 };
  const braceInput = { ...braceDesign, farIn: diagonal.stationIn, farBrace };
  const checkedDiagonal = projectSchema.parse(JSON.parse(JSON.stringify(saveBracing(braced, braceInput))));
  const diagonalReview = bracingAt(checkedDiagonal);
  assert.equal(diagonalReview.status, "within");
  assert.equal(diagonalReview.diagonalChecks?.length, 1);
  assert.ok(Math.abs(diagonalReview.diagonalChecks[0].action.axialLbf - (120 * 1.75 / 40.75 / 0.6)) < 1e-9);
  assert.match(guideMarkdown(checkedDiagonal), /lbf tension at each pin.*vertical on lower support/);
  const tensionInput = { grade: "Synthetic brace grade", adjustedFtPsi: 400, netAreaIn2: 4,
    rowTearOut: { adjustedFvPsi: 20, upper: { boltCount: 2, criticalShearAreaIn2: 0.15 },
      lower: { boltCount: 2, criticalShearAreaIn2: 0.5 } } };
  const tensionDesign = { ...braceInput, farBrace: { ...farBrace, tension: tensionInput } };
  const checkedTension = projectSchema.parse(JSON.parse(JSON.stringify(saveBracing(checkedDiagonal, tensionDesign))));
  const tensionCheck = bracingAt(checkedTension).diagonalChecks?.[0];
  assert.ok(tensionCheck?.tension);
  assert.equal(tensionCheck.memberRatio, tensionCheck.action.axialLbf / 50);
  assert.equal(tensionCheck.upperRatio, tensionCheck.action.axialLbf / 6);
  assert.equal(tensionCheck.lowerRatio, tensionCheck.action.axialLbf / 20);
  assert.equal(bracingAt(checkedTension).status, "exceeded");
  assert.match(guideMarkdown(checkedTension), /Beam pin Appendix E row tear-out.*6 lbf calculated/);
  const tensionTrace = await chat(checkedTension, `Review beam bracing from ${label} in case “${name}”`, []);
  if (tensionTrace.answer?.kind !== "build") throw Error("Expected net section in the case trace.");
  assert.match(tensionTrace.answer.value.rows?.find(({ title }) => title.endsWith("Receiving beam to bracing"))?.detail ?? "",
    /Limit exceeded.*NDS 2018 net-section tension.*6 lbf calculated/);
  assert.throws(() => saveBracing(checkedTension, { ...braceInput, farBrace: { ...farBrace, tension: { ...tensionInput, netAreaIn2: 5.5 } } }),
    /exceeds the modeled gross brace section/);
  const boltLayout = { boltCount: 2, diameterIn: 0.5, holeIn: 0.55, endIn: 1.75, edgeIn: 0.875, spacingIn: 1.75, fullGeometryLateralLbf: 12 };
  const checkedBolt = projectSchema.parse(JSON.parse(JSON.stringify(saveBracing(checkedDiagonal, {
    ...braceInput, farBrace: { ...farBrace, upperJointLbf: 50, boltLayouts: { species: "softwood", upper: boltLayout } },
  }))));
  const boltCheck = bracingAt(checkedBolt).diagonalChecks?.[0];
  assert.ok(boltCheck?.boltLayouts?.upper);
  assert.equal(boltCheck.boltLayouts.upper.lateralLbf, 6);
  assert.equal(boltCheck.upperRatio, boltCheck.action.axialLbf / 6);
  assert.equal(bracingAt(checkedBolt).status, "exceeded");
  assert.match(guideMarkdown(checkedBolt), /CΔ 0.5.*6 lbf adjusted group lateral allowance/);
  const impossibleBolt = saveBracing(checkedDiagonal, { ...braceInput, farBrace: {
    ...farBrace, boltLayouts: { species: "softwood", upper: { ...boltLayout, edgeIn: 0.5 } },
  } });
  assert.equal(bracingAt(impossibleBolt).status, "exceeded");
  assert.match(bracingAt(impossibleBolt).detail, /spacing, distance, clearance or stock fit violation/);
  assert.equal(diagonal.supports.upper.grain, "perpendicular");
  assert.equal(diagonal.supports.upper.sharedAxisFits, false);
  const supportLayout = { group: "separate" as const,
    layout: { grain: "perpendicular" as const, endIn: 1.5, edgeIn: 2, unloadedEdgeIn: 0.875 },
    row: { boltCount: 1, diameterIn: 0.5, holeIn: 0.55, fullGeometryLateralLbf: 8 } };
  const checkedSupport = projectSchema.parse(JSON.parse(JSON.stringify(saveBracing(checkedDiagonal, { ...braceInput, farBrace: {
    ...farBrace, boltLayouts: { species: "softwood", upper: { ...boltLayout, fullGeometryLateralLbf: 40, support: supportLayout } },
  } }))));
  const supportCheck = bracingAt(checkedSupport).diagonalChecks?.[0];
  assert.equal(supportCheck?.boltLayouts?.upper?.support?.layout.factor, 0.75);
  assert.equal(supportCheck?.upperRatio, supportCheck!.action.axialLbf / 6);
  assert.equal(bracingAt(checkedSupport).status, "exceeded");
  assert.match(guideMarkdown(checkedSupport), /supporting member .*NDS 2018 bolt geometry.*6 lbf governing lateral allowance/);
  const groupDesign = { materials: "wood-metal" as const, shear: "symmetric-double" as const,
    mainModulusPsi: 1_400_000, mainAreaIn2: 5.25, sideModulusPsi: 30_000_000, sideAreaIn2: 1, perBoltLbf: 7,
    confirmedUniformRow: true as const };
  const { fullGeometryLateralLbf: _documented, ...boltDimensions } = boltLayout;
  const checkedGroup = projectSchema.parse(JSON.parse(JSON.stringify(saveBracing(checkedDiagonal, { ...braceInput, farBrace: {
    ...farBrace, boltLayouts: { species: "softwood", upper: { ...boltDimensions, groupAction: groupDesign, support: supportLayout } },
  } }))));
  const groupCheck = bracingAt(checkedGroup).diagonalChecks?.[0]?.boltLayouts?.upper;
  assert.ok(groupCheck?.group);
  assert.ok(groupCheck.group.factor < 1);
  assert.equal(groupCheck.governingLbf, 6);
  assert.match(guideMarkdown(checkedGroup), /NDS 2018 group action Cg/);
  assert.equal(bracingAt(checkedGroup).status, "exceeded");
  assert.throws(() => saveBracing(checkedDiagonal, { ...braceInput, farBrace: {
    ...farBrace, boltLayouts: { species: "softwood", upper: { ...boltLayout, groupAction: groupDesign } },
  } }), /documented group allowance or calculate group action/);
  const { perBoltLbf: _previousBolt, ...groupWithoutBolt } = groupDesign;
  const yieldDesign = { shear: "symmetric-double" as const, main: { material: "wood" as const, bearingIn: 1.5, specificGravity: 0.5, grainAngleDegrees: 0 },
    side: { material: "steel" as const, bearingIn: 0.25, bearingPsi: 87000 }, boltYieldPsi: 45000, otherAsdFactors: 1, confirmedFit: true as const };
  const checkedYield = projectSchema.parse(JSON.parse(JSON.stringify(saveBracing(checkedDiagonal, { ...braceInput, farBrace: {
    ...farBrace, boltLayouts: { species: "softwood", upper: { ...boltDimensions, groupAction: groupWithoutBolt, yieldDesign } },
  } }))));
  const yieldCheck = bracingAt(checkedYield).diagonalChecks?.[0]?.boltLayouts?.upper;
  assert.equal(yieldCheck?.yieldCheck?.adjustedLbf, 1050);
  assert.equal(yieldCheck?.group?.perBoltLbf, 1050);
  assert.ok(yieldCheck?.governingLbf && yieldCheck.governingLbf > 1000);
  assert.match(guideMarkdown(checkedYield), /NDS 2018 bolt yield.*1050 lbf per bolt before Cg and geometry/);
  const steelPlate = { count: 2 as const, thicknessIn: 0.25, widthIn: 4, effectiveWidthIn: 4, shearLag: 1,
    loadedEndIn: 0.75, oppositeEndIn: 1, yieldKsi: 36, tensileKsi: 58, confirmedDetail: true as const };
  const withSteelPlate = (loadedEndIn: number) => projectSchema.parse(JSON.parse(JSON.stringify(saveBracing(checkedYield, {
    ...braceInput, farBrace: { ...farBrace, boltLayouts: { species: "softwood", upper: {
      ...boltDimensions, groupAction: groupWithoutBolt, yieldDesign, steelPlate: { ...steelPlate, loadedEndIn },
    } } },
  }))));
  const steelChecked = withSteelPlate(0.75);
  assert.equal(bracingAt(steelChecked).status, "within");
  assert.equal(bracingAt(steelChecked).diagonalChecks?.[0]?.boltLayouts?.upper?.steelPlate?.allowableLbf, 25_556.25);
  assert.match(guideMarkdown(steelChecked), /AISC 360-16 ASD steel tension plate.*25556.25 lbf ASD allowance/);
  const shortPlate = withSteelPlate(0.5);
  assert.equal(bracingAt(shortPlate).status, "exceeded");
  const steelTrace = await chat(shortPlate, `Check brace steel plates for ${label} in case “${name}”`, []);
  if (steelTrace.answer?.kind !== "build") throw Error("Expected the steel connection in the case trace.");
  assert.match(steelTrace.answer.value.rows?.find(({ title }) => title.endsWith("Receiving beam to bracing"))?.detail ?? "",
    /Limit exceeded.*Steel plate loaded end distance is below the standard AISC 360-16 minimum/);
  assert.throws(() => saveBracing(checkedDiagonal, { ...braceInput, farBrace: {
    ...farBrace, boltLayouts: { species: "softwood", upper: { ...boltDimensions, groupAction: groupDesign, yieldDesign } },
  } }), /documented per-bolt allowance or bolt yield/);
  const combined = { ...farBrace, tension: tensionInput, boltLayouts: { species: "softwood" as const, upper: boltLayout } };
  assert.throws(() => saveBracing(checkedDiagonal, { ...braceInput, farBrace: {
    ...combined, boltLayouts: { species: "softwood", upper: { ...boltLayout, boltCount: 3 } },
  } }), /bolt count in the layout and tear-out checks/);
  assert.throws(() => saveBracing(checkedDiagonal, { ...braceInput, farBrace: { ...combined, tension: { ...tensionInput, netAreaIn2: 5 } } }),
    /net area exceeds the section with the beam pin hole deducted/);
  const wrongDirection = saveBracing(checkedDiagonal, { ...braceInput, farBrace: { ...farBrace, mode: "compression-only" } });
  assert.equal(bracingAt(wrongDirection).status, "exceeded");
  assert.match(bracingAt(wrongDirection).detail, /force|direction/);
  const lowCapacity = saveBracing(checkedDiagonal, { ...braceInput, farBrace: { ...farBrace, lowerJointLbf: 7 } });
  assert.equal(bracingAt(lowCapacity).status, "exceeded");
  assert.equal(bracingAt(lowCapacity).diagonalChecks?.[0].wrongSense, false);
  assert.throws(() => saveBracing(checkedDiagonal, { ...braceInput, farIn: 51.5 }), /modeled diagonal at each/);
  const properties = { grade: "Synthetic brace grade", compressionPsi: 1000, stabilityPsi: 500_000 };
  const compressionBrace = { ...farBrace, mode: "reversible" as const, compression: properties };
  assert.throws(() => saveBracing(checkedDiagonal, { ...braceInput, farBrace: compressionBrace }), /loaded in compression/);
  const checkedCompression = beamDiagonalComparison(diagonal, -12, { ...compressionBrace, memberLbf: 10 });
  assert.ok(!("problem" in checkedCompression));
  assert.equal(checkedCompression.exceeded, true);
  assert.equal(checkedCompression.compression?.allowableLbf, 10);
  const slimCompression = beamDiagonalComparison({ ...diagonal, lengthIn: 76 }, -1, compressionBrace);
  assert.ok(!("problem" in slimCompression));
  assert.equal(slimCompression.exceeded, true);
  assert.equal(slimCompression.memberRatio, null);
  const detachedAnchor = shift(checkedDiagonal, anchor.id, 20);
  assert.equal(bracingAt(detachedAnchor).status, "stale");
  assert.equal(bracingAt(detachedAnchor).diagonalChecks, undefined);

  const weaker = saveFloorPostConnection(braced, upperAt(braced), { ...upperInput,
    cases: [{ ...matchingCase, allowable: { width: 100, depth: 300, uplift: 250 } }] });
  assert.equal(readMember(weaker).status, "within");
  assert.equal(upperReview(weaker).status, "stale");
  assert.equal(bracingAt(weaker).status, "stale");
  const weakBasis = upperReview(weaker).options[0].cases[0].basis;
  const failed = saveUpperPostRestraint(weaker, postAt(weaker), baseAt(weaker), jointsAt(weaker), name, weakBasis, link);
  assert.equal(upperReview(failed).status, "exceeded");
  assert.equal(bracingAt(saveBracing(failed, braceDesign)).status, "partial");
  assert.ok(validate(failed).some(({ id, detail }) => id.endsWith("/upper-post-restraint") && /exceeds a recorded joint limit/.test(detail)));

  const listed = saveFloorPostConnection(linked, upperAt(linked), { detail: "Listed cap", source: "Synthetic listed installation C-9",
    listedCap: { model: "EPC44-16", reportRevision: floorPostCapRevision, specificGravity: 0.52,
      moisturePercent: 15, temperatureF: 90, dryServiceAndScheduleConfirmed: true },
    cases: [{ ...matchingCase, demand: { ...matchingCase.demand, uplift: 0 }, allowable: { width: null, depth: null, uplift: null }, interaction: "unverified" }] });
  const capBasis = upperReview(listed).options[0].cases[0].basis;
  const capLink = saveUpperPostRestraint(listed, postAt(listed), baseAt(listed), jointsAt(listed), name, capBasis, link);
  assert.equal(upperReview(capLink).status, "partial");
  assert.ok(upperReview(capLink).jointLines?.some((line) => line.includes("Cross-beam lateral")));

  const previousMember = readMember(linked).evidence!;
  const { basis: _basis, caseName: _caseName, upperRestraint: _link, ...memberInput } = previousMember;
  const height = postAt(linked).section!.height;
  const point = saveFloorPostLateral(linked, postAt(linked), baseAt(linked), name, readMember(linked).basis, {
    ...memberInput, momentPattern: { distribution: "point", spanIn: height, heightIn: height * 0.4 },
  });
  const rounded = saveFloorPostConnection(point, upperAt(point), { ...upperInput,
    cases: [{ ...matchingCase, demand: { width: -80, depth: 33.33, uplift: 0 },
      allowable: { width: 400, depth: 33.331, uplift: null }, interaction: "unverified" }] });
  assert.equal(upperAt(rounded).cases?.[0].state, "pending");
  const roundingBasis = upperReview(rounded).options[0].cases[0].basis;
  const checkedExact = saveUpperPostRestraint(rounded, postAt(rounded), baseAt(rounded), jointsAt(rounded), name, roundingBasis, link);
  assert.equal(upperReview(checkedExact).status, "exceeded");
});

test("footing trials resize against recorded lateral cases and keep unverified sliding allowances open", async () => {
  const { project, end } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label);
  if ("problem" in trial) throw Error(trial.problem);
  const postAt = (model: Project) => floorLoadPathAnalyses(model).posts.find(({ postId }) => postId === end.id)!;
  const baseAt = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const pad: FloorFootingInput = { widthIn: 24, lengthIn: 24, thicknessIn: 10, contactWidthIn: 4, contactLengthIn: 4,
    extraPermanentLbf: 0, concretePcf: 150, grossAllowablePsf: 1000, siteSource: "Synthetic footing and soil G-5", depth: { type: "interior" } };
  const measured = saveFloorFootingEvidence(trial.project, postAt(trial.project), pad);
  const reinforced = saveFloorFootingConcrete(measured, postAt(measured), { concretePsi: 4000, pedestalTravelIn: 8, pedestalAcrossIn: 8,
    aggregateIn: 0.75, travel: { size: "4", count: 4 }, across: { size: "4", count: 4 }, bottomLayer: "travel",
    development: { method: "documented", source: "Synthetic hook detail G-5" }, source: "Synthetic pad G-5", confirmed: true });
  const action: FloorPostConnectionInput = { detail: "Designed concrete base", source: "Synthetic wind L-5",
    cases: [{ name: "Wind width", demand: { width: 100, depth: 0, uplift: 40 },
      allowable: { width: 400, depth: null, uplift: 250 }, interaction: "linear" }] };
  const posted = saveFloorPostConnection(reinforced, baseAt(reinforced), action);
  const input: FloorFoundationSoilInput = { padAngleDeg: 0, shearHeightIn: 12, concurrentDownwardLbf: 350, otherDownwardLbf: 0,
    widthMomentLbfIn: 0, lengthMomentLbfIn: 0, padWeightFactor: 1, bearingAllowablePsf: 600,
    sliding: { method: "friction", coefficient: 0.1, deadDownwardLbf: 350 }, source: "Synthetic sliding case G-5" };
  const save = (basis: FloorFoundationSoilInput) => saveFloorFoundationSoil(posted, postAt(posted), baseAt(posted), "Wind width", basis);
  const loaded = save(input);
  const result = await chat(loaded, `Compare footing thickness for ${label}`, []);
  if (result.answer?.kind !== "build") throw Error("Expected footing thickness comparison.");
  assert.match(result.answer.value.detail, /14 in is the first thicker whole-inch option/);
  const rows = result.answer.value.rows!;
  assert.match(rows.find(({ title }) => title.startsWith("Saved 10 in · Lateral soil"))!.detail, /100 lbf resultant shear vs 81 lbf/);
  const proposed = rows.find(({ title }) => title.startsWith("Trial 14 in · Lateral soil"))!;
  assert.match(proposed.detail, /16 in from shear transfer to the soil plane.*352\.5 psf peak.*100 lbf resultant shear vs 101 lbf/);
  if (proposed.link?.action.kind !== "floor-footing-trial") throw Error("Expected reviewable footing trial.");
  const changed = saveFloorPostConnection(loaded, baseAt(loaded), { ...action,
    cases: action.cases.map((row) => ({ ...row, demand: { ...row.demand, width: 110 } })) });
  assert.equal(prepareFloorFootingTrial(changed, postAt(changed), proposed.link.action.trial), undefined);
  assert.equal(loaded.floorFootingEvidence?.[0].thicknessIn, 10);
  const documented = save({ ...input, sliding: { method: "documented", allowableLbf: 120 } });
  const preview = await chat(documented, `Preview a 14-inch footing under ${label}`, []);
  if (preview.answer?.kind !== "build") throw Error("Expected footing trial.");
  const open = preview.answer.value.rows?.find(({ title }) => title.startsWith("Trial 14 in · Lateral soil"));
  assert.match(open?.detail ?? "", /trial sliding allowance needs documentation/);
  assert.doesNotMatch(open?.detail ?? "", /120 lbf sliding resistance/);
  assert.match(preview.answer.value.detail, /Review the open lateral cases/);
  const footingStrength = lateralFootingStrengthReviews(loaded, postAt(loaded), baseAt(loaded))[0];
  const failedStrength = saveLateralFootingStrength(loaded, postAt(loaded), baseAt(loaded), "Wind width", footingStrength.signature,
    { flexureRatio: 1.12, oneWayShearRatio: 0.5, punchingShearRatio: 0.65, transferRatio: 0.73,
      source: "Synthetic factored footing case G-5", confirmed: true });
  const revise = await chat(failedStrength, `Compare footing thickness for ${label}`, []);
  if (revise.answer?.kind !== "build") throw Error("Expected footing sizing to show the factored design hold.");
  assert.match(revise.answer.value.detail, /documented lateral footing strength ratio exceeds its limit/);
  assert.ok(!revise.answer.value.rows?.some(({ title }) => title.startsWith("Trial")));
  const explicit = await chat(failedStrength, `Preview a 14-inch footing under ${label}`, []);
  if (explicit.answer?.kind !== "build") throw Error("Expected an explicit footing trial.");
  const trialStrength = explicit.answer.value.rows?.find(({ title }) => title.startsWith("Trial 14 in · Factored concrete strength"));
  assert.match(trialStrength?.detail ?? "", /Confirm factored concrete strength for the trial footing/);
  assert.doesNotMatch(trialStrength?.detail ?? "", /1.12 demand-to-capacity/);
});

test("footing sizing honors axial uplift and reopens the foundation design after a trial is adopted", async () => {
  const { project, end } = workshopPostCapFixture();
  const label = partLabel(project, end.id);
  const trial = previewConcretePostBase(project, label);
  if ("problem" in trial) throw Error(trial.problem);
  const postAt = (model: Project) => floorLoadPathAnalyses(model).posts.find(({ postId }) => postId === end.id)!;
  const baseAt = (model: Project) => floorLoadPathAnalyses(model).postConnections.get(end.id)!.find(({ jointKey }) => jointKey === "base")!;
  const pad: FloorFootingInput = { widthIn: 24, lengthIn: 24, thicknessIn: 10, contactWidthIn: 4, contactLengthIn: 4,
    extraPermanentLbf: 0, concretePcf: 150, grossAllowablePsf: 1500, siteSource: "Synthetic site F-11", depth: { type: "interior" } };
  const measured = saveFloorFootingEvidence(trial.project, postAt(trial.project), pad);
  const concrete = { concretePsi: 4000, pedestalTravelIn: 8, pedestalAcrossIn: 8, aggregateIn: 0.75,
    travel: { size: "4" as const, count: 4 }, across: { size: "4" as const, count: 4 }, bottomLayer: "travel" as const,
    development: { method: "documented" as const, source: "Synthetic hook detail F-11" }, source: "Synthetic pad F-11", confirmed: true as const };
  const reinforced = saveFloorFootingConcrete(measured, postAt(measured), concrete);
  const loaded = saveFloorPostConnection(reinforced, baseAt(reinforced), { detail: "Designed post base", source: "Synthetic joint F-11",
    cases: [{ name: "Centered design uplift", demand: { width: 0, depth: 0, uplift: 325 },
      allowable: { width: null, depth: null, uplift: 500 }, interaction: "unverified" }] });
  const weight = { method: "footing-weight" as const, widthIn: 24, lengthIn: 24, thicknessIn: 10, effectivePcf: 150, weightFactor: 0.6 };
  const saved = saveFloorFoundationUplift(loaded, baseAt(loaded), { source: "Synthetic uplift F-11", resistance: weight, designDemandLbf: 0 });
  assert.equal(reviewFloorFoundationUplift(saved, baseAt(saved)).allowance, 300);
  const result = await chat(saved, `Compare footing thickness for ${label}`, []);
  if (result.answer?.kind !== "build") throw Error("Expected footing thickness comparison.");
  assert.match(result.answer.value.detail, /11 in is the first thicker whole-inch option.*Verify foundation uplift/);
  const savedRow = result.answer.value.rows?.find(({ title }) => title === "Saved 10 in · Foundation uplift");
  assert.match(savedRow?.detail ?? "", /demand exceeds.*325 lbf.*300 lbf effective footing weight/);
  const newRow = result.answer.value.rows?.find(({ title }) => title === "Trial 11 in · Foundation uplift");
  assert.match(newRow?.detail ?? "", /Reconfirm the uplift basis.*325 lbf.*330 lbf effective footing weight/);
  if (newRow?.link?.action.kind !== "floor-footing-trial") throw Error("Expected reviewable uplift trial.");
  const suggested = newRow.link.action.trial;
  const prepared = prepareFloorFootingTrial(saved, postAt(saved), suggested);
  assert.ok(prepared);
  const adopted = saveFloorFootingTrial(saved, postAt(saved), suggested, { ...pad, ...suggested.pad, siteSource: "Synthetic adopted F-11" }, concrete);
  assert.equal(reviewFloorFoundationUplift(adopted, baseAt(adopted)).status, "stale");

  const designed = saveFloorFoundationUplift(saved, baseAt(saved), { source: "Synthetic designed foundation F-11", designDemandLbf: 0,
    resistance: { method: "documented-resistance", allowableLbf: 600 } });
  assert.equal(prepareFloorFootingTrial(designed, postAt(designed), suggested), undefined);
  const preview = await chat(designed, `Preview an 11-inch footing under ${label}`, []);
  if (preview.answer?.kind !== "build") throw Error("Expected explicit footing trial.");
  const pending = preview.answer.value.rows?.find(({ title }) => title === "Trial 11 in · Foundation uplift");
  assert.match(pending?.detail ?? "", /Reconfirm the documented foundation uplift resistance/);
  assert.doesNotMatch(pending?.detail ?? "", /600 lbf/);
  const weaker = saveFloorFoundationUplift(designed, baseAt(designed), { source: "Synthetic weak foundation F-11", designDemandLbf: 0,
    resistance: { method: "documented-resistance", allowableLbf: 310 } });
  const redesign = await chat(weaker, `Compare footing thickness for ${label}`, []);
  if (redesign.answer?.kind !== "build") throw Error("Expected footing comparison with open uplift design.");
  assert.match(redesign.answer.value.detail, /revised foundation design is needed/);
  assert.ok(!redesign.answer.value.rows?.some(({ title }) => title.startsWith("Trial")));
});

test("a move that removes an unsaved wood support opens a preview and can be restored independently", async () => {
  const { project, bearing, above, spare } = workshopSupportFixture();
  assert.ok(!validate(project).some(({ id }) => id === "floating"));
  const moved = await chat(project, "Move the selected part 10 inches along X", [bearing.id]);
  const review = moved.proposal?.structuralReview;
  assert.equal(review?.requiresReview, true);
  assert.deepEqual(review?.rows?.find(({ id }) => id === "finding/floating")?.link?.action,
    { kind: "proposal-members", memberIds: [above.id] });
  const movedSpare = await chat(project, "Move the selected part 3 inches along Z", [spare.id], moved.proposal);
  const restored = await chat(project, "Restore selected placements", [bearing.id, above.id], movedSpare.proposal);
  assert.equal(restored.project, undefined);
  assert.equal(restored.proposal?.structuralReview?.requiresReview, false);
  assert.deepEqual(restored.proposal?.project.pieces.map(({ position }) => position),
    [bearing.position, above.position, [0, 0.75, 19]]);
  assert.ok(!restored.proposal?.structuralReview?.rows?.some(({ id }) => id === "finding/floating"));
});

test("a pre-existing unsupported member does not gate unrelated moves or mask a newly unsupported member", async () => {
  const { project, bearing, above, spare } = workshopSupportFixture();
  const floating = part("Already elevated", "two-six", [8, 1.5, 5.5], [30, 10, 0], spare.stepId, spare.assembly);
  const existing = ensurePartLabels({ ...project, pieces: [floating, ...project.pieces] });
  const normal = await chat(existing, "Move the selected part 2 inches along Z", [spare.id]);
  assert.ok(normal.proposal);
  assert.equal(normal.proposal.structuralReview?.requiresReview, false);
  assert.match(normal.proposal.buildReview?.answer.detail ?? "", /existing .* remains? open/);
  const moved = await chat(existing, "Move the selected part 10 inches along X", [bearing.id]);
  assert.equal(moved.proposal?.structuralReview?.requiresReview, true);
  assert.match(moved.proposal?.structuralReview?.rows?.find(({ id }) => id === "finding/floating")?.detail ?? "", /2 wood part/);
  const scope = await chat(existing, `Is ${partLabel(existing, above.id)} adequately supported?`, [], moved.proposal);
  assert.equal(scope.answer?.kind, "build");
  if (scope.answer?.kind !== "build") throw Error("Expected a scoped structural review.");
  assert.deepEqual(scope.answer.value.rows?.find(({ id }) => id === "floating")?.link?.action,
    { kind: "proposal-members", memberIds: [floating.id, above.id] });
});

test("restoring a placement with an obstruction keeps the proposal and its structural review intact", async () => {
  const { project, bearing, spare } = workshopSupportFixture();
  const moved = await chat(project, "Move the selected part 10 inches along X", [bearing.id]);
  const addedObstruction = await chat(project, "Move the selected part 16 inches along -Z", [spare.id], moved.proposal);
  const restored = await chat(project, "Restore selected placements", [bearing.id], addedObstruction.proposal);
  assert.equal(restored.proposal, addedObstruction.proposal);
  assert.match(restored.text, /Could not restore.*blocked by a part/);
});

function sizedBeam(withBlock = false) {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const block = part("Blocking over the beam", "stud", [8, 1.5, 3.5], [0, 7.75, 0], top.stepId, top.assembly);
  const model = withBlock ? ensurePartLabels({ ...project, pieces: [...project.pieces, block] }) : project;
  const checked = saveGravityBearing(model, top.id, {
    basis: "Synthetic case including original beam weight",
    loads: [{ name: "Downward load", lbf: 500, xIn: 0, zIn: 0 }],
    twoSeat: {
      source: "Synthetic equal bearing stiffness",
      seats: [left, right].map(({ id }) => ({ supportId: id, loadedPsi: 100, supportPsi: 100 })) as [
        { supportId: string; loadedPsi: number; supportPsi: number },
        { supportId: string; loadedPsi: number; supportPsi: number },
      ],
    },
    memberDesign: { bendingPsi: 1200, shearPsi: 80, modulusPsi: 1_600_000, deflectionIn: 0.16, source: "Synthetic values" },
  }, "Storage");
  return { checked, top, block };
}

test("Workshop compares deeper catalog sections under fixed loads and moves the beam top in an unapplied proposal", async () => {
  const { checked: baseline, top } = sizedBeam();
  const cleat = part("Beam side cleat", "stud", [8, 3.5, 1.5], [0, 4.25, 1.5], top.stepId, top.assembly);
  const joined = ensurePartLabels({ ...baseline, pieces: [...baseline.pieces, cleat] });
  const fastening = addFastenerLocation(makeFastenerPlan(joined, cleat.id, top.id, { name: "Side cleat screw" }));
  fastening.locations[0].entranceLocal = [0, 0, 0.75];
  fastening.locations[0].driveLocal = [0, 0, -1];
  const checked = saveFastenerPlan(joined, fastening);
  const comparison = await chat(checked, 'Compare beam sizes for P001 in case "Storage"', []);
  assert.equal(comparison.project, undefined);
  assert.equal(comparison.proposal, undefined);
  assert.equal(comparison.answer?.kind, "build");
  if (comparison.answer?.kind !== "build") throw Error("Expected a beam comparison.");
  assert.match(comparison.answer.value.detail, /1388.4 psi peak bending/);
  assert.deepEqual(comparison.answer.value.rows?.map(({ title }) => title), [
    "2 × 8 · 7.25 in actual depth", "2 × 10 · 9.25 in actual depth", "2 × 12 · 11.25 in actual depth",
  ]);
  const display = comparison.answer.value.rows![0];
  const show = (value: number) => Number(value.toPrecision(5));
  assert.ok(display.detail.includes(`${show(10500 / (1.5 * 7.25 ** 2 / 6))} psi peak bending`));
  assert.ok(display.detail.includes(`${show(500 * 84 ** 3 / (48 * 1_600_000 * (1.5 * 7.25 ** 3 / 12)))} in flexural deflection`));
  assert.deepEqual(display.link?.action, { kind: "beam-size-preview", label: "P001", nominal: 8, caseName: "Storage" });

  const preview = await chat(checked, "Preview a 2x8 beam for P001 in case Storage", []);
  assert.equal(preview.project, undefined);
  assert.equal(preview.proposal?.blocked, undefined);
  const draft = projectSchema.parse(preview.proposal!.project);
  const replaced = draft.pieces.find(({ id }) => id === top.id)!;
  assert.equal(replaced.material, "two-eight");
  assert.deepEqual(replaced.size, [96, 7.25, 1.5]);
  assert.equal(replaced.position[1] - replaced.size[1] / 2, top.position[1] - top.size[1] / 2);
  assert.equal(checked.pieces[0].material, "two-six");
  assert.equal(inspectGravityBearing(draft, top.id, undefined, "Storage").review?.state, "stale");
  assert.ok(preview.proposal?.structuralReview?.rows?.some(({ title, detail }) => title.includes("Storage") && detail.includes("geometry or support path changed")));
  assert.ok(preview.proposal?.structuralReview?.rows?.some(({ title, detail }) => title.includes("Side cleat screw") && detail.includes("needs rechecking")));
  const alternative = await chat(checked, "Preview a 2x10 beam for P001 in case Storage", [], preview.proposal);
  assert.equal(alternative.proposal?.project.pieces.find(({ id }) => id === top.id)?.material, "two-ten");
});

test("a deeper beam proposal blocks modeled overlaps and clears after the obstruction is moved", async () => {
  const { checked, block } = sizedBeam(true);
  const preview = await chat(checked, "Preview a 2x8 beam for P001 in case Storage", []);
  assert.match(preview.proposal?.blocked ?? "", /needs clearance at P004/);
  const clear = await chat(checked, "Move the selected part 3 inches along Y", [block.id], preview.proposal);
  assert.equal(clear.proposal?.blocked, undefined);
  assert.ok(clear.proposal?.structuralReview?.rows?.some(({ title }) => title.includes("Storage")));
});

test("a changed landing diagonal is reported once and a removed comparison keeps the remaining parts inspectable", () => {
  const { project, input, upper, middle, lower, braces } = landingLateralFixture();
  const saved = saveStairLanding(project, upper.id, middle.id, lower.id, input);
  const proposed = shift(saved, braces[0].id, -3);
  const change = deckRevisionChanges(saved, proposed);
  assert.equal(change.length, 1);
  assert.equal(change[0].priority, "lost");
  assert.match(change[0].detail, /bearing route.*changed/);
  const review = proposalStructuralReview(proposalRevisionChanges(saved, proposed), validate(saved), validate(proposed));
  assert.match(review.detail, /1 deck or stair check changed/);
  assert.equal(review.rows?.filter(({ title }) => title.includes("landing")).length, 1);
  assert.deepEqual(change[0].link?.action, { kind: "deck-stair-landing", upperId: upper.id, landingId: middle.id, lowerId: lower.id });
  const removed = deckRevisionChanges(saved, { ...proposed, deckStairLandings: [] });
  assert.match(removed[0].detail, /removes this recorded comparison/);
  assert.equal(removed[0].link?.action.kind, "proposal-members");
  assert.deepEqual(deckRevisionChanges(saved, { ...saved, name: "Renamed landing" }), []);
});

test("Workshop previews a move that stales a landing review and clears the regression after an inverse move", async () => {
  const { project, input, upper, middle, lower, braces } = landingLateralFixture();
  const saved = saveStairLanding(project, upper.id, middle.id, lower.id, input);
  const result = await chat(saved, "Move the selected brace 3 inches along -Z", [braces[0].id]);
  assert.equal(result.proposal?.project.pieces.find(({ id }) => id === braces[0].id)?.position[2], -23.5);
  const corrected = await chat(saved, "Move the selected brace 3 inches along Z", [braces[0].id], result.proposal);
  assert.equal(corrected.proposal?.structuralReview?.rows?.some(({ title }) => title.includes("Intermediate landing")), false);
});

test("deck proposal links cover support changes, guard infill changes and a new stair obstruction", () => {
  const guard = deckGuardFixture();
  const savedGuard = saveDeckGuard(guard.project, guard.post.id, guard.input);
  const [changedGuard] = deckRevisionChanges(savedGuard, shift(savedGuard, guard.rim.id, 3));
  assert.equal(changedGuard.priority, "lost");
  assert.deepEqual(changedGuard.link?.action, { kind: "deck-guard", postId: guard.post.id });
  const bay = deckGuardBayFixture();
  const savedBay = saveGuardBay(bay.project, bay.upper.id, bay.input);
  const [changedBay] = deckRevisionChanges(savedBay, shift(savedBay, bay.balusters[0].id, 3));
  assert.equal(changedBay.priority, "lost");
  assert.deepEqual(changedBay.link?.action, { kind: "deck-guard-bay", topId: bay.upper.id });
  const stair = deckStairFixture();
  const savedStair = saveDeckStair(stair.project, stair.upper.id, stair.lower.id, stair.input);
  const [changedStair] = deckRevisionChanges(savedStair, { ...savedStair, pieces: [...savedStair.pieces, stair.overhead] });
  assert.equal(changedStair.priority, "exceeded");
  assert.match(changedStair.detail, /intrudes into the 80 in flight clearance/);
  assert.deepEqual(changedStair.link?.action, { kind: "deck-stair", upperId: stair.upper.id, lowerId: stair.lower.id });
});

test("the proposal keeps lost screw locations grouped and answers a selected joint from the proposal geometry", async () => {
  const { project, plan, head, receiver } = workshopScrewFixture();
  assert.equal(connectionCoverage(project).intents.find(({ planId }) => planId === plan.id)?.current, true);
  assert.deepEqual(connectionRevisionChanges(project, { ...project, name: "Renamed" }), []);
  const changed = await chat(project, "Move the selected board 3 inches along -Z", [receiver.id]);
  assert.equal(changed.project, undefined);
  assert.ok(changed.proposal);
  const group = changed.proposal.structuralReview?.rows?.find(({ id }) => id.startsWith("connection/"));
  assert.deepEqual(group?.link?.action, { kind: "proposal-members", memberIds: [head.id, receiver.id] });
  assert.match(group!.detail, /1 saved connection entry needs rechecking/);
  const checked = await chat(project, "How should I connect these?", [head.id, receiver.id], changed.proposal);
  assert.equal(checked.answer?.kind, "connection");
  assert.ok(checked.answer?.kind === "connection" && "pairs" in checked.answer.value);
  assert.equal(checked.answer.value.pairs[0].contact.state, "outside-search");
  assert.match(checked.answer.value.pairs[0].methods?.rows.find(({ id }) => id === "bearing")?.lines.join(" ") ?? "",
    /no modeled horizontal seat/);
  assert.ok(!checked.answer.value.pairs[0].methods?.rows.some(({ id }) => id === "joinery"));
  assert.match(group!.title, new RegExp(partLabel(project, receiver.id)));

  const restored = await chat(project, "Restore selected placements", [head.id, receiver.id], changed.proposal);
  assert.equal(restored.proposal?.structuralReview?.requiresReview, false);
  assert.ok(restored.proposal && connectionCoverage(restored.proposal.project).intents.find(({ planId }) => planId === plan.id)?.current);
});

test("a Workshop edit previews both screw strength regressions when only their common bearing stop moves", async () => {
  const { project, plan, other, head, receiver, stop, sideSupport, input, makeCase, otherCase } = sdwsReviewedSharedBearingFixture();
  const ownFinding = sdwsStrengthFindingId(plan.id);
  assert.equal(validate(project).some(({ id }) => id === ownFinding), false);

  const proposed = shift(project, stop.id, -1);
  const changes = proposalRevisionChanges(project, proposed);
  assert.deepEqual(changes.connections, []);
  assert.deepEqual(changes.screws.map(({ priority }) => priority), ["lost", "lost"]);
  const impact = await chat(project, "Move the selected stop 1 inch along -Z", [stop.id]);
  assert.equal(impact.project, undefined);
  assert.equal(impact.proposal?.project.pieces.find(({ id }) => id === stop.id)?.position[2], stop.position[2] - 1);
  const result = impact.proposal?.structuralReview;
  assert.match(result?.detail ?? "", /2 saved screw load comparisons need rechecking/);
  const rows = result?.rows?.filter(({ title }) => title.includes(plan.label));
  assert.equal(rows?.length, 1);
  assert.match(rows![0].detail, /Primary joint.*modeled compression bearing/);
  assert.deepEqual(rows![0].link?.action, { kind: "proposal-members", memberIds: [head.id, receiver.id, stop.id] });
  assert.ok(validate(proposed).find(({ id }) => id === ownFinding)?.pieceIds?.includes(stop.id));

  const restored = await chat(project, "Move the selected stop 1 inch along Z", [stop.id], impact.proposal);
  assert.equal(restored.proposal?.structuralReview?.rows?.some(({ id }) => id === `revision/${ownFinding}`), false);

  const peerMoved = proposalRevisionChanges(project, shift(project, sideSupport.id, -1));
  assert.match(peerMoved.screws.find(({ findingId }) => findingId === ownFinding)!.detail,
    new RegExp(`${other.label} has a stale load case on the shared bearing`));
  const overloaded = saveSdwsStrength(project, other.id, { ...input, cases: [makeCase(otherCase, 29.4, 20, 4.5)] });
  const overload = proposalRevisionChanges(project, overloaded).screws.find(({ findingId }) => findingId === ownFinding);
  assert.equal(overload?.priority, "exceeded");
  assert.match(overload?.detail ?? "", /Peak bearing pressure exceeds a documented allowable/);

  const removed = proposalRevisionChanges(project, { ...project, fastenerPlans: project.fastenerPlans.filter(({ id }) => id !== plan.id) });
  assert.match(removed.screws.find(({ findingId }) => findingId === ownFinding)!.detail, /removes the saved load comparison/);
  assert.deepEqual(proposalRevisionChanges(project, { ...project, name: "Renamed assembly" }).screws, []);
});
