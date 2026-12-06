import type { Piece, V3 } from "./model";
import type { SdwsStrengthInput } from "./sdwsStrengthSchema";
import { woodConnectionSection } from "./woodConnectionSection";

export const woodNetTensionSource = "https://awc.org/resources/2024-nds/";
export const woodNetTensionScope = "Net-section tension parallel to grain under NDS 3.1.2 and Appendix E.2. This screen projects all selected screw paths across one section and deducts their affected widths through the full thickness. Review other section losses, eccentricity, splitting and tear-out for the actual joint.";

type MemberCheck = NonNullable<SdwsStrengthInput["cases"][number]["netTension"]>["members"][number];
const tolerance = 1e-6;

export function screenWoodNetTension(piece: Piece, drive: V3, points: readonly V3[], check: MemberCheck, minimumWidthIn: number) {
  const section = woodConnectionSection(piece, drive, points);
  if (!section)
    return { issue: "Confirm the member grain, rectangular section and square screw paths before screening net tension." };
  if (check.affectedWidthIn < minimumWidthIn - tolerance)
    return { issue: `Use an affected width of at least ${minimumWidthIn} in to cover the screw thread and any measured pilot.` };

  const { width, thickness, locations } = section;
  const half = width / 2, radius = check.affectedWidthIn / 2;
  const intervals = locations.map(({ across }) => [Math.max(-half, across - radius), Math.min(half, across + radius)] as const).sort(([a], [b]) => a - b);

  let widthLoss = 0, previousEnd = -half;
  for (const [start, end] of intervals) {
    widthLoss += Math.max(0, end - Math.max(start, previousEnd));
    previousEnd = Math.max(previousEnd, end);
  }
  const grossArea = width * thickness;
  const screwLoss = widthLoss * thickness;
  const netArea = Math.max(0, grossArea - screwLoss - check.additionalLossIn2);
  const allowableLbf = netArea * check.adjustedFtPsi;
  return { grossArea, screwLoss, netArea, allowableLbf, exceeded: check.demandLbf > allowableLbf + tolerance };
}
