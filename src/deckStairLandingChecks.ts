import { connectorPhysicalIntent } from "./connectorIntent";
import { reviewLandingLateral } from "./deckLandingLateralChecks";
import { reviewDeckStair } from "./deckStairChecks";
import { landingTransferJoists, stairLandingFoundationReview } from "./deckStairLandingFoundation";
import type { LandingUpliftPreview } from "./deckStairLandingUplift";
import { dcaStair, stairDimension, stairFlightRiseMaxIn, stairLandingDepthIn, stairMinimumWidthIn, stairRiserMaxIn, stairTreadMinIn } from "./deckStairLayout";
import { deckStairLandingEvidenceSchema, deckStairLandingInputSchema, type DeckStairLandingInput } from "./deckStairLandingSchema";
import { landingGravityDemand, matchLandingFlights } from "./deckStairLandingLayout";
import { stairLandingSupportReview } from "./deckStairLandingSupports";
import { stairLandingMembers, surveyDeckStair, type StairSurvey } from "./deckStairSurvey";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { pieceThroughOpenings } from "./throughOpenings";

export const stairLandingScope = "Two straight, same-direction flights with a separately supported intermediate wood landing. Compare 2021 IRC stair geometry and uniform gravity loads and the AWC DCA 6 (2015 IRC) stringer details. Verify actual support locations, tread loads and foundations for the site.";

export const stairLandingKey = (upperId: string, landingId: string, lowerId: string) => `${upperId}/${landingId}/${lowerId}`;
export const stairLandingMemberIds = (input: DeckStairLandingInput) => [...new Set([input.upperId, input.landingId, input.lowerId,
  ...(input.capacity?.routes.flatMap(({ joistId, beamId, postId }) => beamId ? [joistId, beamId, postId] : [joistId, postId]) ?? []),
  ...(input.capacity?.uplift?.transfers.flatMap(({ joistId }) => joistId ? [joistId] : []) ?? []),
  ...(input.capacity?.lateral?.frames.map(({ braceId }) => braceId) ?? [])])];

function flightChecks(side: string, frame: StairSurvey, section: ReturnType<typeof matchLandingFlights>["lower"], widthIn: number, method: DeckStairLandingInput["method"]) {
  const limits = dcaStair[method];
  const issues: string[] = [];
  if (frame.riseIn > stairFlightRiseMaxIn + epsilon) issues.push(`${side} flight exceeds the 151 in IRC rise limit between landings.`);
  else if (frame.riseIn > dcaStair.riseMaxIn + epsilon) issues.push(`${side} flight exceeds the 144 in rise comparison for the selected AWC deck detail.`);
  if (section.riserIn > stairRiserMaxIn + epsilon) issues.push(`${side} flight risers exceed 7¾ in.`);
  if (section.treadIn < stairTreadMinIn - epsilon) issues.push(`${side} flight treads are shallower than 10 in.`);
  if (frame.right - frame.left < widthIn - epsilon) issues.push(`${side} flight has insufficient shared width at its landing edges.`);
  if (frame.runIn > limits.spanIn + epsilon) issues.push(`${side} flight exceeds the ${limits.spanIn} in ${method} stringer comparison with end bearing at the modeled edges.`);
  return issues;
}

