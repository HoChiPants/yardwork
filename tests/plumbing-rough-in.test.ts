import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { guideMarkdown, shoppingCsv, validate } from "../src/engine";
import { generateBuildGuide, guideIsCurrent } from "../src/guide";
import { part, projectSchema, uid, type V3 } from "../src/model";
import { fittedDrainOutlet, plumbingAnchor, plumbingMaterialLines, previewPlumbingFixture, reviewPlumbingFixture } from "../src/plumbingRoughIn";
import { plumbingRoughInRecords } from "../src/plumbingRoughInAdapter";
import type { PlumbingFixtureInput } from "../src/plumbingRoughInSchema";
import { projectRoughInRecords, roughInOverlapGuideLines } from "../src/roughInRecords";
import { reviewRoughIn } from "../src/roughIn";
import { readProjectImports } from "../src/projectImport";
import { reviewSinkDrain } from "../src/sinkDrain";
import { removeWaterStop } from "../src/waterStops";
import { reviewWaterPressure } from "../src/waterPressure";
import { addKitchenetteTradeRoutes, kitchenetteWithSupplies } from "./helpers/plumbingRoughIn";

function fixtureDraft() {
  const { project, hotRun, hotStop, coldStop, coldSource } = kitchenetteWithSupplies();
  const sink = project.sinkDrains![0];
  const start = fittedDrainOutlet(project, sink.id)!;
  const cabinet = project.pieces.find(({ name }) => name === "Cabinet right side")!;
  const drainAt = (distance: number): V3 => [start[0], start[1] - distance / 48, start[2] + distance];
  const draft: PlumbingFixtureInput = {
    name: "Kitchenette sink",
    hot: { fixtureEnd: { kind: "stop", stopId: hotStop.id }, source: { runId: hotRun.id, end: "start" } },
    cold: { fixtureEnd: { kind: "stop", stopId: coldStop.id }, source: { runId: coldSource.id, end: "start" } },
    sinkDrainId: sink.id,
    gravity: {
      start: "wall-stub", size: "1½ in PVC", outsideDiameter: 1.9, designSlope: 0.25,
      waypoints: [
        { id: uid(), point: start, anchor: plumbingAnchor(cabinet) },
        { id: uid(), point: drainAt(12), fitting: "Sanitary tee", vent: true },
        { id: uid(), point: drainAt(24), fitting: "Stack adapter" },
      ],
    },
  };
  return { project, draft, cabinet, sink, coldStop };
}

test("a saved exact faucet model checks measured mounting limits and carries the checks into the guide", () => {
  const { project, draft } = fixtureDraft();
  const url = "https://www.homedepot.com/p/311445581";
  const documentUrl = "https://assets.moen.com/shared/docs/product-specifications/87233sp.pdf";
  const reference = {
    internetNumber: "311445581", url, name: "Moen Adler pull-down kitchen faucet",
    product: { internetNumber: "311445581", url, name: "Moen Adler pull-down kitchen faucet", model: "87233SRS",
      specifications: [], sources: [{ url: documentUrl, provider: "Moen", observedAt: "2026-12-02T14:00:00Z" }],
      fixtureMounting: { documentUrl, deckThicknessMax: 2.5, holeDiameterMin: 1.5, holeCounts: [1, 3], supplyConnection: "3/8 in compression" } },
  };
  const withReference = projectSchema.parse({ ...project, homeDepotReferences: [reference] });
  const catalog = { internetNumber: reference.internetNumber, model: reference.product.model, deckThickness: 2.5, holeDiameter: 1.25, holeCount: 2 };
  const preview = previewPlumbingFixture(withReference, { ...draft, catalog });
  assert.deepEqual(preview.review.catalog.checks.map(({ pass }) => pass), [true, false, false]);
  assert.deepEqual(preview.project.pieces, withReference.pieces);
  assert.ok(preview.review.findings.some(({ id }) => id === "catalog-mounting"));
  const guide = generateBuildGuide(preview.project);
  assert.ok(guideIsCurrent(guide));
  assert.match(guideMarkdown(guide), /Fixture rough-in · Kitchenette sink[\s\S]*Model 87233SRS[\s\S]*Mounting hole diameter · 1\.25 in · drawing 1\.5 in min · outside limit/);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(guide)));
  assert.deepEqual(reopened.plumbingFixture?.catalog, catalog);
  assert.ok(guideIsCurrent(reopened));
  const orphaned = { ...reopened, homeDepotReferences: [] };
  assert.ok(!guideIsCurrent(orphaned));
  assert.ok(reviewPlumbingFixture(orphaned, reopened.plumbingFixture!).findings.some(({ id }) => id === "catalog-fixture-missing"));
  const corrected = previewPlumbingFixture(reopened, { ...draft, catalog: { ...catalog, holeDiameter: 1.5, holeCount: 3 } });
  assert.deepEqual(corrected.review.catalog.checks.map(({ pass }) => pass), [true, true, true]);
  assert.deepEqual(corrected.project.pieces, reopened.pieces);
});

