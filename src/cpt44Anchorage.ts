import { z } from "zod";
import { cpt44Standoff } from "./concretePostBaseReference";
import type { FloorFootingInput } from "./floorFootingSchema";

export const cpt44AnchorageSource = "https://www.rbscorp.com/wp-content/uploads/2026/03/C-C-2026.pdf#page=79";
export const cpt44AnchorageRevision = "Simpson C-C-2026 · p. 79";

// Uplift values are for the two-anchor group. Edge dimensions use the
// measurement convention in the matching plan detail on catalog page 79.
export const cpt44AnchorageRows = [
  { id: "adhesive-flush", method: "SET-3G", layout: "Corner, flush edge", embed: 2.75, edge: 1, diameter: null, uncracked: 505, cracked: 405, lateralReduction: 395 },
  { id: "adhesive-near", method: "SET-3G", layout: "Corner, near edge", embed: 5, edge: 4, diameter: null, uncracked: 1480, cracked: 1185 },
  { id: "adhesive-away", method: "SET-3G", layout: "Corner, away from edge", embed: 6, edge: 9, diameter: null, uncracked: 4005, cracked: 3205 },
  { id: "adhesive-round-10", method: "SET-3G", layout: "10 in circular pedestal", embed: 5, edge: 4, diameter: 10, uncracked: 1560, cracked: 1245 },
  { id: "adhesive-round-12", method: "SET-3G", layout: "12 in circular pedestal", embed: 5, edge: 5, diameter: 12, uncracked: 2025, cracked: 1620 },
  { id: "cast-flush", method: "Cast-in-place", layout: "Corner, flush edge", embed: 2.75, edge: 1, diameter: null, uncracked: 870, cracked: 695 },
  { id: "cast-away", method: "Cast-in-place", layout: "Corner, away from edge", embed: 5, edge: 4, diameter: null, uncracked: 3760, cracked: 3010 },
  { id: "cast-round-10", method: "Cast-in-place", layout: "10 in circular pedestal", embed: 5, edge: 4, diameter: 10, uncracked: 3945, cracked: 3155 },
  { id: "cast-round-12", method: "Cast-in-place", layout: "12 in circular pedestal", embed: 5, edge: 5, diameter: 12, uncracked: 5170, cracked: 4135 },
] as const;

const dimension = z.number().positive().max(240);
const anchorCenter = z.strictObject({
  widthIn: z.number().min(-1.75).max(1.75),
  lengthIn: z.number().min(-1.75).max(1.75),
});
const padCenters = z.tuple([anchorCenter, anchorCenter]);
export type Cpt44PadCenters = z.infer<typeof padCenters>;
export type Cpt44PadGeometry = Pick<FloorFootingInput, "widthIn" | "lengthIn" | "thicknessIn" | "bearingOffset">;

export const cpt44CatalogAnchorSchema = z.strictObject({
  rowId: z.enum(cpt44AnchorageRows.map(({ id }) => id)),
  concrete: z.enum(["cracked", "uncracked"]),
  seismic: z.enum(["A-B", "detached-one-two-family-C"]),
  concretePsi: z.number().positive().max(50_000).nullable(),
  embedmentIn: dimension,
  edgeIn: dimension,
  thicknessIn: dimension,
  pedestalDiameterIn: dimension.nullable(),
  matchesCatalogDetail: z.literal(true),
  padCenters: padCenters.optional(),
});
export type Cpt44CatalogAnchor = z.infer<typeof cpt44CatalogAnchorSchema>;
type Cpt44AnchorageRow = (typeof cpt44AnchorageRows)[number];

export function cpt44CatalogLimits(row: Cpt44AnchorageRow, concrete: Cpt44CatalogAnchor["concrete"]) {
  const lateral = "lateralReduction" in row ? row.lateralReduction : undefined;
  return { uplift: row[concrete], f1: lateral ?? cpt44Standoff.f1, f2: lateral ?? cpt44Standoff.f2 };
}

