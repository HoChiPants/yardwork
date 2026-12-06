import { Vector3 } from "three";
import { beamResizeObstructions } from "./beamSizing";
import { reviewConnectionContact, woodBearingSurfaces } from "./connectionContacts";
import { bounds } from "./engine";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { floorHangerEndKey } from "./floorHangerPlans";
import { isSawnFramingStock } from "./floorJoistCuts";
import { floorJoistReference } from "./floorJoistReference";
import { materialFamilyVariants } from "./materialGroups";
import { formatPreciseInches, formatStockLength } from "./measurement";
import { material, part, type MaterialId, type Piece, type Project } from "./model";
import { ensurePartLabels, partLabel } from "./partLabels";
import { isSubfloorBlank, joistBlankAtSubfloor, subfloorReviews } from "./subfloor";
import { pieceThroughOpenings } from "./throughOpenings";

export const interiorLedgerPreviewExample = "Preview a 2×2 ledger under P001 on P008";
export const interiorLedgerPreviewScope = "The trial fits a one-piece ledger against one continuous backing member. Seat loads use the recorded floor cases. Check the ledger attachment, local bearing and joist restraint before building.";

const stocks = new Map<number, MaterialId>([[2, "two-two"], [4, "stud"], [6, "two-six"]]);
const label = (text: string) => `P${String(Number(text.slice(1))).padStart(3, "0")}`;
type Request = { nominal: number; flat: boolean; target: string; backing: string; extensionIn: number; replaceHangers: boolean };

export function interiorLedgerPreviewRequest(prompt: string): Request | null {
  const match = /^(?:(?:please|can you|could you) )*(?:preview|try|add|fit) (?:an? )?2\s*[x×]\s*(\d{1,2}) (?:interior )?ledger(?: strip)?(?: (flat|on edge))? under (p\d{1,6}) (?:on|against) (p\d{1,6})(?: with (\d+(?:\.\d+)?) (?:in|inches) past each end)?(?: instead of (?:the )?(?:saved )?hangers?)?[.!?]*$/i.exec(prompt.trim());
  if (!match) return null;
  const [, nominal, orientation, target, backing, extension] = match;
  return { nominal: Number(nominal), flat: orientation?.toLowerCase() === "flat", target: label(target),
    backing: label(backing), extensionIn: Number(extension ?? 0), replaceHangers: /instead of /i.test(match[0]) };
}

export type InteriorLedgerTrial = {
  ledgerId: string; targetId: string; backingId: string; joistIds: string[]; replacedHangers: boolean;
};
type Frame = NonNullable<ReturnType<typeof levelFloorMember>>;
type End = { joist: Piece; side: number; station: number; seatY: number; width: number };

function stockChoices(nominal: number, flat: boolean) {
  const base = stocks.get(nominal);
  if (!base) return [];
  return [...new Set([base, ...materialFamilyVariants(base)])].map(material).flatMap((item) => {
    const [thin, wide, length] = [...(item.stockSize ?? item.size)].sort((a, b) => a - b);
    return item.cuttable && item.stockKind === "linear" && isSawnFramingStock(item.id)
      ? [{ id: item.id, projection: flat ? wide : thin, depth: flat ? thin : wide, length }] : [];
  }).sort((a, b) => a.length - b.length);
}

function fixedBoards(project: Project) {
  const moving = new Set([
    ...project.motionPlans?.flatMap(({ memberIds }) => memberIds) ?? [],
    ...project.lidHingePlans.filter(({ selectedForMotion }) => selectedForMotion).map(({ moving }) => moving.pieceId),
  ]);
  return project.pieces.filter((piece) => !piece.offcut && !moving.has(piece.id) &&
    isSawnFramingStock(piece.material) && !piece.cutPlanes.length && !pieceThroughOpenings(piece).length);
}

function joistEndAt(joist: Piece, backing: Frame): End | undefined {
  const frame = levelFloorMember(joist);
  if (!frame || Math.abs(backing.direction.dot(frame.direction)) > epsilon) return;
  const center = new Vector3(...joist.position).sub(backing.origin);
  const side = Math.sign(center.dot(backing.across));
  if (!side || side * center.dot(backing.across) <= backing.wide / 2 + epsilon) return;
  const end = center.clone().addScaledVector(frame.direction, -side * Math.sign(frame.direction.dot(backing.across)) * frame.long / 2);
  if (Math.abs(end.dot(backing.across) - side * backing.wide / 2) > epsilon) return;
  return { joist, side, station: end.dot(backing.direction), seatY: joist.position[1] - joist.size[frame.depthAxis] / 2, width: frame.wide };
}

