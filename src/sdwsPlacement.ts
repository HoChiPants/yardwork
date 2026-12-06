import type { FastenerReview } from "./fastenings";
import { isSawnFramingStock } from "./floorJoistCuts";
import { formatPreciseInches } from "./measurement";
import { material, type Piece, type Project, type V3 } from "./model";
import { partLabel } from "./partLabels";
import {
  isSdwsReportCurrent,
  sdwsFramingPacks,
  sdwsLateralSpacing,
  sdwsMultiRowFactor,
  sdwsReceiverDistanceCases,
  sdwsWithdrawalSpacing,
} from "./sdwsFramingReference";
import { sdwsGroupGeometry, sdwsLateralLayout, sdwsStaggerLine, sdwsStaggerRequirement } from "./sdwsGroupGeometry";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";

export const sdwsPlacementLabels = {
  all: "All listed directions",
  "both-lateral": "Lateral parallel and perpendicular to receiving grain",
  parallel: "Lateral parallel to receiving grain",
  perpendicular: "Lateral perpendicular to receiving grain",
  "parallel-withdrawal": "Lateral parallel to receiving grain with withdrawal",
  "perpendicular-withdrawal": "Lateral perpendicular to receiving grain with withdrawal",
  withdrawal: "Withdrawal only",
} as const;
export type SdwsPlacementMode = keyof typeof sdwsPlacementLabels;
type Axis = 0 | 1 | 2;
type LoadDirection = "parallel" | "perpendicular" | "withdrawal";
const placementDirections: Record<SdwsPlacementMode, LoadDirection[]> = {
  all: ["parallel", "perpendicular", "withdrawal"], parallel: ["parallel"], perpendicular: ["perpendicular"],
  "both-lateral": ["parallel", "perpendicular"],
  "parallel-withdrawal": ["parallel", "withdrawal"], "perpendicular-withdrawal": ["perpendicular", "withdrawal"],
  withdrawal: ["withdrawal"],
};
const axes = [0, 1, 2] as const;
const tolerance = 1e-6;
const dot = (a: V3, b: V3) =>
  a.reduce((sum, value, i) => sum + value * b[i], 0);
const sub = (a: V3, b: V3) => a.map((value, i) => value - b[i]) as V3;
const near = (value: number, target: number) =>
  Math.abs(value - target) <= tolerance;

function axisVector(axis: Axis, rotation: V3) {
  const basis: V3 = [0, 0, 0];
  basis[axis] = 1;
  return rotate(basis, rotation);
}

function memberFace(piece: Piece, drive: V3) {
  if (
    !isSawnFramingStock(piece.material) ||
    piece.cutPlanes.length ||
    piece.rectangularOpenings?.length ||
    piece.roundOpenings?.length
  )
    return;
  const reference = piece.cutStock?.size ?? piece.size;
  const { length } = stockAxes(piece, reference);
  const stock = material(piece.material);
  const stockWidth = [...(stock.stockSize ?? stock.size)].sort(
    (a, b) => a - b,
  )[1];
  if (
    !piece.cutStock?.sourceAxes &&
    piece.stockLengthAxis == null &&
    reference[length] <= stockWidth + tolerance
  )
    return;
  const basis = axes.map((axis) => axisVector(axis, piece.rotation));
  const normal = axes.find((axis) =>
    near(Math.abs(dot(drive, basis[axis])), 1),
  );
  if (normal === undefined || normal === length) return;
  const side = axes.find((axis) => axis !== normal && axis !== length)!;
  return {
    grain: basis[length],
    crossGrain: basis[side],
    halfLength: piece.size[length] / 2,
    halfWidth: piece.size[side] / 2,
  };
}

