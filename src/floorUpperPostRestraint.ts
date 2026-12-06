import { floorBearingTolerance } from "./floorBearingSeats";
import { reviewListedPostCap } from "./floorPostCaps";
import type { FloorPostReview } from "./floorPostChecks";
import { floorPostLateralReviews, type FloorPostLateralReview } from "./floorPostLateral";
import { upperPostRestraintInputSchema, type UpperPostRestraintInput } from "./floorPostLateralSchema";
import { upperPostRestraintDemandLine } from "./floorPostMomentPattern";
import { floorPostConnectionEvidenceListSchema, postConnectionCaseLimit, postConnectionCaseSchema } from "./floorPostConnectionSchema";
import { floorPostConnectionCaseLines, type FloorPostConnectionReview } from "./floorPostConnections";
import { comparePostConnectionCase } from "./floorPostListedCases";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

export const upperPostRestraintScope = "Match the calculated lateral reaction at the post end to one modeled beam-to-post joint and one simultaneous ASD connection case. The cited design must cover the actual connector, substrate and concurrent forces. Verify transfer from the receiving member into the bracing system separately.";

type MemberEvidence = NonNullable<FloorPostLateralReview["evidence"]>;
type UpperEvidence = NonNullable<MemberEvidence["upperRestraint"]>;
export type UpperPostReactionDraft = { memberCase: string; jointKey: string; basis: string; width: number; depth: number };
type UpperOption = { beamId: string; title: string; jointKey: string; cases: { name: string; basis: string }[];
  reactionDraft?: UpperPostReactionDraft; draftHold?: string };
type SupportReview = {
  status: FloorPostReview["status"];
  name: string;
  detail: string;
  effects?: FloorPostLateralReview["patternResult"];
  evidence?: UpperEvidence;
  options: UpperOption[];
  jointLines?: string[];
};

function sameSignedForce(demand: number, recorded: number) {
  return Math.sign(demand) === Math.sign(recorded) && Math.abs(demand - recorded) <= 0.005 + 1e-9;
}

export function reviewUpperPostRestraint(project: Project, post: FloorPostReview, member: FloorPostLateralReview,
  connections: readonly FloorPostConnectionReview[]): SupportReview | undefined {
  const evidence = member.evidence?.upperRestraint;
  const effects = member.patternResult;
  if (!effects && !evidence) return;
  const row = { name: member.name, effects, evidence };
  const open = { ...row, options: [] };
  if (!effects) return { ...open, status: "stale", detail: "Reconfirm the pinned post model for the current load case before using the linked upper restraint." };
  if (!post.section || Math.abs(post.section.height - effects.spanIn) > floorBearingTolerance)
    return { ...open, status: "unavailable", detail: "The upper restraint is below the modeled post end. Document the connection and force transfer at that station separately." };

  const candidates = connections.flatMap((joint) => {
    if (!joint.otherId || !joint.jointKey.startsWith("top/") || !joint.signature || joint.status === "unavailable" ||
      !post.bearings.some(({ beamId }) => beamId === joint.otherId)) return [];
    const current = project.floorPostConnectionEvidence?.find(({ postId, jointKey }) => postId === post.postId && jointKey === joint.jointKey);
    return [{ ...joint, evidence: current }];
  });
  const options = candidates.map((joint) => {
    const beamId = joint.otherId!;
    const saved = joint.evidence;
    const cases = saved?.signature === joint.signature && joint.status !== "stale" ? saved?.cases ?? [] : [];
    const matches = cases.filter(({ demand }) => sameSignedForce(effects.upper.width, demand.width) && sameSignedForce(effects.upper.depth, demand.depth))
        .map((load) => ({ name: load.name, basis: bindingHash([member.basis, member.evidence?.momentPattern, effects.upper,
          joint.signature, saved?.detail, saved?.source, saved?.listedCap, load]) }));
    const draftHold = (saved?.cases.length ?? 0) >= postConnectionCaseLimit ? `This joint already has ${postConnectionCaseLimit} cases. Edit an existing case or clear a superseded case to draft the calculated reaction.`
      : !postConnectionCaseSchema.shape.demand.safeParse({ ...effects.upper, uplift: 0 }).success ? "The calculated reaction is outside the supported range for a connection draft." : undefined;
    return { beamId, title: partLabel(project, beamId), jointKey: joint.jointKey, cases: matches, draftHold,
      reactionDraft: matches.length || draftHold ? undefined : { memberCase: member.name, jointKey: joint.jointKey, ...effects.upper,
        basis: bindingHash([project.id, post.postId, member.name, member.basis, member.evidence?.momentPattern, effects.upper,
          joint.jointKey, joint.signature, saved]) } };
  });
  if (!evidence) return { ...row, options, status: "missing", detail: options.length
    ? "Record the calculated signed reaction in one beam-to-post connection case, then link that case here."
    : "Model the receiving beam and its contact at the upper post end to review the joint for this reaction." };

  const linked = options.find(({ beamId }) => beamId === evidence.beamId)?.cases.find(({ name }) => name === evidence.caseName);
  const joint = candidates.find(({ otherId }) => otherId === evidence.beamId);
  const stored = joint?.evidence?.cases.find(({ name }) => name === evidence.caseName);
  if (!linked || linked.basis !== evidence.basis || !joint || !stored) return { ...row, options, status: "stale",
    detail: "The upper joint, source or simultaneous actions changed. Reconfirm the connection case for this reaction." };
  const load = { ...stored, demand: { ...stored.demand, ...effects.upper } };
  const cap = joint.evidence?.listedCap;
  const listed = cap && reviewListedPostCap(project, joint, cap, [load]);
  if (listed && "problem" in listed) return { ...row, options, status: "stale", detail: listed.problem };
  const result = listed?.cases[0] ?? comparePostConnectionCase(load);
  const jointLines = floorPostConnectionCaseLines(result);
  if (result.state === "exceeded") return { ...row, options, jointLines, status: "exceeded",
    detail: "The calculated upper-restraint reaction exceeds a recorded joint limit." };
  if (result.state === "pending" || joint.eccentricUplift && load.demand.uplift > floorBearingTolerance)
    return { ...row, options, jointLines, status: "partial", detail: "Complete the upper joint’s directional, simultaneous-load and eccentric-transfer checks for this reaction." };
  return { ...row, options, jointLines, status: "within", detail: "The calculated upper-restraint reaction is within the linked joint comparison for this case." };
}

