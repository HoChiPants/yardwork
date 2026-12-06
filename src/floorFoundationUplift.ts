import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { floorFoundationUpliftEvidenceListSchema, type FloorFoundationUpliftInput } from "./floorFoundationUpliftSchema";
import type { FloorFootingInput } from "./floorFootingSchema";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";
import { concretePostBaseForMaterial } from "./concretePostBaseReference";

export const floorFoundationUpliftScope =
  "Compare upward force at the post base with documented foundation resistance in the same allowable-stress design basis. Use footing weight alone for centered axial uplift on a solid isolated pad serving a single post. Verify the attachment, post, reinforcing steel, groundwater and the load path into the soil separately.";
export const trialFoundationUpliftScope =
  "Uplift trials hold the recorded demand fixed. Recheck the design load, effective concrete weight, groundwater and attachment for the adopted footing. Document a new resistance for any designed system whose footing or site inputs change.";

type FoundationUpliftReview = {
  evidence?: NonNullable<Project["floorFoundationUpliftEvidence"]>[number];
  demand: number;
  anchorDemand: number;
  weightHold?: string;
  canRecord: boolean;
  status: "missing" | "stale" | "partial" | "within" | "exceeded" | "unavailable";
  detail: string;
  allowance?: number;
  volume?: number;
};

export function reviewFloorFoundationUplift(project: Project, base: FloorPostConnectionReview): FoundationUpliftReview {
  const evidence = project.floorFoundationUpliftEvidence?.find(({ postId }) => postId === base.postId);
  const measured = project.floorFootingEvidence?.find(({ postId }) => postId === base.postId);
  const recorded = baseCases(base);
  const anchorDemand = Math.max(0, ...recorded.map(({ demand }) => demand.uplift));
  const demand = Math.max(base.uplift, anchorDemand, evidence?.designDemandLbf ?? 0);
  const footingOffset = measured?.bearingOffset;
  const offCenter = footingOffset && Math.hypot(footingOffset.widthIn, footingOffset.lengthIn) > epsilon;
  const standoff = project.pieces.some(({ id, material }) => id === base.otherId && concretePostBaseForMaterial(material));
  const weightHold = base.otherId && !standoff ? "The post sits on a modeled intermediate member. Use a documented design for the transfer to the foundation."
    : base.eccentricUplift || offCenter || combinedBaseActions(base).length
      ? "Use a documented foundation design for uplift that acts off center or occurs with lateral load." : undefined;
  const row = { evidence, demand, anchorDemand, weightHold, canRecord: !!base.signature };
  if (!base.signature) return { ...row, status: "unavailable" as const,
    detail: "Resolve the post base and identify the foundation that would resist uplift." };
  if (!evidence) return { ...row, status: "missing" as const,
    detail: "Record how the foundation resists the upward force beyond the post anchor." };
  if (foundationSignature(project, base) !== evidence.signature) return { ...row, status: "stale" as const,
    detail: "The base detail, site or simultaneous uplift actions changed. Reconfirm the foundation comparison." };
  if (demand <= epsilon) return { ...row, status: "missing" as const, detail: "Record an applicable foundation uplift demand." };
  const resistance = evidence.resistance;
  if (resistance.method === "footing-weight" && weightHold)
    return { ...row, status: "unavailable" as const, detail: weightHold };
  if (resistance.method === "footing-weight" && measured && (["widthIn", "lengthIn", "thicknessIn"] as const)
    .some((key) => Math.abs(resistance[key] - measured[key]) > epsilon))
    return { ...row, status: "unavailable", detail: "Reconcile the pad dimensions with the footing record before using its weight." };
  if (resistance.method === "footing-weight" && measured && resistance.effectivePcf > measured.concretePcf + epsilon)
    return { ...row, status: "unavailable", detail: "The effective concrete unit weight exceeds the unit weight in the footing record." };
  const capacity = resistance.method === "footing-weight" ? footingWeightResistance(resistance) : { allowance: resistance.allowableLbf };
  const result = { ...row, ...capacity };
  if (demand > capacity.allowance + epsilon) return { ...result, status: "exceeded" as const,
    detail: "The uplift demand exceeds the recorded foundation resistance." };
  if (base.status === "stale") return { ...result, status: "partial" as const,
    detail: "The modeled demand is within the foundation resistance. Reconfirm the base connection and its applicable design cases." };
  return { ...result, status: "within" as const, detail: "The upward force is within the recorded foundation comparison." };
}

type UpliftFooting = Pick<FloorFootingInput, "widthIn" | "lengthIn" | "thicknessIn" | "concretePcf" | "depth" |
  "bearingOffset" | "contactWidthIn" | "contactLengthIn" | "extraPermanentLbf" | "grossAllowablePsf" | "siteSource">;

function upliftFootingBasis(footing: UpliftFooting) {
  return [footing.widthIn, footing.lengthIn, footing.thicknessIn, footing.contactWidthIn, footing.contactLengthIn,
    footing.depth, footing.concretePcf, footing.bearingOffset, footing.extraPermanentLbf, footing.grossAllowablePsf, footing.siteSource];
}

