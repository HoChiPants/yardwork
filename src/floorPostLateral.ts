import { floorMemberRestraintFacts, sawnPostCompression, type FloorPostReview } from "./floorPostChecks";
import { floorPostConnectionEvidenceListSchema, hasLateralPostActions, type FloorPostConnectionEvidence } from "./floorPostConnectionSchema";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { floorPostLateralInputSchema, type FloorPostLateralInput } from "./floorPostLateralSchema";
import { floorPostMomentEffects, floorPostMomentPatternLines, type FloorPostMomentPatternContext } from "./floorPostMomentPattern";
import { isSawnFramingStock } from "./floorJoistCuts";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";

export const floorPostLateralSource = "https://web-media.awc.org/wp-content/uploads/2022/01/17210413/AWC-2018-Manual-1810.pdf#page=19";
export const floorPostLateralScope = "Checks the full solid-sawn post section using 2018 NDS 3.9.2, centered ASD compression and simultaneous first-order bending from side loads. Verify load combinations, restraint, shear, drift, net section at cuts and fasteners, and connection load transfer for the project.";

type Axis = "width" | "depth";
type Section = Pick<NonNullable<FloorPostReview["section"]>, Axis>;
type BeamColumnResult = {
  axialPsi: number;
  bendingPsi: Record<Axis, number>;
  slenderness: Record<Axis, number>;
  adjustedCompressionPsi: number;
  issue?: string;
  ratio?: number;
  stability?: number;
};
const principal = ["width", "depth"] as const;

/** 2018 NDS 3.9-3 and 3.9-4 for side-load bending and centered axial force. */
export function floorPostBeamColumn(section: Section, input: FloorPostLateralInput): BeamColumnResult {
  const area = section.width * section.depth;
  const axialPsi = input.axialCompressionLbf / area;
  const bendingPsi = { width: 6 * Math.abs(input.widthMomentLbfIn) / (area * section.width),
    depth: 6 * Math.abs(input.depthMomentLbfIn) / (area * section.depth) };
  const adjustedBendingPsi = { width: input.widthBendingPsi, depth: input.depthBendingPsi };
  const slenderness = { width: input.effectiveWidthIn / section.width, depth: input.effectiveDepthIn / section.depth };
  const maximumSlenderness = Math.max(slenderness.width, slenderness.depth);
  const adjustedCompressionPsi = sawnPostCompression(maximumSlenderness, input.compressionPsi, input.stabilityPsi);
  const result = { axialPsi, bendingPsi, slenderness, adjustedCompressionPsi };
  if (axialPsi > 0 && maximumSlenderness > 50) return { ...result, issue: "Effective column slenderness exceeds the NDS limit of 50." };
  const elasticRatio = (axis: Axis) => axialPsi / (0.822 * input.stabilityPsi / slenderness[axis] ** 2);
  if (principal.some((axis) => elasticRatio(axis) >= 1)) return { ...result, issue: "Axial compression reaches the elastic buckling limit in a principal direction." };
  const biaxial = bendingPsi.width > 0 && bendingPsi.depth > 0;
  const edgewiseAxes = section.width === section.depth && biaxial ? principal : [section.width >= section.depth ? "width" : "depth"] as const;
  const checks = edgewiseAxes.map((edge) => {
    const flat = edge === "width" ? "depth" : "width";
    const rbSquared = biaxial ? input.effectiveBendingIn! * section[edge] / section[flat] ** 2 : 0;
    if (rbSquared > 50 ** 2) return { issue: "Effective beam slenderness exceeds the NDS limit of 50." };
    const beamRatio = biaxial ? bendingPsi[edge] * rbSquared / (1.20 * input.stabilityPsi) : 0;
    const stability = elasticRatio(flat) + beamRatio ** 2;
    if (stability >= 1) return { stability, issue: "The weak-axis compression and edgewise beam stability limit is reached." };
    const edgeTerm = bendingPsi[edge] ? bendingPsi[edge] / (adjustedBendingPsi[edge]! * (1 - elasticRatio(edge))) : 0;
    const flatTerm = bendingPsi[flat] ? bendingPsi[flat] / (adjustedBendingPsi[flat]! * (1 - stability)) : 0;
    return { stability: biaxial ? stability : undefined, ratio: (axialPsi / adjustedCompressionPsi) ** 2 + edgeTerm + flatTerm };
  });
  const governing = checks.find(({ issue }) => issue) ?? checks.reduce((worst, check) => (check.ratio ?? 0) > (worst.ratio ?? 0) ? check : worst);
  return { ...result, ...governing };
}

export type FloorPostLateralReview = {
  name: string;
  basis?: string;
  evidence?: NonNullable<FloorPostConnectionEvidence["lateralPostChecks"]>[number];
  status: FloorPostReview["status"];
  detail: string;
  result?: ReturnType<typeof floorPostBeamColumn>;
  patternContext?: FloorPostMomentPatternContext;
  patternResult?: Exclude<ReturnType<typeof floorPostMomentEffects>, { problem: string }>;
};

