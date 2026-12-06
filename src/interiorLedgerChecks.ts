import { Vector3 } from "three";
import { bearingContactSignature } from "./bearingDecisions";
import { reviewConnectionContact } from "./connectionContacts";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { floorJoistReference } from "./floorJoistReference";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import { bindingHash } from "./ideaBindingState";
import { interiorLedgerEvidenceSchema, interiorLedgerInputSchema, type InteriorLedgerEvidence, type InteriorLedgerInput } from "./interiorLedgerSchema";
import { interiorLedgerScrewOptions, reviewInteriorLedgerScrews } from "./interiorLedgerScrews";
import type { Piece, Project } from "./model";
import { partLabel } from "./partLabels";
import { pieceThroughOpenings } from "./throughOpenings";

export const interiorLedgerScope = "Uses saved downward joist reactions at their modeled seat centers. Enter the documented simultaneous allowable shear and moments about the center of the backing face, including either in-plane moment direction. The cited design must cover the actual gravity combinations, each seat, ledger bending, the fastener layout, local wood failure, restraint and transfer beyond the backing.";

type Seat = {
  joistId: string; stationIn: number; offsetIn: number; lengthIn: number; force: number; minimumForce: number;
};
type LedgerGeometry = {
  backingId: string; lengthIn: number; depthIn: number; projectionIn: number; seats: Seat[]; signature: string;
};
type Demand = { verticalLbf: number; rollLbfIn: number; inPlaneMinLbfIn: number; inPlaneMaxLbfIn: number };

function geometries(project: Project, receiver: FloorReceiverLoadReview): LedgerGeometry[] {
  const input = receiver.interiorLedgerLoad;
  if (!input || receiver.solution) return [];
  const moving = new Set([
    ...project.motionPlans?.flatMap(({ memberIds }) => memberIds) ?? [],
    ...project.lidHingePlans.filter(({ selectedForMotion }) => selectedForMotion).map(({ moving }) => moving.pieceId),
  ]);
  const fixed = (part: Piece) => !part.offcut && !moving.has(part.id) && isSawnFramingStock(part.material) &&
    !part.cutPlanes.length && !pieceThroughOpenings(part).length;
  const parts = new Map(project.pieces.map((part) => [part.id, part]));
  const ledger = parts.get(receiver.pieceId);
  const frame = ledger && levelFloorMember(ledger);
  if (!ledger || !frame || !fixed(ledger)) return [];
  const depth = ledger.size[frame.depthAxis];
  const eligible = input.seats.flatMap((seat) => {
    const joist = parts.get(seat.joistId);
    const joistFrame = joist && levelFloorMember(joist);
    return joist && joistFrame && fixed(joist) && Math.abs(frame.direction.dot(joistFrame.direction)) <= epsilon
      ? [{ seat, joist, lengthIn: seat.area / joistFrame.wide }] : [];
  });
  if (eligible.length !== input.seats.length) return [];
  const joists = new Set(eligible.map(({ joist }) => joist.id));
  return project.pieces.flatMap((backing) => {
    if (backing.id === ledger.id || joists.has(backing.id) || !fixed(backing)) return [];
    const parallel = levelFloorMember(backing);
    if (!parallel || Math.abs(parallel.direction.dot(frame.across)) > epsilon) return [];
    const side = new Vector3(...backing.position).sub(frame.origin).dot(frame.across);
    if (Math.abs(Math.abs(side) - (frame.wide + parallel.wide) / 2) > epsilon ||
      Math.abs(side) <= epsilon) return [];
    const normal = frame.across.clone().multiplyScalar(Math.sign(side));
    if (eligible.some(({ joist }) => new Vector3(...joist.position).sub(frame.origin).dot(normal) >= -frame.wide / 2)) return [];
    const contact = reviewConnectionContact(ledger, backing, 0, normal.toArray());
    if (contact.state !== "face-contact" || Math.abs((contact.area ?? 0) - frame.long * depth) > epsilon) return [];
    const seats = eligible.map(({ seat, lengthIn }) => {
      const offset = new Vector3(...seat.point).sub(frame.origin);
      return { joistId: seat.joistId, stationIn: offset.dot(frame.direction), offsetIn: frame.wide / 2 - offset.dot(normal),
        lengthIn, force: seat.force, minimumForce: Math.max(0, seat.minimumForce) };
    }).sort((a, b) => a.stationIn - b.stationIn || a.joistId.localeCompare(b.joistId));
    if (seats.some(({ stationIn, offsetIn }) => stationIn < -epsilon || stationIn > frame.long + epsilon ||
      offsetIn < -epsilon || offsetIn > frame.wide + epsilon)) return [];
    const joinsPair = (a: string, b: string) => a === ledger.id && b === backing.id || b === ledger.id && a === backing.id;
    const screws = project.fastenerPlans.filter(({ head, receiver }) => joinsPair(head.pieceId, receiver.pieceId)).map(fastenerPhysicalIntent);
    const connectors = project.connectorPlans.filter(({ base, post }) => joinsPair(base.pieceId, post.pieceId))
      .map(({ id, productId, scheduleId, base, post, entries }) => ({ id, productId, scheduleId, base, post, entries }));
    const joints = project.joints.filter(({ a, b }) => joinsPair(a, b));
    const signature = bindingHash([bearingContactSignature(ledger, backing), frame.long, frame.wide, depth, receiver.caseKey,
      receiver.load.normalDuration, seats, eligible.map(({ joist }) => [joist.id, joist.material, joist.cutStock?.id]).sort(),
      screws, connectors, joints, project.projectCode]);
    return [{ backingId: backing.id, lengthIn: frame.long, depthIn: depth, projectionIn: frame.wide, seats, signature }];
  });
}

