import { deckLedgerBands } from "./deckLedgerChecks";
import { deckLateralMethods, reviewDeckLateralLayout, type DeckTieSlot } from "./deckLateralLayout";
import { deckLateralEvidenceSchema, deckLateralInputSchema, type DeckLateralInput } from "./deckLateralSchema";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { pieceThroughOpenings } from "./throughOpenings";

export const deckLateralScope =
  "2021 IRC R507.9.2 checks lateral tension ties independently of vertical ledger fasteners. Confirm the complete attachment, applicable product rating and the path through the house framing to ground. The wall-framing detail applies with parallel house and deck joists.";

type Context = {
  lengthIn: number;
  bands: ReturnType<typeof deckLedgerBands>;
  slots: DeckTieSlot[];
  ledgerBandId?: string;
};

function contextFor(project: Project, receiver: FloorReceiverLoadReview): Context | undefined {
  const ledger = project.pieces.find(({ id }) => id === receiver.pieceId);
  const frame = ledger && levelFloorMember(ledger);
  if (!frame) return;
  const joistIds = receiver.ledgerJoistIds ?? [];
  const bands = deckLedgerBands(project, receiver, joistIds);
  const joists = new Set(joistIds);
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const slots = project.pieces.flatMap((piece): DeckTieSlot[] => {
    if (!joists.has(piece.id) || moving.has(piece.id) || piece.offcut || !isSawnFramingStock(piece.material) ||
      piece.cutPlanes.length || pieceThroughOpenings(piece).length) return [];
    const joist = levelFloorMember(piece);
    if (!joist || Math.abs(joist.direction.dot(frame.direction)) > epsilon) return [];
    const origin = joist.origin.clone().sub(frame.origin);
    const crossAtStart = origin.dot(frame.across);
    const crossAtEnd = crossAtStart + joist.long * joist.direction.dot(frame.across);
    if (Math.min(Math.abs(crossAtStart), Math.abs(crossAtEnd)) > frame.wide / 2 + epsilon) return [];
    const centerIn = origin.dot(frame.direction);
    if (centerIn < -epsilon || centerIn > frame.long + epsilon) return [];
    return [{ joistId: piece.id, centerIn, widthIn: joist.wide }];
  }).sort((a, b) => a.centerIn - b.centerIn || a.joistId.localeCompare(b.joistId));
  const ledgerBandId = project.deckLedgerEvidence?.find(({ ledgerId }) => ledgerId === receiver.pieceId)?.bandId;
  return { lengthIn: frame.long, bands, slots, ledgerBandId };
}

function signatureFor(project: Project, ledgerId: string, input: DeckLateralInput, context: Context) {
  const members = [ledgerId, input.bandId, ...input.devices.map(({ joistId }) => joistId)].sort();
  const facts = members.map((id) => {
    const piece = project.pieces.find((member) => member.id === id);
    return piece && [piece.id, piece.material, piece.cutStock?.id, piece.position, piece.rotation, piece.stockLengthAxis, piece.size];
  });
  return bindingHash([facts, context.slots, context.ledgerBandId ?? input.bandId,
    project.projectCode?.region, project.projectCode?.siteReference, project.projectCode?.buildingAuthority, project.projectCode?.codePath]);
}

type Review = {
  evidence?: NonNullable<Project["deckLateralEvidence"]>[number];
  context?: Context;
  layout?: ReturnType<typeof reviewDeckLateralLayout>;
  status: "missing" | "stale" | "unavailable" | "exceeded" | "within";
  detail: string;
};

export function reviewDeckLateral(project: Project, receiver: FloorReceiverLoadReview): Review {
  const evidence = project.deckLateralEvidence?.find(({ ledgerId }) => ledgerId === receiver.pieceId);
  const context = contextFor(project, receiver);
  const row = { evidence, context };
  if (!context?.bands.length || !context.slots.length)
    return { ...row, status: "unavailable", detail: "Model the ledger, its house band and the fixed deck joists that connect to it." };
  if (!evidence) return { ...row, status: "missing", detail: "Choose a lateral connection detail and document the hold-downs and their attachment into the house." };
  if (!context.bands.some(({ bandId }) => bandId === evidence.bandId) ||
    (context.ledgerBandId && context.ledgerBandId !== evidence.bandId) ||
    signatureFor(project, receiver.pieceId, evidence, context) !== evidence.signature)
    return { ...row, status: "stale", detail: "The backing, joist layout or project site changed. Reconfirm the lateral connection." };
  const layout = reviewDeckLateralLayout(context.slots, context.lengthIn, evidence);
  return { ...row, layout, status: layout.issues.length ? "exceeded" : "within",
    detail: layout.issues.length ? "The recorded ties fall outside the referenced lateral connection detail."
      : "The recorded locations and allowances are within the referenced lateral connection comparison." };
}

export function saveDeckLateral(project: Project, receiver: FloorReceiverLoadReview, input: DeckLateralInput | null): Project {
  const rows = (project.deckLateralEvidence ?? []).filter(({ ledgerId }) => ledgerId !== receiver.pieceId);
  if (input) {
    const detail = deckLateralInputSchema.parse(input);
    const review = reviewDeckLateral(project, receiver);
    const context = review.context;
    if (!context || review.status === "unavailable" || !context.bands.some(({ bandId }) => bandId === detail.bandId)
      || (context.ledgerBandId && context.ledgerBandId !== detail.bandId))
      throw Error("Select the current house band and restore the modeled deck joist layout.");
    rows.push({ ...detail, ledgerId: receiver.pieceId, signature: signatureFor(project, receiver.pieceId, detail, context) });
  }
  return { ...project, deckLateralEvidence: deckLateralEvidenceSchema.parse(rows), guideFingerprint: null };
}

export const deckTieStation = (value: number) => Number(value.toFixed(3));

export function deckLateralLines(project: Project, { detail, evidence, layout }: Review) {
  if (!evidence) return [detail];
  const { label, figure } = deckLateralMethods[evidence.method];
  return [detail, `${label} · Figure ${figure} · ${evidence.source}.`,
    `Deck ends · ${deckTieStation(evidence.deckStartIn)} and ${deckTieStation(evidence.deckEndIn)} in from ledger start.`,
    ...(layout ? [
      ...(layout.leftSetbackIn === undefined || layout.rightSetbackIn === undefined ? [] : [
        `End setbacks ${deckTieStation(layout.leftSetbackIn)} and ${deckTieStation(layout.rightSetbackIn)} in.`,
      ]),
      ...(layout.intervals.length ? [`Intervals between ties · ${layout.intervals.map(deckTieStation).join(", ")} in.`] : []),
      ...layout.issues,
    ] : []),
    ...(evidence.method === "floor-joists" ? [`Recorded house floor sheathing nailing · up to ${deckTieStation(evidence.sheathingSpacingIn)} in on center.`] : []),
    ...evidence.devices.map((tie) => `${partLabel(project, tie.joistId)} · ${deckTieStation(tie.atIn)} in from ledger start · ${tie.allowableLbf} lbf allowable tension${"anchor" in tie
      ? ` · ${tie.anchor.replace("-", " ")} with ${deckTieStation(tie.penetrationIn)} in recorded penetration` : ""} · ${tie.detail}.`)];
}
