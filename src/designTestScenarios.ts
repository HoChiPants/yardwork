import { Vector3 } from "three";
import { aimWater, fraction, runoffPath, sampleTestRays, windDirection, type RunoffTrace, type TestFace, type TestGeometry } from "./designTestGeometry";
import type { TestEffect, TestPath } from "./DesignTestEffects";
import type { Project } from "./model";
import { hvacRoughInRecords, type HvacDuctConnections } from "./hvacRoughInAdapter";
import { plumbingRoughInRecords } from "./plumbingRoughInAdapter";
import { saunaVentilationReview, saunaVentNames } from "./saunaVentilation";
import type { TestMode } from "./designTestSettings";
import { traceWindowDrainage, type WindowDrainageTrace, type WindowRainOutlet } from "./windowRainDrainage";

export type FlowRoute = { id: string; label: string; paths: Vector3[][]; issues: number; ductConnections?: HvacDuctConnections };
const ductTips = ["start", "end"] as const;
const ductProblemColor = "#b54a20";
type RaySample = ReturnType<typeof sampleTestRays>[number];
const rain = "#4bb7f4";
const runoff = "#0a87bc";
const breeze = "#218679";

export const isOutdoorBuild = (project: Project) => project.kind === "coop" || project.kind === "pool" ||
  project.ideaBindings.some(({ entries }) => entries.some(({ spec }) => spec.type === "structure" &&
    /greenhouse|shed|deck|coop|pergola|planter|fence|playhouse|outdoor|pool|gazebo|adu/i.test(spec.structure.kind))) ||
  /\b(greenhouse|shed|deck|coop|pergola|planter|fence|playhouse|outdoor|pool|gazebo|adu)\b/i.test(project.name);

export function modeledRoutes(project: Project, trade: "hvac" | "plumbing"): FlowRoute[] {
  const records = trade === "hvac" ? hvacRoughInRecords(project)
    : plumbingRoughInRecords(project).map((record) => ({ ...record, ductConnections: undefined }));
  const routes = records.flatMap(({ id, label, geometry, findings, ductConnections }) => {
    const paths = geometry.flatMap((entry) => entry.kind === "centerline" && entry.points.length > 1
      ? [entry.points.map((point) => new Vector3(...point))] : []);
    return paths.length ? [{ id, label, paths, ductConnections, issues: findings.filter(({ severity }) => severity !== "info").length }] : [];
  });
  if (trade === "hvac") {
    for (const plan of project.saunaVentilationPlans ?? []) {
      const review = saunaVentilationReview(project, plan);
      for (const { kind, centerLine } of review.openings) {
        const points = kind === "intake" ? [...centerLine].reverse() : centerLine;
        routes.push({
          id: `sauna/${plan.roomId}/${kind}`,
          label: saunaVentNames[kind],
          paths: [points.map((point) => new Vector3(...point))],
          ductConnections: undefined,
          issues: review.issues.length,
        });
      }
    }
  }
  return routes;
}

export function ductTrace(route: FlowRoute, reverse: boolean) {
  const { ductConnections: connections } = route;
  if (!connections) return undefined;
  const [entry, exit] = reverse ? ["end", "start"] as const : ductTips;
  const cannotEnter = connections[entry] !== "connected" || !connections.equipmentReachable;
  const first = route.paths[0];
  const markers = ductTips.flatMap((tip) => {
    if (connections[tip] === "connected") return [];
    return [tip === "start" ? first[0] : first[first.length - 1]];
  });
  const connected = !cannotEnter && connections[exit] === "connected";
  const problem = (tip: typeof entry) => connections[tip] === "open" ? `open ${tip} tip` : `invalid ${tip} connection`;
  const detail = connections[entry] !== "connected" ? `The tracer cannot enter at the ${problem(entry)}.`
    : !connections.equipmentReachable ? "This duct has no continuous connection to an equipment collar."
    : connections[exit] !== "connected" ? `The tracer stops at the ${problem(exit)}.`
    : "The tracer reaches the connected fitting at the far tip.";
  return { cannotEnter, connected, detail, markers, problemColor: ductProblemColor };
}

export function routeEffect(route: FlowRoute, reverse: boolean, wet: boolean, speed: number): TestPath[] {
  if (ductTrace(route, reverse)?.cannotEnter) return [];
  return route.paths.flatMap((path) => {
    const points = reverse ? [...path].reverse() : path;
    return Array.from({ length: 12 }, () => ({
      points, color: wet ? rain : breeze, duration: 1.9 / speed, weight: wet ? 6 : 9,
    }));
  });
}

