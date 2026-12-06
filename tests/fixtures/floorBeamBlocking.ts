import { addFastenerLocation, makeFastenerPlan, saveFastenerPlan } from "../../src/fastenings";
import { floorReceiverLoadReviews } from "../../src/floorReceiverLoads";
import { part } from "../../src/model";
import { ensurePartLabels } from "../../src/partLabels";
import { saveSdwsStrength } from "../../src/sdwsStrength";
import type { SdwsStrengthInput } from "../../src/sdwsStrengthSchema";
import { subfloorJoistReviews } from "../../src/subfloorJoists";
import { checkedHangerReversalFixture } from "./partitionFloor";

export function floorBeamBlockingFixture() {
  const { project } = checkedHangerReversalFixture();
  const receiver = floorReceiverLoadReviews(project, subfloorJoistReviews(project))[0];
  const beam = project.pieces.find(({ id }) => id === receiver.pieceId)!;
  const [x, y, z] = beam.position;
  const stationOffset = x - beam.size[0] / 2 + 4;
  const zOffset = beam.size[2] / 2 + 4;
  const block = (name: string, side: 1 | -1) => ({
    ...part(name, "two-six", [1.5, 3.5, 8], [stationOffset, y + side * 1.8125, z + side * zOffset], beam.stepId, beam.assembly),
    stockLengthAxis: 2 as const,
  });
  const upper = block("Upper beam roll block", 1);
  const lower = block("Lower beam roll block", -1);
  const backer = { ...part("Blocking attachment backer", "two-six", [1.5, 5.5, 8], [stationOffset - 1.5, upper.position[1], upper.position[2]],
    beam.stepId, beam.assembly), stockLengthAxis: 2 as const };
  const model = ensurePartLabels({ ...project, pieces: [...project.pieces, upper, lower, backer] });
  let plan = makeFastenerPlan(model, upper.id, backer.id, { productId: "simpson-sdws16300qr150", name: "Floor roll blocking screws" });
  for (const height of [-0.75, 0.75]) {
    plan = addFastenerLocation(plan);
    const location = plan.locations.at(-1)!;
    location.entranceLocal = [0.75, height, 0];
    location.driveLocal = [-1, 0, 0];
  }
  plan.measurements = { surfaceToTipDepth: 2.95, pilotDepth: null, pilotDiameter: null,
    basis: "Synthetic group seated depth", measuredAt: "2026-11-20T12:00:00Z" };
  const strength: SdwsStrengthInput = {
    woodGroup: "DFL", wetService: false, lateralFactor: 1, withdrawalFactor: 1, threadPenetrationIn: null,
    source: "Synthetic adjusted strength basis", group: { distribution: "equal", source: "Synthetic centered case" },
    cases: [{ name: "Blocking shear", lateralDirection: "parallel", lateralLbf: 120, withdrawalLbf: 0, woodAllowableLbf: 300 }],
  };
  const current = saveSdwsStrength(saveFastenerPlan(model, plan), plan.id, strength);
  return { project: current, beamId: beam.id, seatId: receiver.solution!.supports[0].supportId, upper, lower, backer, plan, strength };
}
