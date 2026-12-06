import { receiverSeatReaction } from "./floorBeamAnalysis";
import { reviewFloorBeam } from "./floorBeamChecks";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { reviewFloorFoundationUplift } from "./floorFoundationUplift";
import { isSawnFramingStock } from "./floorJoistCuts";
import { floorPostReviews, type FloorPostReview } from "./floorPostChecks";
import { floorPostConnectionReviews, type FloorPostConnectionReview } from "./floorPostConnections";
import { floorPostTensionEvidenceListSchema, type FloorPostTensionInput } from "./floorPostConnectionSchema";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";
import type { WoodSupportReview } from "./woodSupport";

export const floorPostUpliftScope = "Compare centered axial tension parallel to grain using the least net wood area and an adjusted tension value for the actual stock and load cases. Check the full path through each beam attachment, post base and foundation. Off-center or combined loading needs a separate structural comparison.";

export function reviewFloorPostUplift(project: Project, post: FloorPostReview, joints: FloorPostConnectionReview[]) {
  const evidence = project.floorPostTensionEvidence?.find(({ postId }) => postId === post.postId);
  const base = joints.find(({ jointKey }) => jointKey === "base");
  const tops = joints.filter(({ jointKey, uplift }) => jointKey !== "base" && uplift > epsilon);
  const foundation = base && reviewFloorFoundationUplift(project, base);
  const topDesign = tops.reduce((sum, joint) => sum + Math.max(joint.uplift, recordedUplift(joint)), 0);
  const demand = Math.max(topDesign, base?.uplift ?? 0, foundation?.anchorDemand ?? 0);
  const grossArea = post.section && post.section.width * post.section.depth;
  const row = { postId: post.postId, demand, grossArea, evidence };
  const piece = project.pieces.find(({ id }) => id === post.postId);
  if (!piece || !isSawnFramingStock(piece.material) || !grossArea || !base?.signature || !tops.length ||
    tops.some(({ signature }) => !signature)) return { ...row, status: "unavailable" as const,
    detail: "Identify the fixed solid-sawn post, lifting beam seats and post base before comparing axial tension." };
  if (base.eccentricUplift || [...tops, base].some(hasLateralUplift)) return { ...row, status: "unavailable" as const,
    detail: "A documented combined-force design is required for off-center uplift or concurrent lateral action." };
  const topDetails = tops.map(({ jointKey, signature, evidence }) => [jointKey, signature, evidence?.detail] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  const signature = bindingHash([base.signature, base.evidence?.detail, topDetails]);
  const active = { ...row, signature };
  if (!evidence) return { ...active, status: "missing" as const,
    detail: "Record the least net wood area and adjusted tensile stress for this post." };
  if (evidence.signature !== signature) return { ...active, status: "stale" as const,
    detail: "The supporting members or joint details changed. Reconfirm the post tension inputs." };
  if (evidence.netAreaIn2 > grossArea + epsilon) return { ...active, status: "unavailable" as const,
    detail: "The entered net area exceeds the modeled gross post section." };
  const checked = { ...active, allowance: evidence.netAreaIn2 * evidence.adjustedFtPsi,
    stress: demand / evidence.netAreaIn2 };
  if (demand > checked.allowance + epsilon) return { ...checked, status: "exceeded" as const,
    detail: "The upward force exceeds the post’s documented net-section tension resistance." };
  const unresolved = tops.find(({ status }) => status !== "within");
  if (unresolved) return { ...checked, status: "partial" as const, next: unresolved.jointKey,
    detail: "The net section is within its allowance. Complete the lifting beam-to-post connection comparison." };
  if (base.status !== "within" || recordedUplift(base) + epsilon < demand)
    return { ...checked, status: "partial" as const, next: "base",
      detail: "The net section is within its allowance. The post base needs a current case covering the governing tension." };
  if (foundation?.status !== "within")
    return { ...checked, status: "partial" as const, next: "foundation",
      detail: "The net section and connections are within their allowances. Complete the foundation uplift comparison." };
  return { ...checked, status: "within" as const,
    detail: "The recorded beam connections, post net section, base and foundation cover this centered uplift path." };
}

function recordedUplift(joint: FloorPostConnectionReview) {
  return joint.evidence?.signature === joint.signature ? Math.max(0, ...joint.evidence?.cases.map(({ demand }) => demand.uplift) ?? []) : 0;
}

function hasLateralUplift(joint: FloorPostConnectionReview) {
  return joint.evidence?.signature === joint.signature && joint.evidence?.cases.some(({ demand }) =>
    demand.uplift > epsilon && (demand.width !== 0 || demand.depth !== 0));
}

export type FloorPostUpliftReview = ReturnType<typeof reviewFloorPostUplift>;

export function saveFloorPostTension(project: Project, review: FloorPostUpliftReview, input: FloorPostTensionInput | null) {
  const rows = (project.floorPostTensionEvidence ?? []).filter(({ postId }) => postId !== review.postId);
  if (input) {
    if (!("signature" in review) || !review.signature || !review.grossArea || input.netAreaIn2 > review.grossArea + epsilon)
      throw Error("Resolve the centered post and enter a net section no larger than its modeled gross area.");
    rows.push({ ...input, postId: review.postId, signature: review.signature });
  }
  return { ...project, floorPostTensionEvidence: floorPostTensionEvidenceListSchema.parse(rows), guideFingerprint: null };
}

export function floorPostUpliftLines(review: FloorPostUpliftReview) {
  const amount = (value: number) => Number(value.toPrecision(5));
  return [review.detail,
    ...(review.demand > epsilon ? [`${amount(review.demand)} lbf governing axial tension. No credit for post weight or opposing reactions.`] : []),
    ...("allowance" in review && review.allowance !== undefined && review.evidence ? [
      `${amount(review.evidence.netAreaIn2)} in² net area · ${amount(review.stress)} psi tension demand · ${amount(review.evidence.adjustedFtPsi)} psi adjusted allowable · ${amount(review.allowance)} lbf net-section resistance.`,
    ] : []),
    ...(review.evidence ? [`Post tension basis · ${review.evidence.source}.`] : [])];
}

export function floorUpliftAnalysis(project: Project, receivers: FloorReceiverLoadReview[], wood?: WoodSupportReview) {
  const trialPosts = floorPostReviews(project, receivers, wood);
  const postConnections = floorPostConnectionReviews(project, trialPosts);
  const postUplift = new Map<string, FloorPostUpliftReview>();
  for (const post of trialPosts) {
    const joints = postConnections.get(post.postId) ?? [];
    if (!postUplift.has(post.postId) && (joints.some(({ uplift }) => uplift > epsilon) ||
      project.floorPostTensionEvidence?.some(({ postId }) => postId === post.postId)))
      postUplift.set(post.postId, reviewFloorPostUplift(project, post, joints));
  }
  const restrainedBeams = new Set<string>();
  if (postUplift.size) for (const beam of receivers) {
    if (!beam.solution) continue;
    const effects = reviewFloorBeam(project, beam).effects ?? beam.solution.effects;
    const lifting = beam.solution.supports.filter((_, index) => {
      const { force, minimumForce } = receiverSeatReaction(effects, index);
      return (minimumForce ?? force) < -epsilon;
    });
    if (lifting.length && lifting.every(({ supportId }) =>
      postUplift.get(supportId)?.status === "within" &&
      postConnections.get(supportId)?.some(({ otherId, uplift, status }) =>
        otherId === beam.pieceId && uplift > epsilon && status === "within"))) restrainedBeams.add(beam.id);
  }
  const posts = restrainedBeams.size ? floorPostReviews(project, receivers, wood, restrainedBeams) : trialPosts;
  return { posts, postConnections, postUplift, restrainedBeams };
}