export function prepareUpperPostReactionDraft(project: Project, post: FloorPostReview, connections: FloorPostConnectionReview[], request: UpperPostReactionDraft) {
  const base = connections.find(({ jointKey }) => jointKey === "base");
  const member = base && floorPostLateralReviews(project, post, base).find(({ name }) => name === request.memberCase);
  const current = member && reviewUpperPostRestraint(project, post, member, connections)?.options
    .find(({ jointKey }) => jointKey === request.jointKey)?.reactionDraft;
  return current?.basis === request.basis ? current : undefined;
}

export function saveUpperPostRestraint(project: Project, post: FloorPostReview, base: FloorPostConnectionReview,
  connections: readonly FloorPostConnectionReview[], memberCase: string, enteredBasis: string | undefined, input: UpperPostRestraintInput | null): Project {
  const member = floorPostLateralReviews(project, post, base).find(({ name }) => name === memberCase);
  const review = member && reviewUpperPostRestraint(project, post, member, connections);
  const parsed = input && upperPostRestraintInputSchema.parse(input);
  const selected = parsed && review?.options.find(({ beamId }) => beamId === parsed.beamId)?.cases.find(({ name }) => name === parsed.caseName);
  if (!review || (parsed && (!selected || selected.basis !== enteredBasis)))
    throw Error("Open the current upper-restraint comparison before linking the connection case.");
  const updated = (project.floorPostConnectionEvidence ?? []).map((row) => row.postId !== post.postId || row.jointKey !== "base" ? row : {
    ...row, lateralPostChecks: row.lateralPostChecks?.map((caseRow) => {
      if (caseRow.caseName !== memberCase) return caseRow;
      const { upperRestraint: _previous, ...other } = caseRow;
      return parsed && selected ? { ...other, upperRestraint: { ...parsed, basis: selected.basis } } : other;
    }),
  });
  return { ...project, floorPostConnectionEvidence: floorPostConnectionEvidenceListSchema.parse(updated), guideFingerprint: null };
}

export function upperPostRestraintLines(project: Project, { detail, effects, evidence, jointLines }: SupportReview) {
  return [detail, ...(effects ? [upperPostRestraintDemandLine(effects)] : []),
    ...(evidence ? [`Receiving beam ${partLabel(project, evidence.beamId)} · ${evidence.caseName} · Restraint design source ${evidence.source}.`] : []),
    ...jointLines ?? []];
}
