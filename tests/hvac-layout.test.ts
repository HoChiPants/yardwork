import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import { guideMarkdown, shoppingCsv, validate } from "../src/engine";
import { homeDepotPurchaseNeeds } from "../src/handoffPurchases";
import { applyHvacLayout, hvacFieldReviews, hvacMaterialRows, reviewHvacLayout } from "../src/hvacLayout";
import { hvacRoughInRecords } from "../src/hvacRoughInAdapter";
import { blank, projectSchema, uid, type V3 } from "../src/model";
import { readProjectImports } from "../src/projectImport";
import { removeRoundDuct, roundDuctPurchaseCount, roundDuctTakeoff } from "../src/roundDuct";
import { roundDuctStock } from "../src/roundDuctReference";
import { reviewRoughIn, roughInKey } from "../src/roughIn";
import { projectRoughInRecords } from "../src/roughInRecords";
import { previewRoundDuctSeal, reviewRoundDuctSeal, saveRoundDuctSeal } from "../src/roundDuctSeal";

import { hvacWorkshop } from "./helpers/hvacWorkshop";

test("historical six-inch studies import with their measured cuts, signatures and exact stock counts intact", async () => {
  const filename = "round-duct.yardwork.json";
  const raw = readFileSync(new URL(`../public/examples/hvac/${filename}`, import.meta.url));
  const { candidates, issues } = await readProjectImports([new File([new Uint8Array(raw)], filename)]);
  assert.deepEqual(issues, []);
  const project = candidates[0].project;
  const { reviews } = roundDuctTakeoff(project);
  assert.deepEqual(reviews[0].cuts?.map(({ length }) => length), [60, 25]);
  assert.equal(roundDuctPurchaseCount(project), 2);
  assert.deepEqual(hvacRoughInRecords(project).map(({ trade }) => trade), ["hvac", "hvac"]);
  assert.deepEqual(hvacMaterialRows(project), []);
  assert.doesNotMatch(guideMarkdown(project), /HVAC duct layout and pre-concealment review/);
});

test("explicit supply tee and return network round-trip with matching takeoff, guide and shared-view records", async () => {
  const { project, layout, tee, trunk, returnRun } = hvacWorkshop();
  const saved = applyHvacLayout(project, layout, "Checked collar tips against site marks.");
  const review = reviewHvacLayout(saved);
  assert.equal(review.connections.length, 8);
  assert.deepEqual(review.findings, []);
  assert.equal(roundDuctPurchaseCount(saved), 3);
  assert.equal(homeDepotPurchaseNeeds(saved).find(({ id }) => id === roundDuctStock.id)?.missing, 3);
  assert.deepEqual(roundDuctTakeoff(saved).endSchedules.get(trunk)?.cuts[0].ends, ["plain", "crimped"]);
  assert.equal(roundDuctTakeoff(saved).reviews.find(({ id }) => id === returnRun)?.cuts, undefined);
  assert.ok(hvacMaterialRows(saved).some(({ label, quantity }) => label === "8 in round duct · return" && quantity === 40 / 12));
  assert.match(shoppingCsv(saved), /"6 in round tee · supply","","1","each"/);
  assert.match(shoppingCsv(saved), /"8 in round duct · return","","3\.3333","linear ft"/);
  const markdown = guideMarkdown(saved);
  assert.match(markdown, /HVAC duct layout and pre-concealment review/);
  assert.match(markdown, /North branch \(start\) to Supply tee \(branch\)/);
  assert.match(markdown, /Before concealment/);
  const records = hvacRoughInRecords(saved);
  assert.deepEqual(records.find(({ id }) => id === trunk)?.geometry[0], { kind: "centerline", points: [[0, 20, 0], [21, 20, 0]] });
  assert.deepEqual(records.find(({ id }) => id === tee.id)?.geometry.find((shape) => shape.kind === "box")?.size, [10, 10, 6]);
  assert.ok(records.every(({ findings }) => !findings.length));
  const { candidates } = await readProjectImports([new File([JSON.stringify(saved)], "connected.yardwork.json")]);
  const imported = candidates[0].project;
  assert.notEqual(imported.id, saved.id);
  assert.deepEqual(imported.hvacLayout, saved.hvacLayout);
  assert.deepEqual(hvacRoughInRecords(imported), records);
  assert.equal(hvacFieldReviews(imported)[0].current, true);
  assert.equal(previewRoundDuctSeal(saved, { jointCircumference: 18, fittingSeams: 6, reinforcedSeams: 0, coveragePerTube: 180 }).joints, 6);
});