export function testFlow(model: TestGeometry, mode: TestMode, source: {
  angle: number; wind: number; intensity: number; targetId: string; offsetX: number; offsetZ: number;
}, frame = model, windowOutlets?: ReadonlyMap<string, WindowRainOutlet>) {
  const pouring = mode === "water";
  const hurricane = mode === "hurricane";
  const novelty = hurricane || mode === "earthquake" || mode === "tornado" ? mode : undefined;
  const wet = mode === "rain" || hurricane || pouring;
  const rainAngle = Math.atan2(1, hurricane ? 1.5 : source.wind / 50);
  const direction = windDirection(source.angle, wet ? rainAngle : 0);
  const samples: RaySample[] = pouring ? aimWater(model, source.targetId, source.offsetX, source.offsetZ)
    : wet || mode === "air" ? sampleTestRays(model, direction, wet, frame) : [];
  const hits = new Map<string, { piece: TestFace["piece"]; count: number }>();
  const paths: TestPath[] = [];
  const marks: NonNullable<TestEffect["wet"]> = [];
  let drips = 0;
  const runoffTraces: RunoffTrace[] = [];
  const windowTraces: WindowDrainageTrace[] = [];
  const speed = wet && !pouring ? 0.8 + source.intensity / 45 : Math.max(0.5, source.wind / 40);
  for (const [index, { start, end, hit }] of samples.entries()) {
    if (hit) {
      const id = hit.face.piece.id;
      const entry = hits.get(id) ?? { piece: hit.face.piece, count: 0 };
      entry.count++;
      hits.set(id, entry);
    }
    const streams = pouring ? 6 : wet ? 1 + Math.floor(source.intensity / 35) : 2;
    if (wet || index % 2 === 0) for (let i = 0; i < streams; i++) paths.push({
      points: [start, end], color: wet ? rain : breeze, splash: wet,
      duration: (0.75 + fraction(index * 4 + i) * 0.8) / speed,
      weight: pouring ? 10 : wet ? 6 : Math.max(9, model.reach * 0.06),
    });
    if (!wet || !hit) continue;
    marks.push({ point: hit.point, normal: hit.face.normal });
    const { points: drainage, destination, landingFace } = runoffPath(model, hit.point, hit.face);
    const outlet = mode === "rain" && landingFace ? windowOutlets?.get(landingFace.piece.id) : undefined;
    const continuation = outlet && landingFace && traceWindowDrainage(model, outlet, drainage[drainage.length - 1], landingFace);
    if (continuation) windowTraces.push(continuation);
    if (mode === "rain" && destination) runoffTraces.push({ points: drainage, destination });
    if (drainage.length <= 1) continue;
    if (drainage.length > 2) drips++;
    paths.push({
      points: [...drainage.map((point) => point.clone().addScaledVector(hit.face.normal, 0.07)), ...(continuation?.points ?? [])],
      color: runoff, duration: 1.15 + fraction(index, 11) * 1.3, splash: drainage.length > 2, weight: 5,
    });
  }
  const ranked = [...hits.values()].sort((a, b) => b.count - a.count || a.piece.name.localeCompare(b.piece.name));
  return {
    effect: { paths, wet: marks, novelty, center: model.center, reach: model.reach } satisfies TestEffect,
    ranked, strikes: ranked.reduce((sum, { count }) => sum + count, 0), samples: samples.length,
    drips, runoffTraces, windowTraces, aim: samples[0]?.hit?.face.piece, source: samples[0]?.start,
  };
}

export function heatPaths(faces: TestFace[], delta: number, rValue: number, reach: number): TestPath[] {
  if (!delta) return [];
  const scale = Math.min(24, Math.max(7, reach * 0.115));
  return faces.flatMap(({ triangles, normal }, faceIndex) => triangles.flatMap((triangle, i) => {
    const { a, b, c } = triangle;
    const count = Math.max(1, Math.min(15, Math.round(triangle.getArea() / 40)));
    return Array.from({ length: count }, (_, j) => {
      const seed = faceIndex * 63 + i * 31 + j;
      const t = Math.sqrt(fraction(seed, 8)), s = fraction(seed, 3);
      const point = a.clone().multiplyScalar(1 - t).addScaledVector(b, t * (1 - s)).addScaledVector(c, t * s);
      const from = point.clone().addScaledVector(normal, delta > 0 ? 0.1 : scale);
      const to = point.clone().addScaledVector(normal, delta > 0 ? scale : 0.1);
      return { points: [from, to], color: delta > 0 ? "#e17828" : "#40a6da",
        duration: 1.35 + fraction(seed, 9) * 0.9, weight: Math.max(0.9, Math.min(scale * 0.55, Math.abs(delta) / rValue * 1.8)) };
    });
  })).slice(0, 320);
}
