import { hasConcurrentPostActions, type FloorPostConnectionEvidence, type PostConnectionCase } from "./floorPostConnectionSchema";
import type { FloorPostConnectionCaseReview } from "./floorPostListedCases";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";

export function cpt44CombinedBasis(project: Project, joint: Pick<FloorPostConnectionReview, "postId" | "signature">,
  evidence: FloorPostConnectionEvidence, row: PostConnectionCase) {
  const footing = project.floorFootingEvidence?.find(({ postId }) => postId === joint.postId);
  return bindingHash([joint.signature, evidence.listedBase, evidence.source, row.name, row.demand, footing?.concreteCases]);
}

export function retainCpt44CombinedChecks(previous: FloorPostConnectionEvidence | undefined, cases: PostConnectionCase[]) {
  return previous?.combinedChecks?.filter(({ caseName }) => cases.some(({ name, demand }) => name === caseName && hasConcurrentPostActions(demand)));
}

export function applyCpt44CombinedCheck(project: Project, joint: Pick<FloorPostConnectionReview, "postId" | "signature">,
  evidence: FloorPostConnectionEvidence, input: PostConnectionCase, result: FloorPostConnectionCaseReview): FloorPostConnectionCaseReview {
  const check = evidence.combinedChecks?.find(({ caseName }) => caseName === input.name);
  if (!check) return result;
  const current = check.basis === cpt44CombinedBasis(project, joint, evidence, input);
  const combinedCheck = { source: check.source, connectorRatio: check.connectorRatio, anchorRatio: check.anchorRatio, current };
  const comparison = { ...result, combinedCheck };
  if (result.state === "exceeded") return comparison;
  if (!current) return { ...comparison, state: "pending", detail: "The recorded interaction check needs review for the current loads, anchor detail or footing." };
  if (Math.max(check.connectorRatio, check.anchorRatio) > 1)
    return { ...comparison, state: "exceeded", detail: "The documented combined-load check exceeds its demand-to-capacity limit." };
  if (result.directions.some(({ limit }) => limit === null)) return comparison;
  return { ...comparison, state: "within", detail: "Directional limits and the documented connector and anchor-group interaction checks are within their allowances." };
}
