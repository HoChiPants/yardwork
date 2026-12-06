import type { FootingBarLayout } from "./deckLandingConcreteSchema";
import { reviewFloorFooting, saveFloorFootingEvidence } from "./floorFootingChecks";
import { reviewFloorFootingConcrete, saveFloorFootingConcrete } from "./floorFootingConcrete";
import type { FloorFootingConcreteInput, FloorFootingEvidence, FloorFootingInput } from "./floorFootingSchema";
import type { FloorPostReview } from "./floorPostChecks";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";

type TrialPad = Pick<FloorFootingInput, "widthIn" | "lengthIn" | "thicknessIn" | "depth">;

export type FloorFootingTrial = {
  projectId: string;
  postId: string;
  caseKey: string;
  basis: string;
  pad: TrialPad;
  bars?: FootingBarLayout;
};

function trialBasis(project: Project, post: FloorPostReview, footing: FloorFootingEvidence) {
  const base = project.floorPostConnectionEvidence?.find(({ postId, jointKey }) => postId === post.postId && jointKey === "base");
  const uplift = project.floorFoundationUpliftEvidence?.find(({ postId }) => postId === post.postId);
  return bindingHash([post.signature, post.baseLoad, footing, base, ...(uplift ? [uplift] : [])]);
}

export function createFloorFootingTrial(project: Project, post: FloorPostReview, saved: FloorFootingEvidence,
  { widthIn, lengthIn, thicknessIn, depth }: TrialPad, bars?: FootingBarLayout): FloorFootingTrial {
  return { projectId: project.id, postId: post.postId, caseKey: post.caseKey,
    basis: trialBasis(project, post, saved), pad: { widthIn, lengthIn, thicknessIn, depth }, ...(bars && { bars }) };
}

export function prepareFloorFootingTrial(project: Project, post: FloorPostReview, trial: FloorFootingTrial) {
  if (project.id !== trial.projectId || post.postId !== trial.postId || post.caseKey !== trial.caseKey) return;
  const soil = reviewFloorFooting(project, post);
  const concrete = reviewFloorFootingConcrete(project, post, soil);
  const saved = soil.evidence;
  if (!saved || trialBasis(project, post, saved) !== trial.basis || !concrete.signature || concrete.evidence?.signature !== concrete.signature) return;
  const changed = saved.widthIn !== trial.pad.widthIn || saved.lengthIn !== trial.pad.lengthIn || saved.thicknessIn !== trial.pad.thicknessIn;
  return {
    footing: { ...saved, ...trial.pad, siteSource: changed ? "" : saved.siteSource },
    concrete: { ...concrete.evidence, ...(trial.bars && { travel: trial.bars, across: trial.bars }),
      source: "", development: { method: "straight" as const } },
  };
}

export function saveFloorFootingTrial(project: Project, post: FloorPostReview, trial: FloorFootingTrial,
  footing: FloorFootingInput, concrete: FloorFootingConcreteInput): Project {
  if (!prepareFloorFootingTrial(project, post, trial))
    throw Error("The footing or load case changed. Run the comparison again before saving a trial.");
  const withFooting = saveFloorFootingEvidence(project, post, footing);
  return saveFloorFootingConcrete(withFooting, post, concrete);
}
