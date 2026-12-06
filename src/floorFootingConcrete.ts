import { concretePostBaseForMaterial } from "./concretePostBaseReference";
import { landingConcreteSource, reviewSquareConcretePad, squareConcretePadScope } from "./deckLandingConcreteChecks";
import type { FootingBarLayout } from "./deckLandingConcreteSchema";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { reviewFloorFooting } from "./floorFootingChecks";
import { floorFootingEvidenceListSchema, type FloorFootingConcreteInput, type FloorFootingEvidence } from "./floorFootingSchema";
import type { FloorPostReview } from "./floorPostChecks";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";

export const floorFootingConcreteSource = landingConcreteSource;
export const floorFootingConcreteScope = `${squareConcretePadScope} Verify the adopted code and any lateral, uplift, eccentric or other factored load combinations.`;

const directions = { travel: "Along footing width", across: "Along footing length" };
type Review = {
  evidence?: NonNullable<FloorFootingEvidence["concreteCases"]>[number];
  signature?: string;
  status: FloorPostReview["status"];
  detail: string;
  sectionLines?: string[];
  issues?: string[];
  developmentIssues?: string[];
  trialBars?: FootingBarLayout;
};

function concreteSignature(footing: FloorFootingEvidence, post: FloorPostReview) {
  const { widthIn, lengthIn, thicknessIn, contactWidthIn, contactLengthIn, concretePcf, extraPermanentLbf, siteSource, depth } = footing;
  return bindingHash([footing.signature, widthIn, lengthIn, thicknessIn, contactWidthIn, contactLengthIn, concretePcf, extraPermanentLbf,
    siteSource, depth, post.signature, post.caseKey, post.baseLoad]);
}

export function reviewFloorFootingConcrete(project: Project, post: FloorPostReview, footing = reviewFloorFooting(project, post)): Review {
  return checkFloorFootingConcrete(project, post, footing);
}

type TrialDimensions = Pick<FloorFootingEvidence, "widthIn" | "lengthIn" | "thicknessIn">;

export function trialFloorFootingConcreteDimensions(project: Project, post: FloorPostReview,
  footing: ReturnType<typeof reviewFloorFooting>, dimensions: TrialDimensions, trialBars?: FootingBarLayout): Review {
  return checkFloorFootingConcrete(project, post, footing, dimensions, trialBars);
}

function checkFloorFootingConcrete(project: Project, post: FloorPostReview, footing: ReturnType<typeof reviewFloorFooting>,
  trialDimensions?: TrialDimensions, trialBars?: FootingBarLayout): Review {
  const geometry = footing.evidence;
  const evidence = geometry?.concreteCases?.find(({ caseKey }) => caseKey === post.caseKey);
  const row = { evidence };
  if (!geometry) return { ...row, status: "missing", detail: "Save the footing and soil dimensions before checking the reinforced concrete pad." };
  if (footing.status === "stale") return { ...row, status: "stale", detail: "Reconfirm the footing and site dimensions before using the concrete comparison." };
  if (!footing.canRecord || !post.baseLoad || !post.section)
    return { ...row, status: "unavailable", detail: "Resolve the modeled post bearing and gravity reaction before comparing concrete strength." };
  if (footing.requiresActions || post.baseLoad.eccentric)
    return { ...row, status: "unavailable", detail: "Use a separately documented concrete design for a footing that transfers an eccentric reaction or moment." };
  if (post.baseId && !project.pieces.some(({ id, material }) => id === post.baseId && concretePostBaseForMaterial(material)))
    return { ...row, status: "unavailable", detail: "This post bears on an intermediate member. Trace the transfer to the concrete pedestal with a documented design." };
  if (Math.abs(geometry.widthIn - geometry.lengthIn) > epsilon)
    return { ...row, status: "unavailable", detail: "This bottom mat comparison uses a square pad. A rectangular pad needs its own reinforcement distribution design." };
  const contact = [geometry.contactWidthIn, geometry.contactLengthIn].sort((a, b) => a - b);
  const postFootprint = [post.section.width, post.section.depth].sort((a, b) => a - b);
  if (contact.some((length, index) => length < postFootprint[index] - epsilon))
    return { ...row, status: "unavailable", detail: "Reconcile the measured bearing dimensions with the post footprint before checking the concrete pedestal." };
  const maxLbf = post.baseLoad.force;
  const deadLbf = post.bearings.reduce((total, { force, liveForce }) => total + force - liveForce, maxLbf - post.totals.force);
  if (deadLbf < -epsilon || maxLbf < deadLbf - epsilon || maxLbf + geometry.extraPermanentLbf <= epsilon)
    return { ...row, status: "unavailable", detail: "Resolve the centered dead and live compression reactions before factoring the pad loads." };
  const signature = concreteSignature(geometry, post);
  const current = { ...row, signature };
  if (!evidence) return { ...current, status: "missing", detail: "Record the concrete strength, pedestal dimensions and bottom reinforcement for this footing case." };
  if (evidence.signature !== signature)
    return { ...current, status: "stale", detail: "The footing, site or gravity reaction changed. Reconfirm the reinforcement detail for this case." };
  const pad = trialDimensions ? { ...geometry, ...trialDimensions } : geometry;
  const mat = trialBars ? { ...evidence, travel: trialBars, across: trialBars, development: { method: "straight" as const } } : evidence;
  const { lines, issues, developmentIssues } = reviewSquareConcretePad(pad, mat, { deadLbf: Math.max(0, deadLbf), maxLbf },
    { widthIn: geometry.contactWidthIn, lengthIn: geometry.contactLengthIn }, directions);
  const result = { ...current, sectionLines: lines, issues, developmentIssues, trialBars };
  if (issues.length) return { ...result, status: "exceeded", detail: "One or more concrete section or reinforcement limits need review." };
  if (!post.baseLoad.complete) return { ...result, status: "partial", detail: "The recorded section comparison is within its checked limits. Complete upstream loads and self-weight." };
  return { ...result, status: "within", detail: "The concrete pad is within the calculated flexure and shear limits for the recorded centered gravity case." };
}

export function saveFloorFootingConcrete(project: Project, post: FloorPostReview, input: FloorFootingConcreteInput | null): Project {
  const review = reviewFloorFootingConcrete(project, post);
  if (input && !review.signature) throw Error(review.detail);
  const rows = (project.floorFootingEvidence ?? []).map((footing) => {
    if (footing.postId !== post.postId) return footing;
    const { concreteCases, ...geometry } = footing;
    const cases = (concreteCases ?? []).filter(({ caseKey }) => caseKey !== post.caseKey);
    if (input && review.signature) cases.push({ ...input, caseKey: post.caseKey, signature: review.signature });
    return { ...geometry, ...(cases.length && { concreteCases: cases }) };
  });
  return { ...project, floorFootingEvidence: floorFootingEvidenceListSchema.parse(rows), guideFingerprint: null };
}

export function floorFootingConcreteLines({ detail, evidence, sectionLines, issues, trialBars }: Review) {
  return [detail, ...(trialBars && evidence ? [`Saved concrete and pedestal basis · ${evidence.source}. Straight-bar development calculated for the trial mat.`]
    : evidence ? [`Concrete pedestal and reinforcement basis · ${evidence.source}.`,
    ...(evidence.development.method === "documented" ? [`Bar development detail · ${evidence.development.source}.`] : [])] : []),
  ...sectionLines ?? [], ...issues ?? []];
}
