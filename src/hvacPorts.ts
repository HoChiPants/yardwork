import { Euler, Matrix4, Vector3 } from "three";
import type { HvacConnection, HvacFitting, HvacPortName } from "./hvacLayoutSchema";
import type { Project, V3 } from "./model";
import { ductTipKey } from "./roundDuctElbowSchema";
import { roundDuctDiameter, type RoundDuctEnd } from "./roundDuctSchema";

export const hvacFitTolerance = 1 / 16;
const alignment = Math.cos(Math.PI / 180);
const axes = ["X", "Y", "Z"];

function vector(axis: HvacFitting["forward"]) {
  return new Vector3().setComponent(axes.indexOf(axis[1]), axis[0] === "+" ? 1 : -1);
}

export function hvacFittingGeometry(fitting: HvacFitting) {
  const { position, forward, up, width, height, depth } = fitting;
  const x = vector(forward);
  const y = vector(up);
  const origin = new Vector3(...position);
  const euler = new Euler().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
  const rotation: V3 = [euler.x, euler.y, euler.z];
  const port = (name: HvacPortName, direction: Vector3, distance: number, end: RoundDuctEnd) => ({
    name, end, direction: direction.toArray(), position: origin.clone().addScaledVector(direction, distance).toArray(),
  });
  if (fitting.kind === "tee") {
    const half = fitting.length / 2;
    return {
      envelope: {
        center: origin.clone().addScaledVector(y, (depth - height / 2) / 2).toArray(),
        size: [fitting.length, depth + height / 2, width] as V3, rotation,
      },
      ports: [
        port("inlet", x.clone().negate(), half, fitting.inlet),
        port("outlet", x, half, fitting.outlet),
        port("branch", y, depth, fitting.branch),
      ],
    };
  }
  return {
    envelope: { center: origin.clone().addScaledVector(x, -depth / 2).toArray(), size: [depth, height, width] as V3, rotation },
    ports: [port("face", x, 0, fitting.face)],
  };
}

export function reviewHvacConnections(project: Project) {
  const fittings = new Map(project.hvacLayout?.fittings.map((fitting) => [fitting.id, fitting]));
  const runs = new Map(project.roundDuctRuns?.map((run) => [run.id, run]));
  const elbowTips = new Set(project.roundDuctElbows?.flatMap(({ input }) => [ductTipKey(input.first), ductTipKey(input.second)]));
  return (project.hvacLayout?.connections ?? []).map((connection) => {
    const { run: tip, fittingId, port: face } = connection;
    const run = runs.get(tip.runId);
    const fitting = fittings.get(fittingId);
    const port = fitting && hvacFittingGeometry(fitting).ports.find(({ name }) => name === face);
    const issues: string[] = [];
    if (!run || !fitting || !port) issues.push("A saved duct tip or fitting port is missing. Reconnect or remove this link.");
    if (elbowTips.has(ductTipKey(tip))) issues.push("This duct tip is already reserved by a measured elbow.");
    if (run && fitting && port) {
      const { input } = run;
      const point = new Vector3(...input[tip.tip]);
      const direction = point.clone().sub(new Vector3(...input[tip.tip === "start" ? "end" : "start"])).normalize();
      if (roundDuctDiameter(input) !== fitting.diameter) issues.push("Duct and fitting diameters differ.");
      if (!input.airflow || input.airflow !== fitting.airflow) issues.push("Set the run and fitting to the same supply or return service.");
      if (point.distanceTo(new Vector3(...port.position)) > hvacFitTolerance) issues.push("The duct tip misses the fitting port.");
      if (direction.dot(new Vector3(...port.direction)) > -alignment) issues.push("The duct and fitting faces must point toward each other on the same axis.");
    }
    const requiredEnd: RoundDuctEnd | undefined = !issues.length && port ? port.end === "plain" ? "crimped" : "plain" : undefined;
    return { connection, run, fitting, issues, requiredEnd };
  });
}

export const hvacConnectionId = ({ run, fittingId, port }: HvacConnection) =>
  `${ductTipKey(run)}/${fittingId}/${port}`;

export function hvacRequiredPipeEnds(project: Project) {
  const ends = new Map<string, RoundDuctEnd>();
  for (const { connection, requiredEnd } of reviewHvacConnections(project))
    if (requiredEnd) ends.set(ductTipKey(connection.run), requiredEnd);
  return ends;
}
