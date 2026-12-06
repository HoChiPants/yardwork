import {
  nearbyConnectionPairs,
  reviewConnectionContact,
  type ConnectionContactReview,
} from "./connectionContacts";
import { screwRowPatternLabels } from "./fastenerContactRow";
import { fastenerReviews, type FastenerReview } from "./fastenings";
import { material, type Piece, type Project } from "./model";
import { ensurePartLabels } from "./partLabels";
import { compareSdwsLayoutsUnderLoad } from "./sdwsLayoutLoadComparison";
import { reviewSdwsPlacement, type SdwsPlacementMode, type SdwsPlacementReview } from "./sdwsPlacement";
import { reviewSdwsStrength, type SdwsStrengthReview } from "./sdwsStrength";
import { modeledTrimSeamEdges } from "./trimSeamGeometry";
import { trimSealant } from "./trimSealantReference";
import { trimSeamLine, woodJointDecisionEntries, woodPairKey } from "./woodJointDecisions";
import { compareWoodConnectionMethods, type WoodConnectionMethods } from "./woodConnectionMethods";

export type ConnectionQuestion = {
  first: string;
  second?: string;
  kind?: "trim-seam";
  placement?: SdwsPlacementMode;
  compareLayouts?: boolean;
  woodTearOut?: boolean;
  beamShear?: boolean;
  woodSplitting?: boolean;
  upperScrewLayouts?: boolean;
  compareMethods?: boolean;
};

const findNearby =
  /^(?:what can i (?:screw|attach) (.+?) to|(?:find|review|show|suggest) (?:nearby )?(?:wood[- ]screw |screw )?(?:joints|connections) (?:for|near|around) (.+))$/i;
const pairRequest =
  /^(?:(?:screw|attach|fasten|join|connect)(?: from)?|(?:plan|review|check|compare) (?:a |the )?(?:wood[- ]screw |screw )?(?:joint|connection)(?: from| between)?)\s+(.+)$/i;
const methodRequest = /^(?:compare|show|review) (?:the )?(?:joint|connection|fastening) (?:methods|options|techniques) (?:between|for)\s+(.+)$/i;
const screwRowRequest = /^(?:lay out|plan|preview) (?:a |the )?(?:screw row|(?:two )?staggered (?:screw )?rows) between\s+(.+)$/i;
const screwLayoutComparison = /^compare (?:the )?screw (?:row )?layouts between\s+(.+)$/i;
const upperScrewLayoutRequest = /^(?:compare|find|show|fit|try) (?:the )?screw (?:layouts|rows) above (?:the )?(?:suspended )?beam(?:['’]s)? (?:mid[- ]depth|neutral axis) between\s+(.+)$/i;
const screwStrengthRequest = /^(?:review|check|show|compare) (?:the )?(?:screw (?:layout )?strength|(?:eccentric |off-center )?screw loads|screw force directions|(?:joint )?prying(?: bearing| anchor)?|shared prying (?:anchor|bearing)|out-of-plane restraint) between\s+(.+)$/i;
const woodTearOutRequest = /^(?:review|check|show) (?:the )?(?:(?:wood|row(?: and group)?|group) )?tear[- ]?out between\s+(.+)$/i;
const beamShearRequest = /^(?:review|check|show) (?:the )?(?:beam shear(?: at the connection)?|((?:cross[- ]grain |wood )?splitting)) between\s+(.+)$/i;
const screwSpacingRequest = /^(?:review|check|show|compare) (?:the )?screw spacing(?: (parallel) to grain| (perpendicular) to grain| for (withdrawal))? between\s+(.+)$/i;
const trimRequest = /^(?:(?:plan|review|check) (?:the )?(?:trim seam|trim sealant|sealant joint)|seal(?: (?:the )?(?:gap|seam|joint))?) between\s+(.+)$/i;
const pairMembers =
  /^(?:"([^"]+)"|([^"]+?))\s+(?:to|into|onto|and)\s+(?:"([^"]+)"|([^"]+))$/i;
const partNumber = /^([po])(\d{1,6})$/i;
const asName = (value: string) => value.trim().toLowerCase();

