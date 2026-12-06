import { elasticFastenerGroup, fastenerGroupCentroid, fastenerVectorDot } from "./elasticFastenerGroup";
import type { FastenerReview } from "./fastenings";
import type { Project, V3 } from "./model";
import { rotate } from "./spatial";
import { bearingGrain } from "./woodBearingPressure";

const show = (n: number) => Number(n.toPrecision(5));
const verify = (reason: string, lines: string[] = []) => ({
  state: "verify" as const, lines, issues: [reason],
});

export const sdwsObliqueShearScope = "ER-192 lists lateral design values for loads parallel and perpendicular to grain. Use an independently documented allowable for the full lateral angle range in both members, including local wood and the concurrent case. The listed values and placement minima in both directions constrain this comparison.";

export function sdwsGroupAxes(project: Project, review: FastenerReview) {
  const member = project.pieces.find(({ id, offcut }) => id === review.plan.receiver.pieceId && !offcut);
  const normal = review.locations[0]?.driveWorld;
  const grainAxis = member && bearingGrain(member).axis;
  if (!normal || !member || grainAxis == null) return;
  const local: V3 = [0, 0, 0];
  local[grainAxis] = 1;
  const parallel = rotate(local, member.rotation);
  if (Math.abs(fastenerVectorDot(parallel, normal)) > 1e-6) return;
  const perpendicular: V3 = [
    normal[1] * parallel[2] - normal[2] * parallel[1],
    normal[2] * parallel[0] - normal[0] * parallel[2],
    normal[0] * parallel[1] - normal[1] * parallel[0],
  ];
  return { normal, parallel, perpendicular };
}

type LoadSense = "positive" | "negative";
type LoadLine = { force: V3; point: V3 } | { lateralLbf: number; offsetIn: V3; loadSense: LoadSense };
type MomentLimits = { inPlaneMomentAllowableLbfIn: number; independentMomentAllowableLbfIn?: number };

export function reviewSdwsElasticShear(
  project: Project,
  review: FastenerReview,
  direction: "parallel" | "perpendicular",
  load: LoadLine,
  limits?: MomentLimits,
) {
  const { locations } = review;
  const axes = sdwsGroupAxes(project, review);
  const points = locations.flatMap(({ receiverEnterWorld }) => receiverEnterWorld ? [receiverEnterWorld] : []);
  if (review.state !== "path-reviewed" || locations.length < 2 || points.length !== locations.length ||
    !axes || locations.some(({ driveWorld, includedInDemand }) => !includedInDemand || !driveWorld ||
      Math.abs(1 - fastenerVectorDot(driveWorld, axes.normal)) > 1e-6))
    return verify("Confirm the receiving wood grain and the reviewed screw paths through one attachment plane.");
  const centroid = fastenerGroupCentroid(points);
  const parallelForce = "force" in load ? load.force
    : axes[direction].map((component) => component * load.lateralLbf * (load.loadSense === "positive" ? 1 : -1)) as V3;
  const point = "point" in load ? load.point : centroid.map((axis, index) => axis + load.offsetIn[index]) as V3;
  const forces = elasticFastenerGroup(points, axes.normal, point, parallelForce);
  if (!forces)
    return verify("Use distinct, coplanar screw locations and a force parallel to the attachment plane for this shear comparison.");

  const total = Math.hypot(...parallelForce);
  const magnitudes = forces.shear.map((vector) => Math.hypot(...vector));
  const lines = [
    `${show(total)} lbf group shear · ${show(forces.planeMoment)} lbf·in moment in the attachment plane · ${show(forces.otherMoment)} lbf·in out-of-plane moment.`,
    ...locations.map(({ location }, index) => `${location.label} · ${show(magnitudes[index])} lbf calculated shear.`),
  ];
  const issues: string[] = [];
  const prying = { normal: axes.normal, moment: forces.outOfPlaneMoment };
  if (limits && Math.abs(forces.planeMoment) > limits.inPlaneMomentAllowableLbfIn + 1e-6)
    issues.push(`In-plane moment exceeds the documented concurrent limit of ${limits.inPlaneMomentAllowableLbfIn} lbf·in.`);
  if (limits?.independentMomentAllowableLbfIn !== undefined && forces.otherMoment > limits.independentMomentAllowableLbfIn + 1e-6)
    issues.push(`Out-of-plane moment exceeds the documented independent path limit of ${limits.independentMomentAllowableLbfIn} lbf·in.`);
  if (issues.length) return { state: "exceeded" as const, lines, issues, prying };
  const across = axes[direction === "parallel" ? "perpendicular" : "parallel"];
  if (total <= 0) return verify("Enter a positive group shear to calculate the actual grain directions.", lines);
  if (forces.shear.some((vector, index) =>
    Math.abs(fastenerVectorDot(vector, across)) > Math.max(1e-6, magnitudes[index] * 1e-6))) {
    return {
      ...verify("The calculated screw forces need an allowable for their actual grain directions and local wood.", lines),
      prying,
      offAxis: { vectors: forces.shear, magnitudes, axes, planeMoment: forces.planeMoment },
    };
  }
  return { state: "within" as const, lines, issues, prying, peakShearLbf: Math.max(...magnitudes), shearLbfByScrew: magnitudes,
    groupAction: { point: centroid, moment: axes.normal.map((n) => n * forces.planeMoment) as V3 } };
}