export function interiorLedgerTrialFit(project: Project, { ledgerId, backingId, joistIds }: InteriorLedgerTrial) {
  const boards = new Map(fixedBoards(project).map((piece) => [piece.id, piece]));
  const ledger = boards.get(ledgerId), backing = boards.get(backingId);
  const frame = ledger && levelFloorMember(ledger), backingFrame = backing && levelFloorMember(backing);
  if (!ledger || !backing || !frame || !backingFrame || !joistIds.length ||
    Math.abs(frame.direction.dot(backingFrame.across)) > epsilon)
    return "Restore the fixed, level ledger and its parallel backing before applying.";
  const depth = ledger.size[frame.depthAxis];
  const bottom = ledger.position[1] - depth / 2;
  if (Math.min(depth, frame.wide) + epsilon < floorJoistReference.woodSeat)
    return "The ledger needs wood at least 1½ in in each section dimension for this reference.";
  if (bottom <= epsilon)
    return "The strip bears on the floor or another member below. This trial fits a ledger carried by its side backing.";
  const side = Math.sign(new Vector3(...ledger.position).sub(backingFrame.origin).dot(backingFrame.across));
  const backingContact = reviewConnectionContact(ledger, backing, 0, backingFrame.across.clone().multiplyScalar(-side).toArray());
  if (!side || backingContact.state !== "face-contact" || Math.abs((backingContact.area ?? 0) - depth * frame.long) > epsilon)
    return "Restore continuous wood contact across the whole ledger backing face before applying.";
  for (const id of joistIds) {
    const joist = boards.get(id);
    const end = joist && joistEndAt(joist, backingFrame);
    const contact = joist && reviewConnectionContact(ledger, joist, 0, [0, 1, 0]);
    if (!end || end.side !== side || contact?.state !== "face-contact" ||
      Math.abs((contact.area ?? 0) - frame.wide * end.width) > epsilon)
      return `Restore the full-width ledger seat at ${partLabel(project, id)} before applying.`;
  }
  const obstruction = beamResizeObstructions(project, [ledgerId]);
  if (obstruction) return obstruction.replace("The beam needs clearance", "The ledger needs clearance");
  const envelope = bounds(ledger);
  const targetJoists = new Set(joistIds);
  const otherMembers = project.pieces.filter((piece) => {
    if (piece.offcut || piece.id === ledger.id || targetJoists.has(piece.id) || !material(piece.material).wood) return false;
    const box = bounds(piece);
    return box.min[1] <= envelope.max[1] + epsilon && box.max[1] >= envelope.max[1] - epsilon &&
      [0, 2].every((axis) => box.min[axis] < envelope.max[axis] - epsilon && box.max[axis] > envelope.min[axis] + epsilon);
  });
  const bearing = woodBearingSurfaces(project, new Set([ledger.id, ...otherMembers.map(({ id }) => id)]));
  if (bearing.find(({ piece }) => piece.id === ledger.id)?.contacts.length)
    return "The strip bears on another member below. This trial fits a ledger carried by its side backing.";
  const unexpected = bearing.find(({ piece, contacts }) => piece.id !== ledger.id && contacts.some(({ pieceId }) => pieceId === ledger.id));
  if (unexpected)
    return `The ledger also seats ${partLabel(project, unexpected.piece.id)} outside the selected joists. Choose the sheet that spans those joists or reduce the extension.`;
}

export function interiorLedgerRevisionSource(proposal: Project, original: Project, site: InteriorLedgerTrial): Project {
  const joists = new Set(site.joistIds);
  const originalSections = new Map(original.sections.map((section) => [section.id, section.floorHangerPlan]));
  const sections = site.replacedHangers ? proposal.sections.map((section) => {
    const previous = originalSections.get(section.id);
    const restore = previous?.ends.filter(({ joistId, rimId }) => rimId === site.backingId && joists.has(joistId));
    if (!previous || !restore?.length) return section;
    const current = section.floorHangerPlan ?? { ...previous, ends: [] };
    const retained = new Set(current.ends.map(floorHangerEndKey));
    return { ...section, floorHangerPlan: { ...current, ends: [...current.ends, ...restore.filter((end) => !retained.has(floorHangerEndKey(end)))] } };
  }) : proposal.sections;
  return { ...proposal, sections, pieces: proposal.pieces.filter(({ id }) => id !== site.ledgerId), guideFingerprint: null };
}

