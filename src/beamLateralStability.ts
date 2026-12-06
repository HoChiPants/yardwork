export const beamLateralStabilitySource =
  "https://awc.org/wp-content/uploads/2021/10/AWC_NDS2018-withCommentary_20210113_AWCWebsite_Appendix.pdf";
export const beamLateralStabilityScope =
  "Applies the 2018 NDS beam stability equation to edgewise or square sawn members. Use the longest applicable NDS effective length for each compression edge and the adjusted minimum modulus for stability. Each edge’s peak bending is compared with its lowest allowable. Verify lateral and rotational restraint at the bearings and document the braces and their attachments.";

export const beamSlendernessLimit = 50;

export function beamLateralStability(
  width: number,
  depth: number,
  effectiveLength: number,
  adjustedMinModulus: number,
  bendingBeforeStability: number,
) {
  const slendernessSquared = (effectiveLength * depth) / width ** 2;
  const slenderness = Math.sqrt(slendernessSquared);
  const elasticBucklingPsi = (1.2 * adjustedMinModulus) / slendernessSquared;
  const ratio = elasticBucklingPsi / bendingBeforeStability;
  // Rationalize the smaller root to avoid cancellation for a short braced segment.
  const factor =
    (2 * ratio) / (1 + ratio + Math.hypot(1 - ratio, Math.sqrt(0.2 * ratio)));
  return {
    slenderness,
    elasticBucklingPsi,
    factor,
    allowablePsi: bendingBeforeStability * factor,
  };
}
