import { footingBarCountBounds, footingBarSizes, type FootingBarLayout, type LandingConcreteInput } from "./deckLandingConcreteSchema";
import { stairDimension as amount } from "./deckStairLayout";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";

type Direction = LandingConcreteInput["bottomLayer"];
type Pad = { widthIn: number; lengthIn: number; thicknessIn: number; extraPermanentLbf: number };
type Reaction = { deadLbf: number; maxLbf: number };
const landingDirections = { travel: "Along travel", across: "Across travel" };

export const landingConcreteSource = "https://www.concrete.org/store/productdetail.aspx?Format=DOWNLOAD&ItemID=318U19&Language=English&Units=US_Units";
export const squareConcretePadScope = "ACI 318-19 gravity strength comparison for solid square normalweight pads below centered concrete pedestals. Uses an orthogonal bottom mat of Grade 60 uncoated bars, 3 in earth cover and uniform net soil reaction. The detail source must cover pedestal load transfer, durability and the built reinforcement layout.";
export const landingConcreteScope = squareConcretePadScope;
const barDimensions = { "3": [0.375, 0.11], "4": [0.5, 0.2], "5": [0.625, 0.31], "6": [0.75, 0.44], "7": [0.875, 0.6], "8": [1, 0.79] } as const;
const coverIn = 3;
const steelPsi = 60_000;
const shearPhi = 0.75;
const minimumSteelRatio = 0.0018;
const squareRootSizeFactor = (depthIn: number) => Math.min(1, Math.sqrt(2 / (1 + depthIn / 10)));

/** Upper gross thickness from the least fixed bottom reinforcement in a square pad. */
export function squarePadSteelThicknessLimit(sideIn: number, { travel, across }: Pick<LandingConcreteInput, "travel" | "across">) {
  const leastSteel = Math.min(travel.count * barDimensions[travel.size][1], across.count * barDimensions[across.size][1]);
  return (leastSteel + epsilon) / (minimumSteelRatio * sideIn);
}

export function equalSquarePadBarLayouts() {
  const { min, max } = footingBarCountBounds;
  return footingBarSizes.flatMap((size) => Array.from({ length: max - min + 1 }, (_, index) => ({ size, count: min + index })))
    .sort((a, b) => footingBarArea(a) - footingBarArea(b) || a.count - b.count);
}

const footingBarArea = ({ size, count }: FootingBarLayout) => count * barDimensions[size][1];

/** Net strength-level reaction after the uniform pad self-weight cancels over each cantilever. */
export function landingConcreteActions(pad: Pad, reaction: Reaction) {
  const deadLbf = reaction.deadLbf + pad.extraPermanentLbf;
  const liveLbf = reaction.maxLbf - reaction.deadLbf;
  const deadOnlyLbf = 1.4 * deadLbf;
  const combinedLbf = 1.2 * deadLbf + 1.6 * liveLbf;
  const factoredLbf = Math.max(deadOnlyLbf, combinedLbf);
  return { factoredLbf, netPsi: factoredLbf / (pad.widthIn * pad.lengthIn), combination: deadOnlyLbf >= combinedLbf ? "1.4D" : "1.2D + 1.6L" };
}

