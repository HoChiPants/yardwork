import type { Piece, V3 } from "./model";
import type { SdwsStrengthInput } from "./sdwsStrengthSchema";
import { woodConnectionSection } from "./woodConnectionSection";

export const woodTearOutScope = "Row and group tear-out under parallel-to-grain lateral load, using NDS Appendix E.3 and E.4 with documented effective depth and two shear planes. Uses the nearest clear end or in-row spacing. The group check deducts projected screw widths and other recorded section loss. Confirm the shear planes for the actual screw detail and review splitting separately.";
type Member = NonNullable<SdwsStrengthInput["cases"][number]["tearOut"]>["members"][number];
type TearOutCheck = { from: number; to: number; demandLbf: number; allowableLbf: number; netArea?: number };
const tolerance = 1e-6;
const utilization = (check: TearOutCheck) => check.allowableLbf > 0 ? check.demandLbf / check.allowableLbf : check.demandLbf > tolerance ? Infinity : 0;

export function screenWoodTearOut(piece: Piece, drive: V3, points: readonly V3[], screwDemands: readonly number[],
  member: Member, minimumWidth: number, depthLimit: number) {
  const section = woodConnectionSection(piece, drive, points);
  if (!section || screwDemands.length !== points.length) return { issue: "Confirm the member grain and square screw paths before screening wood tear-out." };
  const { effectiveDepthIn: depth, affectedWidthIn: width, adjustedFvPsi, adjustedFtPsi, additionalLossIn2 } = member;
  const maximumDepth = Math.min(section.thickness, depthLimit);
  if (depth > maximumDepth + tolerance) return { issue: `Use an effective shear depth within the reviewed ${Number(maximumDepth.toFixed(3))} in member reach.` };
  if (width < minimumWidth - tolerance) return { issue: `Use an affected width of at least ${minimumWidth} in to cover the screw thread and any measured pilot.` };

  const rows: { station: number; points: { along: number; demandLbf: number }[] }[] = [];
  for (const point of section.locations.map((location, i) => ({ ...location, demandLbf: screwDemands[i] })).sort((a, b) => a.across - b.across)) {
    const row = rows.at(-1);
    if (!row || point.across - row.station > tolerance) rows.push({ station: point.across, points: [point] });
    else row.points.push(point);
  }
  const halfLength = section.length / 2;
  const rowChecks = rows.map(({ points: stations }, i): TearOutCheck => {
    stations.sort((a, b) => a.along - b.along);
    const clearEnd = Math.min(halfLength + stations[0].along, halfLength - stations.at(-1)!.along) - width / 2;
    const clearSpacing = Math.min(...stations.slice(1).map(({ along }, index) => along - stations[index].along - width));
    const critical = Math.max(0, Math.min(clearEnd, clearSpacing));
    return { from: i + 1, to: i + 1, demandLbf: stations.reduce((sum, point) => sum + point.demandLbf, 0),
      allowableLbf: stations.length * adjustedFvPsi * depth * critical };
  });
  const row = rowChecks.reduce((worst, check) => utilization(check) > utilization(worst) ? check : worst);

  let group: TearOutCheck | undefined;
  for (const [i, first] of rowChecks.entries()) {
    let clearWidth = 0, demandLbf = first.demandLbf;
    for (let j = i + 1; j < rows.length; j++) {
      clearWidth += Math.max(0, rows[j].station - rows[j - 1].station - width);
      demandLbf += rowChecks[j].demandLbf;
      const netArea = Math.max(0, clearWidth * depth - additionalLossIn2);
      const check = { from: i + 1, to: j + 1, demandLbf, netArea,
        allowableLbf: (first.allowableLbf + rowChecks[j].allowableLbf) / 2 + adjustedFtPsi * netArea };
      if (!group || utilization(check) > utilization(group)) group = check;
    }
  }
  return { row, group };
}
