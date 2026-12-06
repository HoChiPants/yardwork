import type { Cpt44CatalogAnchor, Cpt44PadGeometry } from "./cpt44Anchorage";
import { screenCpt44AnchorOptions } from "./cpt44AnchorOptions";
import { cpt44AnchorageRevision } from "./cpt44Anchorage";
import { cpt44Standoff } from "./concretePostBaseReference";
import { footingAnchorBasis } from "./floorFootingAnchorage";
import type { FloorFootingEvidence } from "./floorFootingSchema";
import { currentConcreteBaseFooting } from "./floorPostBases";
import type { PostConnectionCase } from "./floorPostConnectionSchema";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";
import { withCandidateWindCase, type PostWindDemand } from "./postConnectionWind";

type PadDimensions = Pick<Cpt44PadGeometry, "widthIn" | "lengthIn" | "thicknessIn">;
export type Cpt44AnchorTrial = {
  projectId: string;
  reviewId: string;
  postId: string;
  basis: string;
  rowId: Cpt44CatalogAnchor["rowId"];
  pad: PadDimensions;
  wind: PostWindDemand;
};
export type Cpt44AnchorDraft = { catalogAnchor: Cpt44CatalogAnchor; cases: PostConnectionCase[]; f1Axis: "width" | "depth" };
export type Cpt44AnchorTrialEditor = {
  nonce: string;
  trial: Cpt44AnchorTrial;
  onClose: () => void;
  onFooting: () => void;
};

function trialBasis(joint: FloorPostConnectionReview, footing: FloorFootingEvidence) {
  return bindingHash([cpt44AnchorageRevision, joint.signature, joint.padCenterSignature, joint.evidence, footing]);
}

export function createCpt44AnchorTrial(project: Project, reviewId: string, joint: FloorPostConnectionReview,
  footing: FloorFootingEvidence, rowId: Cpt44AnchorTrial["rowId"], { widthIn, lengthIn, thicknessIn }: PadDimensions, wind: PostWindDemand): Cpt44AnchorTrial {
  return { projectId: project.id, reviewId, postId: joint.postId, rowId, pad: { widthIn, lengthIn, thicknessIn }, wind,
    basis: trialBasis(joint, footing) };
}

export function prepareCpt44AnchorTrial(project: Project, joint: FloorPostConnectionReview, trial: Cpt44AnchorTrial) {
  if (project.id !== trial.projectId || joint.postId !== trial.postId || joint.jointKey !== "base" ||
    !project.pieces.some(({ id, material }) => id === joint.otherId && material === cpt44Standoff.material)) return;
  const pad = currentConcreteBaseFooting(project, joint);
  const basis = footingAnchorBasis(joint);
  if (!pad || !basis?.centersCurrent || trialBasis(joint, pad) !== trial.basis) return;
  const option = screenCpt44AnchorOptions(basis, { ...pad, ...trial.pad }, trial.wind).find(({ id }) => id === trial.rowId);
  if (!option?.catalogAnchor) return;
  const samePad = pad.widthIn === trial.pad.widthIn && pad.lengthIn === trial.pad.lengthIn && pad.thicknessIn === trial.pad.thicknessIn;
  const cases = withCandidateWindCase(joint.evidence?.cases ?? [], trial.wind);
  const draft: Cpt44AnchorDraft | undefined = samePad && cases ? {
    catalogAnchor: option.catalogAnchor, cases, f1Axis: basis.f1Axis,
  } : undefined;
  return { option, currentPad: pad, samePad, cases, draft };
}