export function floorPostLateralReviews(project: Project, post: FloorPostReview, base: FloorPostConnectionReview): FloorPostLateralReview[] {
  if (base.jointKey !== "base" || base.postId !== post.postId) return [];
  const saved = project.floorPostConnectionEvidence?.find(({ postId, jointKey }) => postId === post.postId && jointKey === "base");
  const timber = project.pieces.find(({ id, offcut }) => id === post.postId && !offcut);
  const { section } = post;
  return (saved?.cases ?? []).filter(({ demand }) => hasLateralPostActions(demand)).map(({ name, demand }) => {
    const evidence = saved?.lateralPostChecks?.find(({ caseName }) => name === caseName);
    const row = { name, evidence };
    if (!section || !post.supportedBy || !timber || !isSawnFramingStock(timber.material) || !base.signature || saved?.signature !== base.signature ||
      base.status === "stale" || base.status === "unavailable") return { ...row, status: evidence ? "stale" : "unavailable",
      detail: "Resolve the intact solid-sawn post, its support and the current lateral base case before checking the full section." };
    if (post.bending) return { ...row, status: "unavailable",
      detail: "The modeled axial load is off center. Check side loading and eccentric compression together using an applicable design." };
    const facts = [base.signature, saved.source, name, demand, section, floorMemberRestraintFacts(project, timber)];
    // The modeled parts and fastenings bind the restraint assumptions. Editing a
    // separate connection force or capacity record does not change that geometry.
    const basis = bindingHash([...facts, []]);
    const patternContext = { heightIn: section.height, baseShear: { width: demand.width, depth: demand.depth } };
    const current = { ...row, basis, patternContext };
    if (!evidence) return { ...current, status: "missing", detail: "Enter member compression and design values, then supply first-order moments or choose a pinned-post load model." };
    const previousBasis = () => bindingHash([...facts, project.floorPostConnectionEvidence?.filter(({ postId, jointKey }) =>
      postId === post.postId && jointKey !== "base")]);
    if (evidence.basis !== basis && evidence.basis !== previousBasis())
      return { ...current, status: "stale", detail: "The wind load case, post or nearby restraint details changed. Reconfirm the post member inputs." };
    const patternResult = evidence.momentPattern && floorPostMomentEffects(patternContext, evidence.momentPattern);
    if (patternResult && "problem" in patternResult) return { ...current, status: "unavailable", detail: patternResult.problem };
    const result = floorPostBeamColumn(section, patternResult ? { ...evidence, ...patternResult } : evidence);
    if (result.issue || (result.ratio ?? 0) > 1 + 1e-9) return { ...current, result, patternResult, status: "exceeded",
      detail: result.issue ?? "Combined compression and bending exceed the NDS interaction limit." };
    return { ...current, result, patternResult, status: "within", detail: patternResult
      ? "The supported post span is within the calculated NDS compression and bending limits for this load model."
      : "The solid-sawn section is within the calculated NDS compression and bending limits for the recorded member actions." };
  });
}

export function saveFloorPostLateral(project: Project, post: FloorPostReview, base: FloorPostConnectionReview, caseName: string,
  reviewedBasis: string | undefined, input: FloorPostLateralInput | null): Project {
  const review = floorPostLateralReviews(project, post, base).find(({ name }) => name === caseName);
  if (!review || review.basis !== reviewedBasis || (input && !review.basis))
    throw Error("Open the current lateral post case before editing the member check.");
  const modeled = input?.momentPattern && review.patternContext && floorPostMomentEffects(review.patternContext, input.momentPattern);
  if (modeled && "problem" in modeled) throw Error(modeled.problem);
  const resolved = input && modeled ? { ...input, widthMomentLbfIn: modeled.widthMomentLbfIn, depthMomentLbfIn: modeled.depthMomentLbfIn,
    effectiveWidthIn: modeled.effectiveWidthIn, effectiveDepthIn: modeled.effectiveDepthIn } : input;
  const updated = (project.floorPostConnectionEvidence ?? []).map((row) => {
    if (row.postId !== post.postId || row.jointKey !== "base") return row;
    const { lateralPostChecks, ...connection } = row;
    const checks = (lateralPostChecks ?? []).filter((check) => check.caseName !== caseName);
    if (resolved && review.basis) checks.push({ ...floorPostLateralInputSchema.parse(resolved), caseName, basis: review.basis,
      ...(resolved.momentPattern && review.evidence?.upperRestraint && { upperRestraint: review.evidence.upperRestraint }),
      ...(resolved.momentPattern && review.evidence?.beamBracing && { beamBracing: review.evidence.beamBracing }) });
    return { ...connection, ...(checks.length && { lateralPostChecks: checks }) };
  });
  return { ...project, floorPostConnectionEvidence: floorPostConnectionEvidenceListSchema.parse(updated), guideFingerprint: null };
}

const amount = (value: number) => Number(value.toPrecision(5));

export function floorPostLateralLines({ detail, evidence, result, patternResult }: FloorPostLateralReview) {
  if (!evidence) return [detail];
  if (!result) return [detail, `Previous post design source · ${evidence.source}.`];
  return [detail,
    ...(evidence.momentPattern && patternResult ? floorPostMomentPatternLines(evidence.momentPattern, patternResult) : []),
    `${amount(evidence.axialCompressionLbf)} lbf concurrent compression · ${amount(patternResult?.widthMomentLbfIn ?? evidence.widthMomentLbfIn)} lbf·in toward post width · ${amount(patternResult?.depthMomentLbfIn ?? evidence.depthMomentLbfIn)} lbf·in toward post depth.`,
    `${amount(result.axialPsi)} psi axial stress vs ${amount(result.adjustedCompressionPsi)} psi column allowance · ${amount(result.bendingPsi.width)} psi width bending · ${amount(result.bendingPsi.depth)} psi depth bending.`,
    `Effective column slenderness · ${amount(result.slenderness.width)} along width and ${amount(result.slenderness.depth)} along depth.`,
    ...(result.ratio === undefined ? [] : [`NDS beam-column interaction · ${result.ratio} vs 1.0.`]),
    ...(result.stability === undefined ? [] : [`Biaxial stability expression · ${result.stability} vs 1.0.`]),
    `Post member load and design basis · ${evidence.source}.`,
  ];
}
