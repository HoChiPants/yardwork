export const guardPointLoadLbf = 200;
export const minimumGuardHeightIn = 36;
const tolerance = 1e-5;

/** Separate outward load case at guard top, with two horizontal resultants below it. */
export function guardSideDemand(heightIn: number, tensionBelowIn: number, compressionBelowIn: number, outside: boolean) {
  const armIn = outside ? compressionBelowIn - tensionBelowIn : tensionBelowIn - compressionBelowIn;
  if (armIn <= tolerance) return;
  return {
    armIn,
    tensionLbf: guardPointLoadLbf * (heightIn + compressionBelowIn) / armIn,
    compressionLbf: guardPointLoadLbf * (heightIn + tensionBelowIn) / armIn,
  };
}
