import type { BoltGroupActionInput, BraceBoltLayoutInput, BraceBoltLayoutsInput } from "./floorPostLateralSchema";

export const boltGroupActionSource = "https://awc.org/wp-content/uploads/2021/10/AWC_NDS2018-withCommentary_20200827_AWCWebsite_Chapter11.pdf#page=6";
export const boltGroupActionScope = "Use one uniform row of standard bolts aligned with the lateral load in single shear or symmetric double shear. Enter the documented per-bolt ASD lateral allowance for the complete bolt with all applicable adjustments except group action and geometry. Use gross areas for parallel-to-grain loading and documented equivalent areas and moduli for cross-grain loading. For double shear, enter the combined area of the two identical side members.";

type Row = Pick<BraceBoltLayoutInput, "boltCount" | "diameterIn" | "spacingIn">;
export const usesBoltGroupAction = (layouts?: BraceBoltLayoutsInput) => [layouts?.upper, layouts?.lower].some((pin) =>
  pin?.groupAction || pin?.support?.group === "separate" && pin.support.row.groupAction);

type GroupAction = Pick<BoltGroupActionInput, "materials" | "shear"> & {
  perBoltLbf: number;
  factor: number;
  stiffnessRatio: number;
  slip: number;
  mainEA: number;
  sideEA: number;
  unadjustedGroupLbf: number;
  fullGeometryLbf: number;
};

export function boltGroupAction(row: Row, input: BoltGroupActionInput, calculatedBoltLbf?: number): GroupAction | { problem: string } {
  const { diameterIn: diameter, boltCount: count, spacingIn } = row;
  if (diameter < 0.25 || diameter > 1 || count < 2 || spacingIn === undefined)
    return { problem: "Calculated NDS bolt group action requires two or more bolts from ¼ to 1 in diameter with a uniform pitch." } as const;
  const perBoltLbf = calculatedBoltLbf ?? input.perBoltLbf;
  if (perBoltLbf === undefined) return { problem: "Record or calculate the per-bolt lateral allowance before group action." };
  const mainEA = input.mainModulusPsi * input.mainAreaIn2;
  const sideEA = input.sideModulusPsi * input.sideAreaIn2;
  const stiffnessRatio = Math.min(mainEA, sideEA) / Math.max(mainEA, sideEA);
  const slip = (input.materials === "wood-wood" ? 180_000 : 270_000) * diameter ** 1.5;
  const delta = slip * spacingIn / 2 * (1 / mainEA + 1 / sideEA);

  // NDS Eq. 11.3-1. Use the reciprocal root and the expanded denominator to avoid subtracting large, close terms.
  const m = 1 / (1 + delta + Math.sqrt(delta * (2 + delta)));
  const power = m ** count;
  const sum = m === 1 ? 2 * count : -Math.expm1(2 * count * Math.log(m)) / (1 - m);
  const denominator = count * (m + stiffnessRatio * power * (1 + m) + power ** 2);
  const factor = Math.min(1, m * sum * (1 + stiffnessRatio) / denominator);
  return { factor, stiffnessRatio, slip, mainEA, sideEA, materials: input.materials, shear: input.shear, perBoltLbf,
    unadjustedGroupLbf: count * perBoltLbf, fullGeometryLbf: count * perBoltLbf * factor };
}

const amount = (value: number) => Number(value.toPrecision(7));

export function boltGroupActionLine(result: GroupAction) {
  return `NDS 2018 group action Cg ${amount(result.factor)} · ${result.materials === "wood-wood" ? "wood to wood" : "wood to metal"}, ${result.shear === "single" ? "single shear" : "symmetric double shear"} · EA ${amount(result.mainEA)} lbf main and ${amount(result.sideEA)} lbf combined sides · ${amount(result.perBoltLbf)} lbf per bolt · ${amount(result.unadjustedGroupLbf)} lbf before Cg · ${amount(result.fullGeometryLbf)} lbf after Cg and before geometry.`;
}