export function connectionQuestion(project: Project, prompt: string): ConnectionQuestion | null {
  const text = prompt.trim().replace(/[“”]/g, '"').replace(/[.?!]+$/, "")
    .replace(/^(?:please\s+)?(?:(?:can|could|would) you\s+|how (?:can|do|should) i\s+)?(?:please\s+)?/i, "");
  const nearby = findNearby.exec(text);
  if (nearby) return { first: nearby[1] ?? nearby[2] };
  const trim = trimRequest.exec(text);
  const spacing = screwSpacingRequest.exec(text);
  const layouts = screwLayoutComparison.exec(text);
  const methods = methodRequest.exec(text);
  const upperScrewLayouts = upperScrewLayoutRequest.exec(text);
  const tearOut = woodTearOutRequest.exec(text);
  const beamShear = beamShearRequest.exec(text);
  const members = spacing?.[4] ?? beamShear?.[2] ??
    (trim ?? layouts ?? methods ?? upperScrewLayouts ?? tearOut ?? screwRowRequest.exec(text) ?? screwStrengthRequest.exec(text) ?? pairRequest.exec(text))?.[1];
  if (!members) return null;
  const pair = pairMembers.exec(members);
  if (!pair) return null;
  const first = pair[1] ?? pair[2], second = pair[3] ?? pair[4];
  if (/^(?:attach|join|connect)\b/i.test(text)) {
    const references = [first, second].map(asName);
    // Generic instructions to attach a new object belong to layout planning.
    if (!references.some((ref) => partNumber.test(ref)) &&
        !project.pieces.some(({ name, offcut }) => !offcut && references.some(
          (ref) => ref === asName(name) || ref.replace(/^the\s+/, "") === asName(name),
        ))) return null;
  }
  const placement = spacing && ((spacing[1] ?? spacing[2] ?? spacing[3] ?? "all").toLowerCase() as SdwsPlacementMode);
  const compareMethods = !!methods || /^(?:please\s+)?how (?:can|do|should) i (?:connect|fasten|attach|join)\b/i.test(prompt.trim());
  return { first, second, ...(trim && { kind: "trim-seam" }), ...(placement && { placement }), ...(layouts && { compareLayouts: true }),
    ...(upperScrewLayouts && { upperScrewLayouts: true }), ...(compareMethods && { compareMethods: true }),
    ...(tearOut && { woodTearOut: true }), ...(beamShear && { beamShear: true }), ...(beamShear?.[1] && { woodSplitting: true }) };
}

type Member = { id: string; label: string; name: string };
type UpperScrewLayoutAnswer = {
  count: number; minimumHeight?: number;
  results?: { name: string; fitted: boolean; issue?: string }[];
  issue?: string;
};

function upperScrewLayoutAnswer(project: Project, review: FastenerReview): UpperScrewLayoutAnswer {
  const count = review.locations.length;
  const { issue, minimumHeight, alternatives } = compareSdwsLayoutsUnderLoad(project, review, null, count, undefined, "above-beam-mid-depth");
  return { count, issue, minimumHeight, results: alternatives?.map(({ pattern, layout, issue: layoutIssue, cases }) => {
    const blocked = cases?.find(({ strength }) => !strength?.proposedScrewCheck || strength.state === "exceeded" ||
      strength.netTensionPending || strength.tearOutPending || strength.beamShearPending || strength.pryingCouplePending);
    return { name: screwRowPatternLabels[pattern], fitted: !!layout,
      issue: layout ? undefined : layoutIssue ?? blocked?.issue ?? blocked?.strength?.issues[0] };
  }) };
}

export type ConnectionAnswerPair = {
  first: Member;
  second: Member;
  contact: ConnectionContactReview;
  plans: { id: string; label: string; strength?: SdwsStrengthReview; placement?: SdwsPlacementReview; upperLayout?: UpperScrewLayoutAnswer }[];
  trimSeam?: string;
  placementMode?: SdwsPlacementMode;
  compareLayouts?: boolean;
  woodTearOutOpen?: boolean;
  beamShearOpen?: boolean;
  woodSplitting?: boolean;
  upperScrewLayoutsOpen?: boolean;
  methods?: WoodConnectionMethods;
};
type ConnectionAnswer =
  | { message: string; choices: string[] }
  | { anchor: Member; pairs: ConnectionAnswerPair[]; more: boolean };

function resolveMember(
  raw: string,
  pieces: Piece[],
  labels: Map<string, string>,
): { piece: Piece } | { message: string; choices: string[] } {
  const value = raw.trim().replace(/^"|"$/g, "");
  const label = partNumber.exec(value);
  if (label) {
    const key = `${label[1].toUpperCase()}${label[2].padStart(3, "0")}`;
    const id = labels.get(key);
    const piece = pieces.find((item) => item.id === id);
    if (piece) return { piece };
    return {
      message: id
        ? `${key} is no longer an active wood part. Choose a current part.`
        : `I couldn’t find part label ${key}. Check the label on the model.`,
      choices: [],
    };
  }
  const name = asName(value);
  const exact = pieces.filter((item) => asName(item.name) === name);
  const matches = exact.length ? exact : pieces.filter(
    (item) => asName(item.name) === name.replace(/^the\s+/, ""),
  );
  if (matches.length === 1) return { piece: matches[0] };
  if (matches.length > 1) {
    const ids = new Set(matches.map((piece) => piece.id));
    return {
      message: `More than one active wood part is named “${value}”. Use its part label.`,
      choices: [...labels].filter(([, id]) => ids.has(id)).map(([part]) => part).slice(0, 8),
    };
  }
  return {
    message: `I couldn’t find an active wood part named “${value}”. Use its exact name or part label.`,
    choices: [],
  };
}

