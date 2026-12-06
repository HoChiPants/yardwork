import { Vector3 } from "three";
import { deckLedgerSpacing, proposeDeckLedgerLayout, reviewDeckLedgerLayout, type LedgerGeometry } from "./deckLedgerLayout";
import { deckLedgerEvidenceSchema, deckLedgerInputSchema, type DeckLedgerInput } from "./deckLedgerSchema";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import { bindingHash } from "./ideaBindingState";
import type { Piece, Project } from "./model";
import { partLabel } from "./partLabels";
import { pieceThroughOpenings } from "./throughOpenings";

export const deckLedgerReference = "https://www.helenamt.gov/files/assets/helena/government/departments/community-development/documents/building/forms/2021-irc-507-decks.pdf";
export const deckLedgerScope =
  "2021 IRC R507.9.1.3, 40 psf deck live load and up to 10 psf dead load. Checks vertical attachment of regular joists into one solid-sawn house band where that live-load row governs. Verify adopted provisions, snow loading, joist attachment, full band support, flashing and the separate deck lateral connections.";

function stationaryWood(piece: Piece, moving: Set<string>) {
  return !piece.offcut && !moving.has(piece.id) && isSawnFramingStock(piece.material) &&
    !piece.cutPlanes.length && !pieceThroughOpenings(piece).length;
}

export function deckLedgerBands(project: Project, receiver: FloorReceiverLoadReview, joistIds = receiver.deckLedgerLoad?.joistIds): LedgerGeometry[] {
  const ledger = project.pieces.find(({ id }) => id === receiver.pieceId);
  const frame = ledger && levelFloorMember(ledger);
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  if (!ledger || !frame || !stationaryWood(ledger, moving) || frame.wide < 1.5 - epsilon ||
    ![7.25, 9.25, 11.25].some((depth) => Math.abs(depth - ledger.size[frame.depthAxis]) <= epsilon)) return [];
  const depthIn = ledger.size[frame.depthAxis];
  const joists = new Set(joistIds);
  const joistFrames = project.pieces.filter(({ id }) => joists.has(id)).map((piece) => levelFloorMember(piece));
  if (joistFrames.some((joist) => !joist || Math.abs(joist.direction.dot(frame.direction)) > epsilon)) return [];
  const joistSides = project.pieces.filter(({ id }) => joists.has(id))
    .map((piece) => new Vector3(...piece.position).sub(frame.origin).dot(frame.across));
  return project.pieces.flatMap((band) => {
    if (band.id === ledger.id || joists.has(band.id) || !stationaryWood(band, moving)) return [];
    const backing = levelFloorMember(band);
    if (!backing || backing.wide < 1.5 - epsilon || Math.abs(backing.direction.dot(frame.across)) > epsilon) return [];
    const relative = backing.origin.clone().sub(frame.origin);
    const side = relative.dot(frame.across);
    const gapIn = Math.abs(side) - (frame.wide + backing.wide) / 2;
    if (gapIn < -epsilon || gapIn > 1 + epsilon || joistSides.some((offset) => offset * side > epsilon)) return [];
    const a = relative.dot(frame.direction), b = a + backing.direction.dot(frame.direction) * backing.long;
    const bandStartIn = Math.min(a, b), bandEndIn = Math.max(a, b);
    const bandDepthIn = band.size[backing.depthAxis];
    const bandTopFromLedgerIn = ledger.position[1] + depthIn / 2 - (band.position[1] + bandDepthIn / 2);
    const overlap = Math.min(depthIn, bandTopFromLedgerIn + bandDepthIn) - Math.max(0, bandTopFromLedgerIn);
    if (bandStartIn > epsilon || bandEndIn < frame.long - epsilon || overlap < 1.625 - epsilon) return [];
    return [{ bandId: band.id, lengthIn: frame.long, depthIn, widthIn: frame.wide, bandDepthIn, bandWidthIn: backing.wide, bandStartIn, bandEndIn,
      bandTopFromLedgerIn, gapIn: Math.max(0, gapIn) }];
  });
}

function signatureFor(project: Project, receiver: FloorReceiverLoadReview, geometry: LedgerGeometry) {
  const facts = (id: string) => {
    const piece = project.pieces.find((member) => member.id === id)!;
    return [piece.id, piece.material, piece.cutStock?.id, piece.position, piece.rotation, piece.stockLengthAxis];
  };
  return bindingHash([geometry, facts(receiver.pieceId), facts(geometry.bandId), receiver.caseKey,
    receiver.deckLedgerLoad?.joistIds.slice().sort(), receiver.deckLedgerLoad?.spanIn, receiver.deckLedgerLoad?.totalLbf, receiver.load.widthIn,
    project.projectCode?.region, project.projectCode?.siteReference, project.projectCode?.buildingAuthority, project.projectCode?.codePath]);
}

