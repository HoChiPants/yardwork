import { floorFootingEvidenceListSchema, floorFootingInputSchema, type FloorFootingEvidence, type FloorFootingInput } from "./floorFootingSchema";
import { rectangularFootingPressure } from "./floorFootingPressure";
import type { FloorPostReview } from "./floorPostChecks";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";

export const floorFootingSource = "https://codes.iccsafe.org/content/IRC2021P2/chapter-4-foundations";
export const floorFootingPressureSource = "https://ascelibrary.com/doi/10.1061/%28ASCE%29GM.1943-5622.0000874";
export const floorFootingScope =
  "Screens a level, rigid rectangular footing under gravity using the documented gross soil allowance and 2021 IRC dimensional references. Eccentric loads require documented actions at the soil bearing plane. Verify the adopted code, settlement, concrete and reinforcement, load transfer, sliding, uplift, and other load cases separately.";

type FootingBearing = {
  areaFt2: number;
  padWeightLbf: number;
  grossForceLbf: number;
  pressurePsf: number;
  minimumAreaFt2: number | null;
};

export function floorFootingBearing(input: Pick<FloorFootingInput, "widthIn" | "lengthIn" | "thicknessIn" |
  "concretePcf" | "extraPermanentLbf" | "grossAllowablePsf">, postForceLbf: number): FootingBearing {
  const areaFt2 = input.widthIn * input.lengthIn / 144;
  const padWeightPsf = input.thicknessIn / 12 * input.concretePcf;
  const padWeightLbf = areaFt2 * padWeightPsf;
  const abovePadLbf = postForceLbf + input.extraPermanentLbf;
  const grossForceLbf = abovePadLbf + padWeightLbf;
  const availablePsf = input.grossAllowablePsf - padWeightPsf;
  return {
    areaFt2, padWeightLbf, grossForceLbf,
    pressurePsf: abovePadLbf / areaFt2 + padWeightPsf,
    minimumAreaFt2: availablePsf > 0 ? abovePadLbf / availablePsf : null,
  };
}

export function footingSiteSignature(project: Project, review: FloorPostReview) {
  if (!review.section || !review.supportedBy) return;
  return footingGeometrySignature(project, review.postId, review.baseId);
}

export function footingGeometrySignature(project: Project, postId: string, baseId?: string) {
  const post = project.pieces.find(({ id, offcut }) => id === postId && !offcut);
  if (!post) return;
  const site = project.projectCode;
  const base = project.pieces.find(({ id }) => id === baseId);
  return bindingHash([
    post.position, post.rotation, post.size,
    base ? [base.id, base.position, base.rotation, base.size, base.cutPlanes] : "floor",
    site ? [site.region, site.siteReference, site.buildingAuthority, site.codePath, site.projectDate] : null,
  ]);
}

export function saveFloorFootingEvidence(project: Project, post: FloorPostReview, input: FloorFootingInput | null) {
  const plans = (project.floorFootingEvidence ?? []).filter(({ postId }) => postId !== post.postId);
  if (input) {
    const signature = footingSiteSignature(project, post);
    if (!signature) throw Error("The post needs a modeled base before assigning measured footing evidence.");
    const { actions, ...geometry } = floorFootingInputSchema.parse(input);
    const previous = project.floorFootingEvidence?.find(({ postId }) => postId === post.postId);
    const actionCases = previous?.actionCases?.filter(({ caseKey }) => caseKey !== post.caseKey) ?? [];
    if (!actions && requiresFootingActions(post, previous, geometry))
      throw Error("Record a footing design for the combined axial load and moment.");
    if (actions) {
      if (!post.baseLoad || !post.signature || !geometry.bearingOffset)
        throw Error("Document the footing bearing offset and resolve the modeled post reaction before saving base actions.");
      actionCases.push({ ...actions, caseKey: post.caseKey, signature: footingActionSignature(signature, geometry, post) });
    }
    plans.push({ ...geometry, postId: post.postId, signature, ...(actionCases.length && { actionCases }),
      ...(previous?.concreteCases?.length && { concreteCases: previous.concreteCases }),
      ...(previous?.soilLateralCases?.length && { soilLateralCases: previous.soilLateralCases }),
      ...(previous?.lateralStrengthCases?.length && { lateralStrengthCases: previous.lateralStrengthCases }) });
  }
  return { ...project, floorFootingEvidence: floorFootingEvidenceListSchema.parse(plans), guideFingerprint: null };
}

