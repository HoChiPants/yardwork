import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import type { FloorPostEvidenceInput } from "./floorBeamSchema";

export const floorPostEccentricSource =
  "https://awc.org/wp-content/uploads/2021/10/AWC_NDS2018-withCommentary_20200827_AWCWebsite_Chapter15.pdf#page=7";

type Axis = "width" | "depth";
type Principal = Record<Axis, number>;
type EndForce = { force: number; minimum: number; offset: Principal };
export type PostEndDemand = { force: number; moments: Principal; eccentricity: number; bounded: boolean };
export type PostBendingRequirements = { width: boolean; depth: boolean; biaxial: boolean };
type PostInteraction = { widthPsi: number; depthPsi: number; axialPsi: number; stability?: number; ratio?: number; issue?: string };

/** Envelope the axial force and principal first-order moments independently. */
export function postEndDemand(forces: EndForce[]): PostEndDemand {
  let force = 0, minimum = 0, maxOffset = 0;
  const low: Principal = { width: 0, depth: 0 }, high: Principal = { width: 0, depth: 0 };
  const axes = ["width", "depth"] as const;
  for (const row of forces) {
    force += row.force;
    minimum += row.minimum;
    if (row.force > epsilon) maxOffset = Math.max(maxOffset, Math.hypot(row.offset.width, row.offset.depth));
    for (const axis of axes) {
      const atMin = row.minimum * row.offset[axis], atMax = row.force * row.offset[axis];
      low[axis] += Math.min(atMin, atMax);
      high[axis] += Math.max(atMin, atMax);
    }
  }
  const moments = { width: Math.max(Math.abs(low.width), Math.abs(high.width)),
    depth: Math.max(Math.abs(low.depth), Math.abs(high.depth)) };
  return {
    force, moments, bounded: force - minimum > epsilon,
    eccentricity: minimum > epsilon ? Math.min(maxOffset, Math.hypot(moments.width, moments.depth) / minimum) : maxOffset,
  };
}

export function postBendingRequirements(cases: PostEndDemand[]): PostBendingRequirements {
  const active = cases.map(({ force, moments }) => ({
    width: moments.width > epsilon * Math.max(force, 1),
    depth: moments.depth > epsilon * Math.max(force, 1),
  }));
  return {
    width: active.some(({ width }) => width),
    depth: active.some(({ depth }) => depth),
    biaxial: active.some(({ width, depth }) => width && depth),
  };
}

export function hasPostBendingEvidence(required: PostBendingRequirements, bending?: FloorPostEvidenceInput["bending"]) {
  return (!required.width || !!bending?.widthPsi) && (!required.depth || !!bending?.depthPsi) &&
    (!required.biaxial || !!bending?.effectiveEdgewiseIn);
}

/** 2018 NDS 15.4-3 and 15.4-4 for eccentric end compression without side loading. */
export function eccentricPostInteraction(demand: PostEndDemand, section: Principal, allowedPsi: number, input: FloorPostEvidenceInput): PostInteraction {
  const axial = (demand.force + input.selfWeightLbf) / (section.width * section.depth);
  const edge: Axis = section.width >= section.depth ? "width" : "depth";
  const flat: Axis = edge === "width" ? "depth" : "width";
  const fb = { width: input.bending?.widthPsi, depth: input.bending?.depthPsi };
  const slenderness = { width: input.effectiveWidthIn / section.width, depth: input.effectiveDepthIn / section.depth };
  const active = postBendingRequirements([demand]);
  const nominal = (axis: Axis) => active[axis] ? 6 * demand.moments[axis] / (section.width * section.depth * section[axis]) : 0;
  const compressionRatio = (axis: Axis) => axial / (0.822 * input.stabilityPsi / slenderness[axis] ** 2);
  const x1 = compressionRatio(edge), x2 = compressionRatio(flat);
  const b1 = nominal(edge), b2 = nominal(flat);
  const base = { widthPsi: nominal("width"), depthPsi: nominal("depth"), axialPsi: axial };
  if (Math.max(x1, x2) >= 1) return { ...base, issue: "Axial stress reaches the elastic buckling limit in a principal direction." };
  if (!hasPostBendingEvidence(active, input.bending)) return { ...base, issue: "Enter applicable adjusted bending values and the biaxial restraint length." };
  const rbSquared = active.biaxial ? input.bending!.effectiveEdgewiseIn! * section[edge] / section[flat] ** 2 : 0;
  if (rbSquared > 50 ** 2) return { ...base, issue: "Edgewise bending slenderness exceeds the NDS limit of 50." };
  const lateral = rbSquared ? (b1 * rbSquared / (1.20 * input.stabilityPsi)) ** 2 : 0;
  const stability = x2 + lateral;
  if (stability >= 1) return { ...base, stability, issue: "The combined weak-axis and edgewise stability limit is reached." };
  const edgeTerm = b1 ? b1 * (1 + 0.234 * x1) / (fb[edge]! * (1 - x1)) : 0;
  const flatTerm = b2 ? b2 * (1 + 0.234 * stability) / (fb[flat]! * (1 - stability)) : 0;
  return { ...base, stability: active.biaxial ? stability : undefined, ratio: (axial / allowedPsi) ** 2 + edgeTerm + flatTerm };
}
