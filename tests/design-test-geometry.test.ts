import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Vector3 } from "three";
import { aimWater, heatTransfer, runoffPath, testGeometry, ventilationHeatTransfer } from "../src/designTestGeometry";
import { defaultDesignTestSettings } from "../src/designTestSettings";
import { ductTrace, modeledRoutes, routeEffect, testFlow } from "../src/designTestScenarios";
import { savedFanAirflowRatings } from "../src/fanAirflowCatalog";
import { guideIsCurrent } from "../src/guide";
import { applyHvacLayout } from "../src/hvacLayout";
import type { HomeDepotProductDetails } from "../src/homeDepotCatalogSchema";
import { saveOpeningFlashing } from "../src/openingFlashing";
import { passesWindowOutlet, windowRainOutlets } from "../src/windowRainDrainage";
import { blank, part, projectSchema, type Piece } from "../src/model";
import { hvacWorkshop } from "./helpers/hvacWorkshop";
import { shedWithWindowDrainage, shelfWithSetupRail } from "./helpers/scenarioMilestone";

test("test tracers hit roof surfaces, drain down the pitch, and pass through a modeled opening", () => {
  const draft = blank("Roof and floor");
  const roof = part("Roof", "plywood", [48, 0.75, 36], [0, 28, 0], draft.steps[0].id, "Roof");
  roof.rotation = [0, 0, Math.PI / 6];
  const floor = part("Floor", "plywood", [64, 0.75, 48], [0, 2, 0], draft.steps[0].id, "Floor");
  const project = { ...draft, pieces: [roof, floor] };
  const geometry = testGeometry(project);
  const down = new Vector3(0, -1, 0);
  const first = geometry.cast(new Vector3(0, 65, 0), down, 65);
  assert.equal(first?.face.piece.id, roof.id);
  const { points: runoff, destination } = runoffPath(geometry, first!.point, first!.face);
  assert.deepEqual(destination, { kind: "part", piece: floor });
  assert.ok(runoff[1].x < -15 && runoff[1].y < first!.point.y);
  assert.ok(Math.abs(runoff.at(-1)!.y - 2.375) < 1e-8, "ground-level floor catches the drip");

  const openRoof = { ...roof, rectangularOpenings: [{ axis: 1 as const, center: [0, 0] as [number, number], spans: [12, 12] as [number, number] }] };
  const withOpening = testGeometry({ ...project, pieces: [openRoof, floor] });
  assert.equal(withOpening.cast(new Vector3(0, 65, 0), down, 65)?.face.piece.id, floor.id);
  assert.equal(withOpening.cast(new Vector3(13, 65, 0), down, 65)?.face.piece.id, roof.id);
  assert.equal(aimWater(withOpening, roof.id, 0, 0)[0].hit?.face.piece.id, floor.id);
  assert.equal(aimWater(withOpening, roof.id, 60, 0)[0].hit?.face.piece.id, roof.id);
});

test("heat gain and loss use selected face area and the comparison R-value", () => {
  assert.equal(heatTransfer(144 * 12, 72, 32, 8), 60);
  assert.equal(heatTransfer(144 * 12, 72, 32, 16), 30);
  assert.equal(heatTransfer(144 * 12, 72, 112, 8), -60);
  assert.equal(heatTransfer(144 * 12, 72, 72, 8), 0);
  assert.ok(Math.abs(ventilationHeatTransfer(75, 70, 35, 0) - 2_835) < 1e-9);
  assert.equal(ventilationHeatTransfer(75, 70, 35, 100), 0);
  assert.ok(Math.abs(ventilationHeatTransfer(75, 70, 35, 65) - 992.25) < 1e-9);
});

