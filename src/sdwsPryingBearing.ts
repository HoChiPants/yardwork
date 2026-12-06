import { touchingWoodPatches } from "./connectionContacts";
import { fastenerVectorDot as dot } from "./elasticFastenerGroup";
import type { FastenerReview } from "./fastenings";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { reviewSdwsElasticShear } from "./sdwsElasticShear";
import { pryingLoadSet, pryingLoadSetsOverlap, reviewSdwsPryingCouple, type SdwsPryingCouple } from "./sdwsPryingCouple";
import type { SdwsStrengthInput } from "./sdwsStrengthSchema";
import { bearingGrain, woodBearingPressure, woodBearingRectangle, type WoodBearingRectangle } from "./woodBearingPressure";

export const sdwsPryingBearingScope =
  "Estimates peak compression on one retained rectangular wood contact using a rigid bearing surface and uniform linear compression stiffness. Enter adjusted bearing allowables for both members at the actual grain angles and contact dimensions. The total compression path also needs its own documented load limit.";
export const sdwsSharedBearingScope =
  "A shared contact combines the force and location of each eligible reaction. Each joint contributes one complete case in the same load set. Unnamed cases can act together. The screen checks peak pressure while contact stays full and flags combinations that can lift off.";
const delta = (a: V3, b: V3) => a.map((value, i) => value - b[i]) as V3;
const show = (value: number) => Number(value.toPrecision(5));
const tolerance = 1e-6;
type Point2 = [number, number];
type BearingLoad = { force: number; at: Point2; label?: string; loadedPsi: number; supportPsi: number; source: string };
type SharedContext = {
  ownerId: string; reviews: readonly FastenerReview[];
  currentInput: (review: FastenerReview) => SdwsStrengthInput | undefined;
};

function sharedBearingLoads(project: Project, head: Piece, support: Piece, normal: V3, couple: SdwsPryingCouple,
  projectPoint: (point: V3) => Point2, context: SharedContext) {
  const groups: BearingLoad[][] = [];
  const issues: string[] = [];
  for (const review of context.reviews) {
    const { plan } = review;
    if (plan.id === context.ownerId || !plan.sdwsStrength) continue;
    const reversed = plan.head.pieceId === support.id;
    if (!reversed && plan.head.pieceId !== head.id) continue;
    const bearingId = reversed ? head.id : support.id;
    const cases = plan.sdwsStrength.input.cases.filter(({ eccentric }) =>
      eccentric?.pryingCouple?.compressionBearing?.supportId === bearingId &&
      pryingLoadSetsOverlap(pryingLoadSet(couple), pryingLoadSet(eccentric.pryingCouple)));
    if (!cases.length) continue;
    if (!context.currentInput(review)) {
      issues.push(`${plan.label} has a stale load case on the shared bearing. Reconfirm it before rating the contact.`);
      continue;
    }
    const group: BearingLoad[] = [];
    for (const action of cases) {
      const { offsetIn, loadSense, pryingCouple } = action.eccentric!;
      const { loadedPsi, supportPsi } = pryingCouple!.compressionBearing!;
      const result = reviewSdwsElasticShear(project, review, action.lateralDirection, { lateralLbf: action.lateralLbf, offsetIn, loadSense });
      const label = `${plan.label} · ${action.name}`;
      if (!("prying" in result) || !result.prying) {
        issues.push(`${label} · Resolve the screw paths and compression reaction on the shared bearing.`);
        continue;
      }
      const alignment = dot(result.prying.normal, normal) * (reversed ? -1 : 1);
      if (alignment < 1 - tolerance || Math.hypot(...result.prying.moment) <= tolerance) continue;
      const load = reviewSdwsPryingCouple(result.prying.normal, result.prying.moment, pryingCouple!);
      if (!("reaction" in load) || load.reaction === undefined) {
        issues.push(...load.issues.map((issue) => `${label} · ${issue}`));
        continue;
      }
      group.push({ force: load.reaction, at: projectPoint(pryingCouple!.compressionPoint), label, source: pryingCouple!.source,
        loadedPsi: reversed ? supportPsi : loadedPsi, supportPsi: reversed ? loadedPsi : supportPsi });
    }
    if (group.length) groups.push(group);
  }
  return { groups, issues };
}

function governingBearingLoads(rectangle: WoodBearingRectangle, primary: BearingLoad, others: BearingLoad[][]) {
  const pressures = (load: BearingLoad, sx: number, sy: number) => {
    const [x, y] = load.at.map((value, i) => value - rectangle.center[i]);
    const ex = x * rectangle.u[0] + y * rectangle.u[1];
    const ey = x * rectangle.v[0] + y * rectangle.v[1];
    return load.force / (rectangle.width * rectangle.length) * (1 + 6 * sx * ex / rectangle.width + 6 * sy * ey / rectangle.length);
  };
  let high = { pressure: -Infinity, loads: [primary] };
  let low = { pressure: Infinity, loads: [primary] };
  // Full-contact pressure is linear. Choose the highest and lowest corner contribution
  // independently for each joint, including the possibility that its load is absent.
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const corners = (sign: 1 | -1) => {
      const loads = [primary];
      let pressure = pressures(primary, sx, sy);
      for (const group of others) {
        let chosen: BearingLoad | undefined;
        let extreme = 0;
        for (const load of group) {
          const candidate = pressures(load, sx, sy);
          if (sign * candidate <= sign * extreme) continue;
          chosen = load;
          extreme = candidate;
        }
        if (chosen) loads.push(chosen);
        pressure += extreme;
      }
      return { pressure, loads };
    };
    const highest = corners(1), lowest = corners(-1);
    if (highest.pressure > high.pressure) high = highest;
    if (lowest.pressure < low.pressure) low = lowest;
  }
  return low.pressure < -1e-9 ? { loads: low.loads, lift: true } : { loads: high.loads, lift: false };
}

