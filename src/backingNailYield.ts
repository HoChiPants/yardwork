import { dowelYieldModes } from "./dowelYieldModes";
import { backingToeAngle, type BackingNailLayout, type BackingNailYieldInput } from "./partitionBackingNailsSchema";
import { partitionNails } from "./partitionNailingSchema";

export const backingNailYieldScope = "2018 NDS single-shear yield check for horizontal ASTM F1667 S1 nails carrying vertical load. Use assigned specific gravities and documented nail bending yield strength. Enter the product of remaining applicable ASD factors for the governing load duration and service conditions. The end-grain or toe-nail factor is applied here. The whole-joint allowable must account for splitting, spacing, load sharing and any other concurrent actions.";

type NailLengths = { sideBearingIn: number; penetration: number };

export function backingNailYield(layout: BackingNailLayout, fit: { issues: string[]; marks: NailLengths[] }, input: BackingNailYieldInput) {
  const d = partitionNails[layout.nail].diameter;
  if (fit.issues.length || fit.marks.length !== layout.count ||
    fit.marks.some(({ sideBearingIn, penetration }) => sideBearingIn <= 0 || penetration + 1e-6 < 6 * d)) return;
  const end = layout.method === "end";
  const mainBearing = 16600 * (end ? input.blockGravity : input.joistGravity) ** 1.84;
  const sideBearing = 16600 * (end ? input.joistGravity : input.blockGravity) ** 1.84;
  const methodFactor = end ? 0.67 : 0.83;
  const nails = fit.marks.map(({ sideBearingIn: shaftInSide, penetration }) => {
    // The main member contains the tapered point. NDS 12.3.5.3 permits a 2D point length.
    const mainBearingIn = penetration - d;
    // C12.1.6.3 uses the projection normal to the interface for the toe-nailed side member.
    const sideBearingIn = end ? shaftInSide : shaftInSide * Math.cos(backingToeAngle);
    // NDS 2018 Table 12.3.1B, D ≤ .170 in.
    const reduction = 2.2;
    const modes = dowelYieldModes({ diameter: d, mainLength: mainBearingIn, sideLength: sideBearingIn, mainBearing,
      sideBearing, bendingYield: input.dowelYieldPsi, bearingReduction: reduction, rotationReduction: reduction, hingeReduction: reduction });
    const [mode, referenceLbf] = Object.entries(modes).reduce((lowest, candidate) => candidate[1] < lowest[1] ? candidate : lowest);
    return { mode, referenceLbf, adjustedLbf: referenceLbf * methodFactor * input.otherFactors, mainBearingIn, sideBearingIn };
  });
  return { nails, methodFactor, sumLbf: nails.reduce((sum, { adjustedLbf }) => sum + adjustedLbf, 0) };
}

export function backingNailYieldLine(result: NonNullable<ReturnType<typeof backingNailYield>>) {
  const amount = (value: number) => Number(value.toFixed(2));
  const modes = [...new Set(result.nails.map(({ mode }) => mode))];
  const values = result.nails.map(({ adjustedLbf }) => adjustedLbf);
  const [least, most] = [Math.min(...values), Math.max(...values)];
  return `2018 NDS yield · Mode ${modes.join(", ")} · ${amount(least)}${most - least > 0.005 ? `–${amount(most)}` : ""} lbf per nail adjusted · ${amount(result.sumLbf)} lbf sum of individual yield allowables · ${result.methodFactor} method factor.`;
}