type DeckLedgerReview = {
  evidence?: NonNullable<Project["deckLedgerEvidence"]>[number];
  load?: FloorReceiverLoadReview["deckLedgerLoad"];
  bands: LedgerGeometry[];
  layout?: ReturnType<typeof reviewDeckLedgerLayout>;
  status: "missing" | "stale" | "unavailable" | "exceeded" | "within";
  detail: string;
};

export function reviewDeckLedger(project: Project, receiver: FloorReceiverLoadReview): DeckLedgerReview {
  const evidence = project.deckLedgerEvidence?.find(({ ledgerId }) => ledgerId === receiver.pieceId);
  const load = receiver.deckLedgerLoad;
  const reason = load?.problem ?? (!load ? "Save the deck joist reactions before using this ledger comparison." :
    load.spanIn > 216 + epsilon ? "The longest modeled joist exceeds the 18 ft table range." : undefined);
  const bands = !reason || evidence ? deckLedgerBands(project, receiver) : [];
  const selected = evidence ? bands.find(({ bandId }) => bandId === evidence.bandId) : undefined;
  const row = { evidence, bands, load };
  if (reason) return { ...row, status: "unavailable" as const, detail: reason };
  if (!bands.length) return { ...row, status: "unavailable" as const,
    detail: "Model an intact 2×8, 2×10 or 2×12 ledger against a stationary solid-sawn house band backing the full length." };
  if (!evidence) return { ...row, status: "missing" as const, detail: "Compare and record the staggered fastener layout and its design basis." };
  if (!selected || signatureFor(project, receiver, selected) !== evidence.signature) return { ...row, status: "stale" as const,
    detail: "The ledger, backing, site or recorded deck loads changed. Reconfirm the layout." };
  const layout = reviewDeckLedgerLayout(selected, load!.spanIn, evidence, evidence);
  return { ...row, layout, status: layout.issues.length ? "exceeded" as const : "within" as const,
    detail: layout.issues.length ? "The recorded layout falls outside the referenced placement or spacing limits."
      : "The recorded vertical attachment layout is within the referenced spacing and placement limits." };
}

export function saveDeckLedger(project: Project, receiver: FloorReceiverLoadReview, input: DeckLedgerInput | null): Project {
  const rows = (project.deckLedgerEvidence ?? []).filter(({ ledgerId }) => ledgerId !== receiver.pieceId);
  if (input) {
    if (project.interiorLedgerEvidence?.some(({ ledgerId }) => ledgerId === receiver.pieceId))
      throw Error("This member has a saved interior ledger comparison. Choose the applicable detail before recording a deck ledger layout.");
    const detail = deckLedgerInputSchema.parse(input);
    const review = reviewDeckLedger(project, receiver);
    const band = review.bands.find(({ bandId }) => bandId === detail.bandId);
    if (review.status === "unavailable" || !band || !review.load) throw Error(review.detail);
    rows.push({ ...detail, ledgerId: receiver.pieceId, signature: signatureFor(project, receiver, band) });
  }
  return { ...project, deckLedgerEvidence: deckLedgerEvidenceSchema.parse(rows), guideFingerprint: null };
}

const inches = (value: number) => Number(value.toFixed(3));

export function deckLedgerAlternatives(geometry: LedgerGeometry, spanIn: number, sheathing: DeckLedgerInput["sheathing"]) {
  return (["lag", "bolt"] as const).map((method) => {
    const input = { method, sheathing };
    const proposal = proposeDeckLedgerLayout(geometry, spanIn, input);
    const label = method === "lag" ? "½ in lag screws" : "½ in through-bolts";
    if (!proposal) {
      const spacing = deckLedgerSpacing(spanIn, input, geometry.gapIn);
      return { method, detail: spacing === undefined ? `${label} · this span or sheathing combination is outside the reference.`
        : `${label} · ${inches(spacing)} in table spacing. The modeled end and edge distances leave no staggered layout within this reference.` };
    }
    const check = reviewDeckLedgerLayout(geometry, spanIn, input, proposal);
    return { method, proposal, detail: `${label} · ${proposal.fasteners.length} fasteners at up to ${inches(check.widest!)} in on center · ${inches(check.spacing!)} in applicable maximum.${check.reducedRow ? " Uses the reduced 2×8 lower-row distance and lag-screw spacing limit." : ""}` };
  });
}

export function deckLedgerLines(project: Project, review: ReturnType<typeof reviewDeckLedger>) {
  const { evidence, load, layout } = review;
  return [review.detail,
    ...(load ? [`${inches(load.totalLbf)} lbf from ${load.joistIds.length} recorded joists. Longest modeled joist ${inches(load.spanIn)} in.`] : []),
    ...(evidence ? [`House band ${partLabel(project, evidence.bandId)} · ${evidence.fasteners.length} ${evidence.method === "lag" ? "lag screws" : "through-bolts"} · ${evidence.source}.`] : []),
    ...(layout?.spacing === undefined ? [] : [`${inches(layout.widest!)} in greatest interval vs ${inches(layout.spacing)} in applicable maximum.`]),
    ...(layout?.issues ?? [])];
}
