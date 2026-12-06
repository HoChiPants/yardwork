import { concretePostBaseForMaterial } from "./concretePostBaseReference";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { footingSiteSignature } from "./floorFootingChecks";
import { floorFootingEvidenceListSchema, type FloorFootingEvidence } from "./floorFootingSchema";
import type { FloorFoundationSoilInput } from "./floorFoundationSoilSchema";
import type { FloorPostReview } from "./floorPostChecks";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import type { PostConnectionCase } from "./floorPostConnectionSchema";
import { footingSoilResponse } from "./footingSoilResponse";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";

export const floorFoundationSoilSource = "https://codes.iccsafe.org/s/IBC2021P1/chapter-18-soils-and-foundations/IBC2021P1-Ch18-Sec1806.2";
export const floorFoundationSoilScope = "Compares sliding and soil contact for an isolated rigid pad using simultaneous service reactions at the post base. Check anchor strength, bracing, concrete strength and global stability in their applicable design cases.";
export const trialFoundationSoilScope = "Lateral trials hold the base reactions and their application elevation fixed. Reconfirm soil allowables, friction and any documented total sliding resistance for changed footing dimensions before adopting the trial.";

export type SoilCaseReview = {
  name: string;
  demand?: PostConnectionCase["demand"];
  evidence?: NonNullable<FloorFootingEvidence["soilLateralCases"]>[number];
  signature?: string;
  shearHeightIn?: number;
  slidingNeedsReview?: boolean;
  response?: ReturnType<typeof footingSoilResponse>;
  status: FloorPostReview["status"];
  detail: string;
};

function soilGeometryFacts(footing: FloorFootingEvidence) {
  const { widthIn, lengthIn, thicknessIn, contactWidthIn, contactLengthIn, depth, concretePcf, extraPermanentLbf, bearingOffset, siteSource } = footing;
  return [footing.signature, widthIn, lengthIn, thicknessIn, contactWidthIn, contactLengthIn, depth,
    concretePcf, extraPermanentLbf, bearingOffset, siteSource];
}

function soilCaseSignature(footing: FloorFootingEvidence, base: FloorPostConnectionReview, load: PostConnectionCase) {
  return bindingHash([...soilGeometryFacts(footing), base.signature, base.evidence?.source, load.name, load.demand]);
}

export function floorFoundationSoilCases(project: Project, post: FloorPostReview, base: FloorPostConnectionReview): SoilCaseReview[] {
  const footing = project.floorFootingEvidence?.find(({ postId }) => postId === post.postId);
  const loads = base.evidence?.cases.filter(({ demand }) => Math.hypot(demand.width, demand.depth) > epsilon) ?? [];
  const names = new Map<string, string>();
  for (const { caseName } of footing?.soilLateralCases ?? []) names.set(caseName.toLowerCase(), caseName);
  for (const { name } of loads) names.set(name.toLowerCase(), name);
  return [...names].map(([key, name]) => {
    const load = loads.find((row) => row.name.toLowerCase() === key);
    const evidence = footing?.soilLateralCases?.find(({ caseName }) => caseName.toLowerCase() === key);
    const row = { name, demand: load?.demand, evidence };
    if (!load || !base.signature || base.evidence?.signature !== base.signature)
      return { ...row, status: evidence ? "stale" : "unavailable", detail: "Reconfirm the lateral action at the post base for this load case." };
    if (base.otherId && !project.pieces.some(({ id, material }) => id === base.otherId && concretePostBaseForMaterial(material)))
      return { ...row, status: "unavailable", detail: "Document the load transfer from the modeled intermediate member to the concrete footing." };
    if (!footing) return { ...row, status: "missing", detail: "Record the isolated footing geometry and site before calculating its lateral soil response." };
    if (footing.signature !== footingSiteSignature(project, post))
      return { ...row, status: "stale", detail: "Reconfirm the footing geometry and site inputs for the current post base." };
    const signature = soilCaseSignature(footing, base, load);
    const current = { ...row, signature };
    if (!evidence) return { ...current, status: "missing", detail: "Record the simultaneous compression, shear height, site bearing and sliding basis." };
    if (evidence.signature !== signature)
      return { ...current, status: "stale", detail: "The footing, site or base action changed. Reconfirm the simultaneous soil-plane comparison." };
    return compareSoilResponse(footing, current, evidence, load.demand, evidence.shearHeightIn);
  });
}