export function previewInteriorLedger(project: Project, request: Request, ledgerId?: string) {
  const { nominal, flat, extensionIn, replaceHangers } = request;
  const choices = stockChoices(nominal, flat);
  if (!choices.length) return { problem: "Choose modeled 2×2, 2×4 or 2×6 sawn wood stock for this ledger." };
  if (!Number.isFinite(extensionIn) || extensionIn < 0)
    return { problem: "Enter a finite, nonnegative extension past each end." };
  const labeled = ensurePartLabels(project);
  const ids = new Map(labeled.partLabels.map(({ label, partId }) => [label, partId]));
  const pieces = new Map(project.pieces.filter(({ offcut }) => !offcut).map((piece) => [piece.id, piece]));
  const target = pieces.get(ids.get(request.target) ?? "");
  const backing = pieces.get(ids.get(request.backing) ?? "");
  const frame = backing && levelFloorMember(backing);
  const boards = new Set(fixedBoards(project).map(({ id }) => id));
  if (!backing || !frame || !boards.has(backing.id))
    return { problem: "Choose a fixed, level sawn wood backing member with an intact side face." };
  if (!target || target.id === backing.id) return { problem: "Choose a modeled subfloor sheet or joist distinct from the backing." };
  const fromPanel = isSubfloorBlank(target);
  const supported = fromPanel ? new Set(subfloorReviews(project, [target.id])[0]?.layout?.joistIds) : undefined;
  const members = supported ? [...pieces.values()].filter((piece) => piece.id !== backing.id &&
    (supported.has(piece.id) || joistBlankAtSubfloor(piece, target))) : [target];
  const ends = members.flatMap((piece) => joistEndAt(piece, frame) ?? []).sort((a, b) => a.station - b.station);
  if (!ends.length) return { problem: "The selected joist ends need to meet a side of the backing at right angles." };
  if (ends.some(({ joist }) => !boards.has(joist.id)))
    return { problem: "Review the cuts, openings or movement on the joist ends touching this backing before fitting the ledger." };
  const { side, seatY } = ends[0];
  if (ends.some((end) => end.side !== side || Math.abs(end.seatY - seatY) > epsilon))
    return { problem: "Choose joists on one side of the backing with undersides at the same elevation." };
  const start = Math.min(...ends.map(({ station, width }) => station - width / 2)) - extensionIn;
  const stop = Math.max(...ends.map(({ station, width }) => station + width / 2)) + extensionIn;
  if (!Number.isFinite(stop - start) || start < -epsilon || stop > frame.long + epsilon)
    return { problem: "The joist widths and requested extensions run past the continuous backing. Reduce the extension or choose longer backing." };
  const length = stop - start;
  const stock = choices.find((choice) => length <= choice.length + epsilon);
  if (!stock) return { problem: `The ${formatStockLength(length)} ledger exceeds the available one-piece 2×${nominal} stock lengths.` };
  const backingDepth = backing.size[frame.depthAxis];
  const backingBottom = backing.position[1] - backingDepth / 2;
  const room = seatY - backingBottom;
  if (seatY > backing.position[1] + backingDepth / 2 + epsilon || room + epsilon < stock.depth)
    return { problem: `The backing reaches ${formatPreciseInches(Math.max(0, room))} below the joist undersides. The chosen orientation needs ${formatPreciseInches(stock.depth)} of continuous backing at the seat elevation.` };
  const center = frame.origin.clone().addScaledVector(frame.direction, (start + stop) / 2)
    .addScaledVector(frame.across, side * (frame.wide + stock.projection) / 2).setY(seatY - stock.depth / 2);
  const ledger = { ...part(`Interior floor ledger · 2×${nominal}`, stock.id, [length, stock.depth, stock.projection],
    center.toArray(), backing.stepId, backing.assembly, [0, -Math.atan2(frame.direction.z, frame.direction.x), 0]),
    ...(ledgerId && { id: ledgerId }), stockLengthAxis: 0 as const };
  const joistIds = ends.map(({ joist }) => joist.id);
  const site = { ledgerId: ledger.id, targetId: target.id, backingId: backing.id, joistIds, replacedHangers: replaceHangers };
  const seats = new Set(joistIds);
  const atTarget = ({ joistId, rimId }: { joistId: string; rimId: string }) => rimId === backing.id && seats.has(joistId);
  let hangerEnds = 0;
  const sections = project.sections.map((section) => {
    const plan = section.floorHangerPlan;
    if (!plan) return section;
    const remaining = plan.ends.filter((end) => !atTarget(end));
    if (remaining.length === plan.ends.length) return section;
    hangerEnds += plan.ends.length - remaining.length;
    if (!replaceHangers) return section;
    const { floorHangerPlan: _previous, ...rest } = section;
    return remaining.length ? { ...rest, floorHangerPlan: { ...plan, ends: remaining } } : rest;
  });
  if (hangerEnds && !replaceHangers) return {
    problem: `${hangerEnds} saved hanger ends already support these joists at this backing. To compare a replacement in the proposal, add “instead of the hangers” to the request.`,
  };
  if (replaceHangers && !hangerEnds) return { problem: "There are no saved hanger ends at this selected joint to replace. Preview the ledger without that phrase." };
  const candidate = ensurePartLabels({ ...labeled, sections, pieces: [...project.pieces, ledger], guideFingerprint: null });
  const problem = interiorLedgerTrialFit(candidate, site);
  return problem ? { problem } : { project: candidate, ledger, site, hangerEnds, projectionIn: stock.projection, depthIn: stock.depth };
}