test("saved exhaust fan ratings retain published airflow and test conditions for heat calculations", () => {
  const provider = "EPA ENERGY STAR";
  const source = { provider, url: "https://data.energystar.gov/resource/8dv7-nngq.json?pd_id=2248779",
    observedAt: "2026-12-02T15:48:30Z" };
  const product: HomeDepotProductDetails = {
    internetNumber: "203258328", name: "Air King ventilation fan", url: "https://www.homedepot.com/p/203258328",
    brand: "Air King", model: "AK110LS", sources: [source], specifications: [
      { group: provider, name: "ENERGY STAR Unique ID", value: "2248779" },
      { group: provider, name: "Type", value: "Bathroom/Utility Room" },
      { group: provider, name: "Airflow 1 (cfm)", value: "110" },
      { group: provider, name: "Airflow 2 (cfm)", value: "> 110" },
      { group: provider, name: "Airflow 3 (cfm)", value: "501" },
      { group: provider, name: "Bathroom and Utility Room Airflow at 0.25 in. w.g.", value: "90.7 CFM" },
    ],
  };
  const { internetNumber, name, url } = product;
  const reference = { internetNumber, name, url, product };
  const ratings = savedFanAirflowRatings([reference]);
  assert.deepEqual(ratings.map(({ cfm }) => cfm), [110, 90.7]);
  assert.equal(ratings[1].condition, "At 0.25 in. water gauge");
  assert.equal(ratings[1].source.url, source.url);
  assert.ok(Math.abs(ventilationHeatTransfer(ratings[1].cfm, 70, 35, 0) - 3428.46) < 1e-9);
  for (const wrongUrl of [source.url.replace("2248779", "2248778"), source.url.replace("8dv7-nngq", "2te3-nmxp")]) {
    assert.deepEqual(savedFanAirflowRatings([{ ...reference, product: { ...product, sources: [{ ...source, url: wrongUrl }] } }]), []);
  }
  const specifications = product.specifications.map((spec) => spec.name === "Type" ? { ...spec, value: "Range Hood" } : spec);
  assert.deepEqual(savedFanAirflowRatings([{ ...reference, product: { ...product, specifications } }]), []);
});

test("wind and rain probes pass through open wire mesh cells", () => {
  const draft = blank("Hardware cloth");
  const screen = part("Wire mesh", "mesh", [12, 12, 0.04], [0, 7, 0], draft.steps[0].id, "Screen");
  const geometry = testGeometry({ ...draft, pieces: [screen] });
  const direction = new Vector3(0, 0, -1);
  assert.equal(geometry.cast(new Vector3(0.25, 7.25, 10), direction, 20), undefined);
  assert.equal(geometry.cast(new Vector3(0, 7.25, 10), direction, 20)?.face.piece.id, screen.id);
});

test("saved air and water routes trace their centerlines and can reverse without changing the project", () => {
  const open = (path: string) => projectSchema.parse(JSON.parse(readFileSync(
    new URL(`../public/examples/${path}`, import.meta.url), "utf8",
  )));
  for (const [trade, project] of [
    ["hvac", open("hvac/round-duct.yardwork.json")],
    ["plumbing", open("plumbing/kitchen-tee.yardwork.json")],
  ] as const) {
    const saved = JSON.stringify(project);
    const route = modeledRoutes(project, trade)[0];
    assert.ok(route?.paths[0].length >= 2);
    const forward = routeEffect(route, false, trade === "plumbing", 1)[0].points;
    const backward = routeEffect(route, true, trade === "plumbing", 1)[0].points;
    assert.deepEqual(forward, route.paths[0]);
    assert.deepEqual(backward, [...forward].reverse());
    assert.equal(JSON.stringify(project), saved);
  }
});

