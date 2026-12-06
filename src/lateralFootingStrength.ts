import { floorFoundationSoilCases } from "./floorFoundationSoil";
import { floorFootingEvidenceListSchema, lateralFootingStrengthChecks, lateralFootingStrengthInputSchema,
  type FloorFootingEvidence, type LateralFootingStrengthInput } from "./floorFootingSchema";
import type { FloorPostReview } from "./floorPostChecks";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";

export const lateralFootingStrengthScope = "Record the factored concrete design for the load case paired with these service reactions. Use the governing ratio for each limit across all applicable sections and directions. Verify the anchorage into the concrete and the footing’s stability separately.";

export type LateralFootingStrengthReview = {
  name: string;
  evidence?: NonNullable<FloorFootingEvidence["lateralStrengthCases"]>[number];
  signature?: string;
  status: FloorPostReview["status"];
  detail: string;
};

export function lateralFootingStrengthReviews(project: Project, post: FloorPostReview, base: FloorPostConnectionReview,
  soilCases = floorFoundationSoilCases(project, post, base)): LateralFootingStrengthReview[] {
  const footing = project.floorFootingEvidence?.find(({ postId }) => postId === post.postId);
  const recorded = new Map(footing?.lateralStrengthCases?.map((row) => [row.caseName.toLowerCase(), row]));
  const soilByName = new Map(soilCases.map((row) => [row.name.toLowerCase(), row]));
  return [...new Set([...soilByName.keys(), ...recorded.keys()])].map((key) => {
    const soil = soilByName.get(key);
    const evidence = recorded.get(key);
    const row = { name: soil?.name ?? evidence!.caseName, evidence };
    if (base.status === "stale" || base.status === "unavailable" || !soil?.signature || soil.evidence?.signature !== soil.signature)
      return { ...row, status: evidence ? "stale" : "missing", detail: "Record or reconfirm the simultaneous soil-plane inputs for this load case before attaching the factored concrete design." };
    const signature = bindingHash([soil.signature, soil.evidence, footing?.concreteCases, base.evidence?.detail, base.evidence?.listedBase]);
    if (!evidence) return { ...row, signature, status: "missing", detail: "Attach the factored footing design for this lateral case, including reinforcement and force transfer." };
    if (evidence.signature !== signature)
      return { ...row, signature, status: "stale", detail: "The reactions, footing, anchorage or recorded reinforcement changed. Reconfirm the factored footing design." };
    const exceeded = lateralFootingStrengthChecks.filter(([key]) => evidence[key] > 1).map(([, label]) => label);
    return exceeded.length ? { ...row, signature, status: "exceeded", detail: `Documented ratios exceed 1.0 for ${exceeded.join(", ").toLowerCase()}.` }
      : { ...row, signature, status: "within", detail: "The documented footing strength ratios are within their limits for this factored case." };
  });
}

export function saveLateralFootingStrength(project: Project, post: FloorPostReview, base: FloorPostConnectionReview,
  caseName: string, reviewedBasis: string | undefined, input: LateralFootingStrengthInput | null): Project {
  const current = lateralFootingStrengthReviews(project, post, base).find(({ name }) => name === caseName);
  if (!current || current.signature !== reviewedBasis || (input && !current.signature))
    throw Error("Open the current lateral footing case before editing its factored design.");
  const rows = (project.floorFootingEvidence ?? []).map((footing) => {
    if (footing.postId !== post.postId) return footing;
    const { lateralStrengthCases, ...other } = footing;
    const cases = (lateralStrengthCases ?? []).filter((row) => row.caseName.toLowerCase() !== caseName.toLowerCase());
    if (input && current.signature) cases.push({ ...lateralFootingStrengthInputSchema.parse(input), caseName, signature: current.signature });
    return { ...other, ...(cases.length && { lateralStrengthCases: cases }) };
  });
  return { ...project, floorFootingEvidence: floorFootingEvidenceListSchema.parse(rows), guideFingerprint: null };
}

export function lateralFootingStrengthLines({ detail, evidence, signature }: LateralFootingStrengthReview) {
  if (!evidence) return [detail];
  if (evidence.signature !== signature) return [detail, `Previous factored concrete design · ${evidence.source}.`];
  return [detail, ...lateralFootingStrengthChecks.map(([key, label]) => `${label} · ${evidence[key]} demand-to-capacity.`),
    `Factored concrete design · ${evidence.source}.`];
}

export function trialLateralFootingStrength(review: LateralFootingStrengthReview): LateralFootingStrengthReview {
  return { ...review, signature: undefined, status: review.evidence ? "stale" : "missing",
    detail: "Confirm factored concrete strength for the trial footing and reinforcement." };
}
