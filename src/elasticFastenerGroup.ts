import type { V3 } from "./model";

export const elasticFastenerGroupSource =
  "https://ntrs.nasa.gov/citations/19900009424";
export const elasticFastenerGroupScope =
  "Uses an equal-stiffness elastic screw group for shear in the attachment plane. Verify a separate load path for any moment that bends or pries the joint out of that plane. The entered force and moment limits must cover the concurrent case, including local wood and the supporting assembly.";

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, n: number): V3 => [a[0] * n, a[1] * n, a[2] * n];
const subtract = (a: V3, b: V3) => add(a, scale(b, -1));
export const fastenerVectorDot = (a: V3, b: V3) =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function fastenerGroupCentroid(points: readonly V3[]): V3 {
  return scale(points.reduce(add, [0, 0, 0]), 1 / points.length);
}

export function elasticFastenerGroup(
  points: readonly V3[],
  normal: V3,
  point: V3,
  force: V3,
) {
  if (
    points.length < 2 ||
    Math.abs(Math.hypot(...normal) - 1) > 1e-6 ||
    Math.abs(fastenerVectorDot(force, normal)) > Math.hypot(...force) * 1e-6
  )
    return;
  const centroid = fastenerGroupCentroid(points);
  const offsets = points.map((screw) => subtract(screw, centroid));
  if (
    offsets.some((offset) => Math.abs(fastenerVectorDot(offset, normal)) > 1e-5)
  )
    return;
  const polarSum = offsets.reduce(
    (sum, offset) => sum + fastenerVectorDot(offset, offset),
    0,
  );
  if (polarSum <= 1e-8) return;
  const moment = cross(subtract(point, centroid), force);
  const planeMoment = fastenerVectorDot(moment, normal);
  const outOfPlaneMoment = subtract(moment, scale(normal, planeMoment));
  const otherMoment = Math.hypot(...outOfPlaneMoment);
  const direct = scale(force, 1 / points.length);
  const shear = offsets.map((offset) =>
    add(direct, scale(cross(normal, offset), planeMoment / polarSum)),
  );
  return { centroid, planeMoment, otherMoment, outOfPlaneMoment, shear };
}
