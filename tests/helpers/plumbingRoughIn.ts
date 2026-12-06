import { readFileSync } from "node:fs";
import { projectSchema, uid, type Project, type V3 } from "../../src/model";
import { pipeCenterline } from "../../src/plumbingRoughIn";
import { saveRoundDuct } from "../../src/roundDuct";
import { previewWaterRun } from "../../src/wallWaterApply";
import { previewWaterStop } from "../../src/waterStopApply";
import { waterRunDraft } from "../../src/wallWaterSchema";
import { blankWaterPressure } from "../../src/waterPressureSchema";
import { saveWaterPressureTest } from "../../src/waterPressure";

export function kitchenetteWithSupplies() {
  const project = projectSchema.parse(JSON.parse(readFileSync(new URL(
    "../../public/examples/plumbing/kitchen-drain.yardwork.json", import.meta.url,
  ), "utf8")));
  const coldStop = project.waterStops![0];
  const coldRun = project.waterRuns!.find(({ id }) => id === coldStop.port.runId)!;
  const coldSource = project.waterRuns!.find(({ name }) => name === "Kitchen main")!;
  const hot = previewWaterRun(project, {
    ...waterRunDraft(coldRun), name: "Island hot PEX", start: -1.5, height: 32, reuse: false,
  });
  const hotStop = previewWaterStop(hot.project, {
    name: "Island sink hot", port: { runId: hot.run.id, end: "end" }, exposed: 3,
    trim: 0, access: 2, hose: 3, outlet: "up",
  });
  const observed = saveWaterPressureTest(hotStop.project, {
    ...blankWaterPressure(coldRun.id, "Kitchenette water test"),
    peakPsi: 120, boundaryNotes: "Recorded cold rough-in observation.",
  });
  return { project: observed, hotRun: hot.run, hotStop: hotStop.stop, coldStop, coldRun, coldSource };
}

export function addKitchenetteTradeRoutes(project: Project) {
  const hot = project.waterRuns!.find(({ name }) => name === "Island hot PEX")!;
  const pipe = project.pieces.find(({ id }) => id === hot.pipeId)!;
  const [start, end] = pipeCenterline(pipe);
  const y = (start[1] + end[1]) / 2;
  const z = (start[2] + end[2]) / 2;
  const devices = [-6, 6].map((x, index) => ({
    id: uid(), kind: "junction" as const, label: `Cable junction ${index + 1}`, position: [x, y, z] as V3,
  }));
  const circuit = { id: uid(), name: "Kitchenette" };
  const route = {
    id: uid(), label: "Kitchenette cable", circuitId: circuit.id,
    cable: "Measured cable", allowance: 0, diameter: 0.25, waypoints: [],
    endpoints: devices.map(({ id, position }) => ({ deviceId: id, position })),
  };
  const withDuct = saveRoundDuct(project, {
    name: "Kitchenette return", diameter: 4, airflow: "return",
    start: [32, 60, 72], end: [32, 60, 96], envelopeWidth: 4, stockLength: 60,
    startEngagement: 0, endEngagement: 0, jointOverlap: 0, cutLoss: 0,
  });
  const combined = projectSchema.parse({
    ...withDuct, electricalRoughIn: { devices, circuits: [circuit], routes: [route], fieldReviews: [] },
  });
  return { project: combined, hot, y, devices, route };
}
