import { part, type Piece, type Project } from "../../src/model";
import { addFastenerLocation, makeFastenerPlan, saveFastenerPlan } from "../../src/fastenings";
import { ensurePartLabels } from "../../src/partLabels";
import { saveSdwsStrength } from "../../src/sdwsStrength";
import type { SdwsStrengthInput } from "../../src/sdwsStrengthSchema";
import { workshopCenterBeamFixture } from "./workshopStructural";

export function interiorLedgerFixture() {
  const { project, panel, joists } = workshopCenterBeamFixture();
  const formerSeat = project.pieces.find(({ name, position }) => name === "Outer beam" && position[0] < 0)!;
  const backing: Piece = { ...formerSeat, name: "Interior ledger backing", position: [-48.75, 11.625, 0] };
  const ledger = part("Interior ledger strip", "stud", [1.5, 1.5, 51.5], [-47.25, 14.5, 0], panel.stepId, "Floor");
  const assembled: Project = { ...project, pieces: [
    ...project.pieces.map((member): Piece => member.id === backing.id ? backing
      : member.id === joists[0].id ? { ...member, position: [member.position[0], member.position[1], -18] } : member),
    ledger,
  ] };
  return { project: ensurePartLabels(assembled), ledger, backing, panel, joists };
}

export function interiorLedgerScrewFixture(livePsf = 40, deadPsf = 20) {
  const original = interiorLedgerFixture();
  const ledger: Piece = { ...original.ledger, size: [1.5, 3.5, 51.5], position: [-47.25, 13.5, 0] };
  const model: Project = { ...original.project, pieces: original.project.pieces.map((piece) => piece.id === ledger.id ? ledger : piece),
    subfloorJoistPlans: original.project.subfloorJoistPlans?.map((plan) => ({
      ...plan, load: plan.load && { ...plan.load, livePsf, deadPsf },
    })) };
  let plan = makeFastenerPlan(model, ledger.id, original.backing.id, { productId: "simpson-sdws16300qr150" });
  for (const station of [-6, 6]) {
    plan = addFastenerLocation(plan);
    const mark = plan.locations.at(-1)!;
    mark.entranceLocal = [0.75, 0, station];
    mark.driveLocal = [-1, 0, 0];
  }
  plan.measurements = { surfaceToTipDepth: 2.9, pilotDiameter: null, pilotDepth: null,
    basis: "Synthetic measured ledger fastener paths", measuredAt: "2026-11-20T08:00:00Z" };
  const input: SdwsStrengthInput = { woodGroup: "DFL", wetService: false, lateralFactor: 1,
    withdrawalFactor: 1, threadPenetrationIn: null, source: "Synthetic sawn wood and seated SDWS screw conditions",
    group: { distribution: "equal", source: "Synthetic common stiffness and concurrent local wood detail" },
    cases: [{ name: "Ledger attachment design", lateralDirection: "perpendicular", lateralLbf: 100,
      withdrawalLbf: 0, woodAllowableLbf: 1500, eccentric: {
        offsetIn: [0.75, 0, 0], loadSense: "positive", inPlaneMomentAllowableLbfIn: 1200, independentMomentAllowableLbfIn: 1200,
        source: "Synthetic concurrent roll path and group in-plane limit",
      } }],
  };
  const project = saveSdwsStrength(saveFastenerPlan(model, plan), plan.id, input);
  return { ...original, project, ledger, plan, input };
}