test("duct tracers follow connected tips and mark an open or invalid connection at the saved endpoint", () => {
  const { project, layout, main, outlet } = hvacWorkshop();
  const connected = applyHvacLayout(project, layout);
  const route = (model: typeof connected) => modeledRoutes(model, "hvac").find(({ id }) => id === main)!;
  const complete = route(connected);
  assert.equal(ductTrace(complete, false)?.connected, true);
  assert.deepEqual(ductTrace(complete, false)?.markers, []);
  assert.equal(routeEffect(complete, false, false, 1).length, 12);

  const broken = route(applyHvacLayout(project, {
    ...layout, connections: layout.connections.filter(({ run }) => run.runId !== main || run.tip !== "end"),
  }));
  assert.equal(ductTrace(broken, false)?.connected, false);
  assert.deepEqual(ductTrace(broken, false)?.markers, [broken.paths[0].at(-1)]);
  assert.equal(routeEffect(broken, false, false, 1)[0].points.at(-1), broken.paths[0].at(-1));
  assert.deepEqual(routeEffect(broken, true, false, 1), []);

  const moved = route({
    ...connected, hvacLayout: {
      ...layout, fittings: layout.fittings.map((fitting) => fitting.id === outlet.id ?
        { ...fitting, position: [55, 20, 0] } : fitting),
    },
  });
  assert.equal(moved.ductConnections?.end, "invalid");
  assert.match(ductTrace(moved, false)?.detail ?? "", /stops at the invalid end connection/);
});

test("kept scenario settings round-trip without invalidating the assembly guide", () => {
  const { project } = shelfWithSetupRail();
  const old = projectSchema.parse({ ...project, schemaVersion: project.schemaVersion - 1 });
  assert.equal(old.designTestSettings, undefined);
  const designTestSettings = { ...defaultDesignTestSettings("rain"), wind: 20, intensity: 84 };
  const restored = projectSchema.parse(JSON.parse(JSON.stringify({ ...old, designTestSettings })));
  assert.deepEqual(restored.designTestSettings, designTestSettings);
  assert.equal(guideIsCurrent(restored), true);
});

function shedRain(project: ReturnType<typeof blank>) {
  const model = testGeometry(project);
  return testFlow(model, "rain", {
    angle: 180, wind: 30, intensity: 55, targetId: "", offsetX: 0, offsetZ: 0,
  }, model, windowRainOutlets(project).bySill);
}

test("runoff reaches the next modeled surface or stops on a solid at the window outlet", () => {
  const { project, stop, sill, dripTray } = shedWithWindowDrainage();
  const open = shedRain(project);
  const blocked = shedRain({
    ...project, pieces: project.pieces.map((piece) => piece.id === stop.id
      ? { ...piece, position: [0, piece.position[1], piece.position[2]] } : piece),
  });
  for (const flow of [open, blocked]) {
    assert.equal(flow.runoffTraces.filter(({ destination }) => destination.kind === "part" && destination.piece.id === sill.id).length, 8);
    assert.equal(flow.windowTraces.length, 8);
  }
  for (const trace of open.windowTraces) {
    assert.deepEqual(trace.outcome, { kind: "part", piece: dripTray });
    assert.equal(trace.points.length, 3);
    assert.equal(trace.points[2].y, dripTray.position[1] + dripTray.size[1] / 2);
  }
  for (const trace of blocked.windowTraces) {
    assert.equal(trace.outcome.kind, "blocked");
    assert.equal(trace.outcome.kind === "blocked" && trace.outcome.piece.id, stop.id);
    assert.equal(trace.points.length, 2);
    assert.equal(trace.points[1].y, trace.points[0].y);
  }
});

test("the sill probe respects saved gaps and withholds changed framing records", () => {
  const { project } = shedWithWindowDrainage();
  const { members, measurements } = project.openingFlashings![0];
  const gapped = saveOpeningFlashing(project, members, {
    ...measurements, drainage: { kind: "gaps", centers: [2, 12.5, 23] },
  });
  const { windowTraces } = shedRain(gapped);
  assert.equal(windowTraces.length, 8);
  assert.ok(windowTraces.some(passesWindowOutlet));
  assert.ok(windowTraces.some(({ outcome }) => outcome.kind === "between-gaps"));
  const changed = { ...project, pieces: project.pieces.map((piece) => piece.id === members.sill
    ? { ...piece, size: [piece.size[0] + 1, piece.size[1], piece.size[2]] as Piece["size"] } : piece) };
  const review = windowRainOutlets(changed);
  assert.equal(review.bySill.size, 0);
  assert.equal(review.unavailable, 1);
  assert.equal(shedRain(changed).windowTraces.length, 0);
});