function checkDirection(pad: Pad, input: LandingConcreteInput, direction: Direction, netPsi: number, basis: string) {
  const travel = direction === "travel";
  const run = travel ? pad.widthIn : pad.lengthIn, strip = travel ? pad.lengthIn : pad.widthIn;
  const pedestalIn = travel ? input.pedestalTravelIn : input.pedestalAcrossIn;
  const { size, count } = input[direction];
  const [diameterIn, barAreaIn2] = barDimensions[size];
  const steelIn2 = count * barAreaIn2;
  const layerOffsetIn = direction === input.bottomLayer ? 0 : barDimensions[input[input.bottomLayer].size][0];
  const depthIn = pad.thicknessIn - coverIn - diameterIn / 2 - layerOffsetIn;
  const projectionIn = (run - pedestalIn) / 2;
  const spacingIn = (strip - 2 * coverIn - diameterIn) / (count - 1);
  const minimumClearIn = Math.max(1, diameterIn, 4 * input.aggregateIn / 3);
  const maxSpacingIn = Math.min(pad.thicknessIn * 2, 18);
  const minSteelIn2 = minimumSteelRatio * strip * pad.thicknessIn;
  const momentLbfIn = netPsi * strip * projectionIn ** 2 / 2;
  const shearLbf = netPsi * strip * Math.max(0, projectionIn - depthIn);
  const lines = [`${basis} · ${count} #${size} bars · ${amount(spacingIn)} in on center · ${amount(depthIn)} in effective depth · ${amount(steelIn2)} in² steel, ${amount(minSteelIn2)} in² minimum.`];
  const issues: string[] = [];
  const developmentIssues: string[] = [];
  if (spacingIn - diameterIn < minimumClearIn - epsilon) issues.push(`${basis} bar layout provides less than the required ${amount(minimumClearIn)} in clear spacing.`);
  if (spacingIn > maxSpacingIn + epsilon) issues.push(`${basis} bar spacing exceeds ${maxSpacingIn} in at the critical section.`);
  if (steelIn2 < minSteelIn2 - epsilon) issues.push(`${basis} reinforcement is below the minimum steel area.`);
  if (depthIn < 6 - epsilon) issues.push(`${basis} effective depth is below the 6 in ACI minimum for bottom reinforcement in this shallow foundation.`);
  if (depthIn <= epsilon || spacingIn <= diameterIn + epsilon) return { lines, issues, developmentIssues, depthIn };

  if (input.development.method === "straight") {
    // ACI 25.4.2.4, normalweight with zero transverse confinement credit. Use ψs = 1 conservatively.
    const bondRatio = Math.min(2.5, Math.min(coverIn + diameterIn / 2, spacingIn / 2) / diameterIn);
    const developmentIn = Math.max(12, 0.075 * steelPsi / (Math.sqrt(input.concretePsi) * bondRatio) * diameterIn);
    const availableIn = Math.max(0, projectionIn - coverIn);
    lines.push(`${basis} straight bar development · ${amount(availableIn)} in available versus ${amount(developmentIn)} in required at the pedestal face.`);
    if (availableIn < developmentIn - epsilon) {
      const issue = `${basis} straight bars lack full development from the pedestal face to the pad edge.`;
      developmentIssues.push(issue);
      issues.push(issue);
    }
  }

  const a = steelIn2 * steelPsi / (0.85 * input.concretePsi * strip);
  const beta1 = Math.max(0.65, 0.85 - 0.05 * Math.max(0, input.concretePsi - 4000) / 1000);
  const tensionStrain = 0.003 * (depthIn / (a / beta1) - 1);
  if (tensionStrain < 0.003 + steelPsi / 29_000_000) {
    issues.push(`${basis} flexure exceeds this comparison’s tension-controlled reinforcement range.`);
  } else {
    const strengthLbfIn = 0.9 * steelIn2 * steelPsi * (depthIn - a / 2);
    lines.push(`${basis} flexure · ${amount(momentLbfIn)} lbf·in demand versus ${amount(strengthLbfIn)} lbf·in design strength.`);
    if (momentLbfIn > strengthLbfIn + epsilon) issues.push(`${basis} flexure demand exceeds the calculated design strength.`);
  }
  // ACI 22.5.5.1(c), no axial compression or shear reinforcement. Retain the size factor.
  const rho = steelIn2 / (strip * depthIn);
  const shearStressPsi = Math.min(5, 8 * squareRootSizeFactor(depthIn) * Math.cbrt(rho)) * Math.sqrt(input.concretePsi);
  const shearStrengthLbf = shearPhi * shearStressPsi * strip * depthIn;
  lines.push(`${basis} one-way shear at d from the pedestal face · ${amount(shearLbf)} lbf demand versus ${amount(shearStrengthLbf)} lbf design strength.`);
  if (shearLbf > shearStrengthLbf + epsilon) issues.push(`${basis} one-way shear demand exceeds the calculated design strength.`);
  return { lines, issues, developmentIssues, depthIn };
}

