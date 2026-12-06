import type { DeckLandingLateralInput, LandingSoilPadActions, LandingSoilPost } from "./deckLandingLateralSchema";
import type { DeckStairLandingInput } from "./deckStairLandingSchema";
import { stairDimension as amount } from "./deckStairLayout";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { footingSoilResponse } from "./footingSoilResponse";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

type Capacity = NonNullable<DeckStairLandingInput["capacity"]>;
type Footing = NonNullable<Capacity["footings"]>["pads"][number];
type SoilBaseAction = { postId: string; travelLbf: number; crossLbf: number; netDownLbf: number };

export const landingSoilScope = "Centered, rigid rectangular pads on level soil. Use simultaneous service load cases and site allowables on the same basis. Establish shear transfer height and sliding resistance for the actual foundation detail.";

export function landingSoilResponse(pad: Pick<Footing, "widthIn" | "lengthIn" | "thicknessIn">, concretePcf: number, padWeightFactor: number,
  base: Omit<SoilBaseAction, "postId">, detail: Pick<LandingSoilPost, "shearHeightIn" | "sliding">,
  supplement?: Omit<LandingSoilPadActions, "postId">) {
  const { widthMomentLbfIn, lengthMomentLbfIn, ...response } = footingSoilResponse({ ...pad, concretePcf }, {
    weightFactor: padWeightFactor, widthLbf: base.travelLbf, lengthLbf: base.crossLbf, netDownLbf: base.netDownLbf,
    shearHeightIn: detail.shearHeightIn, sliding: detail.sliding, extraDownwardLbf: supplement?.extraDownwardLbf,
    extraWidthMomentLbfIn: supplement?.travelMomentLbfIn, extraLengthMomentLbfIn: supplement?.crossMomentLbfIn,
  });
  return { ...response, travelMomentLbfIn: widthMomentLbfIn, crossMomentLbfIn: lengthMomentLbfIn };
}

export function reviewLandingSoilCase(project: Project, footings: Capacity["footings"], soil: NonNullable<DeckLandingLateralInput["soil"]>,
  action: DeckLandingLateralInput["cases"][number], bases: SoilBaseAction[]) {
  const issues: string[] = [], lines: string[] = [];
  if (!footings) return { lines, issues: [`${action.name} needs centered footing geometry and a site soil bearing allowable for the soil-plane comparison.`] };
  const load = action.soil;
  if (load?.padWeightFactor === undefined) return { lines, issues: [`${action.name} needs the effective footing self-weight factor for the soil-plane comparison.`] };
  for (const base of bases) {
    const hasAxial = action.axial.some(({ postId }) => postId === base.postId);
    const supplement = load.padActions.find(({ postId }) => postId === base.postId);
    if (!hasAxial && !supplement && Math.max(Math.abs(base.travelLbf), Math.abs(base.crossLbf), Math.abs(base.netDownLbf)) <= epsilon) continue;
    const prefix = `${action.name} · ${partLabel(project, base.postId)} soil plane`;
    if (!hasAxial) {
      issues.push(`${prefix} needs an explicit concurrent post axial force.`);
      continue;
    }
    const pad = footings.pads.find(({ postId }) => postId === base.postId);
    const detail = soil.posts.find(({ postId }) => postId === base.postId);
    if (!pad || !detail) {
      issues.push(`${prefix} needs the pad geometry, shear transfer height and documented sliding basis.`);
      continue;
    }
    if (pad.extraPermanentLbf > epsilon && supplement?.extraDownwardLbf === undefined) {
      issues.push(`${prefix} needs the concurrent below-post load because the gravity footing record includes other permanent weight. Enter zero explicitly if this case excludes it.`);
      continue;
    }
    const soilCase = landingSoilResponse(pad, footings.concretePcf, load.padWeightFactor, base, detail, supplement);
    lines.push(`${prefix} · ${amount(soilCase.grossLbf)} lbf net downward including ${amount(soilCase.factoredPadWeightLbf)} lbf pad self-weight · ${detail.shearHeightIn} in shear transfer height · ${amount(soilCase.travelMomentLbfIn)} lbf·in travel shift moment · ${amount(soilCase.crossMomentLbfIn)} lbf·in cross shift moment · ${amount(soilCase.slidingDemandLbf)} lbf sliding demand.`);
    if (!("pressure" in soilCase)) {
      const reason = soilCase.status === "no-compression" ? "has no net downward compression" : soilCase.status === "outside-footprint"
        ? "has a bearing resultant at or beyond the footing edge" : "has unresolved compression contact";
      issues.push(`${prefix} ${reason}. Resolve the foundation load path before relying on its soil resistance.`);
      continue;
    }
    const { pressure, averagePsf, slidingAllowableLbf, slidingDemandLbf } = soilCase;
    lines.push(`${prefix} · ${amount(averagePsf)} psf gross average · ${amount(pressure.peakPsf)} psf peak bearing versus ${footings.grossAllowablePsf} psf site allowable · ${amount(pressure.contactFraction * 100)}% pad in compression · signed resultant offsets ${amount(pressure.eccentricityIn[0])} in along travel and ${amount(pressure.eccentricityIn[1])} in across.`);
    if (pressure.status === "partial-contact") issues.push(`${prefix} has partial soil contact. Verify footing rotation and settlement for this load case.`);
    if (pressure.peakPsf > footings.grossAllowablePsf + epsilon) issues.push(`${prefix} peak bearing exceeds the documented site allowable.`);
    if (slidingDemandLbf > epsilon) {
      const basis = detail.sliding.method === "friction" ? `base friction resistance at coefficient ${detail.sliding.coefficient}` : "documented sliding allowable";
      lines.push(`${prefix} · ${amount(slidingDemandLbf)} lbf resultant shear versus ${amount(slidingAllowableLbf)} lbf ${basis}.`);
      if (slidingDemandLbf > slidingAllowableLbf + epsilon) issues.push(`${prefix} sliding demand exceeds the documented resistance basis.`);
    }
  }
  return { issues, lines };
}
