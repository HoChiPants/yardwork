import { rectangularCompressionPressure } from "./rectangularCompressionPressure";

export function rectangularFootingPressure(
  widthIn: number,
  lengthIn: number,
  grossLbf: number,
  widthMomentLbfIn: number,
  lengthMomentLbfIn: number,
) {
  const result = rectangularCompressionPressure(
    widthIn,
    lengthIn,
    grossLbf,
    widthMomentLbfIn,
    lengthMomentLbfIn,
  );
  if (!("peakPsi" in result)) return result;
  const { peakPsi, cornerPsi, ...geometry } = result;
  return {
    ...geometry,
    peakPsf: 144 * peakPsi,
    cornerPsf: cornerPsi.map((psi) => 144 * psi),
  };
}
