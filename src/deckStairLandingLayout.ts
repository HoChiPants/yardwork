import { dcaStair, stairDimension, stairLandingDepthIn, stairRiserMaxIn, stairSection, stairTreadMinIn } from "./deckStairLayout";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import type { DeckStairLandingInput } from "./deckStairLandingSchema";

type Method = DeckStairLandingInput["method"];

export function proposeStairLanding(riseIn: number, runIn: number, depthIn: number, method: Method) {
  const limit = dcaStair[method].spanIn;
  const minimum = Math.max(4, Math.ceil((riseIn - epsilon) / stairRiserMaxIn));
  const maximum = 2 * (1 + Math.floor((limit + epsilon) / stairTreadMinIn));
  const proposals = [];
  let minimumFootprintIn: number | undefined;
  let maximumFootprintIn: number | undefined;
  for (let risers = minimum; risers <= maximum; risers++) {
    const lowerRisers = Math.floor(risers / 2), upperRisers = risers - lowerRisers;
    const riserIn = riseIn / risers;
    if (upperRisers * riserIn > dcaStair.riseMaxIn + epsilon) continue;
    minimumFootprintIn ??= (risers - 2) * stairTreadMinIn + Math.max(depthIn, stairLandingDepthIn);
    maximumFootprintIn = Math.max(maximumFootprintIn ?? 0, (risers - 2) * limit / (upperRisers - 1) + Math.max(depthIn, stairLandingDepthIn));
    if (depthIn < stairLandingDepthIn - epsilon || proposals.length === 5) continue;
    const treadIn = (runIn - depthIn) / (risers - 2);
    if (treadIn < stairTreadMinIn - epsilon || (upperRisers - 1) * treadIn > limit + epsilon) continue;
    const lowerRunIn = (lowerRisers - 1) * treadIn;
    proposals.push({ lowerRisers, upperRisers, riserIn, treadIn, lowerRunIn, upperRunIn: (upperRisers - 1) * treadIn,
      landingRiseIn: lowerRisers * riserIn, landingEndIn: lowerRunIn + depthIn, depthIn });
  }
  return { minimumFootprintIn, maximumFootprintIn, proposals };
}

export function proposedLandingLines(layout: ReturnType<typeof proposeStairLanding>, method: Method) {
  const { proposals, minimumFootprintIn, maximumFootprintIn } = layout;
  if (!proposals.length) return [minimumFootprintIn === undefined
    ? "Two flights of this stringer method cannot meet the equal-rise and span comparisons. Consider a longer-span method or another landing."
    : `With the selected ${method} stringers, possible two-flight footprints range from ${stairDimension(minimumFootprintIn)} to ${stairDimension(maximumFootprintIn!)} in at this platform depth. Check the available run and allow at least 36 in for the platform.`];
  return proposals.map((proposal) => `Place the landing ${stairDimension(proposal.lowerRunIn)} to ${stairDimension(proposal.landingEndIn)} in along the run and ${stairDimension(proposal.landingRiseIn)} in above the lower finish. ${proposal.lowerRisers} lower and ${proposal.upperRisers} upper risers at ${stairDimension(proposal.riserIn)} in, with ${stairDimension(proposal.treadIn)} in treads.`);
}

type FlightGeometry = { riseIn: number; runIn: number };

function countRange({ riseIn, runIn }: FlightGeometry, fixed?: number) {
  const min = Math.max(2, Math.ceil((riseIn - epsilon) / stairRiserMaxIn));
  return fixed === undefined ? [min, Math.max(min, Math.floor((runIn + epsilon) / stairTreadMinIn) + 1)] : [fixed, fixed];
}

export function matchLandingFlights(lower: FlightGeometry, upper: FlightGeometry, lowerFixed?: number, upperFixed?: number) {
  const [lowerMin, lowerMax] = countRange(lower, lowerFixed);
  const [upperMin, upperMax] = countRange(upper, upperFixed);
  let best: { lower: ReturnType<typeof stairSection>; upper: ReturnType<typeof stairSection>; riseDifferenceIn: number; treadDifferenceIn: number } | undefined;
  for (let count = lowerMin; count <= lowerMax; count++) {
    const target = upper.riseIn * count / lower.riseIn;
    for (const upperCount of new Set([Math.floor(target), Math.ceil(target)].map((n) => Math.max(upperMin, Math.min(upperMax, n))))) {
      const a = stairSection(lower.riseIn, lower.runIn, count), b = stairSection(upper.riseIn, upper.runIn, upperCount);
      const riseDifferenceIn = Math.abs(a.riserIn - b.riserIn), treadDifferenceIn = Math.abs(a.treadIn - b.treadIn);
      if (!best || riseDifferenceIn < best.riseDifferenceIn - epsilon ||
        (Math.abs(riseDifferenceIn - best.riseDifferenceIn) <= epsilon && treadDifferenceIn < best.treadDifferenceIn - epsilon))
        best = { lower: a, upper: b, riseDifferenceIn, treadDifferenceIn };
    }
  }
  return best!;
}

export function landingGravityDemand(lowerRunIn: number, upperRunIn: number, widthIn: number, landingAreaSqIn: number,
  { stairDeadPsf, landingDeadPsf, livePsf }: DeckStairLandingInput["loads"]) {
  const lowerAreaSqFt = lowerRunIn * widthIn / (2 * 144), upperAreaSqFt = upperRunIn * widthIn / (2 * 144);
  const landingAreaSqFt = landingAreaSqIn / 144;
  const lowerLbf = lowerAreaSqFt * (stairDeadPsf + livePsf), upperLbf = upperAreaSqFt * (stairDeadPsf + livePsf);
  const landingLbf = landingAreaSqFt * (landingDeadPsf + livePsf);
  const deadLbf = (lowerAreaSqFt + upperAreaSqFt) * stairDeadPsf + landingAreaSqFt * landingDeadPsf;
  return { lowerLbf, upperLbf, landingLbf, deadLbf, totalLbf: lowerLbf + upperLbf + landingLbf, landingAreaSqFt };
}