test("traces a supplied kitchenette, measures a vented drain, and round-trips the guide and quantities", async () => {
  const { project, draft, sink } = fixtureDraft();
  const measuredIds = draft.gravity!.waypoints.map(({ id }) => id);
  const saved = previewPlumbingFixture(project, draft, { measuredIds, notes: "Surveyed to the stack center." });
  assert.equal(project.plumbingFixture, undefined);
  assert.deepEqual(saved.review.hot.path, ["Island hot PEX"]);
  assert.deepEqual(saved.review.cold.path, ["Island feed", "Kitchen main"]);
  assert.equal(saved.review.cold.group.length, 3);
  assert.equal(saved.review.cold.openEnds.length, 1);
  assert.equal(saved.review.cold.pressure[0].review.stale, false);
  assert.equal(saved.review.hot.findings.length, 0);
  assert.ok(saved.review.gravity?.segments.every(({ fall, slope }) => fall === 0.25 && slope === 0.25));
  assert.deepEqual(saved.review.gravity?.findings.map(({ id }) => id), ["fitting-geometry"]);
  const rounded = structuredClone(draft);
  for (const waypoint of rounded.gravity!.waypoints)
    waypoint.point = waypoint.point.map((coordinate) => Number(coordinate.toFixed(5))) as V3;
  assert.deepEqual(previewPlumbingFixture(project, rounded, { measuredIds, notes: "" }).review.gravity?.findings
    .map(({ id }) => id), ["fitting-geometry"]);
  const differentStart = previewPlumbingFixture(project, { ...draft, gravity: { ...draft.gravity!, start: "trap-outlet" } });
  assert.ok(differentStart.review.gravity?.findings.some(({ id }) => id === "sink-mate"));
  assert.ok(reviewSinkDrain(saved.project, sink).layout);
  const ready = generateBuildGuide(saved.project);
  assert.ok(guideIsCurrent(ready));
  assert.ok(ready.steps.some(({ title }) => title === "Review fixture rough-in before concealment"));
  const imported = await readProjectImports([new File([JSON.stringify(ready)], "kitchenette.json")]);
  assert.equal(imported.issues.length, 0);
  const reopened = imported.candidates[0].project;
  assert.deepEqual(reopened.plumbingFixture, saved.record);
  assert.equal(reviewPlumbingFixture(reopened, reopened.plumbingFixture!).gravity?.currentMeasurements.size, 3);
  assert.deepEqual(plumbingRoughInRecords(reopened), plumbingRoughInRecords(saved.project));
  const rows = plumbingRoughInRecords(reopened);
  const drain = rows.find(({ id }) => id === `fixture/${saved.record.id}`)!;
  assert.equal(drain.trade, "plumbing");
  assert.deepEqual(drain.geometry[0], { kind: "centerline", points: draft.gravity!.waypoints.map(({ point }) => point), diameter: 1.9 });
  assert.ok(drain.partIds.includes(sink.tubeId));
  assert.ok(rows.some(({ label }) => label === "Hot · Island hot PEX"));
  assert.match(plumbingMaterialLines(reopened).join("\n"), /24\.005 in[\s\S]*Sanitary tee · 1[\s\S]*Stack adapter · 1/);
  assert.match(shoppingCsv(reopened), /1½ in PVC downstream drain pipe[^\r\n]*24\.005/);
  assert.match(guideMarkdown(reopened), /Fixture rough-in · Kitchenette sink[\s\S]*24\.005 in[\s\S]*Before concealment/);
  const question = buildQuestion("Review the fixture rough-in");
  assert.deepEqual(question, { kind: "plumbing-rough-in" });
  assert.equal(answerBuildQuestion(reopened, question!, validate(reopened)).link?.action.kind, "plumbing-rough-in");
});

test("separates reverse and insufficient fall, refreshes collision and anchor findings, and preserves observations", () => {
  const { project, draft, cabinet } = fixtureDraft();
  const ids = draft.gravity!.waypoints.map(({ id }) => id);
  const saved = previewPlumbingFixture(project, draft, { measuredIds: ids, notes: "Original coordinates" });
  const revised = structuredClone(draft);
  const route = revised.gravity!;
  route.waypoints[1].point[1] = route.waypoints[0].point[1] + 0.25;
  route.waypoints[2].point[1] = route.waypoints[1].point[1] - 0.125;
  const preview = previewPlumbingFixture(saved.project, revised);
  assert.deepEqual(preview.record.observations, saved.record.observations);
  assert.ok(preview.review.gravity?.findings.some(({ id }) => id.startsWith("reverse-")));
  assert.ok(preview.review.gravity?.findings.some(({ id }) => id.startsWith("slope-")));
  assert.equal(preview.review.gravity?.currentMeasurements.size, 0);
  const [, y, z] = route.waypoints[1].point;
  const moved = projectSchema.parse({ ...saved.project, pieces: saved.project.pieces.map((p) =>
    p.id === cabinet.id ? { ...p, position: [4, y, z] } : p) });
  const review = reviewPlumbingFixture(moved, moved.plumbingFixture!);
  assert.ok(review.gravity?.findings.some(({ id, pieceIds }) => id.startsWith("obstruction-") && pieceIds?.includes(cabinet.id)));
  assert.ok(review.gravity?.findings.some(({ id, pieceIds }) => id.startsWith("anchor-") && pieceIds?.includes(cabinet.id)));
  assert.deepEqual(moved.plumbingFixture?.observations, saved.record.observations);
  assert.ok(validate(moved).some(({ id, pieceId }) => id.includes("obstruction-") && pieceId === cabinet.id));
  assert.doesNotMatch(plumbingRoughInRecords(saved.project).flatMap(({ findings }) => findings.map(({ id }) => id)).join(" "), /obstruction-/);
});