function memberRequirements(
  project: Project,
  productId: string,
  head: Piece,
  receiver: Piece,
  drive: V3,
  mode: SdwsPlacementMode,
  now: number,
) {
  const distances = sdwsReceiverDistanceCases(productId);
  if (!distances.length)
    throw Error("Choose an evaluated SDWS framing screw for this layout.");
  if (!isSdwsReportCurrent(now))
    throw Error(
      "Verify the current ER-192 revision before using its placement limits.",
    );
  const headFace = memberFace(head, drive),
    receiverFace = memberFace(receiver, drive);
  if (!headFace || !receiverFace)
    throw Error(
      "The listed spacing check needs square entry through two rectangular, solid-sawn side-grain faces with known grain directions.",
    );
  const alignment = Math.abs(dot(headFace.grain, receiverFace.grain));
  if (!near(alignment, 1) && !near(alignment, 0))
    throw Error(
      "This spacing check needs parallel or perpendicular grain directions in the two members.",
    );
  const loads = placementDirections[mode];
  const headLoads = near(alignment, 1)
    ? loads
    : loads.map((load) =>
        load === "withdrawal"
          ? load
          : load === "parallel"
            ? "perpendicular"
            : "parallel",
      );

  const limits = (directions: LoadDirection[]) => {
    const cases = directions.map((load) => {
      const [parallel, perpendicular, withdrawal] = distances;
      const ends =
        load === "withdrawal"
          ? withdrawal
          : load === "parallel"
            ? parallel
            : perpendicular;
      const spacing =
        load === "withdrawal"
          ? sdwsWithdrawalSpacing
          : load === "parallel"
            ? {
                along: sdwsLateralSpacing.inRow,
                across: sdwsLateralSpacing.betweenRows,
              }
            : {
                along: sdwsLateralSpacing.betweenRows,
                across: sdwsLateralSpacing.inRow,
              };
      return { ...ends, ...spacing };
    });
    const max = (dimension: "edge" | "end" | "along" | "across") =>
      Math.max(...cases.map((item) => item[dimension]));
    return {
      edge: max("edge"),
      end: max("end"),
      along: max("along"),
      across: max("across"),
    };
  };
  return [
    {
      piece: head,
      name: partLabel(project, head.id),
      face: headFace,
      loads: headLoads,
      required: limits(headLoads),
      side: "head" as const,
    },
    {
      piece: receiver,
      name: partLabel(project, receiver.id),
      face: receiverFace,
      loads,
      required: limits(loads),
      side: "receiver" as const,
    },
  ];
}

export type SdwsPlacementReview = {
  state: "within" | "short" | "verify";
  lines: string[];
  issues: string[];
  lateralRowFactor?: number;
};