function requiresFootingActions(post: FloorPostReview, evidence?: FloorFootingEvidence, geometry: FloorFootingInput | undefined = evidence) {
  return !!(post.bending || post.baseLoad?.eccentric || evidence?.actionCases?.length ||
    geometry?.bearingOffset?.widthIn || geometry?.bearingOffset?.lengthIn);
}

function footingActionSignature(site: string, geometry: FloorFootingInput, post: FloorPostReview) {
  const { widthIn, lengthIn, thicknessIn, contactWidthIn, contactLengthIn, concretePcf, extraPermanentLbf, bearingOffset } = geometry;
  return bindingHash([site, widthIn, lengthIn, thicknessIn, contactWidthIn, contactLengthIn, concretePcf, extraPermanentLbf,
    bearingOffset?.widthIn, bearingOffset?.lengthIn, post.caseKey, post.signature, post.baseLoad?.force]);
}

type EccentricCase = {
  label: string;
  axialLbf: number;
  widthMomentLbfIn: number;
  lengthMomentLbfIn: number;
  bearing: FootingBearing;
  pressure: ReturnType<typeof rectangularFootingPressure>;
};

type FootingCheck = {
  id: string;
  postId: string;
  evidence?: FloorFootingEvidence;
  canRecord: boolean;
  status: "missing" | "partial" | "stale" | "unavailable" | "exceeded" | "within";
  issues?: string[];
  bearing?: FootingBearing;
  requiresActions?: boolean;
  actions?: NonNullable<FloorFootingEvidence["actionCases"]>[number];
  eccentricCases?: EccentricCase[];
  upstreamComplete?: boolean;
  loadLbf?: number;
  detail: string;
};

