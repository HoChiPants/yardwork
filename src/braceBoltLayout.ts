import { boltGroupAction, boltGroupActionLine } from "./boltGroupAction";
import { braceBoltYield, braceBoltYieldLine } from "./boltYield";
import type { BeamDiagonalTensionInput, BraceBoltLayoutInput, BraceBoltLayoutsInput, PinSupportBoltLayoutInput } from "./floorPostLateralSchema";
import { steelTensionPlate, steelTensionPlateLines } from "./steelTensionPlate";

export const braceBoltLayoutSource = "https://awc.org/wp-content/uploads/2021/10/AWC_NDS2018-withCommentary_20210928_AWCWebsite_Chapter12.pdf";
export const braceBoltLayoutScope = "Use measured center distances in the retained sawn brace for one row of standard through-bolts perpendicular to the wide face, loaded parallel to grain. A documented group allowance includes all applicable adjustments except geometry. Confirm the full joint allowance separately, including the other members and shear planes.";
export const supportBoltLayoutScope = "Use the center distances from the actual supporting-wood detail. The bolt axis must be perpendicular to the force and to grain. Confirm the load acts along the row. Use the shared group for the same bolts, or enter the separate supporting group connected by the project hardware. The cited design covers cross-grain splitting and any required reinforcement.";

const epsilon = 1e-8;
const amount = (value: number) => Number(value.toPrecision(7));
type Stock = { stockLengthIn: number; widthIn: number; depthIn: number };
export type BoltSupport = {
  label: string;
  grain: "parallel" | "perpendicular" | "oblique";
  stockLengthIn: number;
  crossSpanIn: number;
  sharedAxisFits: boolean;
};
type Distance = { label: string; actualIn: number; minimumIn: number; fullIn?: number };

function layoutCheck(input: Pick<BraceBoltLayoutInput, "boltCount" | "diameterIn" | "holeIn" | "spacingIn" | "fullGeometryLateralLbf" | "groupAction" | "yieldDesign" | "steelPlate">,
  distances: Distance[], fitProblems: string[], tension: boolean, shared = false) {
  const holeClearance = input.holeIn - input.diameterIn;
  const problems = distances.filter(({ actualIn, minimumIn }) => actualIn + epsilon < minimumIn)
    .map(({ label }) => `${label} distance is below the NDS minimum.`);
  if (holeClearance + epsilon < 1 / 32 || holeClearance - epsilon > 1 / 16)
    problems.push("Hole diametral clearance is outside the NDS range of 1/32 to 1/16 in.");
  const yieldCheck = input.yieldDesign && braceBoltYield(input, input.yieldDesign);
  const action = input.groupAction && boltGroupAction(input, input.groupAction, yieldCheck?.adjustedLbf);
  const group = action && !("problem" in action) ? action : undefined;
  const fullGeometryLbf = group?.fullGeometryLbf ?? input.fullGeometryLateralLbf ?? yieldCheck?.adjustedLbf;
  if (action && "problem" in action) problems.push(action.problem);
  problems.push(...fitProblems);
  const factor = problems.length ? undefined : Math.min(1, ...distances.flatMap(({ actualIn, fullIn }) => fullIn ? [actualIn / fullIn] : []));
  const plate = !shared && input.steelPlate && (tension ? steelTensionPlate(input, input.steelPlate)
    : { problem: "The steel tension plate check requires an axial tension case." });
  const steelPlate = plate && !("problem" in plate) ? plate : undefined;
  if (plate && plate.problem) problems.push(plate.problem);
  return { input, distances, holeClearance, problems, factor, group, yieldCheck, steelPlate,
    lateralLbf: factor === undefined || fullGeometryLbf === undefined ? undefined : factor * fullGeometryLbf };
}

export function braceBoltLayout(stock: Stock, tension: boolean, species: BraceBoltLayoutsInput["species"], input: BraceBoltLayoutInput) {
  const { boltCount, diameterIn: d, holeIn, endIn, edgeIn, spacingIn } = input;
  // NDS tables 12.5.1A–C, with no spacing between rows for this single-row layout.
  const fullEndIn = d * (tension ? species === "softwood" ? 7 : 5 : 4);
  const distances: Distance[] = [
    { label: tension ? "Loaded end" : "End", actualIn: endIn, minimumIn: fullEndIn / 2, fullIn: fullEndIn },
    { label: "Edge", actualIn: edgeIn, minimumIn: 1.5 * d },
    ...(spacingIn === undefined ? [] : [{ label: "Row spacing", actualIn: spacingIn, minimumIn: 3 * d, fullIn: 4 * d }]),
  ];
  const problems: string[] = [];
  if (2 * edgeIn > stock.widthIn + epsilon)
    problems.push("The entered minimum distance to both edges exceeds the available brace width.");
  if (endIn + (boltCount - 1) * (spacingIn ?? 0) + holeIn / 2 > stock.stockLengthIn + epsilon)
    problems.push("The entered row and hole clearance exceed the available brace stock length.");
  return layoutCheck(input, distances, problems, tension);
}