/** Checks existing or candidate centerlines before seated depth and demand are available. */
export function reviewSdwsPlacement(
  project: Project,
  review: FastenerReview,
  mode: SdwsPlacementMode,
  now = Date.now(),
): SdwsPlacementReview | undefined {
  const { plan, locations } = review;
  const pack = sdwsFramingPacks.find(({ productId }) => productId === plan.productId);
  if (!pack) return;
  const verify = (issue: string): SdwsPlacementReview => ({
    state: "verify",
    lines: [],
    issues: [issue],
  });
  const [head, receiver] = [plan.head.pieceId, plan.receiver.pieceId].map(
    (id) => project.pieces.find((piece) => piece.id === id && !piece.offcut),
  );
  const drive = locations[0]?.driveWorld;
  if (
    !head ||
    !receiver ||
    !drive ||
    locations.some(
      (point) =>
        point.state === "stale" ||
        point.gap !== 0 ||
        !point.entranceWorld ||
        !point.driveWorld ||
        !near(dot(drive, point.driveWorld), 1) ||
        !point.entryDistances?.head ||
        !point.entryDistances.receiver ||
        !point.entryDistances.receiverCases?.length,
    )
  )
    return verify(
      "Review each centerline through square, directly touching side-grain faces before comparing placement distances.",
    );
  let members: ReturnType<typeof memberRequirements>;
  try {
    members = memberRequirements(
      project,
      plan.productId,
      head,
      receiver,
      drive,
      mode,
      now,
    );
  } catch (problem) {
    return verify(
      problem instanceof Error
        ? problem.message
        : "The listed placement could not be evaluated.",
    );
  }
  const issues: string[] = [],
    limits: string[] = [];
  let unresolvedSpacing = false;
  let lateralRowFactor = 1;
  const points = locations.map(({ entranceWorld }) => entranceWorld!);
  for (const { name, face, required, side, loads } of members) {
    const distances = locations.map((point) => point.entryDistances![side]!);
    const edge = Math.min(...distances.map(({ edge }) => edge)),
      end = Math.min(...distances.map(({ end }) => end));
    limits.push(
      `${name} · ${formatPreciseInches(edge)} edge, ${formatPreciseInches(end)} end · minimum ${formatPreciseInches(required.edge)} edge, ${formatPreciseInches(required.end)} end.`,
    );
    if (edge < required.edge - tolerance || end < required.end - tolerance)
      issues.push(
        `${name} has an edge or end distance below the selected table limits.`,
      );
    const geometry = sdwsGroupGeometry(points, face.grain, drive);
    if (!geometry) {
      unresolvedSpacing = true;
      issues.push(`${name} has overlapping screw locations.`);
      continue;
    }
    const reportSpacing = (axis: "along" | "across", actual: number, minimum: number) => {
      if (actual < minimum - tolerance)
        issues.push(`${name} spacing ${axis} grain is ${formatPreciseInches(actual)}. The minimum is ${formatPreciseInches(minimum)}.`);
    };
    for (const load of loads) {
      if (load === "withdrawal") {
        reportSpacing("along", geometry.along.spacing, sdwsWithdrawalSpacing.along);
        reportSpacing("across", geometry.across.spacing, sdwsWithdrawalSpacing.across);
        continue;
      }
      const layout = sdwsLateralLayout(geometry, load);
      if (layout.multipleRows) lateralRowFactor = sdwsMultiRowFactor(pack.evaluatedModel);
      if (layout.inRowShort) reportSpacing(load === "parallel" ? "along" : "across", layout.inRow, sdwsLateralSpacing.inRow);
      if (layout.stagger) limits.push(`${name} · lateral ${load} to grain · ${sdwsStaggerLine(layout.stagger)}`);
      if (layout.staggerShort) issues.push(`${name} · lateral ${load} to grain · ${sdwsStaggerRequirement}`);
    }
  }
  return {
    state: unresolvedSpacing ? "verify" : issues.length ? "short" : "within",
    lines: limits,
    issues,
    ...(mode !== "withdrawal" && { lateralRowFactor }),
  };
}

export function fitSdwsContactRow(
  project: Project,
  productId: string,
  head: Piece,
  receiver: Piece,
  center: V3,
  drive: V3,
  row: { along: V3; length: number; across?: { axis: V3; width: number } },
  count: number,
  mode: SdwsPlacementMode,
  now = Date.now(),
) {
  const members = memberRequirements(
    project,
    productId,
    head,
    receiver,
    drive,
    mode,
    now,
  );
  let rowCenter = center;
  let rowOffsets: readonly [number, number] | undefined;
  if (row.across) {
    const { axis, width } = row.across;
    const across = fitContactAxis(members, center, axis, width, false);
    if (across.max < across.min - tolerance)
      throw Error("The upper part of this contact leaves too little wood for the required edge and end distances.");
    const offset = (across.min + across.max) / 2;
    rowCenter = center.map((value, index) => value + offset * axis[index]) as V3;
    rowOffsets = [offset, offset];
  }
  const { min, max, spacing } = fitContactAxis(members, rowCenter, row.along, row.length, true);
  const maxCount = fittingCount(min, max, spacing);
  if (count > maxCount)
    throw Error(
      `The selected placement limits fit ${maxCount} ${maxCount === 1 ? "mark" : "marks"} on this contact row. The minimum spacing is ${formatPreciseInches(spacing)}.`,
    );
  return {
    startInset: min + row.length / 2,
    endInset: row.length / 2 - max,
    maxCount,
    ...(rowOffsets && { rowOffsets }),
  };
}