function compareSoilResponse(footing: FloorFootingEvidence, row: Pick<SoilCaseReview, "name" | "signature" | "demand" | "evidence">,
  evidence: FloorFoundationSoilInput, { width, depth, uplift }: PostConnectionCase["demand"], shearHeightIn: number, slidingNeedsReview = false): SoilCaseReview {
  if (shearHeightIn < -epsilon)
    return { ...row, status: "unavailable", detail: "The trial soil plane is above the recorded shear transfer point. Verify the revised transfer geometry." };
  const angle = evidence.padAngleDeg * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const response = footingSoilResponse(footing, { weightFactor: evidence.padWeightFactor,
    widthLbf: width * cos + depth * sin, lengthLbf: -width * sin + depth * cos,
    netDownLbf: evidence.concurrentDownwardLbf - uplift, extraDownwardLbf: evidence.otherDownwardLbf, shearHeightIn: Math.max(0, shearHeightIn),
    extraWidthMomentLbfIn: evidence.widthMomentLbfIn, extraLengthMomentLbfIn: evidence.lengthMomentLbfIn, sliding: evidence.sliding,
    ...(evidence.sliding.method === "friction" && { frictionNetDownLbf: evidence.sliding.deadDownwardLbf - uplift }) });
  const result = { ...row, response, shearHeightIn: Math.max(0, shearHeightIn), slidingNeedsReview };
  if (response.status === "no-compression" || response.status === "outside-footprint")
    return { ...result, status: "exceeded", detail: response.status === "no-compression"
      ? "The simultaneous case has no net downward contact force. The isolated pad needs a separate stability design."
      : "The resultant reaches or passes the footing edge. Soil compression cannot equilibrate this case." };
  if (!("pressure" in response)) return { ...result, status: "unavailable", detail: "The compression contact could not be resolved for this footing." };
  const limits = [response.pressure.peakPsf > evidence.bearingAllowablePsf + epsilon && "Peak soil pressure exceeds the recorded case allowance.",
    !slidingNeedsReview && response.slidingDemandLbf > response.slidingAllowableLbf + epsilon && "Sliding demand exceeds the recorded resistance."];
  if (limits.some(Boolean)) return { ...result, status: "exceeded", detail: limits.filter(Boolean).join(" ") };
  if (response.status === "partial-contact")
    return { ...result, status: "partial", detail: "The footing loses part of its soil contact. Verify permissible rotation and settlement for this case." };
  if (slidingNeedsReview)
    return { ...result, status: "partial", detail: "Full soil contact and peak bearing are within the recorded limits. Reconfirm the documented sliding allowance for the trial footing." };
  return { ...result, status: "within", detail: "Full soil contact is maintained and peak bearing and sliding are within the recorded case limits." };
}

export function trialFoundationSoilCases(saved: FloorFootingEvidence, trial: FloorFootingEvidence, cases: SoilCaseReview[]) {
  if (!cases.length || bindingHash(soilGeometryFacts(saved)) === bindingHash(soilGeometryFacts(trial))) return cases;
  const delta = trial.thicknessIn - saved.thicknessIn;
  const fixedTop = soilPlaneMovesWithThickness(saved.depth, trial.depth, delta);
  return cases.map(({ name, signature, evidence, demand, ...comparison }) => {
    if (!evidence || !signature || evidence.signature !== signature || !demand) return { name, signature, evidence, demand, ...comparison };
    if (!fixedTop) return { name, evidence, demand, status: "unavailable" as const,
      detail: "The edited depth moves the soil plane separately from thickness. Reconfirm the shear transfer height for this trial." };
    // The trial keeps the shear application elevation fixed while its thickness moves the soil plane.
    return compareSoilResponse(trial, { name, evidence, demand }, evidence, demand,
      evidence.shearHeightIn + delta, evidence.sliding.method === "documented");
  });
}

function soilPlaneMovesWithThickness(saved: FloorFootingEvidence["depth"], trial: FloorFootingEvidence["depth"], delta: number) {
  if (saved.type === "interior" || trial.type === "interior") return saved.type === trial.type;
  if (Math.abs(trial.belowUndisturbedIn - saved.belowUndisturbedIn - delta) > epsilon) return false;
  return saved.type !== "exterior-below-frost" || trial.type !== "exterior-below-frost" ||
    Math.abs(trial.belowFinishedIn - saved.belowFinishedIn - delta) <= epsilon;
}

export function saveFloorFoundationSoil(project: Project, post: FloorPostReview, base: FloorPostConnectionReview,
  caseName: string, input: FloorFoundationSoilInput | null): Project {
  const current = floorFoundationSoilCases(project, post, base).find(({ name }) => name === caseName);
  if (input && !current?.signature) throw Error(current?.detail ?? "Choose a current lateral post-base case.");
  const rows = (project.floorFootingEvidence ?? []).map((footing) => {
    if (footing.postId !== post.postId) return footing;
    const { soilLateralCases, ...other } = footing;
    const cases = (soilLateralCases ?? []).filter((row) => row.caseName.toLowerCase() !== caseName.toLowerCase());
    if (input && current?.signature) cases.push({ ...input, caseName, signature: current.signature });
    return { ...other, ...(cases.length && { soilLateralCases: cases }) };
  });
  return { ...project, floorFootingEvidence: floorFootingEvidenceListSchema.parse(rows), guideFingerprint: null };
}

export function floorFoundationSoilLines({ detail, evidence, response, demand, shearHeightIn, slidingNeedsReview }: SoilCaseReview) {
  const amount = (value: number) => Number(value.toPrecision(5));
  return [detail,
    ...(demand ? [`${amount(Math.hypot(demand.width, demand.depth))} lbf resultant base shear · ${amount(demand.uplift)} lbf simultaneous uplift.`] : []),
    ...(shearHeightIn === undefined ? [] : [`${amount(shearHeightIn)} in from shear transfer to the soil plane.`]),
    ...(response ? [`${amount(response.grossLbf)} lbf net downward including ${amount(response.factoredPadWeightLbf)} lbf effective pad weight · ${amount(response.widthMomentLbfIn)} lbf·in across width and ${amount(response.lengthMomentLbfIn)} lbf·in across length at the soil plane.`] : []),
    ...(response && "pressure" in response && evidence ? [
      `${amount(response.pressure.peakPsf)} psf peak vs ${evidence.bearingAllowablePsf} psf documented allowable · ${amount(response.pressure.contactFraction * 100)}% soil contact.`,
      slidingNeedsReview ? `${amount(response.slidingDemandLbf)} lbf resultant shear · trial sliding allowance needs documentation.`
        : `${amount(response.slidingDemandLbf)} lbf resultant shear vs ${amount(response.slidingAllowableLbf)} lbf sliding resistance${evidence.sliding.method === "friction" ? ` · friction on ${amount(response.frictionNormalLbf)} lbf eligible compression` : ""}.`,
    ] : []),
    ...(evidence ? [`Concurrent soil-plane basis · ${evidence.source}.`] : []),
  ];
}