test("moves, connection edits, missing endpoints and branch clearance rebuild findings and retain field history", () => {
  const { project, layout, joist, tee, main, outlet } = hvacWorkshop();
  const saved = applyHvacLayout(project, layout, "Confirmed centerline marks.");
  const moved = { ...saved, pieces: [{ ...joist, position: [26, 20, 0] as V3 }] };
  const blocking = hvacRoughInRecords(moved).find(({ id }) => id === tee.id)!;
  assert.ok(blocking.findings.some(({ severity, detail }) => severity === "unresolved" && detail.includes("modeled solid")));
  assert.ok(blocking.findings.some(({ detail }) => detail.includes("changed mounting reference")));
  assert.deepEqual(blocking.partIds, [joist.id]);
  assert.ok(validate(moved).some(({ hvacRecordId, pieceId }) => hvacRecordId === tee.id && pieceId === joist.id));
  assert.equal(hvacFieldReviews(moved)[0].current, false);
  assert.equal(hvacFieldReviews(saved)[0].current, true);
  const removed = removeRoundDuct(saved, main);
  assert.ok(reviewHvacLayout(removed).findings.some(({ detail }) => detail.includes("saved duct tip or fitting port is missing")));
  const disconnected = applyHvacLayout(saved, { ...layout,
    connections: layout.connections.filter(({ fittingId }) => fittingId !== outlet.id),
  });
  assert.match(guideMarkdown(disconnected), /East boot has an open face port/);
  const wrong = applyHvacLayout(saved, { ...layout, fittings: layout.fittings.map((fitting) =>
    fitting.id === outlet.id ? { ...fitting, airflow: "return", diameter: 4, forward: "+X" } : fitting) });
  assert.match(guideMarkdown(wrong), /diameters differ.*same supply or return service.*must point toward each other/);
  assert.equal(wrong.hvacLayout?.fieldReviews?.length, 1);
  assert.equal(projectSchema.safeParse({ ...saved,
    hvacLayout: { ...layout, connections: [...layout.connections, layout.connections[0]] },
  }).success, false);
  const seal = saveRoundDuctSeal(saved, { jointCircumference: 18, fittingSeams: 6, reinforcedSeams: 0, coveragePerTube: 180 });
  assert.match(reviewRoundDuctSeal(applyHvacLayout(seal, disconnected.hvacLayout!))?.issue ?? "", /geometry changed/);
});

test("Workshop routes recognized layout requests to the typed HVAC tool", () => {
  const question = buildQuestion("Review my HVAC duct layout");
  assert.equal(question?.kind, "hvac-layout");
  assert.deepEqual(answerBuildQuestion(blank("Workshop"), question!, []).link?.action, { kind: "hvac-layout" });
  assert.equal(buildQuestion("Plan an 8 in round duct run")?.kind, "round-duct");
  assert.equal(buildQuestion("Size my ductwork and choose equipment"), null);
});


test("the main app reports HVAC clashes with modeled PEX and cable routes and clears them after a move", () => {
  const project = projectSchema.parse(JSON.parse(readFileSync(new URL(
    "../public/examples/plumbing/kitchen-tee.yardwork.json", import.meta.url,
  ), "utf8")));
  const pipe = projectRoughInRecords(project).find(({ id }) => id.startsWith("pex/"))!;
  const span = pipe.geometry.find((shape) => shape.kind === "centerline");
  assert.ok(span?.kind === "centerline", "The kitchenette PEX run should expose a centerline.");
  const [start, end] = span.points;
  const middle = start.map((value, index) => (value + end[index]) / 2) as V3;
  const pipeAxis = start.findIndex((value, index) => Math.abs(end[index] - value) > 1);
  assert.notEqual(pipeAxis, -1);
  const ductAxis = (pipeAxis + 1) % 3;
  const cableAxis = (pipeAxis + 2) % 3;
  const offset = (point: V3, axis: number, distance: number): V3 =>
    point.map((value, index) => index === axis ? value + distance : value) as V3;
  const cableMiddle = offset(middle, ductAxis, 12);
  const a = offset(cableMiddle, cableAxis, -12), b = offset(cableMiddle, cableAxis, 12);
  const first = uid(), last = uid(), circuit = uid(), cableId = uid(), ductId = uid();
  project.electricalRoughIn = {
    devices: [
      { id: first, label: "First outlet", kind: "receptacle", position: a },
      { id: last, label: "Second outlet", kind: "receptacle", position: b },
    ],
    circuits: [{ id: circuit, name: "Kitchenette outlets" }],
    routes: [{
      id: cableId, label: "Outlet cable", circuitId: circuit, cable: "Entered cable designation", allowance: 0,
      endpoints: [{ deviceId: first, position: a }, { deviceId: last, position: b }], waypoints: [],
    }],
    fieldReviews: [],
  };
  const input = {
    name: "Kitchenette supply", diameter: 8 as const, envelopeWidth: 8,
    start: offset(middle, ductAxis, -24), end: offset(middle, ductAxis, 24),
    stockLength: 60, startEngagement: 0, endEngagement: 0, jointOverlap: 0, cutLoss: 0,
  };
  project.roundDuctRuns = [{ id: ductId, input }];
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  const records = projectRoughInRecords(reopened);
  assert.equal(new Set(records.map(roughInKey)).size, records.length);
  const findings = reviewRoughIn(records).filter(({ routeKeys }) => routeKeys.length > 1 && routeKeys.includes(`hvac:${ductId}`));
  assert.ok(findings.some(({ routeKeys }) => routeKeys.includes(roughInKey(pipe))));
  assert.ok(findings.some(({ routeKeys }) => routeKeys.includes(`electrical:${cableId}`)));
  assert.match(guideMarkdown(reopened), /Outlet cable.*Kitchenette supply/);

  reopened.roundDuctRuns = [{ id: ductId, input: {
    ...input, start: offset(input.start, cableAxis, 120), end: offset(input.end, cableAxis, 120),
  } }];
  assert.ok(!reviewRoughIn(projectRoughInRecords(reopened))
    .some(({ routeKeys }) => routeKeys.length > 1 && routeKeys.includes(`hvac:${ductId}`)));
});
