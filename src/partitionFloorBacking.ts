import { Vector3 } from "three";
import { fittedPartMotionConflicts } from "./fittedPartMotion";
import { fittedStockFaces, previewFittedStock, type FittedStockSpec } from "./fittedStock";
import { planFittedStockSource } from "./fittedStockSource";
import { levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { formatPreciseInches as dim } from "./measurement";
import { material, type Piece, type Project, type Section, type V3 } from "./model";
import { fitPartitionFloorNails } from "./partitionFloorFastening";
import { partitionFloorNails, type FloorNailLayout } from "./partitionFloorFasteningSchema";
import type { PartitionReview } from "./partitionFraming";
import { ensurePartLabels, partLabel } from "./partLabels";
import { backingNailLines, savedBackingNails } from "./partitionBackingNails";
import { backingBlockLoadLines, backingBlockLoadStale, savedBackingBlockLoad } from "./partitionBackingLoads";
import { backingTransferLines, backingTransferReviews } from "./partitionBackingTransfer";
import { inverseRotation, rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { pieceThroughOpenings } from "./throughOpenings";
import { touchingWoodPatches } from "./connectionContacts";

const epsilon = 1e-6;
const up = new Vector3(0, 1, 0);
const vec = (point: V3) => new Vector3(...point);
const localPoint = (world: Vector3, piece: Piece) => rotate(world.clone().sub(vec(piece.position)).toArray(), inverseRotation(piece.rotation));
type Backing = NonNullable<Section["partitionFloorBacking"]>[number];
type Block = Backing & { length: number; source?: string };

export const partitionBackingScope = "Square-ended backing for a plain interior partition. Verify access to install the blocks, the attachment at both ends and the applicability of the selected plate fastening detail.";
export const partitionBackingFindingId = (blockId: string) => `partition-floor-backing-${blockId}`;

function candidateBays(project: Project, wall: NonNullable<ReturnType<typeof levelFloorMember>>, row: Vector3, plateThickness: number, input: FloorNailLayout) {
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const stops = project.pieces.flatMap((piece) => {
    if (piece.offcut || moving.has(piece.id) || !isSawnFramingStock(piece.material) || piece.cutPlanes.length || pieceThroughOpenings(piece).length) return [];
    const frame = levelFloorMember(piece);
    if (!frame || Math.abs(frame.direction.dot(wall.direction)) > epsilon) return [];
    const depth = piece.size[frame.depthAxis], top = piece.position[1] + depth / 2;
    const beforeWood = row.y - top;
    if (beforeWood < plateThickness - epsilon || beforeWood > partitionFloorNails[input.nail].length - input.penetrationIn + epsilon) return [];
    const across = row.clone().sub(frame.origin).dot(frame.direction);
    if (across < -epsilon || across > frame.long + epsilon) return [];
    const station = vec(piece.position).sub(row).dot(wall.direction);
    return [{ piece, depth, top, station, width: frame.wide }];
  }).sort((a, b) => a.station - b.station || a.piece.id.localeCompare(b.piece.id));

  return stops.flatMap((first, index) => {
    const second = stops[index + 1];
    if (!second || Math.abs(first.depth - second.depth) > epsilon || Math.abs(first.top - second.top) > epsilon) return [];
    const start = first.station + first.width / 2, finish = second.station - second.width / 2;
    if (finish - start <= epsilon || finish <= 0 || start >= wall.long) return [];
    return [{ first, second, start, finish }];
  });
}

function backingSpec(project: Project, wall: NonNullable<ReturnType<typeof levelFloorMember>>, row: Vector3, bay: ReturnType<typeof candidateBays>[number]): FittedStockSpec {
  const { first, second, start } = bay;
  const stock = material(first.piece.material);
  const dimensions = [...stock.size].sort((a, b) => a - b);
  if (Math.abs(dimensions[0] - 1.5) > epsilon || Math.abs(dimensions[1] - first.depth) > epsilon)
    throw Error("Use matching nominal 2-inch framing stock at this bay.");
  const firstFace = fittedStockFaces(project, first.piece.id).find(({ normalWorld }) => vec(normalWorld).distanceTo(wall.direction) <= epsilon);
  const secondFace = fittedStockFaces(project, second.piece.id).find(({ normalWorld }) => vec(normalWorld).dot(wall.direction) <= -1 + epsilon);
  if (!firstFace || !secondFace) throw Error("The bay needs two opposing retained joist faces.");
  const datum = row.clone().addScaledVector(wall.direction, start).setY(first.top - first.depth / 2);
  const axis = stock.size.indexOf(dimensions[2]);
  const tangentAxis = [0, 1, 2].sort((a, b) => Math.abs(firstFace.normalLocal[a]) - Math.abs(firstFace.normalLocal[b]) || a - b)[0];
  const tangent: V3 = [0, 0, 0];
  tangent[tangentAxis] = 1;
  const initial = vec(rotate(tangent, first.piece.rotation));
  initial.addScaledVector(wall.direction, -initial.dot(wall.direction)).normalize();
  const target = stock.size[(axis + 1) % 3] === first.depth ? up : up.clone().cross(wall.direction);
  const roll = Math.atan2(wall.direction.dot(initial.clone().cross(target)), initial.dot(target)) * 180 / Math.PI;
  const section = project.sections.find(({ generator, pieceIds }) => generator?.type !== "wall" &&
    pieceIds.includes(first.piece.id) && pieceIds.includes(second.piece.id));
  return { first: firstFace.ref, second: secondFace.ref, datumLocal: localPoint(datum, first.piece), material: stock.id,
    rollDegrees: roll, clearanceA: 0, clearanceB: 0, sectionId: section?.id ?? null, stepId: first.piece.stepId,
    name: `Partition floor backing · ${partLabel(project, first.piece.id)} to ${partLabel(project, second.piece.id)}` };
}

export function previewPartitionFloorBacking(project: Project, review: PartitionReview, input: FloorNailLayout):
  { detail: string; project?: never } | { detail: string; project: Project; blocks: Block[]; fit: ReturnType<typeof fitPartitionFloorNails> } {
  const initial = fitPartitionFloorNails(project, review, input);
  if (initial.marks) return { detail: `The current row already fits. ${initial.detail}` };
  if (initial.blockedByBacking) return { detail: initial.detail };
  const plate = project.pieces.find(({ id }) => id === initial.plateId);
  const wall = plate && levelFloorMember(plate);
  if (!plate || !wall || !initial.rowStart) return { detail: initial.detail };
  const row = vec(initial.rowStart);
  const candidates: { spec: FittedStockSpec; block: Piece; length: number }[] = [];
  const skipped: string[] = [];
  for (const bay of candidateBays(project, wall, row, plate.size[wall.depthAxis], input)) {
    try {
      const spec = backingSpec(project, wall, row, bay);
      const fit = previewFittedStock(project, spec);
      const conflicts = fittedPartMotionConflicts(fit.project, fit.blockId);
      if (conflicts.length) throw Error(`The block obstructs ${conflicts.join(", ")}.`);
      candidates.push({ spec, block: fit.project.pieces.find(({ id }) => id === fit.blockId)!, length: fit.cutLength });
    } catch (error) {
      skipped.push(`${partLabel(project, bay.first.piece.id)} to ${partLabel(project, bay.second.piece.id)} · ${error instanceof Error ? error.message : "Check the fit in this bay."}`);
    }
  }
  if (!candidates.length) return { detail: [initial.detail, "The backing preview needs an open bay between matching perpendicular solid-sawn joists at the floor layer.", ...skipped.slice(0, 2)].join(" ") };

  const trial = (layout: typeof candidates) => fitPartitionFloorNails({ ...project, pieces: [...project.pieces, ...layout.map(({ block }) => block)] }, review, input);
  const full = trial(candidates);
  if (!full.marks) return { detail: ["The fitted bays still leave the selected row unresolved.", full.detail, ...skipped.slice(0, 2)].join(" ") };
  let chosen = candidates;
  for (const candidate of [...candidates].sort((a, b) => b.length - a.length)) {
    const remaining = chosen.filter((item) => item !== candidate);
    if (trial(remaining).marks) chosen = remaining;
  }

  let next = project;
  const blocks: Block[] = [];
  const planOffcuts = new Set<string>();
  for (const { spec } of chosen) {
    const fit = previewFittedStock(next, spec);
    const cut = planFittedStockSource(next, fit, "on-hand", planOffcuts);
    if (cut.source) planOffcuts.delete(cut.source.id);
    for (const { id } of cut.offcuts) planOffcuts.add(id);
    blocks.push({ blockId: cut.block.id, joistIds: [spec.first.pieceId, spec.second.pieceId], length: cut.cutLength, source: cut.source?.id });
    next = ensurePartLabels(cut.project);
  }
  const fit = fitPartitionFloorNails(next, review, input);
  if (!fit.marks) return { detail: `Review the planned stock orientation. ${fit.detail}` };
  next = ensurePartLabels({ ...next, sections: next.sections.map((section) => section.id === review.section.id
    ? { ...section, partitionFloorBacking: [...section.partitionFloorBacking ?? [], ...blocks.map(({ blockId, joistIds }) => ({ blockId, joistIds }))] } : section) });
  return { project: next, blocks, fit, detail: `Previewed ${blocks.length} backing ${blocks.length === 1 ? "block" : "blocks"}. ${fit.detail} Review both end attachments before installing.` };
}

export function partitionBackingEnds(project: Project, section: Section) {
  const active = new Map(project.pieces.filter(({ offcut }) => !offcut).map((piece) => [piece.id, piece]));
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  return (section.partitionFloorBacking ?? []).map(({ blockId, joistIds }) => {
    const block = active.get(blockId);
    const name = partLabel(project, blockId);
    if (!block) return { blockId, joistIds, current: false, detail: `${name} · The recorded floor backing block is missing. Review both joist connections.` };
    const { length, width, thickness } = stockAxes(block);
    const grain: V3 = [0, 0, 0];
    grain[length] = 1;
    const axis = vec(rotate(grain, block.rotation));
    const area = block.size[width] * block.size[thickness];
    const current = !moving.has(blockId) && joistIds.every((id) => {
      const joist = active.get(id);
      return joist && !moving.has(id) && touchingWoodPatches(block, joist).some((patch) =>
        Math.abs(vec(patch.normal).dot(axis)) >= 1 - epsilon && patch.area >= area - epsilon);
    });
    const detail = `${name} · ${dim(block.size[length])} floor backing between ${joistIds.map((id) => partLabel(project, id)).join(" and ")}. ${current
      ? "Both modeled ends fit. Verify the attachment detail at each joist."
      : "Recheck both fitted ends. A saved joist contact is missing or incomplete."}`;
    return { blockId, joistIds, current, detail };
  });
}

export function partitionFloorBackingLines(project: Project, section: Section) {
  if (!section.partitionFloorBacking?.length) return [];
  const transfers = section.partitionFloorBacking.some(({ transfer }) => transfer)
    ? new Map(backingTransferReviews(project).map((review) => [review.blockId, review])) : undefined;
  return [...partitionBackingEnds(project, section).map(({ detail }) => detail),
    ...section.partitionFloorBacking.flatMap((record) => {
      const saved = savedBackingBlockLoad(project, record);
      if (!saved) return [];
      const label = partLabel(project, record.blockId);
      return saved.current ? [`${label} · ${saved.input.basis}`, ...backingBlockLoadLines(project, saved.input, saved.result)]
        : [`${label} · ${backingBlockLoadStale}`];
    }),
    ...section.partitionFloorBacking.flatMap((record) => {
      if (!record.transfer) return [];
      const review = transfers?.get(record.blockId);
      return review ? [`${partLabel(project, record.blockId)} · Backing load transfer`, ...backingTransferLines(project, review)] : [];
    }),
    ...section.partitionFloorBacking.flatMap((record) => record.joistIds.flatMap((joistId) => {
      const saved = savedBackingNails(project, record, joistId);
      if (!saved) return [];
      if (!saved.current) return [`${partLabel(project, record.blockId)} to ${partLabel(project, joistId)} · Recheck the saved backing nails.`, ...saved.fit.issues];
      const name = `${partLabel(project, record.blockId)} to ${partLabel(project, joistId)}`;
      if (saved.load.state !== "within") return [`${name} · Hold for connection review. ${saved.load.detail}`,
        ...backingNailLines(project, saved.fit, saved.input).slice(0, 2)];
      return [`${name} · ${saved.load.detail} ${saved.reaction ? `Block load case · ${saved.reaction.caseName}. ` : ""}Design basis · ${saved.input.basis}`,
        ...backingNailLines(project, saved.fit, saved.input)];
    }))];
}