export function reviewSdwsPryingBearing(project: Project, head: Piece, normal: V3, force: number, couple: SdwsPryingCouple,
  shared?: SharedContext) {
  const evidence = couple.compressionBearing;
  const verify = (issue: string, lines: string[] = []) => ({ state: "verify" as const, lines, issues: [issue] });
  if (!evidence) return verify("Select the supporting wood for this bearing check.");
  const support = project.pieces.find(({ id, offcut }) => id === evidence.supportId && !offcut);
  if (!support || support.id === head.id) return verify("Choose an active supporting member for the compression reaction.");
  const label = `${partLabel(project, head.id)} bearing on ${partLabel(project, support.id)}`;
  const patches = touchingWoodPatches(head, support).filter((patch) => dot(patch.normal, normal) >= 1 - 1e-7);
  if (patches.length !== 1) return verify(`${label} needs one uninterrupted contact patch facing the compression load.`);
  const [patch] = patches;
  const [a, b] = patch.outline;
  const edge = delta(b, a);
  const length = Math.hypot(...edge);
  if (length <= 1e-7) return verify(`${label} needs a measurable bearing contact.`);
  const u = edge.map((value) => value / length) as V3;
  const v: V3 = [normal[1] * u[2] - normal[2] * u[1], normal[2] * u[0] - normal[0] * u[2], normal[0] * u[1] - normal[1] * u[0]];
  const projectPoint = (point: V3): [number, number] => {
    const local = delta(point, patch.center);
    return [dot(local, u), dot(local, v)];
  };
  const rectangle = woodBearingRectangle(project, head, support, patch.outline.map(projectPoint), label);
  if (!rectangle) return verify(`${label} needs one rectangular bearing area between two solid-sawn members.`);
  const loadedGrain = bearingGrain(head, normal), supportGrain = bearingGrain(support, normal);
  if (loadedGrain.axis === null || supportGrain.axis === null)
    return verify(`${label} needs confirmed grain directions in both members.`);
  const primary: BearingLoad = { force, at: projectPoint(couple.compressionPoint), loadedPsi: evidence.loadedPsi, supportPsi: evidence.supportPsi, source: couple.source };
  const { groups, issues } = shared ? sharedBearingLoads(project, head, support, normal, couple, projectPoint, shared) : { groups: [], issues: [] };
  const possible = [primary, ...groups.flat()];
  for (const load of possible) {
    const offset: Point2 = [load.at[0] - rectangle.center[0], load.at[1] - rectangle.center[1]];
    const x = offset[0] * rectangle.u[0] + offset[1] * rectangle.u[1], y = offset[0] * rectangle.v[0] + offset[1] * rectangle.v[1];
    if (Math.abs(x) >= rectangle.width / 2 - tolerance || Math.abs(y) >= rectangle.length / 2 - tolerance)
      return verify(`${load.label ?? label} · The compression reaction line falls on or beyond the retained bearing footprint.`, issues);
  }
  const { loads, lift } = governingBearingLoads(rectangle, primary, groups);
  const total = loads.reduce((sum, load) => sum + load.force, 0);
  const center: Point2 = [loads.reduce((sum, load) => sum + load.force * load.at[0], 0) / total,
    loads.reduce((sum, load) => sum + load.force * load.at[1], 0) / total];
  const loaded = possible.reduce((limit, load) => load.loadedPsi < limit.loadedPsi ? load : limit);
  const supporting = possible.reduce((limit, load) => load.supportPsi < limit.supportPsi ? load : limit);
  const result = woodBearingPressure(rectangle, total, center, {
    loadedPsi: loaded.loadedPsi, supportPsi: supporting.supportPsi,
    source: loaded.source === supporting.source ? loaded.source : `Loaded wood · ${loaded.source}. Supporting wood · ${supporting.source}`,
  });
  if (result.state === "unresolved")
    return verify(result.pressureStatus === "outside-footprint"
      ? `${label} · The compression reaction line falls on or beyond the retained bearing footprint.`
      : `${label} · The pressure distribution needs review.`);
  const lines = [`${label} · ${loadedGrain.description} in loaded wood · ${supportGrain.description} in supporting wood.`];
  if (groups.length) lines.push(
    `Shared bearing · ${pryingLoadSet(couple) ?? "Conservative load envelope"} · ${show(total)} lbf combined compression in the ${lift ? "lift-off" : "peak pressure"} check.`,
    ...loads.slice(1).map((load) => `${load.label} · ${show(load.force)} lbf added at its modeled bearing point.`),
  );
  lines.push(...result.lines);
  if (result.state === "separation")
    return { state: "verify" as const, lines, issues: [...issues, `${label} · Part of the contact lifts. Review the bearing and restraint before previewing the layout.`] };
  return {
    state: result.state === "exceeded" ? "exceeded" as const : issues.length ? "verify" as const : "within" as const,
    lines, issues: [...issues, ...(result.state === "exceeded" ? [`${label} · Peak bearing pressure exceeds a documented allowable.`] : [])],
    utilization: result.peakPsi / Math.min(loaded.loadedPsi, supporting.supportPsi),
  };
}
