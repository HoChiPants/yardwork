import type { BraceBoltLayoutInput, BraceBoltLayoutsInput, SteelTensionPlateInput } from "./floorPostLateralSchema";

export const steelTensionPlateSource = "https://www.aisc.org/globalassets/aisc/publications/standards/a360-16-spec-and-commentary_march-2021.pdf";
export const steelTensionPlateScope = "Use the AISC 360-16 ASD check for a rectangular steel plate in axial tension with one centered bolt row and standard round holes. Enter end distances from the nearest bolt center. For paired plates, document equal load sharing. The cited joint design must cover forces at individual bolts, eccentricity, other attachments and any block shear paths outside this check.";

const edgeMinimums = new Map([[0.5, 0.75], [0.625, 0.875], [0.75, 1], [0.875, 1.125], [1, 1.25]]);
export const steelPlateDiameterSupported = (diameterIn: number) => edgeMinimums.has(diameterIn);
export const usesSteelTensionPlate = (layouts?: BraceBoltLayoutsInput) => [layouts?.upper, layouts?.lower].some((pin) =>
  pin?.steelPlate || pin?.support?.group === "separate" && pin.support.row.steelPlate);

type PlateRow = Pick<BraceBoltLayoutInput, "boltCount" | "diameterIn" | "spacingIn" | "yieldDesign" | "groupAction">;
const epsilon = 1e-8;
const amount = (value: number) => Number(value.toPrecision(7));

export function steelTensionPlate(row: PlateRow, plate: SteelTensionPlateInput) {
  const { boltCount, diameterIn, spacingIn, yieldDesign, groupAction } = row;
  const minimumEdgeIn = edgeMinimums.get(diameterIn);
  if (minimumEdgeIn === undefined)
    return { problem: "The steel tension plate check uses standard bolt diameters of 1/2, 5/8, 3/4, 7/8 or 1 in." };
  const { count, thicknessIn, widthIn, effectiveWidthIn, shearLag, loadedEndIn, oppositeEndIn, yieldKsi, tensileKsi, blockShear } = plate;
  if (groupAction?.materials === "wood-wood" || groupAction?.shear === "single" && count === 2)
    return { problem: "Match the steel plate detail to the materials and shear configuration in the bolt group calculation." };
  if (yieldDesign) {
    const steel = yieldDesign.main.material === "steel" ? yieldDesign.main : yieldDesign.side.material === "steel" ? yieldDesign.side : undefined;
    const steelCount = yieldDesign.shear === "symmetric-double" && yieldDesign.side.material === "steel" ? 2 : 1;
    if (!steel || count !== steelCount || Math.abs(thicknessIn - steel.bearingIn) > epsilon)
      return { problem: "Match the steel plate count and thickness to the steel member in the per-bolt yield calculation." };
  }
  const holeIn = diameterIn + (diameterIn === 1 ? 1 / 8 : 1 / 16);
  const netHoleIn = holeIn + 1 / 16;
  if (effectiveWidthIn <= netHoleIn)
    return { problem: "The documented effective plate width must leave a positive section after the AISC hole deduction." };
  if (blockShear && blockShear.netTensionIn2 > (widthIn - netHoleIn / 2) * thicknessIn + epsilon)
    return { problem: "The documented block shear tension area exceeds the plate section available beside the bolt hole." };
  const distances = [
    { label: "Steel plate loaded end", actualIn: loadedEndIn, minimumIn: minimumEdgeIn },
    { label: "Steel plate opposite end", actualIn: oppositeEndIn, minimumIn: minimumEdgeIn },
    { label: "Steel plate side edge", actualIn: widthIn / 2, minimumIn: minimumEdgeIn },
    ...(spacingIn === undefined ? [] : [{ label: "Steel plate bolt spacing", actualIn: spacingIn, minimumIn: 8 / 3 * diameterIn }]),
  ];
  const problems = distances.filter(({ actualIn, minimumIn }) => actualIn + epsilon < minimumIn)
    .map(({ label }) => `${label} distance is below the standard AISC 360-16 minimum for this check.`);
  const fy = yieldKsi * 1_000;
  const fu = tensileKsi * 1_000;
  const netAreaIn2 = (effectiveWidthIn - netHoleIn) * thicknessIn * shearLag;
  const boltBearing = 2.4 * diameterIn * thicknessIn * fu;
  const endClearIn = loadedEndIn - holeIn / 2;
  const rowClearIn = spacingIn === undefined ? undefined : spacingIn - holeIn;
  const holeStrength = (clearIn: number) => Math.min(boltBearing, 1.2 * clearIn * thicknessIn * fu);
  const limits = [
    { label: "gross-section yielding", lbf: count * fy * effectiveWidthIn * thicknessIn / 1.67 },
    { label: "effective net-section rupture", lbf: count * fu * netAreaIn2 / 2 },
    { label: "bolt-hole bearing and tear-out", lbf: count * (holeStrength(endClearIn) + (boltCount - 1) * holeStrength(rowClearIn ?? 0)) / 2 },
  ];
  if (blockShear) {
    const { grossShearIn2, netShearIn2, netTensionIn2, stressFactor } = blockShear;
    limits.push({ label: "documented block shear path",
      lbf: count * (Math.min(0.6 * fy * grossShearIn2, 0.6 * fu * netShearIn2) + stressFactor * fu * netTensionIn2) / 2 });
  }
  const governing = limits.reduce((lowest, limit) => limit.lbf < lowest.lbf ? limit : lowest);
  return { plate, holeIn, netHoleIn, netAreaIn2, distances, endClearIn, rowClearIn, problems, limits, governing,
    allowableLbf: problems.length ? undefined : governing.lbf };
}

type CheckedPlate = Exclude<ReturnType<typeof steelTensionPlate>, { problem: string }>;

export function steelTensionPlateLines(label: string, check: CheckedPlate) {
  const { plate, holeIn, netHoleIn, distances, problems, endClearIn, rowClearIn, netAreaIn2, limits, governing } = check;
  return [
    `${label} AISC 360-16 ASD steel tension plate · ${plate.count} ${plate.count === 1 ? "plate" : "identical plates"} · ${amount(holeIn)} in standard hole · ${amount(netHoleIn)} in net-section hole deduction.`,
    ...distances.map(({ label, actualIn, minimumIn }) => `${label} · ${amount(actualIn)} in provided · ${amount(minimumIn)} in standard minimum.`),
    ...problems,
    ...(!problems.length ? [
      `Steel plate per-plate effective net area ${amount(netAreaIn2)} in² · loaded-end clear distance ${amount(endClearIn)} in${rowClearIn === undefined ? "" : ` · minimum clear distance between holes ${amount(rowClearIn)} in`}.`,
      ...limits.map(({ label, lbf }) => `Steel plate ${label} · ${amount(lbf)} lbf ASD allowance.`),
      `Steel plate governing allowance ${amount(governing.lbf)} lbf · ${governing.label}.`,
    ] : []),
    ...(plate.blockShear ? [] : ["Steel plate block shear requires separate documentation in the full joint design."]),
  ];
}