export function reviewFloorFooting(project: Project, post: FloorPostReview): FootingCheck {
  const { postId, baseLoad } = post;
  const evidence = project.floorFootingEvidence?.find((row) => row.postId === postId);
  const signature = footingSiteSignature(project, post);
  const requiresActions = requiresFootingActions(post, evidence);
  const actions = evidence?.actionCases?.find(({ caseKey }) => caseKey === post.caseKey);
  const row = { id: post.id, postId, evidence, requiresActions, actions, canRecord: !!(signature && baseLoad && post.signature) };
  if (!baseLoad || !signature) return { ...row, status: "unavailable",
    detail: "Resolve the post’s base contact and gravity load path before comparing soil pressure." };
  if (!evidence || (requiresActions && !actions)) return { ...row, status: "missing", loadLbf: baseLoad.force,
    detail: requiresActions ? "Verify footing pressure and moment transfer using documented reactions at the soil bearing plane for this load case."
      : "Record the measured or designed footing dimensions and the documented site soil allowance." };
  if (evidence.signature !== signature) return { ...row, status: "stale", loadLbf: baseLoad.force,
    detail: "The post, base contact, or project site changed. Reconfirm the footing and site inputs." };
  if (actions && (!evidence.bearingOffset || actions.signature !== footingActionSignature(signature, evidence, post)))
    return { ...row, status: "stale", loadLbf: baseLoad.force,
      detail: "The modeled loading or footing geometry changed. Reconfirm both documented reactions at the soil bearing plane." };
  const bearing = floorFootingBearing(evidence, baseLoad.force);
  const issues: string[] = [];
  const { widthIn, lengthIn, thicknessIn, contactWidthIn, contactLengthIn, depth, bearingOffset } = evidence;
  const halfWidthProjection = (widthIn - contactWidthIn) / 2;
  const halfLengthProjection = (lengthIn - contactLengthIn) / 2;
  const offsetWidth = bearingOffset?.widthIn ?? 0;
  const offsetLength = bearingOffset?.lengthIn ?? 0;
  const projection = [halfWidthProjection - offsetWidth, halfWidthProjection + offsetWidth,
    halfLengthProjection - offsetLength, halfLengthProjection + offsetLength];
  if (Math.min(widthIn, lengthIn) < 12) issues.push("Footing width is below the 12 in reference.");
  if (thicknessIn < 6) issues.push("Thickness is below the 6 in reference.");
  if (Math.min(...projection) < 2) issues.push("Projection is below the 2 in reference on at least one side of the bearing footprint.");
  if (Math.max(...projection) > thicknessIn) issues.push("Projection exceeds footing thickness on at least one side.");
  if (!actions && bearing.pressurePsf > evidence.grossAllowablePsf) issues.push("Gross pressure exceeds the documented soil allowance.");
  if (depth.type !== "interior" && depth.belowUndisturbedIn < 12)
    issues.push("Exterior footing bottom is shallower than the 12 in reference below undisturbed ground.");
  if (depth.type === "exterior-below-frost" && depth.belowFinishedIn < depth.localFrostMinimumIn)
    issues.push("Footing bottom is shallower than the entered local frost depth minimum.");
  const eccentricCases: EccentricCase[] | undefined = actions && [
    { label: "Dead only", ...actions.deadOnly }, { label: "Dead plus live", ...actions.deadPlusLive },
  ].map((action) => {
    const caseBearing = floorFootingBearing(evidence, action.axialLbf);
    return { ...action, bearing: caseBearing, pressure: rectangularFootingPressure(widthIn, lengthIn, caseBearing.grossForceLbf,
      action.widthMomentLbfIn, action.lengthMomentLbfIn) };
  });
  let partialContact = false;
  let unresolved = false;
  for (const { label, pressure } of eccentricCases ?? []) {
    if (pressure.status === "outside-footprint") issues.push(`${label} resultant reaches or falls outside the footing edge. The modeled soil compression cannot balance it.`);
    if (pressure.status === "unresolved") unresolved = true;
    if (pressure.status === "partial-contact") partialContact = true;
    if ("peakPsf" in pressure && pressure.peakPsf > evidence.grossAllowablePsf)
      issues.push(`${label} peak gross pressure exceeds the documented soil allowance.`);
  }
  const modeledDead = post.bearings.reduce((total, { force, liveForce }) => total + force - liveForce, baseLoad.force - post.totals.force);
  const loadDiscrepancy = !!actions && (actions.deadOnly.axialLbf + 0.01 < modeledDead || actions.deadPlusLive.axialLbf + 0.01 < baseLoad.force);
  const comparison = { ...row, bearing: actions ? undefined : bearing, eccentricCases, loadLbf: baseLoad.force, issues,
    upstreamComplete: baseLoad.complete };
  if (issues.length) return { ...comparison, status: "exceeded", detail: "One or more bearing or dimensional limits need review." };
  if (unresolved) return { ...comparison, status: "unavailable", detail: "A pressure distribution could not be resolved for the documented reactions. Verify the footing equilibrium separately." };
  if (loadDiscrepancy) return { ...comparison, status: "partial", detail: "A documented axial reaction is lower than the corresponding modeled service load. Reconcile the loads before relying on the pressure comparison." };
  if (partialContact) return { ...comparison, status: "partial", detail: "Part of the footing loses soil contact. Verify that partial contact is permitted and check foundation rotation and stability for this condition." };
  if (actions && baseLoad.patterned) return { ...comparison, status: "partial",
    detail: "This footing receives patterned floor reactions. Compare axial load and moment together for each governing live-load pattern before relying on the pressure check." };
  if (!baseLoad.complete || depth.type === "exterior-alternative") return { ...comparison, status: "partial",
    detail: "Complete the recorded support loads and any separate frost-method verification before relying on this comparison." };
  return { ...comparison, status: "within", detail: "This case is within the soil pressure and dimensional limits checked." };
}

