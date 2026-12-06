import { Vector3 } from "three";
import {
  faceContactPatch,
  retainedWoodFaces,
  reviewConnectionContact,
} from "./connectionContacts";
import {
  addFastenerLocation,
  fastenerEntryThroughContact,
  fastenerReviews,
  makeFastenerPlan,
  type MakeFastenerPlanOptions,
} from "./fastenings";
import { formatPreciseInches, formatStockLength } from "./measurement";
import type { Project, V3 } from "./model";
import {
  fitSdwsContactRow,
  fitSdwsTwoRows,
  reviewSdwsPlacement,
  sdwsPlacementLabels,
  type SdwsPlacementMode,
} from "./sdwsPlacement";
import { inverseRotation, rotate } from "./spatial";

const epsilon = 1e-6;
const vector = (value: V3) => new Vector3(...value);

export const screwRowPatternLabels = {
  single: "Single row",
  aligned: "Two aligned rows",
  staggered: "Two staggered rows",
} as const;
export type ScrewRowPattern = keyof typeof screwRowPatternLabels;
const screwRowMinimumCounts: Record<ScrewRowPattern, number> = { single: 1, aligned: 4, staggered: 3 };

function contactStrip(
  patch: NonNullable<ReturnType<typeof faceContactPatch>>,
  normal: V3,
  headRotation: V3,
  horizontal: boolean,
) {
  const center = vector(patch.center);
  const points = patch.outline.map((point) => vector(point).sub(center));
  const axes = points.flatMap((point, i) => {
    const along = points[(i + 1) % points.length].clone().sub(point);
    if (along.length() <= epsilon) return [];
    along.normalize();
    const headLocal = rotate(along.toArray(), inverseRotation(headRotation));
    const firstAxis = headLocal.find((value) => Math.abs(value) > epsilon);
    if (firstAxis !== undefined && firstAxis < 0) along.negate();
    const across = vector(normal).cross(along).normalize();
    const span = (axis: Vector3) => {
      const limits = points.map((p) => p.dot(axis));
      return Math.max(...limits) - Math.min(...limits);
    };
    const length = span(along);
    const width = span(across);
    return (horizontal ? Math.abs(Math.abs(across.y) - 1) <= epsilon : length > width + epsilon) &&
      Math.abs(length * width - patch.area) <= epsilon * Math.max(1, patch.area)
      ? [{ along, across, length, width }]
      : [];
  });
  return axes[0];
}

function resolveContactStrip(project: Project, headId: string, receiverId: string, minimumHeight?: number) {
  const head = project.pieces.find(
    ({ id, offcut }) => !offcut && id === headId,
  );
  const receiver = project.pieces.find(
    ({ id, offcut }) => !offcut && id === receiverId,
  );
  if (!head || !receiver || headId === receiverId)
    throw Error("Choose two distinct active wood members.");
  const contact = reviewConnectionContact(head, receiver, 0);
  if (contact.state !== "face-contact" || !contact.center || !contact.normal)
    throw Error("This row needs two retained wood faces in direct contact.");
  const normal = contact.normal;
  const receivingFaces = retainedWoodFaces(receiver);
  const patches = retainedWoodFaces(head).flatMap((face) =>
    vector(face.normal).distanceTo(vector(normal)) <= epsilon
      ? receivingFaces.flatMap((other) => faceContactPatch(face, other) ?? [])
      : [],
  );
  if (patches.length !== 1)
    throw Error(
      "Choose a joint with one uninterrupted contact strip for the row.",
    );
  const strip = contactStrip(patches[0], normal, head.rotation, minimumHeight !== undefined);
  if (!strip)
    throw Error(minimumHeight === undefined
      ? "This row needs a rectangular contact with a clear long direction."
      : "An upper layout needs rectangular contact on plumb wood faces.");
  const center: V3 = [...patches[0].center];
  if (minimumHeight !== undefined) {
    const bottom = center[1] - strip.width / 2;
    const top = center[1] + strip.width / 2;
    const start = Math.max(bottom, minimumHeight);
    if (top - start <= epsilon) throw Error("The members have no contact above the suspended beam’s mid-depth.");
    center[1] = (start + top) / 2;
    strip.width = top - start;
  }
  return { head, receiver, normal, center, strip, minimumHeight };
}