export function reviewLandingConcretePad(pad: Pad, input: LandingConcreteInput, reaction: Reaction, post: { widthIn: number; lengthIn: number }) {
  return reviewSquareConcretePad(pad, input, reaction, post, landingDirections);
}

export function reviewSquareConcretePad(pad: Pad, input: LandingConcreteInput, reaction: Reaction,
  bearing: { widthIn: number; lengthIn: number }, labels: Record<Direction, string>) {
  if (Math.abs(pad.widthIn - pad.lengthIn) > epsilon)
    return { lines: [], issues: ["Use a square pad for this uniform two-way reinforcement comparison. Rectangular pad reinforcement distribution needs a separate design."], developmentIssues: [] };
  if (input.pedestalTravelIn < bearing.widthIn - epsilon || input.pedestalAcrossIn < bearing.lengthIn - epsilon ||
      input.pedestalTravelIn >= pad.widthIn - epsilon || input.pedestalAcrossIn >= pad.lengthIn - epsilon)
    return { lines: [], issues: ["The centered concrete pedestal needs to contain the post footprint and fit inside the pad with a projection on every side."], developmentIssues: [] };
  const { factoredLbf, netPsi, combination } = landingConcreteActions(pad, reaction);
  if (factoredLbf <= epsilon) return { lines: [], issues: ["A compressive gravity reaction is needed for the concrete pad section checks."], developmentIssues: [] };
  const lines = [`${combination} governs · ${amount(factoredLbf)} lbf factored centered load · ${amount(netPsi * 144)} psf net upward pressure for concrete section forces.`];
  const issues: string[] = [];
  const travel = checkDirection(pad, input, "travel", netPsi, labels.travel);
  const across = checkDirection(pad, input, "across", netPsi, labels.across);
  const developmentIssues = [...travel.developmentIssues, ...across.developmentIssues];
  lines.push(...travel.lines, ...across.lines);
  issues.push(...travel.issues, ...across.issues);

  // Use the smaller effective depth in both the punching perimeter and resistance.
  const depthIn = Math.min(travel.depthIn, across.depthIn);
  if (depthIn <= epsilon) return { lines, issues, developmentIssues };
  const widthIn = input.pedestalTravelIn + depthIn, lengthIn = input.pedestalAcrossIn + depthIn;
  if (widthIn >= pad.widthIn - epsilon || lengthIn >= pad.lengthIn - epsilon) {
    issues.push("The d/2 punching perimeter reaches a pad edge. Verify the governing shear section for this compact detail.");
    return { lines, issues, developmentIssues };
  }
  const perimeterIn = 2 * (widthIn + lengthIn), shearAreaIn2 = perimeterIn * depthIn;
  const beta = Math.max(input.pedestalTravelIn, input.pedestalAcrossIn) / Math.min(input.pedestalTravelIn, input.pedestalAcrossIn);
  const concreteStressPsi = squareRootSizeFactor(depthIn) * Math.sqrt(input.concretePsi);
  const punchingLbf = netPsi * (pad.widthIn * pad.lengthIn - widthIn * lengthIn);
  const strengthLbf = shearPhi * Math.min(4, 2 + 4 / beta, 2 + 40 * depthIn / perimeterIn) * concreteStressPsi * shearAreaIn2;
  lines.push(`Two-way punching shear · ${amount(perimeterIn)} in perimeter · ${amount(punchingLbf)} lbf demand versus ${amount(strengthLbf)} lbf design strength.`);
  if (punchingLbf > strengthLbf + epsilon) issues.push("Two-way punching shear demand exceeds the calculated design strength.");
  if (punchingLbf / shearAreaIn2 > shearPhi * 2 * concreteStressPsi + epsilon)
    issues.push("Punching stress requires a separate check of concentrated-load reinforcement at the pedestal under ACI 318-19 8.6.1.2.");
  return { lines, issues, developmentIssues };
}
