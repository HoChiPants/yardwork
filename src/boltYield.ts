import { dowelYieldModes } from "./dowelYieldModes";
import type { BoltYieldDesignInput, BraceBoltLayoutInput, BraceBoltLayoutsInput } from "./floorPostLateralSchema";

export const boltYieldSource = "https://awc.org/wp-content/uploads/2021/10/AWC_NDS2018-withCommentary_20210928_AWCWebsite_Chapter12.pdf";
export const boltYieldScope = "Use full-body bolts from ¼ to 1 in in wood-to-wood or wood-to-steel details with faces in contact, full shank bearing and lateral load perpendicular to the bolt. Enter each wood member’s assigned specific gravity and angle to grain, each steel plate’s documented dowel bearing strength, and the bolt’s bending yield strength. Apply the remaining ASD factors apart from group action and geometry. Check local wood failure and metal parts through the project connection design.";
export const usesBoltYield = (layouts?: BraceBoltLayoutsInput) => [layouts?.upper, layouts?.lower].some((pin) =>
  pin?.yieldDesign || pin?.support?.group === "separate" && pin.support.row.yieldDesign);

type Member = BoltYieldDesignInput["main"];
function memberBearing(diameter: number, member: Member) {
  if (member.material === "steel") return { angle: 0, bearing: member.bearingPsi };
  const parallel = 11200 * member.specificGravity;
  const across = 6100 * member.specificGravity ** 1.45 / Math.sqrt(diameter);
  const radians = member.grainAngleDegrees * Math.PI / 180;
  return { angle: member.grainAngleDegrees, bearing: parallel * across / (parallel * Math.sin(radians) ** 2 + across * Math.cos(radians) ** 2) };
}

export function braceBoltYield(row: Pick<BraceBoltLayoutInput, "diameterIn">, design: BoltYieldDesignInput) {
  const diameter = row.diameterIn;
  const main = memberBearing(diameter, design.main), side = memberBearing(diameter, design.side);
  const angleFactor = 1 + Math.max(main.angle, side.angle) / 360;
  const modes = dowelYieldModes({ diameter, mainLength: design.main.bearingIn, sideLength: design.side.bearingIn, mainBearing: main.bearing,
    sideBearing: side.bearing, bendingYield: design.boltYieldPsi, bearingReduction: 4 * angleFactor, rotationReduction: 3.6 * angleFactor,
    hingeReduction: 3.2 * angleFactor, symmetricDouble: design.shear === "symmetric-double" });
  // Section 11.2.3 precludes increasing steel bearing strength with wood ASD factors.
  const adjusted = Object.entries(modes).map(([mode, referenceLbf]) => {
    const steelBearing = mode === "Im" && design.main.material === "steel" || mode === "Is" && design.side.material === "steel";
    const factor = steelBearing ? Math.min(1, design.otherAsdFactors) : design.otherAsdFactors;
    return { mode, referenceLbf, factor, adjustedLbf: referenceLbf * factor };
  });
  const governing = adjusted.reduce((lowest, value) => value.adjustedLbf < lowest.adjustedLbf ? value : lowest);
  return { ...governing, mainBearingPsi: main.bearing, sideBearingPsi: side.bearing, angleFactor };
}

const amount = (value: number) => Number(value.toPrecision(7));
export function braceBoltYieldLine(result: ReturnType<typeof braceBoltYield>) {
  return `NDS 2018 bolt yield · Mode ${result.mode} governs after ASD adjustments · ${amount(result.referenceLbf)} lbf reference · ${amount(result.factor)} ASD factor · ${amount(result.adjustedLbf)} lbf per bolt before Cg and geometry · bearing strengths ${amount(result.mainBearingPsi)} and ${amount(result.sideBearingPsi)} psi · Kθ ${amount(result.angleFactor)}.`;
}