type FittedContactRow = ReturnType<typeof fitSdwsContactRow> & Partial<Pick<ReturnType<typeof fitSdwsTwoRows>, "rowOffsets" | "rowSeparation">>;

function fitContactRowPattern(project: Project, { head, receiver, normal, center, strip, minimumHeight }: ReturnType<typeof resolveContactStrip>,
  productId: string, count: number, pattern: ScrewRowPattern, placement: SdwsPlacementMode, now: number): FittedContactRow {
  if (pattern === "single") return fitSdwsContactRow(project, productId, head, receiver, center, normal,
    { along: strip.along.toArray(), length: strip.length,
      ...(minimumHeight !== undefined && { across: { axis: strip.across.toArray(), width: strip.width } }) }, count, placement, now);
  return fitSdwsTwoRows(project, productId, head, receiver, center, normal,
    { along: strip.along.toArray(), across: strip.across.toArray(), length: strip.length, width: strip.width },
    count, pattern, placement, now);
}

export function fittedFastenerContactLimits(project: Project, headId: string, receiverId: string, productId: string,
  placement: SdwsPlacementMode, now: number, minimumHeight?: number) {
  const contact = resolveContactStrip(project, headId, receiverId, minimumHeight);
  return (Object.keys(screwRowPatternLabels) as ScrewRowPattern[]).map((pattern) => {
    const minimum = screwRowMinimumCounts[pattern];
    try {
      const { maxCount } = fitContactRowPattern(project, contact, productId, minimum, pattern, placement, now);
      return { pattern, minimum, maxCount };
    } catch (problem) {
      return { pattern, minimum, issue: problem instanceof Error ? problem.message : "The layout spacing could not be reviewed." };
    }
  });
}