function fitContactAxis(
  members: ReturnType<typeof memberRequirements>, center: V3, direction: V3,
  span: number, fixedCrossAxis: boolean,
) {
  let min = -span / 2 + 10 * tolerance;
  let max = span / 2 - 10 * tolerance;
  let spacing = 0;
  for (const { piece, name, face, required } of members) {
    const alongGrain = near(Math.abs(dot(direction, face.grain)), 1);
    if (!alongGrain && !near(Math.abs(dot(direction, face.crossGrain)), 1))
      throw Error(
        "The contact strip needs to follow a grain axis or run square across it in both members.",
      );
    spacing = Math.max(spacing, alongGrain ? required.along : required.across);
    const origin = sub(center, piece.position);
    const dimensions = [
      [face.grain, face.halfLength - required.end],
      [face.crossGrain, face.halfWidth - required.edge],
    ] as const;
    for (const [axis, margin] of dimensions) {
      const position = dot(origin, axis),
        slope = dot(direction, axis);
      if (
        margin < -tolerance ||
        (fixedCrossAxis && near(slope, 0) && Math.abs(position) > margin + tolerance)
      )
        throw Error(
          `${name} has insufficient wood at the selected edge or end distance for this contact row.`,
        );
      if (near(slope, 0)) continue;
      const start = (-margin - position) / slope,
        end = (margin - position) / slope;
      min = Math.max(min, Math.min(start, end));
      max = Math.min(max, Math.max(start, end));
    }
  }
  return { min, max, spacing };
}

function fittingCount(min: number, max: number, spacing: number) {
  return Math.min(100, Math.max(0, Math.floor((max - min + tolerance) / spacing) + 1));
}

export function fitSdwsTwoRows(
  project: Project, productId: string, head: Piece, receiver: Piece, center: V3, drive: V3,
  strip: { along: V3; across: V3; length: number; width: number },
  count: number, pattern: "aligned" | "staggered", mode: SdwsPlacementMode, now = Date.now(),
) {
  const members = memberRequirements(project, productId, head, receiver, drive, mode, now);
  const along = fitContactAxis(members, center, strip.along, strip.length, false);
  const across = fitContactAxis(members, center, strip.across, strip.width, false);
  const aligned = pattern === "aligned";
  const hasLateral = mode !== "withdrawal";
  let pitch = aligned ? along.spacing : hasLateral ? sdwsLateralSpacing.inRow / 2 : 0;
  let rowGap = aligned ? across.spacing : hasLateral ? sdwsLateralSpacing.stagger : 0;
  if (!aligned && placementDirections[mode].includes("withdrawal")) {
    for (const { face } of members) {
      const alongGrain = near(Math.abs(dot(strip.along, face.grain)), 1);
      pitch = Math.max(pitch, alongGrain ? sdwsWithdrawalSpacing.along : sdwsWithdrawalSpacing.across);
      rowGap = Math.max(rowGap, alongGrain ? sdwsWithdrawalSpacing.across : sdwsWithdrawalSpacing.along);
    }
  }
  const rowSeparation = across.max - across.min;
  if (rowSeparation < rowGap - tolerance)
    throw Error(`At least ${formatPreciseInches(rowGap)} is needed between the ${pattern} rows. The contact leaves ${formatPreciseInches(Math.max(0, rowSeparation))} after the edge and end limits.`);
  const maxStations = fittingCount(along.min, along.max, pitch);
  const maxCount = aligned ? Math.min(100, 2 * maxStations) : maxStations;
  if (count > maxCount)
    throw Error(`The selected placement limits fit ${maxCount} marks in this ${pattern} layout. The minimum ${aligned ? "spacing" : "offset"} along the contact is ${formatPreciseInches(pitch)}.`);

  return {
    startInset: along.min + strip.length / 2,
    endInset: strip.length / 2 - along.max,
    maxCount,
    rowOffsets: [across.min, across.max] as const,
    rowSeparation,
  };
}