export type BraceBoltLayoutCheck = ReturnType<typeof braceBoltLayout>;
type SupportCheck = { support: BoltSupport; group: PinSupportBoltLayoutInput["group"]; layout: BraceBoltLayoutCheck };
type PinLayoutCheck = BraceBoltLayoutCheck & { support?: SupportCheck; governingLbf?: number };

export function supportBoltLayout(support: BoltSupport, braceRow: BraceBoltLayoutInput, detail: PinSupportBoltLayoutInput,
  tension = false): SupportCheck | { problem: string } {
  const { layout, group } = detail;
  if (layout.grain !== support.grain)
    return { problem: `The reaction angle to grain at ${support.label} is outside the selected supporting-wood layout. Recheck the project connection detail.` };
  if (group === "shared" && !support.sharedAxisFits)
    return { problem: `Shared bolts require an axis perpendicular to grain at ${support.label}. Use a documented joint detail or a separate supporting group for the modeled orientation.` };
  const row = group === "shared" ? braceRow : detail.row;
  const { diameterIn: d, holeIn } = row;
  const span = (row.boltCount - 1) * (row.spacingIn ?? 0);
  const perpendicular = layout.grain === "perpendicular";
  const towardEnd = !perpendicular && layout.bearing === "toward-end";
  const fullEndIn = d * (towardEnd ? layout.species === "softwood" ? 7 : 5 : 4);
  const fullSpacing = perpendicular ? layout.attachedFullSpacingIn : 4 * d;
  if (perpendicular && row.boltCount > 1 && (fullSpacing === undefined || fullSpacing + epsilon < 3 * d ||
    group === "shared" && fullSpacing + epsilon < 4 * d))
    return { problem: "Enter the full-capacity spacing required by the attached members for the cross-grain bolt row." };
  const distances: Distance[] = [
    { label: towardEnd ? "Loaded end" : "End", actualIn: layout.endIn, minimumIn: fullEndIn / 2, fullIn: fullEndIn },
    { label: perpendicular ? "Loaded edge" : "Edge", actualIn: layout.edgeIn, minimumIn: (perpendicular ? 4 : 1.5) * d },
    ...(perpendicular ? [{ label: "Unloaded edge", actualIn: layout.unloadedEdgeIn, minimumIn: 1.5 * d }] : []),
    ...(row.spacingIn === undefined ? [] : [{ label: "Row spacing", actualIn: row.spacingIn, minimumIn: 3 * d, fullIn: fullSpacing }]),
  ];
  const fitProblems: string[] = [];
  const lengthNeeded = layout.endIn + (perpendicular ? 0 : span) + holeIn / 2;
  const widthNeeded = perpendicular ? layout.edgeIn + layout.unloadedEdgeIn + span : 2 * layout.edgeIn;
  if (lengthNeeded > support.stockLengthIn + epsilon) fitProblems.push("The entered geometry exceeds the supporting stock length.");
  if (widthNeeded > support.crossSpanIn + epsilon) fitProblems.push("The entered geometry exceeds the available supporting section across grain.");
  return { support, group, layout: layoutCheck(row, distances, fitProblems, tension, group === "shared") };
}

function pinAllowance(brace: BraceBoltLayoutCheck, support?: BraceBoltLayoutCheck) {
  const limits = [brace.lateralLbf, ...(brace.input.steelPlate ? [brace.steelPlate?.allowableLbf] : []),
    ...(support ? [support.lateralLbf, ...(support.steelPlate ? [support.steelPlate.allowableLbf] : [])] : [])];
  if (brace.problems.length || support?.problems.length || limits.some((limit) => limit === undefined)) return undefined;
  return Math.min(...limits.filter((limit) => limit !== undefined));
}

