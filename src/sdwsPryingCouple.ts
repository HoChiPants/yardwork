import { fastenerVectorDot } from "./elasticFastenerGroup";
import type { V3 } from "./model";
import type { SdwsStrengthInput } from "./sdwsStrengthSchema";

export const sdwsPryingCoupleSource = "https://engineeringstatics.org/Chapter_04-couples.html";
export const sdwsPryingCoupleScope =
  "An independent tension and compression path carries the out-of-plane moment as an equal and opposite force pair. Enter actual reaction points in world X, Y and Z model inches. Tension pulls the head-side member toward the receiver and compression pushes it away along the screw axis. Enter concurrent adjusted limits for each complete load path, including anchorage, local wood and bearing.";

export type SdwsPryingCouple = NonNullable<NonNullable<SdwsStrengthInput["cases"][number]["eccentric"]>["pryingCouple"]>;
export function pryingLoadSet(couple?: SdwsPryingCouple) {
  return couple?.loadSet ?? couple?.tensionAnchor?.loadSet;
}

export function pryingLoadSetsOverlap(first?: string, second?: string) {
  return !first || !second || first.toLowerCase() === second.toLowerCase();
}
const tolerance = 1e-6;
const show = (value: number) => Number(value.toPrecision(5));
const point = (value: V3) => value.map(show).join(", ");

export function reviewSdwsPryingCouple(normal: V3, appliedMoment: V3, couple: SdwsPryingCouple) {
  const { tensionPoint, compressionPoint, tensionAllowableLbf, compressionAllowableLbf, source } = couple;
  const lines = [`Independent out-of-plane restraint · tension at (${point(tensionPoint)}) in · compression at (${point(compressionPoint)}) in · ${source}.`];
  const issues: string[] = [];
  const magnitude = Math.hypot(...appliedMoment);
  if (magnitude <= tolerance) return { state: "within" as const, lines, issues, utilization: 0 };

  const [x, y, z] = tensionPoint.map((value, i) => value - compressionPoint[i]);
  const momentPerPound: V3 = [
    y * normal[2] - z * normal[1],
    z * normal[0] - x * normal[2],
    x * normal[1] - y * normal[0],
  ];
  const leverArm = Math.hypot(...momentPerPound);
  const verify = (issue: string) => ({ state: "verify" as const, lines, issues: [issue] });
  if (leverArm <= tolerance) return verify("The tension and compression lines need separation in the attachment plane.");

  const reaction = -fastenerVectorDot(appliedMoment, momentPerPound) / leverArm ** 2;
  const residual = Math.hypot(...appliedMoment.map((value, i) => value + reaction * momentPerPound[i]));
  if (residual > Math.max(tolerance, magnitude * tolerance))
    return verify(`The reaction lines leave ${show(residual)} lbf·in of out-of-plane moment unbalanced. Align the pair with the applied moment or resolve the remaining moment separately.`);
  if (reaction < 0) return verify("This moment would reverse the documented tension and compression reactions. Review the restraint for that load sense.");

  const governingAllowable = Math.min(tensionAllowableLbf, compressionAllowableLbf);
  lines.push(`${show(magnitude)} lbf·in out-of-plane moment ÷ ${show(leverArm)} in effective lever arm = ${show(reaction)} lbf on each reaction line. Tension allowable ${tensionAllowableLbf} lbf · compression allowable ${compressionAllowableLbf} lbf.`);
  if (reaction > tensionAllowableLbf + tolerance) issues.push("The independent tension path exceeds its documented allowable.");
  if (reaction > compressionAllowableLbf + tolerance) issues.push("The independent compression path exceeds its documented allowable.");
  return { state: issues.length ? "exceeded" as const : "within" as const, lines, issues, utilization: reaction / governingAllowable, reaction };
}