export function evaluateStairLanding(project: Project, input: DeckStairLandingInput, rateCapacity = true) {
  const { lowerId, landingId, upperId, widthIn } = input;
  const lowerSurvey = surveyDeckStair(project, landingId, lowerId);
  const upperSurvey = surveyDeckStair(project, upperId, landingId);
  const low = lowerSurvey.frame, high = upperSurvey.frame;
  if (!low || !high) return { unavailable: true, issues: [lowerSurvey.error ?? upperSurvey.error ?? "Model both flights meeting at the intermediate landing."],
    missing: [], lines: [], layout: undefined };
  if (low.along.dot(high.along) < 1 - epsilon) return { unavailable: true, issues: ["The two flights need to continue in the same direction through this landing layout."],
    missing: [], lines: [], layout: undefined };
  const lowerReview = reviewDeckStair(project, landingId, lowerId), upperReview = reviewDeckStair(project, upperId, landingId);
  const layout = matchLandingFlights(low, high, lowerReview.evidence?.risers, upperReview.evidence?.risers);
  const lowerMethod = lowerReview.evidence?.framing?.method ?? input.method;
  const upperMethod = upperReview.evidence?.framing?.method ?? input.method;
  const issues = [...flightChecks("Lower", low, layout.lower, widthIn, lowerMethod), ...flightChecks("Upper", high, layout.upper, widthIn, upperMethod)];
  const missing: string[] = [];
  const platform = levelFloorMember(low.upper)!;
  const demand = landingGravityDemand(low.runIn, high.runIn, widthIn, platform.long * platform.wide, input.loads);
  const effWidth = Math.min(low.right, high.right) - Math.max(low.left, high.left);
  const aligned = effWidth >= widthIn - epsilon && Math.abs((low.left + low.right) - (high.left + high.right)) <= 2 * epsilon;
  if (widthIn < stairMinimumWidthIn - epsilon) issues.push("The planned clear flight width is below 36 in.");
  if (!aligned)
    issues.push("The two centered flight paths do not align across this platform. Verify a common path and its clear landing dimensions.");
  if (low.lowerDepthIn < stairLandingDepthIn - epsilon || high.upperDepthIn < stairLandingDepthIn - epsilon)
    issues.push("An end landing is shallower than 36 in in the direction of travel.");
  if (low.upperDepthIn < stairLandingDepthIn - epsilon) issues.push("The intermediate landing is shallower than 36 in in the direction of travel.");
  const lines = [
    `Intermediate landing ${partLabel(project, landingId)} · ${stairDimension(low.upperDepthIn)} in deep · ${stairDimension(demand.landingAreaSqFt)} ft² modeled surface area.`,
    `Lower flight · ${stairDimension(low.runIn)} in run · ${layout.lower.risers} risers at ${stairDimension(layout.lower.riserIn)} in · ${stairDimension(layout.lower.treadIn)} in treads.`,
    `Upper flight · ${stairDimension(high.runIn)} in run · ${layout.upper.risers} risers at ${stairDimension(layout.upper.riserIn)} in · ${stairDimension(layout.upper.treadIn)} in treads.`,
    `Difference across the two finished flights · ${stairDimension(layout.riseDifferenceIn)} in in riser height and ${stairDimension(layout.treadDifferenceIn)} in in tread depth.`,
    `Uniform gravity case with simple support at the finish edges · ${stairDimension(demand.lowerLbf)} lbf from the lower flight · ${stairDimension(demand.upperLbf)} lbf from the upper flight · ${stairDimension(demand.landingLbf)} lbf on the landing itself · ${stairDimension(demand.totalLbf)} lbf combined.`,
    `Load inputs · ${input.loads.livePsf} psf live, ${input.loads.stairDeadPsf} psf stair dead and ${input.loads.landingDeadPsf} psf landing dead. Check point loads on treads and any other applicable load cases in the detailed design.`,
  ];
  for (const [name, review, frame] of [["Lower", lowerReview, low], ["Upper", upperReview, high]] as const) {
    if (review.status !== "within" || !review.evidence?.framing) {
      missing.push(`${name} flight needs a current stair framing and clearance comparison.`);
    } else {
      if (Math.abs(review.evidence.clearWidthIn - widthIn) > epsilon) missing.push(`${name} flight review uses a different clear width. Reconcile the load footprint and clearance.`);
      if (Math.abs(review.evidence.framing.spanIn - frame.runIn) > epsilon)
        missing.push(`${name} flight has a different recorded support span. Verify landing reactions for the actual bearing positions.`);
    }
  }
  const { capacity } = input;
  let uplift: LandingUpliftPreview | undefined;
  if (!capacity || !rateCapacity) missing.push("Document the two edge capacities, the total landing capacity and the independent bearing load path to the foundations.");
  else {
    lines.push(`Documented vertical allowances · ${capacity.lowerEdgeLbf} lbf at the lower flight edge · ${capacity.upperEdgeLbf} lbf at the upper flight edge · ${capacity.totalLbf} lbf combined.`,
      `Landing support detail · ${capacity.detail} · ${capacity.source}.`);
    if (capacity.lowerEdgeLbf < demand.lowerLbf - epsilon) issues.push("The lower flight reaction exceeds the documented receiving edge capacity.");
    if (capacity.upperEdgeLbf < demand.upperLbf - epsilon) issues.push("The upper flight reaction exceeds the documented receiving edge capacity.");
    if (capacity.totalLbf < demand.totalLbf - epsilon) issues.push("The combined uniform gravity demand exceeds the documented landing capacity.");
    const support = stairLandingSupportReview(project, low.upper, input);
    issues.push(...support.issues);
    lines.push(...support.lines);
    const foundation = stairLandingFoundationReview(project, input, low, high, support.issues, aligned);
    issues.push(...foundation.issues);
    lines.push(...foundation.lines);
    uplift = foundation.uplift;
    const lateral = reviewLandingLateral(project, low, capacity, support.issues);
    issues.push(...lateral.issues);
    lines.push(...lateral.lines);
  }
  return { unavailable: false, layout, issues, missing, lines, uplift };
}

