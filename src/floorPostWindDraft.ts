import { concretePostBaseForMaterial } from "./concretePostBaseReference";
import { screenSignedConcreteBaseWind } from "./floorPostBases";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";
import { withCandidateWindCase, type PostWindDemand } from "./postConnectionWind";

export type FloorPostWindDraft = {
  projectId: string;
  reviewId: string;
  baseId: string;
  basis: string;
  wind: PostWindDemand;
};

export type FloorPostWindDraftEditor = { draft: FloorPostWindDraft; onClose: () => void };

function windDraftBasis(joint: FloorPostConnectionReview) {
  return bindingHash([joint.signature, joint.evidence]);
}

export function createFloorPostWindDraft(project: Project, reviewId: string, joint: FloorPostConnectionReview, wind: PostWindDemand): FloorPostWindDraft | undefined {
  if (joint.jointKey !== "base" || !joint.otherId || !joint.signature) return;
  const draft = { projectId: project.id, reviewId, baseId: joint.otherId, basis: windDraftBasis(joint), wind };
  if (prepareFloorPostWindDraft(project, joint, draft)) return draft;
}

export function prepareFloorPostWindDraft(project: Project, joint: FloorPostConnectionReview, draft: FloorPostWindDraft) {
  if (draft.projectId !== project.id || draft.baseId !== joint.otherId || joint.jointKey !== "base" ||
    !joint.signature || draft.basis !== windDraftBasis(joint)) return;
  const base = concretePostBaseForMaterial(project.pieces.find(({ id }) => id === draft.baseId)?.material);
  if (!base) return;
  const screen = screenSignedConcreteBaseWind(base, draft.wind);
  if (!screen.candidate) return;
  const cases = withCandidateWindCase(joint.evidence?.signature === joint.signature ? joint.evidence.cases : [], draft.wind);
  if (!cases) return;
  return { model: base.model, cases, screen, f1Axis: screen.axes.length === 1 ? screen.axes[0] : undefined };
}