export function previewFastenerContactRow(
  project: Project,
  headId: string,
  receiverId: string,
  {
    count,
    endInset,
    beforeFloorPlacement,
    placement = "all",
    fitToReport = false,
    pattern = "single",
    minimumHeight,
  }: {
    count: number;
    endInset: number;
    beforeFloorPlacement: boolean;
    placement?: SdwsPlacementMode;
    fitToReport?: boolean;
    pattern?: ScrewRowPattern;
    minimumHeight?: number;
  },
  options: MakeFastenerPlanOptions,
  now = Date.now(),
) {
  const paired = pattern !== "single";
  const aligned = pattern === "aligned";
  const useFitted = fitToReport || paired || minimumHeight !== undefined;
  const minimum = useFitted ? screwRowMinimumCounts[pattern] : 2;
  if (!Number.isInteger(count) || count < minimum || count > 100)
    throw Error(`Enter between ${minimum} and 100 marks.`);
  if (!useFitted && (!Number.isFinite(endInset) || endInset <= epsilon))
    throw Error("Enter a positive inset from both ends of the contact.");
  const contact = resolveContactStrip(project, headId, receiverId, minimumHeight);
  const { head, receiver, normal, center, strip } = contact;
  const fitted = useFitted ? fitContactRowPattern(project, contact, options.productId ?? "", count, pattern, placement, now) : undefined;
  const rowSeparation = fitted?.rowSeparation;
  const startInset = fitted?.startInset ?? endInset;
  const usable = strip.length - startInset - (fitted?.endInset ?? endInset);
  const stations = aligned ? Math.ceil(count / 2) : count;
  if (stations > 1 && usable <= epsilon * (stations - 1))
    throw Error(
      "The inset leaves too little room for distinct marks on this contact.",
    );

  const spacing = stations > 1 ? usable / (stations - 1) : 0;
  const firstStation = startInset - strip.length / 2 + (stations === 1 ? usable / 2 : 0);
  const rowSpacing = pattern === "staggered" ? 2 * spacing : spacing;
  let floorAccess = false;
  const surfaces = Array.from({ length: count }, (_, index) => {
    const point = vector(center)
      .addScaledVector(
        strip.along,
        firstStation + (aligned ? Math.floor(index / 2) : index) * spacing,
      )
      .addScaledVector(strip.across, fitted?.rowOffsets?.[index % 2] ?? 0)
      .toArray();
    const { surface, entrance } = fastenerEntryThroughContact(
      project,
      head,
      receiver,
      point,
      normal,
    );
    if (entrance[1] <= epsilon && normal[1] > epsilon) floorAccess = true;
    return surface;
  });
  if (floorAccess && !beforeFloorPlacement)
    throw Error(
      "The modeled floor blocks access to these entrances. Change the entry side or plan to drive before setting the assembly down.",
    );

  let plan = makeFastenerPlan(project, headId, receiverId, {
    ...options,
    measurements: undefined,
    notes: [
      options.notes,
      `${count} modeled centers ${paired ? `in two ${pattern} rows` : "along the contact strip"}. ${
        fitted
          ? `ER-192 fitted placement (${sdwsPlacementLabels[placement]}). Start inset ${formatPreciseInches(fitted.startInset)}, end inset ${formatPreciseInches(fitted.endInset)}.`
          : `Entered end inset ${formatStockLength(endInset)} at each end.`
      } ${rowSeparation !== undefined
        ? `Spacing within each row ${formatPreciseInches(rowSpacing)}, row separation ${formatPreciseInches(rowSeparation)}.${aligned ? "" : ` Alternating offset along the strip ${formatPreciseInches(spacing)}.`}`
        : count === 1 ? "Single mark at the center of the fitted interval."
          : `Center spacing ${fitted ? formatPreciseInches(spacing) : formatStockLength(spacing)}.`} Review the actual joint, spacing and hardware before drilling.`,
      minimumHeight !== undefined
        ? `Screw centers fitted above the highest checked suspended beam mid-depth at Y ${formatPreciseInches(minimumHeight)}.`
        : "",
      floorAccess
        ? "Floor-side access. Plan these entries before setting the assembly down."
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
  });
  for (const [index, surface] of surfaces.entries()) {
    const next = addFastenerLocation(plan);
    next.locations[index] = {
      ...next.locations[index],
      ...surface,
      name: paired ? `Row ${index % 2 ? "B" : "A"} mark ${Math.floor(index / 2) + 1}` : `Contact row mark ${index + 1}`,
    };
    plan = next;
  }
  const review = fastenerReviews({
    ...project,
    fastenerPlans: [...project.fastenerPlans, plan],
  }).find((item) => item.plan.id === plan.id)!;
  if (
    review.activePointCount !== count ||
    review.locations.some(({ gap, state }) => gap !== 0 || state === "conflict")
  )
    throw Error(
      review.issues.find(({ severity }) => severity === "error")?.message ??
        "Some entries could not be traced through both parts. Review the pair or use individual marks.",
    );
  const placementReview = reviewSdwsPlacement(project, review, placement, now);
  if (fitted && placementReview?.state !== "within")
    throw Error(
      placementReview?.issues[0] ??
        "The fitted row could not be checked against ER-192 placement limits.",
    );
  return {
    plan,
    review,
    length: strip.length,
    width: strip.width,
    spacing,
    rowSpacing,
    pattern,
    floorAccess,
    fitted,
    rowSeparation,
    placementReview,
  };
}

export type FastenerContactRowPreview = ReturnType<
  typeof previewFastenerContactRow
>;

export function compareFastenerContactRows(
  project: Project, headId: string, receiverId: string,
  inputs: Parameters<typeof previewFastenerContactRow>[3],
  options: MakeFastenerPlanOptions, now = Date.now(),
) {
  return (Object.keys(screwRowPatternLabels) as ScrewRowPattern[]).map((pattern) => {
    try {
      const preview = previewFastenerContactRow(project, headId, receiverId, { ...inputs, pattern, fitToReport: true }, options, now);
      return { pattern, preview };
    } catch (problem) {
      return { pattern, issue: problem instanceof Error ? problem.message : "The layout could not be reviewed." };
    }
  });
}