function signatureFor(project: Project, input: DeckStairLandingInput) {
  const ids = new Set(stairLandingMemberIds(input));
  if (input.capacity?.uplift) {
    const low = surveyDeckStair(project, input.landingId, input.lowerId).frame;
    if (low) for (const { id } of landingTransferJoists(project, low, input.capacity)) ids.add(id);
  }
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const members = project.pieces.filter(({ id }) => ids.has(id)).sort((a, b) => a.id.localeCompare(b.id)).map((piece) => [
    piece.id, piece.position, piece.rotation, piece.size, piece.material, piece.cutStock, piece.stockLengthAxis,
    piece.offcut, moving.has(piece.id), piece.cutPlanes, pieceThroughOpenings(piece),
  ]);
  const plans = project.fastenerPlans.filter(({ head, receiver }) => ids.has(head.pieceId) && ids.has(receiver.pieceId))
    .sort((a, b) => a.id.localeCompare(b.id)).map(fastenerPhysicalIntent);
  const connectors = project.connectorPlans.filter(({ base, post }) => ids.has(base.pieceId) && ids.has(post.pieceId))
    .sort((a, b) => a.id.localeCompare(b.id)).map(connectorPhysicalIntent);
  const lower = project.deckStairFlights?.find(({ lowerId, upperId }) => lowerId === input.lowerId && upperId === input.landingId);
  const upper = project.deckStairFlights?.find(({ lowerId, upperId }) => lowerId === input.landingId && upperId === input.upperId);
  const { region, siteReference, buildingAuthority, codePath } = project.projectCode ?? {};
  return bindingHash([input, members, plans, connectors, input.capacity ? [lower?.signature, upper?.signature] : null,
    region, siteReference, buildingAuthority, codePath]);
}

type LandingReview = {
  status: "missing" | "measure" | "exceeded" | "evidence" | "within" | "stale";
  detail: string;
  evidence?: NonNullable<Project["deckStairLandings"]>[number];
  result?: ReturnType<typeof evaluateStairLanding>;
};

export function reviewStairLanding(project: Project, upperId: string, landingId: string, lowerId: string): LandingReview {
  const evidence = project.deckStairLandings?.find((row) => row.upperId === upperId && row.landingId === landingId && row.lowerId === lowerId);
  if (!evidence) return { status: "missing", detail: "Select the modeled landing to compare both flights and the platform loads." };
  const { signature, ...input } = evidence;
  const current = signature === signatureFor(project, input);
  const result = evaluateStairLanding(project, input, current);
  if (!current) return { evidence, result, status: "stale", detail: "The landing, its bearing route, a recorded flight or the site changed. Reconfirm the platform detail." };
  if (result.unavailable) return { evidence, result, status: "measure", detail: "Resolve the landing placement to compare this stair layout." };
  if (result.issues.length) return { evidence, result, status: "exceeded", detail: "The recorded stair landing has unresolved geometry or load checks." };
  if (result.missing.length) return { evidence, result, status: "evidence", detail: "The geometry compares within the selected reference. Flight or support evidence still needs review." };
  return { evidence, result, status: "within", detail: "The modeled stair geometry and recorded load checks compare within their documented limits." };
}

export function saveStairLanding(project: Project, upperId: string, landingId: string, lowerId: string, input: DeckStairLandingInput | null): Project {
  const rows = (project.deckStairLandings ?? []).filter((row) => row.upperId !== upperId || row.landingId !== landingId || row.lowerId !== lowerId);
  if (input) {
    const parsed = deckStairLandingInputSchema.parse(input);
    const candidates = new Set(stairLandingMembers(project).map(({ id }) => id));
    if (parsed.upperId !== upperId || parsed.lowerId !== lowerId || parsed.landingId !== landingId ||
      ![upperId, landingId, lowerId].every((id) => candidates.has(id))) throw Error("Select three current finished landing surfaces.");
    rows.push({ ...parsed, signature: signatureFor(project, parsed) });
  }
  return { ...project, deckStairLandings: deckStairLandingEvidenceSchema.parse(rows), guideFingerprint: null };
}

export function stairLandingReviewLines({ detail, result }: LandingReview) {
  return [detail, ...result?.lines ?? [], ...result?.issues ?? [], ...result?.missing ?? []];
}

export function stairLandingGuideLines(project: Project) {
  if (!project.deckStairLandings?.length) return [];
  return [stairLandingScope, ...project.deckStairLandings.flatMap(({ upperId, landingId, lowerId }) => [
    `Stair landing ${partLabel(project, landingId)} between ${partLabel(project, lowerId)} and ${partLabel(project, upperId)}.`,
    ...stairLandingReviewLines(reviewStairLanding(project, upperId, landingId, lowerId)),
  ])];
}
