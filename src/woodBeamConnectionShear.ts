import type { Piece, V3 } from "./model";
import type { SdwsStrengthInput } from "./sdwsStrengthSchema";
import { rotate } from "./spatial";
import { woodConnectionSection } from "./woodConnectionSection";

export const woodBeamShearSource = "https://awc.org/wp-content/uploads/2026/09/2024-NDS-Errata-and-Addenda-UPDATED-09.22.26.pdf";
export const woodBeamShearScope = "Beam shear under vertical load across the grain of a horizontal solid-sawn beam. Applies the NDS 3.4.4.1 equations with the documented applicability of the bolt or lag screw effective-depth model to this detail. Use the maximum induced beam shear from statics over the connection region, including other loads and any compared layout. Suspended loads that transfer below beam mid-depth need a separate cross-grain tension detail.";
type Member = NonNullable<SdwsStrengthInput["cases"][number]["beamShear"]>["members"][number];
export const beamConnectionLoadLabels: Record<Member["load"], string> = {
  downward: "Downward, supported load",
  upward: "Upward load",
  reversing: "Either direction",
  suspended: "Suspended concentrated load",
};
const tolerance = 1e-6;

export function screenWoodBeamConnectionShear(piece: Piece, drive: V3, points: readonly V3[], member: Member) {
  const section = woodConnectionSection(piece, drive, points);
  if (!section) return { issue: "Confirm beam grain and square screw paths before checking shear at the connection." };
  const width: V3 = [0, 0, 0];
  width[section.widthAxis] = 1;
  const up = rotate(width, piece.rotation)[1];
  if (Math.abs(Math.abs(up) - 1) > tolerance)
    return { issue: "The beam shear check needs a horizontal beam with a vertical depth axis and screws through its plumb side face." };

  const { width: depth, thickness: breadth, length, locations } = section;
  const screwHeights = locations.map(({ across }) => across * Math.sign(up));
  const highest = Math.max(...screwHeights), lowest = Math.min(...screwHeights);
  // NDS Figure 3E places the effective section between the loaded edge and the fastener nearest the unloaded edge.
  const lowerDepth = depth / 2 + highest, upperDepth = depth / 2 - lowest;
  const effectiveDepth = member.load === "reversing" ? Math.min(lowerDepth, upperDepth)
    : member.load === "upward" ? upperDepth : lowerDepth;
  const endDistance = length / 2 - Math.max(...locations.map(({ along }) => Math.abs(along)));
  const nearEnd = endDistance + tolerance < 5 * depth;
  const allowableLbf = (2 / 3) * member.adjustedFvPsi * breadth * effectiveDepth
    * (nearEnd ? (effectiveDepth / depth) ** 2 : 1);
  return { depth, breadth, effectiveDepth, endDistance, nearEnd, allowableLbf,
    belowNeutralAxis: member.load === "suspended" && lowest < -tolerance };
}