export function trialFloorFoundationUplift(review: FoundationUpliftReview, saved: UpliftFooting, trial: UpliftFooting): FoundationUpliftReview {
  if (bindingHash(upliftFootingBasis(saved)) === bindingHash(upliftFootingBasis(trial))) return review;
  const { allowance: _allowance, volume: _volume, ...prior } = review;
  const row = { ...prior, canRecord: false };
  const resistance = review.evidence?.resistance;
  if (!resistance || review.allowance === undefined) return row;
  if (resistance.method === "documented-resistance") return { ...row, status: "partial",
    detail: "Reconfirm the documented foundation uplift resistance for the changed footing and site inputs." };
  if (trial.bearingOffset && Math.hypot(trial.bearingOffset.widthIn, trial.bearingOffset.lengthIn) > epsilon)
    return { ...row, status: "partial", detail: "The trial moves the bearing off center. Record a foundation uplift design for the eccentric load." };
  if (Math.abs(trial.concretePcf - saved.concretePcf) > epsilon) return { ...row, status: "partial",
    detail: "The concrete unit weight changed. Reconfirm the effective concrete weight before comparing trial uplift resistance." };
  const { widthIn, lengthIn, thicknessIn } = trial;
  const capacity = footingWeightResistance({ ...resistance, widthIn, lengthIn, thicknessIn });
  return review.demand > capacity.allowance + epsilon ? { ...row, ...capacity, status: "exceeded",
    detail: "The recorded uplift demand exceeds the trial footing’s effective weight." }
    : { ...row, ...capacity, status: "partial", detail: "Trial footing weight covers the recorded uplift demand. Reconfirm the uplift basis before relying on the trial." };
}

function baseCases(base: FloorPostConnectionReview) {
  return base.evidence?.signature === base.signature ? base.evidence?.cases ?? [] : [];
}

function combinedBaseActions(base: FloorPostConnectionReview) {
  return baseCases(base).filter(({ demand }) => demand.uplift > epsilon && (demand.width !== 0 || demand.depth !== 0));
}

function foundationSignature(project: Project, base: FloorPostConnectionReview) {
  const { upliftMoments } = base;
  const concurrent = combinedBaseActions(base).map(({ demand }) => JSON.stringify(demand)).sort();
  const footing = project.floorFootingEvidence?.find(({ postId }) => postId === base.postId);
  const listed = base.evidence?.listedBase;
  return bindingHash([base.signature, footing?.bearingOffset?.widthIn ?? 0, footing?.bearingOffset?.lengthIn ?? 0, footing?.concretePcf,
    upliftMoments && [upliftMoments.x, upliftMoments.z].map((value) => Number(value.toFixed(6))), concurrent,
    ...(footing ? [upliftFootingBasis(footing)] : []),
    ...(listed ? [listed.model === "ABA44" ? [listed.model, listed.supportId, listed.anchorUpliftLbf, listed.anchorSource, listed.reportRevision]
      : listed.model === "CPT44Z" ? [listed.model, listed.supportId, listed.f1Axis, listed.anchorUpliftLbf, listed.anchorF1Lbf,
        listed.anchorF2Lbf, listed.anchorSource, listed.reportRevision, ...(listed.catalogAnchor ? [listed.catalogAnchor] : [])]
        : [listed.model, listed.supportId, listed.flangeNormal, listed.reportRevision]] : [])]);
}

export function footingWeightResistance({ widthIn, lengthIn, thicknessIn, effectivePcf, weightFactor }:
  Extract<FloorFoundationUpliftInput["resistance"], { method: "footing-weight" }>) {
  const volume = widthIn * lengthIn * thicknessIn / 1728;
  return { volume, allowance: volume * effectivePcf * weightFactor };
}

export function saveFloorFoundationUplift(project: Project, base: FloorPostConnectionReview, input: FloorFoundationUpliftInput | null): Project {
  const rows = (project.floorFoundationUpliftEvidence ?? []).filter(({ postId }) => postId !== base.postId);
  if (input) {
    if (base.jointKey !== "base" || !base.signature) throw Error("Resolve the post base before recording foundation uplift resistance.");
    const review = reviewFloorFoundationUplift(project, base);
    if (input.resistance.method === "footing-weight" && review.weightHold) throw Error(review.weightHold);
    rows.push({ ...input, postId: base.postId, signature: foundationSignature(project, base) });
  }
  return { ...project, floorFoundationUpliftEvidence: floorFoundationUpliftEvidenceListSchema.parse(rows), guideFingerprint: null };
}

export function floorFoundationUpliftLines({ detail, evidence, demand, anchorDemand, allowance, volume }: FoundationUpliftReview) {
  const amount = (value: number) => Number(value.toPrecision(5));
  return [detail, ...(demand > epsilon ? [`${amount(demand)} lbf governing upward force.`] : []),
    ...(anchorDemand > epsilon ? [`${amount(anchorDemand)} lbf maximum uplift in the current base connection record.`] : []),
    ...(allowance !== undefined ? [`${amount(allowance)} lbf ${volume === undefined ? "documented foundation resistance" : "effective footing weight"}.`] : []),
    ...(volume ? [`${amount(volume)} ft³ of solid footing concrete.`] : []),
    ...(evidence ? [`Foundation design basis · ${evidence.source}.`] : [])];
}