export function reviewCpt44CatalogAnchor(input: Cpt44CatalogAnchor) {
  const row = cpt44AnchorageRows.find(({ id }) => id === input.rowId)!;
  if (input.embedmentIn !== row.embed)
    return { problem: `Use the selected catalog detail's ${row.embed} in effective embedment for both anchors, or enter a documented project-specific capacity.` };
  if (input.edgeIn < row.edge)
    return { problem: `The minimum edge distance in the selected detail is ${row.edge} in. Use the measurement shown on page 79.` };
  if (input.thicknessIn < 4 || input.thicknessIn <= input.embedmentIn)
    return { problem: "The concrete must meet the 4 in typical detail minimum, contain the full embedment, and provide the cover required by the project detail." };
  if (input.pedestalDiameterIn !== row.diameter)
    return { problem: row.diameter === null ? "The selected row covers the rectangular corner detail."
      : `The selected row covers a ${row.diameter} in circular pedestal.` };
  if (row.method === "SET-3G" && (input.concretePsi ?? 0) < 2500)
    return { problem: "The SET-3G detail requires specified concrete strength of at least 2,500 psi." };
  return { row, ...cpt44CatalogLimits(row, input.concrete) };
}

export function cpt44PadClearance(pad: Cpt44PadGeometry, [first, second]: Cpt44PadCenters) {
  const spans = [Math.abs(first.widthIn - second.widthIn), Math.abs(first.lengthIn - second.lengthIn)].sort((a, b) => a - b);
  const spacing = [1 + 9 / 16, 1 + 11 / 16];
  if (spans.some((span, index) => Math.abs(span - spacing[index]) > 1e-6))
    return { problem: "Enter the two catalog template centers with the footing axes parallel to the post faces. The center offsets differ by 1 9/16 in and 1 11/16 in, in either order." };
  const centers = [first, second].map(({ widthIn, lengthIn }) => ({
    width: (pad.bearingOffset?.widthIn ?? 0) + widthIn,
    length: (pad.bearingOffset?.lengthIn ?? 0) + lengthIn,
  }));
  const edges = centers.flatMap(({ width, length }, bolt) => [
      { bolt, side: "+width", distance: pad.widthIn / 2 - width },
      { bolt, side: "−width", distance: pad.widthIn / 2 + width },
      { bolt, side: "+length", distance: pad.lengthIn / 2 - length },
      { bolt, side: "−length", distance: pad.lengthIn / 2 + length },
  ]);
  const governing = edges.reduce((minimum, edge) => edge.distance < minimum.distance ? edge : minimum);
  const anchorExtent = {
    widthIn: Math.max(...centers.map(({ width }) => Math.abs(width))),
    lengthIn: Math.max(...centers.map(({ length }) => Math.abs(length))),
  };
  return { governing, anchorExtent, problem: governing.distance <= 0 ? "An anchor center is on or outside the concrete footprint." : undefined };
}

type PadAnchorReview = ReturnType<typeof reviewCpt44CatalogAnchor> & {
  governing?: { bolt: number; side: string; distance: number };
  resolved?: Cpt44CatalogAnchor;
  minimumPlan?: { widthIn: number; lengthIn: number };
};

export function reviewCpt44PadAnchor(input: Cpt44CatalogAnchor, pad: Cpt44PadGeometry): PadAnchorReview {
  if (!input.padCenters || input.pedestalDiameterIn !== null) return { problem: "Match a rectangular catalog detail to anchors that extend directly into the recorded pad." };
  const clearance = cpt44PadClearance(pad, input.padCenters);
  if (!clearance.governing) return { problem: clearance.problem };
  const row = cpt44AnchorageRows.find(({ id }) => id === input.rowId)!;
  const bearingWidth = cpt44Standoff.size[0] + 2 * Math.abs(pad.bearingOffset?.widthIn ?? 0);
  const bearingLength = cpt44Standoff.size[2] + 2 * Math.abs(pad.bearingOffset?.lengthIn ?? 0);
  const minimumPlan = {
    widthIn: Math.max(bearingWidth, 2 * (clearance.anchorExtent.widthIn + row.edge)),
    lengthIn: Math.max(bearingLength, 2 * (clearance.anchorExtent.lengthIn + row.edge)),
  };
  if (clearance.problem) return { ...clearance, minimumPlan, problem: clearance.problem };
  if (pad.widthIn < bearingWidth || pad.lengthIn < bearingLength)
    return { ...clearance, minimumPlan, problem: "The modeled post-base bearing footprint extends outside the concrete pad." };
  const resolved = { ...input, edgeIn: clearance.governing.distance, thicknessIn: pad.thicknessIn };
  return { ...reviewCpt44CatalogAnchor(resolved), governing: clearance.governing, resolved, minimumPlan };
}
