import type { Point2 } from "./convexHull";
import type { WoodSeatBearingInput } from "./floorBeamSchema";
import { isSawnFramingStock } from "./floorJoistCuts";
import { bindingHash } from "./ideaBindingState";
import { formatPreciseInches } from "./measurement";
import { material, type Piece, type Project, type V3 } from "./model";
import { rectangularCompressionPressure } from "./rectangularCompressionPressure";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";

export const woodBearingPressureSource =
  "https://awc.org/resources/2024-nds-supplement";
export const woodBearingPressureScope =
  "The peak pressure estimate assumes rigid faces and uniform, linear compression stiffness across one level wood-to-wood bearing. Use the locally applicable design standard and documented adjusted allowables for both members’ grain directions and conditions.";

export function bearingGrain(piece: Piece, normal: V3 = [0, 1, 0]) {
  const stock = material(piece.material);
  const size = piece.cutStock?.size ?? piece.size;
  const { length } = stockAxes(piece, size);
  const width = [...(stock.stockSize ?? stock.size)].sort((a, b) => a - b)[1];
  if (
    !piece.cutStock?.sourceAxes &&
    piece.stockLengthAxis == null &&
    size[length] <= width + 1e-6
  )
    return { axis: null, description: "grain direction needs confirmation" };
  const axis: V3 = [0, 0, 0];
  axis[length] = 1;
  const direction = rotate(axis, piece.rotation);
  const alignment = Math.abs(direction.reduce((sum, value, i) => sum + value * normal[i], 0));
  const angle = (Math.acos(Math.min(1, alignment)) * 180) / Math.PI;
  const description =
    angle < 1e-4
      ? "load parallel to grain"
      : angle > 90 - 1e-4
        ? "load perpendicular to grain"
        : `load ${Number(angle.toFixed(2))}° to grain`;
  return { axis: length, description };
}

const difference = (a: Point2, b: Point2): Point2 => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Point2, b: Point2) => a[0] * b[0] + a[1] * b[1];

export function woodBearingRectangle(
  project: Project,
  loaded: Piece,
  support: Piece,
  hull: Point2[],
  supportSignature: string,
) {
  if (
    hull.length !== 4 ||
    !isSawnFramingStock(loaded.material) ||
    !isSawnFramingStock(support.material)
  )
    return;
  const [a, b, c, d] = hull;
  const first = difference(b, a),
    second = difference(d, a);
  const width = Math.hypot(...first),
    length = Math.hypot(...second);
  if (width <= 1e-6 || length <= 1e-6) return;
  const u: Point2 = [first[0] / width, first[1] / width],
    v: Point2 = [second[0] / length, second[1] / length];
  if (
    Math.abs(dot(u, v)) > 1e-7 ||
    Math.hypot(c[0] - b[0] - second[0], c[1] - b[1] - second[1]) > 1e-6
  )
    return;
  const center: Point2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  const loadedGrain = bearingGrain(loaded),
    supportGrain = bearingGrain(support);
  const code = project.projectCode;
  return {
    width,
    length,
    u,
    v,
    center,
    loadedGrain: loadedGrain.description,
    supportGrain: supportGrain.description,
    signature: bindingHash([
      supportSignature,
      loadedGrain.axis,
      supportGrain.axis,
      loaded.cutStock?.id,
      support.cutStock?.id,
      code?.region,
      code?.siteReference,
      code?.codePath,
      code?.buildingAuthority,
      code?.authorityBasis,
      code?.projectDate,
    ]),
  };
}

export type WoodBearingRectangle = NonNullable<
  ReturnType<typeof woodBearingRectangle>
>;

export function woodBearingPressure(
  rectangle: WoodBearingRectangle,
  total: number,
  resultant: Point2,
  evidence?: WoodSeatBearingInput,
) {
  const offset = difference(resultant, rectangle.center);
  const pressure = rectangularCompressionPressure(
    rectangle.width,
    rectangle.length,
    total,
    total * dot(offset, rectangle.u),
    total * dot(offset, rectangle.v),
  );
  if (!("peakPsi" in pressure))
    return {
      state: "unresolved" as const,
      pressureStatus: pressure.status,
      lines: [
        "The contact pressure could not be resolved. Review the bearing geometry and load placement.",
      ],
    };
  const round = (value: number) => Number(value.toPrecision(5));
  const partial = pressure.status === "partial-contact";
  const lines = [
    `${round(pressure.peakPsi)} psi estimated peak bearing pressure · ${round(100 * pressure.contactFraction)}% of the ${formatPreciseInches(rectangle.width)} × ${formatPreciseInches(rectangle.length)} seat in compression.`,
  ];
  if (partial)
    lines.push(
      "Part of the seat unloads under this model. Review rotation, restraint and the effective bearing area.",
    );
  const limits =
    evidence &&
    ([
      { label: "Loaded wood", psi: evidence.loadedPsi },
      { label: "Supporting wood", psi: evidence.supportPsi },
    ] as const);
  const exceeded = limits?.filter(
    ({ psi }) => pressure.peakPsi > psi + Math.max(1e-10, psi * 1e-10),
  );
  if (evidence && limits) {
    lines.push(
      `${limits.map(({ label, psi }) => `${label} · ${psi} psi adjusted allowable`).join(". ")}. Basis ${evidence.source}.`,
    );
    if (exceeded?.length)
      lines.push(
        `The estimated peak exceeds the entered allowable for ${exceeded.map(({ label }) => label.toLowerCase()).join(" and ")}.`,
      );
    else lines.push("The estimated peak is within both entered allowables.");
  } else
    lines.push(
      "Enter adjusted allowables for both members to compare the estimated pressure.",
    );
  return {
    state: exceeded?.length
      ? ("exceeded" as const)
      : partial
        ? ("separation" as const)
        : ("full" as const),
    peakPsi: pressure.peakPsi,
    lines,
  };
}