export function answerConnectionQuestion(project: Project, question: ConnectionQuestion): ConnectionAnswer {
  const labeled = ensurePartLabels(project);
  const labels = new Map(labeled.partLabels.map(({ label, partId }) => [label, partId]));
  const labelById = new Map(labeled.partLabels.map(({ label, partId }) => [partId, label]));
  const wood = labeled.pieces.filter((part) => !part.offcut && material(part.material).wood);
  const members = new Map(wood.map(({ id, name }) => [id, { id, label: labelById.get(id)!, name }]));
  const first = resolveMember(question.first, wood, labels);
  if (!("piece" in first)) return first;
  const anchor = members.get(first.piece.id)!;
  const pair = (secondId: string, contact: ConnectionContactReview): ConnectionAnswerPair => ({
    first: anchor,
    second: members.get(secondId)!,
    contact,
    plans: labeled.fastenerPlans
      .filter(({ head, receiver }) =>
        (head.pieceId === anchor.id && receiver.pieceId === secondId) ||
        (receiver.pieceId === anchor.id && head.pieceId === secondId))
      .map(({ id, label }) => ({ id, label })),
  });
  if (question.second !== undefined) {
    const second = resolveMember(question.second, wood, labels);
    if (!("piece" in second)) return second;
    if (anchor.id === second.piece.id)
      return { message: "Choose two different active wood parts.", choices: [] };
    const answer = pair(second.piece.id, reviewConnectionContact(
      first.piece, second.piece, question.kind === "trim-seam" ? trimSealant.screenWidth : undefined,
    ));
    if (question.compareMethods)
      answer.methods = compareWoodConnectionMethods(labeled, first.piece, second.piece, answer.contact, !!answer.plans.length);
    const placement = question.placement;
    if (placement) answer.placementMode = placement;
    if (question.compareLayouts) answer.compareLayouts = true;
    if (question.woodTearOut) answer.woodTearOutOpen = !labeled.fastenerPlans.some(({ id, sdwsStrength }) =>
      answer.plans.some((plan) => plan.id === id) && sdwsStrength?.input.cases.some(({ tearOut }) => tearOut));
    if (question.beamShear) answer.beamShearOpen = !labeled.fastenerPlans.some(({ id, sdwsStrength }) =>
      answer.plans.some((plan) => plan.id === id) && sdwsStrength?.input.cases.some(({ beamShear }) => beamShear));
    if (question.woodSplitting) answer.woodSplitting = true;
    if (question.upperScrewLayouts) answer.upperScrewLayoutsOpen = !answer.plans.length;
    if (placement || question.upperScrewLayouts || !question.kind && labeled.fastenerPlans.some(({ sdwsStrength, id }) => sdwsStrength && answer.plans.some((plan) => plan.id === id))) {
      const reviews = new Map(fastenerReviews(labeled).map((review) => [review.plan.id, review]));
      answer.plans = answer.plans.map((plan) => {
        const review = reviews.get(plan.id);
        if (!review) return plan;
        if (placement) return { ...plan, placement: reviewSdwsPlacement(labeled, review, placement) };
        if (question.upperScrewLayouts) return { ...plan, upperLayout: upperScrewLayoutAnswer(labeled, review) };
        const strength = reviewSdwsStrength(labeled, review);
        return strength ? { ...plan, strength } : plan;
      });
    }
    if (question.kind === "trim-seam") {
      const id = woodPairKey(first.piece.id, second.piece.id);
      const saved = woodJointDecisionEntries(project).find((entry) => entry.id === id);
      const measured = saved && trimSeamLine(saved);
      answer.trimSeam = measured || (modeledTrimSeamEdges(first.piece, second.piece)?.edges.length
        ? "Inspect the joint to choose exposed edges, mark sections to leave open, and record the measured bead or fitted backer rod."
        : "Review the fit and measure exposed seams in the field.");
    }
    return { anchor, pairs: [answer], more: false };
  }
  const nearby = nearbyConnectionPairs(labeled, [anchor.id], { limit: 6, maxChecks: 5000 });
  return {
    anchor,
    pairs: nearby.pairs.map((contact) =>
      pair(contact.aId === anchor.id ? contact.bId : contact.aId, contact)),
    more: !nearby.complete || nearby.candidateCount > nearby.pairs.length,
  };
}
