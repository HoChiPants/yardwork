import type { PostConnectionCase } from "./floorPostConnectionSchema";
import { floorPostMomentPatternSchema, type FloorPostMomentPattern } from "./floorPostLateralSchema";

export const floorPostMomentPatternSource = "https://www.colorado.edu/program/ide/sites/default/files/attached-files/introductory_engineering_design_textbook_0_0.pdf";
export const floorPostMomentPatternScope = "Use this model for the span between the post base and the upper lateral restraint, with rotation free at both supports. Use one load pattern for both axes and apply all transverse load within that span. Verify the upper restraint and any post beyond it separately.";

export type FloorPostMomentPatternContext = {
  heightIn: number;
  baseShear: Pick<PostConnectionCase["demand"], "width" | "depth">;
};

type PostMomentEffects = {
  spanIn: number;
  upper: FloorPostMomentPatternContext["baseShear"];
  applied: FloorPostMomentPatternContext["baseShear"];
  peakStationIn: number;
  widthMomentLbfIn: number;
  depthMomentLbfIn: number;
  effectiveWidthIn: number;
  effectiveDepthIn: number;
};

export function floorPostMomentEffects(context: FloorPostMomentPatternContext, input: FloorPostMomentPattern): PostMomentEffects | { problem: string } {
  const parsed = floorPostMomentPatternSchema.safeParse(input);
  if (!parsed.success) return { problem: "Enter a positive restraint span and keep the point load strictly between the restraints." };
  const pattern = parsed.data;
  const { spanIn } = pattern;
  if (spanIn > context.heightIn) return { problem: "The upper lateral restraint is above the modeled post. Enter the supported span measured from the post base." };
  const { width, depth } = context.baseShear;
  // Recover first-order moments from the signed force delivered to the lower pin.
  // Uniform: Mmax = qL²/8 = Rbase·L/4. Point: Mmax = Rbase·a.
  const momentIn = pattern.distribution === "point" ? pattern.heightIn : spanIn / 4;
  const upperFactor = pattern.distribution === "point" ? pattern.heightIn / (spanIn - pattern.heightIn) : 1;
  const upper = { width: width * upperFactor, depth: depth * upperFactor };
  const applied = { width: width + upper.width, depth: depth + upper.depth };
  return { spanIn, upper, applied, peakStationIn: pattern.distribution === "point" ? pattern.heightIn : spanIn / 2,
    widthMomentLbfIn: width * momentIn, depthMomentLbfIn: depth * momentIn, effectiveWidthIn: spanIn, effectiveDepthIn: spanIn };
}

const amount = (value: number) => Number(value.toPrecision(6));

export function upperPostRestraintDemandLine({ upper }: PostMomentEffects) {
  const force = (value: number) => Math.abs(value) < 0.005 ? amount(value) : Number(value.toFixed(2));
  return `Load delivered to the upper restraint · ${force(upper.width)} lbf along width · ${force(upper.depth)} lbf along depth.`;
}

export function floorPostMomentPatternLines(pattern: FloorPostMomentPattern, effects: ReturnType<typeof floorPostMomentEffects>) {
  if ("problem" in effects) return [effects.problem];
  return [
    `Pinned span · ${amount(effects.spanIn)} in with ${pattern.distribution === "point" ? `a point load ${amount(pattern.heightIn)} in above the base` : "uniform lateral load"}. Peak moment at ${amount(effects.peakStationIn)} in above the base.`,
    `Implied applied lateral load · ${amount(effects.applied.width)} lbf along width · ${amount(effects.applied.depth)} lbf along depth.`,
    upperPostRestraintDemandLine(effects),
  ];
}
