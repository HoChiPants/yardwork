import { hvacAnchorPose } from "../../src/hvacLayout";
import type { HvacFitting, HvacLayout } from "../../src/hvacLayoutSchema";
import { blank, part, uid, type V3 } from "../../src/model";
import { saveRoundDuct } from "../../src/roundDuct";

export function hvacWorkshop() {
  let project = blank("Framed workshop HVAC");
  const joist = part("Workshop joist", "hd-spf-2x6-8", [1.5, 5.5, 48], [26, 40, 0], project.steps[0].id, "Floor");
  project.pieces = [joist];
  const pipe = (name: string, start: V3, end: V3, diameter: 6 | 8 = 6) => {
    project = saveRoundDuct(project, {
      name, start, end, diameter, airflow: diameter === 8 ? "return" : "supply", envelopeWidth: diameter,
      stockLength: 60, startEngagement: 1, endEngagement: 1, jointOverlap: 1, cutLoss: 0.125,
    });
    return project.roundDuctRuns!.at(-1)!.id;
  };
  const base = { airflow: "supply", diameter: 6, forward: "+X", up: "+Y", width: 6, height: 6, depth: 5 } as const;
  const collar: HvacFitting = { ...base, id: uid(), kind: "collar", name: "Supply collar", position: [0, 20, 0], face: "crimped" };
  const tee: HvacFitting = { ...base, id: uid(), kind: "tee", name: "Supply tee", position: [26, 20, 0], up: "+Z",
    length: 10, depth: 7, inlet: "plain", outlet: "crimped", branch: "crimped", anchor: hvacAnchorPose(joist) };
  const outlet: HvacFitting = { ...base, id: uid(), kind: "terminal", name: "East boot", position: [54, 20, 0], forward: "-X", face: "plain" };
  const branch: HvacFitting = { ...base, id: uid(), kind: "terminal", name: "North boot", position: [26, 20, 30], forward: "-Z", face: "plain" };
  const returnCollar: HvacFitting = { ...collar, id: uid(), name: "Return collar", airflow: "return", diameter: 8,
    width: 8, height: 8, position: [0, 20, -30] };
  const returnTerminal: HvacFitting = { ...outlet, id: uid(), name: "Return grille", airflow: "return", diameter: 8,
    width: 8, height: 8, position: [40, 20, -30] };
  const trunk = pipe("Supply trunk", collar.position, [21, 20, 0]);
  const main = pipe("East branch", [31, 20, 0], outlet.position);
  const fork = pipe("North branch", [26, 20, 7], branch.position);
  const returnRun = pipe("Return run", returnCollar.position, returnTerminal.position, 8);
  const layout: HvacLayout = {
    fittings: [collar, tee, outlet, branch, returnCollar, returnTerminal],
    connections: [
      { run: { runId: trunk, tip: "start" }, fittingId: collar.id, port: "face" },
      { run: { runId: trunk, tip: "end" }, fittingId: tee.id, port: "inlet" },
      { run: { runId: main, tip: "start" }, fittingId: tee.id, port: "outlet" },
      { run: { runId: main, tip: "end" }, fittingId: outlet.id, port: "face" },
      { run: { runId: fork, tip: "start" }, fittingId: tee.id, port: "branch" },
      { run: { runId: fork, tip: "end" }, fittingId: branch.id, port: "face" },
      { run: { runId: returnRun, tip: "start" }, fittingId: returnCollar.id, port: "face" },
      { run: { runId: returnRun, tip: "end" }, fittingId: returnTerminal.id, port: "face" },
    ],
  };
  return { project, layout, joist, tee, outlet, trunk, main, returnRun };
}