test("keeps pressure history when a stop disconnects and distinguishes a proposed penetration from modeled clearance", () => {
  const { project, draft, coldStop } = fixtureDraft();
  const saved = previewPlumbingFixture(project, draft);
  const disconnected = removeWaterStop(saved.project, coldStop);
  const review = reviewPlumbingFixture(disconnected, disconnected.plumbingFixture!);
  assert.ok(review.cold.findings.some(({ title }) => title.includes("Fixture end disconnected")));
  const [testRecord] = disconnected.waterPressureTests!;
  assert.equal(testRecord.peakPsi, 120);
  assert.ok(reviewWaterPressure(disconnected, testRecord).stale);
  assert.ok(review.cold.findings.some(({ title }) => title.includes("Pressure-test review outdated")));
  const unassigned = previewPlumbingFixture(saved.project, { ...draft, hot: {}, cold: {} });
  assert.ok(!unassigned.review.findings.some(({ id }) => id.endsWith("missing-run")));
  const mergedSupplies = previewPlumbingFixture(saved.project, { ...draft, hot: draft.cold });
  assert.ok(mergedSupplies.review.findings.some(({ id }) => id === "supplies-crossed"));

  const { waypoints } = draft.gravity!;
  const middle = waypoints[1].point;
  const stud = part("Test rough-in stud", "hd-spf-2x4-10", [1.5, 40, 3.5], [middle[0], 20, middle[2] + 6],
    project.steps[0].id, "Wall 1", [0, Math.PI / 2, 0]);
  const blocked = {
    ...saved.project, pieces: [...saved.project.pieces, stud],
    sections: saved.project.sections.map((s, i) => i ? s : { ...s, pieceIds: [...s.pieceIds, stud.id] }),
  };
  const obstructed = reviewPlumbingFixture(blocked, saved.record);
  assert.ok(obstructed.gravity?.findings.some(({ id }) => id.startsWith("penetration-") && id.endsWith(stud.id)));
  const opened = { ...blocked, pieces: blocked.pieces.map((piece) => piece.id === stud.id ? {
    ...piece, roundOpenings: [{ axis: 0 as const, diameter: 2.9, center: [middle[1] - 20 - 6 / 48, 0] as [number, number] }],
  } : piece) };
  assert.ok(!reviewPlumbingFixture(opened, saved.record).gravity?.findings.some(({ pieceIds }) => pieceIds?.includes(stud.id)));
  const invalid = structuredClone(draft);
  invalid.gravity!.waypoints[1].point = invalid.gravity!.waypoints[0].point;
  assert.throws(() => previewPlumbingFixture(project, invalid), /nonzero length/);
});

test("the main Workshop combines the three trades and clears a cable-to-PEX clash after a route revision", () => {
  const { project, draft } = fixtureDraft();
  const { project: combined, hot, y, devices, route } = addKitchenetteTradeRoutes(previewPlumbingFixture(project, draft).project);
  const records = projectRoughInRecords(combined);
  assert.deepEqual(new Set(records.map(({ trade }) => trade)), new Set(["electrical", "plumbing", "hvac"]));
  const clashFor = (value: typeof combined) => reviewRoughIn(projectRoughInRecords(value)).find(({ routeKeys }) =>
    routeKeys.includes(`electrical:${route.id}`) && routeKeys.includes(`plumbing:pex/${hot.id}`));
  assert.ok(clashFor(combined)?.partIds?.includes(hot.pipeId));
  assert.ok(roughInOverlapGuideLines(combined).some((line) => /Kitchenette cable.*Hot · Island hot PEX/.test(line)));
  const adjusted = projectSchema.parse({
    ...combined,
    electricalRoughIn: {
      ...combined.electricalRoughIn,
      devices: devices.map((device) => ({ ...device, position: [device.position[0], y + 24, device.position[2]] })),
      routes: [{ ...route, endpoints: route.endpoints.map((endpoint) => ({
        ...endpoint, position: [endpoint.position[0], y + 24, endpoint.position[2]],
      })) }],
    },
  });
  assert.equal(clashFor(adjusted), undefined);
  assert.equal(clashFor(projectSchema.parse(JSON.parse(JSON.stringify(adjusted)))), undefined);
  assert.match(guideMarkdown(adjusted), /Fixture rough-in · Kitchenette sink/);
});