export type BraceBoltLayoutsCheck = { upper?: PinLayoutCheck; lower?: PinLayoutCheck; exceeded: boolean };
export function braceBoltLayouts(stock: Stock, axialLbf: number, input: BraceBoltLayoutsInput,
  tension?: BeamDiagonalTensionInput, supports?: Record<"upper" | "lower", BoltSupport>): BraceBoltLayoutsCheck | { problem: string } {
  if (axialLbf === 0) return { problem: "A signed axial brace force is required to select the NDS end-distance condition." };
  const checked = (side: "upper" | "lower"): PinLayoutCheck | { problem: string } | undefined => {
    const layout = input[side], tearOut = tension?.rowTearOut?.[side];
    if (!layout) return undefined;
    if (axialLbf < 0 && (layout.steelPlate || layout.support?.group === "separate" && layout.support.row.steelPlate))
      return { problem: "The steel tension plate check requires an axial tension case. Use a documented compression connection detail for this load direction." };
    if (tearOut && tearOut.boltCount !== layout.boltCount)
      return { problem: `Match the ${side === "upper" ? "beam" : "lower"} pin bolt count in the layout and tear-out checks.` };
    const maximumShearArea = stock.depthIn * Math.min(layout.endIn, layout.spacingIn ?? layout.endIn);
    if (tearOut && tearOut.criticalShearAreaIn2 > maximumShearArea + epsilon)
      return { problem: `The ${side === "upper" ? "beam" : "lower"} pin tear-out area exceeds the area available from the entered distances and brace thickness.` };
    if (tension && tension.netAreaIn2 > stock.depthIn * Math.max(0, stock.widthIn - layout.holeIn) + epsilon)
      return { problem: `The documented net area exceeds the section with the ${side === "upper" ? "beam" : "lower"} pin hole deducted.` };
    const brace = braceBoltLayout(stock, axialLbf > 0, input.species, layout);
    if (!layout.support) return { ...brace, governingLbf: pinAllowance(brace) };
    const support = supports?.[side];
    if (!support) return { problem: "Resolve the modeled supporting wood member before checking its bolt layout." };
    const supported = supportBoltLayout(support, layout, layout.support, axialLbf > 0);
    if ("problem" in supported) return supported;
    return { ...brace, support: supported, governingLbf: pinAllowance(brace, supported.layout) };
  };
  const upper = checked("upper"), lower = checked("lower");
  if (upper && "problem" in upper) return { problem: upper.problem };
  if (lower && "problem" in lower) return { problem: lower.problem };
  return { upper, lower, exceeded: [upper, lower].some((pin) => [pin, pin?.support?.layout]
    .some((row) => !!(row?.problems.length || row?.steelPlate?.problems.length))) };
}

function layoutLines(label: string, factorLabel: string, check: BraceBoltLayoutCheck, showBoltCapacity = true) {
  const { input, distances, problems, factor, lateralLbf, group, yieldCheck, steelPlate } = check;
  return [
    `${label} NDS 2018 bolt geometry · ${input.boltCount} bolts · ${amount(input.diameterIn)} in bolt · ${amount(input.holeIn)} in hole.`,
    ...distances.map(({ label, actualIn, minimumIn, fullIn }) =>
      `${label} · ${amount(actualIn)} in provided · ${amount(minimumIn)} in minimum${fullIn === undefined ? "" : ` · ${amount(fullIn)} in for CΔ = 1`}.`),
    ...problems,
    ...(yieldCheck && showBoltCapacity ? [`${label} ${braceBoltYieldLine(yieldCheck)}`] : []),
    ...(group && showBoltCapacity ? [`${label} ${boltGroupActionLine(group)}`] : []),
    ...(factor === undefined || lateralLbf === undefined ? []
      : [`${factorLabel} geometry factor CΔ ${amount(factor)} · ${amount(lateralLbf)} lbf adjusted group lateral allowance.`]),
    ...(steelPlate ? steelTensionPlateLines(label, steelPlate) : []),
  ];
}

export function braceBoltLayoutLines(label: string, check: PinLayoutCheck) {
  const { support, governingLbf } = check;
  return [
    ...layoutLines(label, "Brace-side", check),
    ...(support ? layoutLines(`${label} supporting member ${support.support.label} · load ${support.support.grain} to grain`, "Supporting-side",
      support.layout, support.group === "separate") : []),
    ...(support && governingLbf !== undefined
      ? [`${label} ${support.group === "shared" ? "shared bolt group" : "separate bolt groups"} · ${amount(governingLbf)} lbf governing lateral allowance.`] : []),
    ...(!support && check.steelPlate && governingLbf !== undefined
      ? [`${label} bolt group and steel plate · ${amount(governingLbf)} lbf governing lateral allowance.`] : []),
  ];
}
