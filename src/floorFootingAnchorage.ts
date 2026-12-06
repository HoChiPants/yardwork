import { reviewCpt44PadAnchor, type Cpt44PadGeometry } from "./cpt44Anchorage";
import type { FloorPostConnectionReview } from "./floorPostConnections";

export const trialCpt44PadScope = "The anchor comparison holds the bearing offset and both bolt centers fixed. Reconfirm the catalog layout, reinforcement clearance and anchor embedment for the trial pad.";

type FootingAnchorReview = {
  status: "within" | "exceeded" | "open";
  lines: string[];
  minimumPlan?: { widthIn: number; lengthIn: number };
};

export function footingAnchorBasis(base: FloorPostConnectionReview | undefined) {
  const evidence = base?.evidence;
  const listed = evidence?.listedBase;
  if (listed?.model !== "CPT44Z" || !listed.catalogAnchor?.padCenters) return;
  const current = !!base?.signature && base.signature === evidence?.signature && base.status !== "stale" && base.status !== "unavailable";
  const centersCurrent = !!base?.padCenterSignature && base.padCenterSignature === evidence?.padCenterSignature;
  return { catalogAnchor: listed.catalogAnchor, f1Axis: listed.f1Axis, current, centersCurrent: current || centersCurrent };
}

export function reviewFloorFootingAnchorage(base: FloorPostConnectionReview | undefined, pad: Cpt44PadGeometry | undefined, trial = false):
  FootingAnchorReview | undefined {
  const basis = footingAnchorBasis(base);
  if (!basis) return;
  if (!pad || !basis.centersCurrent) return { status: "open", lines: [
    "A CPT44Z pad anchor detail is recorded. Reconfirm the footing and both bolt centers at the current post base before using the catalog limits.",
  ] };
  const result = reviewCpt44PadAnchor(basis.catalogAnchor, pad);
  const { minimumPlan } = result;
  const nearest = result.governing;
  const clearance = nearest ? [`${Number(nearest.distance.toPrecision(5))} in nearest edge distance from anchor ${nearest.bolt + 1} to the ${nearest.side} edge.`] : [];
  if (result.problem) return { status: "exceeded", lines: [...clearance, result.problem], minimumPlan };
  return trial || !basis.current ? { status: "open", minimumPlan, lines: [...clearance,
    "The recorded embedment and minimum edge distance fit these dimensions. Reconfirm the installation detail and load cases before applying its catalog capacities.",
  ] } : { status: "within", minimumPlan, lines: [...clearance, "The recorded embedment and edge distance meet the dimensions of the selected catalog row."] };
}

export function cpt44MinimumPlanLine(plan: NonNullable<FootingAnchorReview["minimumPlan"]>) {
  // Round a construction suggestion up to the next 1/16 in, never down.
  const minimumInches = (value: number) => Math.ceil(value * 16) / 16;
  return `Minimum plan for these anchor centers and the modeled bearing footprint, rounded up to 1/16 in, is ${minimumInches(plan.widthIn)} in wide × ${minimumInches(plan.lengthIn)} in long.`;
}
