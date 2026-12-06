import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { rectangularFootingPressure } from "./floorFootingPressure";

type SlidingResistance = { method: "friction"; coefficient: number } | { method: "documented"; allowableLbf: number };

export function footingSoilResponse(
  { widthIn, lengthIn, thicknessIn, concretePcf }: { widthIn: number; lengthIn: number; thicknessIn: number; concretePcf: number },
  { weightFactor, widthLbf, lengthLbf, netDownLbf, shearHeightIn, extraDownwardLbf = 0,
    extraWidthMomentLbfIn = 0, extraLengthMomentLbfIn = 0, frictionNetDownLbf, sliding }: {
    weightFactor: number; widthLbf: number; lengthLbf: number; netDownLbf: number; shearHeightIn: number;
    extraDownwardLbf?: number; extraWidthMomentLbfIn?: number; extraLengthMomentLbfIn?: number;
    frictionNetDownLbf?: number; sliding: SlidingResistance;
  },
) {
  const factoredPadWeightLbf = widthIn * lengthIn * thicknessIn * concretePcf / 1728 * weightFactor;
  const grossLbf = netDownLbf + factoredPadWeightLbf + extraDownwardLbf;
  const widthMomentLbfIn = widthLbf * shearHeightIn + extraWidthMomentLbfIn;
  const lengthMomentLbfIn = lengthLbf * shearHeightIn + extraLengthMomentLbfIn;
  const slidingDemandLbf = Math.hypot(widthLbf, lengthLbf);
  const actions = { grossLbf, factoredPadWeightLbf, widthMomentLbfIn, lengthMomentLbfIn, slidingDemandLbf };
  if (grossLbf <= epsilon) return { ...actions, status: "no-compression" as const };
  const pressure = rectangularFootingPressure(widthIn, lengthIn, grossLbf, widthMomentLbfIn, lengthMomentLbfIn);
  if (!("peakPsf" in pressure)) return { ...actions, status: pressure.status };
  const frictionNormalLbf = frictionNetDownLbf === undefined ? grossLbf : Math.max(0, Math.min(grossLbf, frictionNetDownLbf + factoredPadWeightLbf));
  const slidingAllowableLbf = sliding.method === "friction" ? sliding.coefficient * frictionNormalLbf : sliding.allowableLbf;
  return { ...actions, status: pressure.status, pressure, slidingAllowableLbf, frictionNormalLbf,
    averagePsf: grossLbf * 144 / (widthIn * lengthIn) };
}