const format = (value: number) => Number(value.toPrecision(5));

export function floorFootingReviewLines({ detail, loadLbf, evidence, bearing, eccentricCases, actions, issues, upstreamComplete }: FootingCheck) {
  const lines = [detail];
  if (loadLbf !== undefined) lines.push(`Recorded post base reaction · ${format(loadLbf)} lbf.`);
  if (evidence && (bearing || eccentricCases)) {
    const { widthIn, lengthIn, thicknessIn, grossAllowablePsf, siteSource, depth, extraPermanentLbf } = evidence;
    lines.push(`Footing · ${widthIn} × ${lengthIn} in · ${thicknessIn} in thick · ${format(widthIn * lengthIn / 144)} ft² plan area.`);
    if (bearing) lines.push(`${format(bearing.grossForceLbf)} lbf gross including ${format(bearing.padWeightLbf)} lbf footing self-weight and ${extraPermanentLbf} lbf other permanent load. ${format(bearing.pressurePsf)} psf gross pressure vs ${grossAllowablePsf} psf documented allowable.`);
    lines.push(`Footing and soil basis · ${siteSource}.`);
    if (!upstreamComplete) lines.push(eccentricCases ? "Upstream modeled loads or self-weight still need verification." : "Current pressure omits unverified upstream loads or self-weight.");
    if (bearing) {
      const area = bearing.minimumAreaFt2;
      lines.push(area !== null && Number.isFinite(area)
        ? `Soil-bearing area only · ${format(area)} ft², equivalent to a ${format(Math.sqrt(area) * 12)} in square or a ${format(2 * Math.sqrt(area / Math.PI) * 12)} in round footprint at the same thickness. Apply geometry and footing design requirements separately.`
        : "At this thickness and density, increasing footprint alone cannot bring the gross pressure below the soil allowance.");
    }
    if (eccentricCases && actions) {
      lines.push(`Reactions at the soil bearing plane · ${actions.source}. Gross pressures include ${format(eccentricCases[0].bearing.padWeightLbf)} lbf footing self-weight and ${extraPermanentLbf} lbf other centered permanent load.`);
      for (const { label, axialLbf, widthMomentLbfIn, lengthMomentLbfIn, bearing: caseBearing, pressure } of eccentricCases) {
        lines.push(`${label} · ${format(axialLbf)} lbf entered axial, ${format(caseBearing.grossForceLbf)} lbf gross, signed moments ${format(widthMomentLbfIn)} lbf·in across width and ${format(lengthMomentLbfIn)} lbf·in across length.`);
        if ("peakPsf" in pressure) {
          lines.push(`${label} · ${format(pressure.peakPsf)} psf peak vs ${grossAllowablePsf} psf documented allowable · ${format(100 * pressure.contactFraction)}% of footing in compression.`);
          lines.push(`${label} corner pressures · −width/−length ${format(pressure.cornerPsf[0])}, +width/−length ${format(pressure.cornerPsf[1])}, +width/+length ${format(pressure.cornerPsf[2])}, −width/+length ${format(pressure.cornerPsf[3])} psf.`);
        } else if (pressure.status === "unresolved") lines.push(`${label} · Pressure distribution unresolved.`);
      }
    }
    if (depth.type !== "interior") {
      lines.push(`Exterior bottom · ${depth.belowUndisturbedIn} in below undisturbed ground. Depth basis · ${depth.source}.`);
      if (depth.type === "exterior-below-frost")
        lines.push(`${depth.belowFinishedIn} in below finished grade vs ${depth.localFrostMinimumIn} in local minimum.`);
      else lines.push("An alternate frost method is recorded for separate verification.");
    }
  }
  return [...lines, ...issues ?? []];
}
