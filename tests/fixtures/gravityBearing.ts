import { blank, part, type V3 } from "../../src/model";
import { ensurePartLabels } from "../../src/partLabels";
import {
  addFastenerLocation,
  makeFastenerPlan,
  saveFastenerPlan,
} from "../../src/fastenings";
import { saveSdwsStrength } from "../../src/sdwsStrength";
import type { SdwsStrengthInput } from "../../src/sdwsStrengthSchema";

export function gravityBearingFixture() {
  const project = blank("Offset load on two wood bearings");
  const wood = (name: string, size: V3, position: V3) =>
    part(name, "stud", size, position, project.steps[0].id, "Bearing");
  const top = wood("Loaded member", [20, 1.5, 5.5], [0, 4.25, 0]);
  const left = wood("Left bearing", [4, 3.5, 5.5], [-4, 1.75, 0]);
  const right = wood("Right bearing", [4, 3.5, 5.5], [4, 1.75, 0]);
  return {
    project: ensurePartLabels({ ...project, pieces: [top, left, right] }),
    top,
    left,
    right,
  };
}

export function gravityPressureFixture() {
  const { project, top, right: support } = gravityBearingFixture();
  support.name = "Center bearing";
  support.size = [8, 3.5, 5.5];
  support.position = [0, 1.75, 0];
  return { project: { ...project, pieces: [top, support] }, top, support };
}

export function gravityTwoSeatFixture() {
  const { project, top, left, right } = gravityBearingFixture();
  top.material = left.material = right.material = "two-six";
  top.position[1] = 2.25;
  for (const seat of [left, right]) {
    seat.size[1] = 1.5;
    seat.position[1] = 0.75;
    seat.stockLengthAxis = 0;
  }
  return { project, top, left, right };
}

export function gravityBearingBeamFixture() {
  const { project, top, left, right } = gravityTwoSeatFixture();
  top.name = "Sawn beam on two seats";
  top.size = [96, 5.5, 1.5];
  top.position = [0, 4.25, 0];
  left.position[0] = -42;
  right.position[0] = 42;
  return { project, top, left, right };
}

export function gravitySeatRestraintFixture() {
  const { project, top, left, right } = gravityBearingBeamFixture();
  const upper = part("Upper transverse block", "stud", [4, 1, 3.5], [-42, 5.75, 2.5], top.stepId, top.assembly);
  const lower = part("Lower transverse block", "stud", [4, 1, 3.5], [-42, 2.75, -2.5], top.stepId, top.assembly);
  return { project: ensurePartLabels({ ...project, pieces: [...project.pieces, upper, lower] }), top, left, right, upper, lower };
}

export function gravityRestraintScrewsFixture() {
  const { project, top, left, right, upper, lower } = gravitySeatRestraintFixture();
  top.material = "hd-fir-2x12-8";
  top.size[1] = 11.25;
  top.position[1] = 7.125;
  upper.material = lower.material = "two-six";
  upper.size = lower.size = [1.5, 4, 8];
  upper.stockLengthAxis = lower.stockLengthAxis = 2;
  upper.position = [-42, 9.625, 4.75];
  lower.position = [-42, 4.625, -4.75];
  const backer = part("Blocking attachment backer", "two-six", [1.5, 5.5, 8], [-40.5, 9.625, 4.75], top.stepId, top.assembly);
  const model = ensurePartLabels({ ...project, pieces: [...project.pieces, backer] });
  let plan = makeFastenerPlan(model, upper.id, backer.id, { productId: "simpson-sdws16300qr150", name: "Upper blocking screws" });
  for (const height of [-1, 1]) {
    plan = addFastenerLocation(plan);
    const location = plan.locations.at(-1)!;
    location.entranceLocal = [-0.75, height, 0];
    location.driveLocal = [1, 0, 0];
  }
  plan.measurements = { surfaceToTipDepth: 2.95, pilotDepth: null, pilotDiameter: null,
    basis: "Synthetic group seated depth", measuredAt: "2026-11-20T12:00:00Z" };
  const input: SdwsStrengthInput = {
    woodGroup: "DFL", wetService: false, lateralFactor: 1, withdrawalFactor: 1, threadPenetrationIn: null,
    source: "Synthetic adjusted strength basis", group: { distribution: "equal", source: "Synthetic centered case" },
    cases: [{ name: "Blocking shear", lateralDirection: "parallel", lateralLbf: 120, withdrawalLbf: 0, woodAllowableLbf: 300 }],
  };
  return { project: saveSdwsStrength(saveFastenerPlan(model, plan), plan.id, input),
    top, left, right, upper, lower, backer, plan, input };
}

export function gravityUpliftFixture(stacked = false) {
  const { project, top, support } = gravityPressureFixture();
  const base = part(
    "Lower bearing",
    "two-six",
    [8, 1.5, 5.5],
    [2, 0.75, 0],
    top.stepId,
    top.assembly,
  );
  if (stacked) project.pieces.push(base);
  top.material = support.material = "two-six";
  top.position[1] = stacked ? 3.75 : 2.25;
  support.size[1] = 1.5;
  support.position[1] = stacked ? 2.25 : 0.75;
  const plan = addFastenerLocation(
    makeFastenerPlan(project, top.id, support.id, {
      productId: "simpson-sdws16300qr150",
      name: "One SDWS at the bearing seat",
    }),
  );
  plan.locations[0].entranceLocal = [-1.5, 0.75, 0];
  plan.locations[0].driveLocal = [0, -1, 0];
  plan.measurements = {
    surfaceToTipDepth: 2.9,
    pilotDepth: null,
    pilotDiameter: null,
    basis: "Synthetic flush seating in the test joint",
    measuredAt: "2026-11-20T12:00:00Z",
  };
  const input: SdwsStrengthInput = {
    woodGroup: "DFL",
    wetService: true,
    lateralFactor: 1,
    withdrawalFactor: 1,
    threadPenetrationIn: 1.1,
    source: "Synthetic adjusted screw design basis",
    cases: [
      { name: "Concurrent design", withdrawalLbf: 60 },
      { name: "Insufficient restraint", withdrawalLbf: 8 },
      { name: "Excess screw demand", withdrawalLbf: 100 },
    ].map((action) => ({
      ...action,
      lateralLbf: 0,
      lateralDirection: "parallel",
    })),
  };
  return {
    project: ensurePartLabels(
      saveSdwsStrength(saveFastenerPlan(project, plan), plan.id, input),
    ),
    top,
    support,
    plan,
    input,
    base,
  };
}