function ledgerDemand(geometry: LedgerGeometry, centeredDeadLbf: number): Demand {
  return geometry.seats.reduce((demand, seat) => {
    // Keeping the signed bounds avoids assuming that variable reactions cancel across the face center.
    const arm = seat.stationIn - geometry.lengthIn / 2;
    const a = arm * seat.minimumForce, b = arm * seat.force;
    return { verticalLbf: demand.verticalLbf + seat.force, rollLbfIn: demand.rollLbfIn + seat.force * seat.offsetIn,
      inPlaneMinLbfIn: demand.inPlaneMinLbfIn + Math.min(a, b), inPlaneMaxLbfIn: demand.inPlaneMaxLbfIn + Math.max(a, b) };
  }, { verticalLbf: centeredDeadLbf, rollLbfIn: centeredDeadLbf * geometry.projectionIn / 2, inPlaneMinLbfIn: 0, inPlaneMaxLbfIn: 0 });
}

type LedgerReview = {
  status: "missing" | "stale" | "unavailable" | "exceeded" | "within";
  detail: string;
  backings: LedgerGeometry[];
  geometry?: LedgerGeometry;
  demand?: Demand;
  evidence?: InteriorLedgerEvidence;
  ratio?: number;
  screws?: ReturnType<typeof reviewInteriorLedgerScrews>;
};

function designSignature(project: Project, geometry: LedgerGeometry, input: InteriorLedgerInput) {
  if (!input.screws) return geometry.signature;
  const plan = project.fastenerPlans.find(({ id }) => id === input.screws?.planId);
  return bindingHash([geometry.signature, input.screws, plan?.sdwsStrength?.signature]);
}

export function reviewInteriorLedger(project: Project, receiver: FloorReceiverLoadReview): LedgerReview | undefined {
  const evidence = project.interiorLedgerEvidence?.find(({ ledgerId, caseKey }) => ledgerId === receiver.pieceId && caseKey === receiver.caseKey);
  if (!evidence && project.deckLedgerEvidence?.some(({ ledgerId }) => ledgerId === receiver.pieceId)) return;
  const backings = geometries(project, receiver);
  if (!evidence && !backings.length) return;
  const geometry = evidence ? backings.find(({ backingId }) => backingId === evidence.backingId) : backings.length === 1 ? backings[0] : undefined;
  const summary = { backings, geometry, evidence };
  if (receiver.interiorLedgerLoad?.problem) return { ...summary, status: "unavailable", detail: receiver.interiorLedgerLoad.problem };
  if (evidence && (!geometry || evidence.signature !== designSignature(project, geometry, evidence))) return { ...summary, status: "stale",
    detail: "The ledger, backing, attachment layout, linked screw case, seat loads or adopted-code context changed. Reconfirm the attachment design.",
    ...(geometry && { demand: ledgerDemand(geometry, 0) }) };
  if (!geometry) return { ...summary, status: "missing", detail: "Select the continuous backing member for this ledger." };
  const demand = ledgerDemand(geometry, evidence?.centeredDeadLbf ?? 0);
  if (Math.min(geometry.depthIn, geometry.projectionIn) + epsilon < floorJoistReference.woodSeat)
    return { ...summary, demand, status: "exceeded", detail: "The ledger section falls below the nominal 2×2 sawn strip reference." };
  const short = geometry.seats.some(({ lengthIn }) => lengthIn + epsilon < floorJoistReference.woodSeat);
  if (short) return { ...summary, demand, status: "exceeded", detail: "At least one joist seat falls below the 1½ in direct wood-bearing reference." };
  if (!evidence) return { ...summary, demand, status: "missing", detail: "Record the additional centered dead load and documented simultaneous attachment allowances." };
  const inPlane = Math.max(Math.abs(demand.inPlaneMinLbfIn), Math.abs(demand.inPlaneMaxLbfIn));
  const ratio = Math.max(demand.verticalLbf / evidence.verticalLbf, demand.rollLbfIn / evidence.rollLbfIn, inPlane / evidence.inPlaneLbfIn);
  const screws = evidence.screws && reviewInteriorLedgerScrews(project, receiver.pieceId, geometry, evidence.centeredDeadLbf, evidence.screws);
  if (ratio > 1) return { ...summary, demand, ratio, screws, status: "exceeded",
    detail: "Ledger attachment demand exceeds a recorded simultaneous allowance." };
  if (screws?.state === "exceeded") return { ...summary, demand, ratio, screws, status: "exceeded",
    detail: "Ledger reactions exceed a limit in the linked SDWS group comparison." };
  if (screws?.state === "verify") return { ...summary, demand, ratio, screws, status: "missing",
    detail: "Resolve the linked SDWS group comparison before treating this attachment as within its limits." };
  return { ...summary, demand, ratio, screws, status: "within",
    detail: `Ledger attachment demand is within the recorded simultaneous allowances${screws ? " and the linked SDWS group limits" : ""} for this case.` };
}

