import type { Point2 } from "./convexHull";
import { fastenerReviews, type FastenerReview } from "./fastenings";
import type { WoodSeatBearingInput } from "./floorBeamSchema";
import type { BearingUpliftInput } from "./gravityBearingSchema";
import { bindingHash } from "./ideaBindingState";
import { formatPreciseInches } from "./measurement";
import type { Piece, Project } from "./model";
import { currentSdwsStrengthInput, evaluateSdwsStrength } from "./sdwsStrength";
import {
  woodBearingPressure,
  type WoodBearingRectangle,
} from "./woodBearingPressure";

const tolerance = 1e-6;
export const bearingUpliftScope =
  "Uses the documented withdrawal force for one vertical screw acting with these gravity loads. Confirm that the actual connection develops that force, including load sharing, deformation, local wood stresses and the transfer into the supporting structure.";

export function bearingEdgeDistances(hull: Point2[], [x, z]: Point2) {
  return hull.map(([ax, az], index) => {
    const [bx, bz] = hull[(index + 1) % hull.length];
    const dx = bx - ax,
      dz = bz - az;
    return (dx * (z - az) - dz * (x - ax)) / Math.hypot(dx, dz);
  });
}

export function bearingUpliftOptions(
  project: Project,
  piece: Piece,
  supportId: string,
  hull: Point2[],
  reviews?: readonly FastenerReview[],
) {
  const candidates = project.fastenerPlans.filter(
    ({ head, receiver, locations, sdwsStrength }) =>
      locations.length === 1 &&
      !!sdwsStrength?.input.cases.some(
        ({ lateralLbf, withdrawalLbf }) =>
          lateralLbf === 0 && withdrawalLbf > 0,
      ) &&
      ((head.pieceId === piece.id && receiver.pieceId === supportId) ||
        (head.pieceId === supportId && receiver.pieceId === piece.id)),
  );
  if (!candidates.length) return [];
  const ids = new Set(candidates.map(({ id }) => id));
  return (reviews ?? fastenerReviews(project)).flatMap((review) => {
    const { plan, locations } = review;
    if (!ids.has(plan.id) || review.state !== "path-reviewed") return [];
    const input = currentSdwsStrengthInput(project, review);
    const [point] = locations;
    if (
      !input ||
      input.group ||
      !point?.receiverEnterWorld ||
      !point.driveWorld ||
      point.gap !== 0 ||
      Math.hypot(point.driveWorld[0], point.driveWorld[2]) > tolerance
    )
      return [];
    const center: Point2 = [
      point.receiverEnterWorld[0] - piece.position[0],
      point.receiverEnterWorld[2] - piece.position[2],
    ];
    if (
      bearingEdgeDistances(hull, center).some(
        (distance) => distance <= tolerance,
      )
    )
      return [];
    return input.cases
      .filter(
        ({ lateralLbf, withdrawalLbf }) =>
          lateralLbf === 0 && withdrawalLbf > 0,
      )
      .map((action) => ({
        planId: plan.id,
        label: `${plan.label}/${point.location.label} · ${action.name}`,
        caseName: action.name,
        force: action.withdrawalLbf,
        center,
        signature: bindingHash([
          plan.id,
          plan.sdwsStrength?.signature,
          action.name,
          point.receiverEnterWorld,
          point.driveWorld,
        ]),
        strength: evaluateSdwsStrength(project, review, {
          ...input,
          cases: [action],
        }),
      }));
  });
}

export type BearingUpliftOption = ReturnType<
  typeof bearingUpliftOptions
>[number];

export function selectedBearingUplift(
  options: readonly BearingUpliftOption[],
  { planId, caseName }: BearingUpliftInput,
) {
  return options.find(
    (option) => option.planId === planId && option.caseName === caseName,
  );
}

export function reviewBearingUplift(
  geometry: {
    hull: Point2[];
    pressure?: WoodBearingRectangle;
    upliftOptions: BearingUpliftOption[];
  },
  input: BearingUpliftInput,
  total: number,
  resultant: Point2,
  bearingLimits: WoodSeatBearingInput | undefined,
  current: boolean,
) {
  const option = selectedBearingUplift(geometry.upliftOptions, input);
  if (!geometry.pressure || !option || !current)
    return {
      state: "uplift-review" as const,
      lines: [
        "The linked withdrawal case, screw path or connection basis needs a new review. Confirm the current screw and service load case before using it for restraint.",
      ],
    };
  const format = (value: number) => Number(value.toPrecision(5));
  const arms = bearingEdgeDistances(geometry.hull, option.center);
  const minimum = Math.max(
    0,
    ...bearingEdgeDistances(geometry.hull, resultant).map(
      (distance, index) => (-total * distance) / arms[index],
    ),
  );
  const compression = total + option.force;
  const bearingCenter: Point2 = [
    (total * resultant[0] + option.force * option.center[0]) / compression,
    (total * resultant[1] + option.force * option.center[1]) / compression,
  ];
  const margin = Math.min(
    ...bearingEdgeDistances(geometry.hull, bearingCenter),
  );
  const lines = [
    `${option.label} · ${option.force} lbf documented screw tension · ${input.basis}.`,
    ...(minimum > tolerance
      ? [
          `${format(minimum)} lbf is the static tension lower bound at the bearing edge. The edge limit has zero compressed area.`,
        ]
      : []),
    ...option.strength.lines,
    ...option.strength.issues,
  ];
  if (margin <= tolerance)
    return {
      state: "uplift-exceeded" as const,
      lines: [
        ...lines,
        "The entered screw force leaves the compression resultant at or beyond a bearing edge. Review the required tension and the bearing area.",
      ],
    };
  const pressure = woodBearingPressure(
    geometry.pressure,
    compression,
    bearingCenter,
    bearingLimits,
  );
  lines.push(
    `${format(compression)} lbf compression at X ${formatPreciseInches(bearingCenter[0])}, Z ${formatPreciseInches(bearingCenter[1])} with the linked tension.`,
    `The supporting member receives that downward compression and ${option.force} lbf uplift at the screw.`,
    ...pressure.lines,
  );
  const state =
    option.strength.state === "exceeded" || pressure.state === "exceeded"
      ? "uplift-exceeded"
      : option.strength.state === "within" &&
          pressure.state === "full" &&
          bearingLimits
        ? "inside"
        : "uplift-review";
  return { state, lines } as const;
}