export function detachedInteriorLedgerEvidence(project: Project, receivers: readonly FloorReceiverLoadReview[]) {
  return (project.interiorLedgerEvidence ?? []).filter(({ ledgerId, caseKey }) =>
    project.pieces.some(({ id, offcut }) => id === ledgerId && !offcut) &&
    !receivers.some(({ pieceId, caseKey: key }) => ledgerId === pieceId && caseKey === key));
}

export function removeInteriorLedgerEvidence(project: Project, ledgerId: string, caseKey: string): Project {
  const remaining = (project.interiorLedgerEvidence ?? []).filter((entry) => entry.ledgerId !== ledgerId || entry.caseKey !== caseKey);
  return { ...project, interiorLedgerEvidence: remaining, guideFingerprint: null };
}

export function saveInteriorLedger(project: Project, receiver: FloorReceiverLoadReview, input: InteriorLedgerInput | null): Project {
  const next = removeInteriorLedgerEvidence(project, receiver.pieceId, receiver.caseKey);
  if (!input) return next;
  if (project.deckLedgerEvidence?.some(({ ledgerId }) => ledgerId === receiver.pieceId))
    throw Error("This member has a saved deck ledger detail. Choose the applicable detail before recording an interior ledger comparison.");
  const detail = interiorLedgerInputSchema.parse(input);
  const geometry = geometries(project, receiver).find(({ backingId }) => backingId === detail.backingId);
  if (!geometry || receiver.interiorLedgerLoad?.problem) throw Error("Resolve the modeled ledger backing and joist reactions before recording the attachment.");
  const link = detail.screws;
  if (link && !interiorLedgerScrewOptions(project, receiver.pieceId, detail.backingId)
    .some(({ planId, caseName }) => planId === link.planId && caseName === link.caseName))
    throw Error("Choose a saved eccentric SDWS group case on this ledger and backing.");
  return { ...next, interiorLedgerEvidence: interiorLedgerEvidenceSchema.parse([
    ...next.interiorLedgerEvidence ?? [],
    { ...detail, ledgerId: receiver.pieceId, caseKey: receiver.caseKey, signature: designSignature(project, geometry, detail) },
  ]) };
}

const dim = (value: number) => Number(value.toPrecision(6));
export function interiorLedgerLines(project: Project, { detail, geometry, demand, evidence, ratio, status, screws }: LedgerReview) {
  return [
    detail,
    ...(geometry ? [`Backing ${partLabel(project, geometry.backingId)} · ${dim(geometry.lengthIn)} in of full side contact · ${dim(geometry.projectionIn)} in projection by ${dim(geometry.depthIn)} in depth · ${geometry.seats.length} joist seats.`,
      ...geometry.seats.map(({ joistId, lengthIn, stationIn, force }) =>
        `${partLabel(project, joistId)} · ${dim(lengthIn)} in bearing · ${dim(stationIn)} in from ledger start · ${dim(force)} lbf downward.`)] : []),
    ...(demand ? [`At the backing-face center · ${dim(demand.verticalLbf)} lbf vertical shear · ${dim(demand.rollLbfIn)} lbf·in roll · ${dim(demand.inPlaneMinLbfIn)} to ${dim(demand.inPlaneMaxLbfIn)} lbf·in in-plane moment.`,
      status === "stale" || !evidence ? "Demand shown from the recorded joist reactions. Add the ledger weight and other centered dead load." :
        `Includes ${dim(evidence.centeredDeadLbf)} lbf additional centered dead load.`] : []),
    ...(evidence && ratio !== undefined ? [
      `Simultaneous allowables · ${dim(evidence.verticalLbf)} lbf shear · ${dim(evidence.rollLbfIn)} lbf·in roll · ${dim(evidence.inPlaneLbfIn)} lbf·in in-plane moment · ratio ${dim(ratio)} · ${evidence.source}.`,
    ] : []),
    ...(screws?.lines ?? []),
  ];
}
