import { Vector3 } from "three";
import { fastenerSegmentsOverlap } from "./fastenerPathConflicts";
import { levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { bindingHash } from "./ideaBindingState";
import { formatPreciseInches as dim } from "./measurement";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { savedBackingNailPaths } from "./partitionBackingNails";
import { floorNailLayoutSchema, floorNailPlanInputSchema, partitionFloorNails, type FloorNailLayout, type FloorNailPlanInput } from "./partitionFloorFasteningSchema";
import { partitionNails } from "./partitionNailingSchema";
import { rotate } from "./spatial";
import { isSubfloorPanel } from "./subfloor";
import { pieceThroughOpenings } from "./throughOpenings";
import { reviewPartitions, type PartitionReview } from "./partitionFraming";

const epsilon = 1e-6;
type Span = [number, number];
type Frame = NonNullable<ReturnType<typeof levelFloorMember>>;
type Layer = { piece: Piece; raw: Span; safe?: Span; depth: Span; kind: "wood" | "sheet" | "other" };
type BackedRun = { span: Span; receiverId: string; sheetId?: string; penetration: number };
export type FloorNailFit = { detail: string; runs: BackedRun[]; plateId?: string; rowStart?: V3;
  marks?: { station: number; receiverId: string; sheetId?: string; penetration: number }[]; signature?: string; blockedByBacking?: true };

export const partitionFloorFasteningId = (id: string) => `partition-floor-fastening-${id}`;
export const partitionFloorScope = "2021 IRC Table R602.3(1), item 15, outside braced wall panels. Compare a straight driving line and one supported nail row. Confirm the locally applicable schedule, end and edge distances, receiver stock, driving access and any concealed services.";
export const partitionFloorStale = "The bottom plate nailing plan needs rechecking against the current framing, driving sequence or project code basis.";

function intersect(a: Span, b: Span): Span | undefined {
  const start = Math.max(a[0], b[0]), end = Math.min(a[1], b[1]);
  return start <= end + epsilon ? [start, Math.max(start, end)] : undefined;
}

function merge(spans: Span[]): Span[] {
  const result: Span[] = [];
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = result.at(-1);
    if (last && start <= last[1] + epsilon) last[1] = Math.max(last[1], end);
    else result.push([start, end]);
  }
  return result;
}

function within(spans: Span[], limit: Span) {
  return spans.flatMap((span) => {
    const clipped = intersect(span, limit);
    return clipped ? [clipped] : [];
  });
}

/** Each layer records the positions reachable with its exact number of nails. */
function fitStations(runs: BackedRun[], length: number, endInset: number, minimum: number, maximum: number) {
  if (minimum > maximum) return;
  const eligible = merge(runs.map(({ span }) => span));
  const first = within(eligible, [0, endInset]);
  if (!first.length || !eligible.some((span) => span[1] >= length - endInset - epsilon)) return;
  const layers = [first];
  for (let count = 1; count <= Math.floor(length / minimum) + 1; count++) {
    const reachable = layers.at(-1)!;
    const last = within(reachable, [length - endInset, length]).at(-1);
    if (last) {
      const marks = [(last[0] + last[1]) / 2];
      for (let index = layers.length - 2; index >= 0; index--) {
        const next = marks[0];
        const earlier = within(layers[index], [next - maximum, next - minimum]).at(-1)!;
        marks.unshift((earlier[0] + earlier[1]) / 2);
      }
      return marks;
    }
    const shifted = merge(reachable.map(([from, to]) => [from + minimum, to + maximum]));
    const next: Span[] = [];
    let at = 0;
    for (const span of shifted) {
      while (at < eligible.length && eligible[at][1] < span[0] - epsilon) at++;
      for (let i = at; i < eligible.length && eligible[i][0] <= span[1] + epsilon; i++) {
        const overlap = intersect(span, eligible[i]);
        if (overlap) next.push(overlap);
      }
    }
    if (!next.length) return;
    layers.push(merge(next));
  }
}

function pieceAtRow(piece: Piece, wall: Frame, row: Vector3, edge: number, moving: Set<string>): Layer | undefined {
  const axes = ([0, 1, 2] as const).map((index) => {
    const axis: V3 = [0, 0, 0];
    axis[index] = 1;
    return new Vector3(...rotate(axis, piece.rotation));
  });
  const offset = new Vector3(...piece.position).sub(row);
  const halfAlong = (axis: Vector3) => axes.reduce((sum, local, index) => sum + Math.abs(local.dot(axis)) * piece.size[index] / 2, 0);
  const up = new Vector3(0, 1, 0);
  const halfHeight = halfAlong(up);
  const depth: Span = [-offset.y - halfHeight, -offset.y + halfHeight];
  const vertical = axes.findIndex(({ x, z }) => Math.hypot(x, z) <= epsilon);
  if (vertical < 0) {
    if (Math.abs(offset.dot(wall.across)) > halfAlong(wall.across) + epsilon) return;
    const center = offset.dot(wall.direction), halfLength = halfAlong(wall.direction);
    const raw = intersect([center - halfLength, center + halfLength], [0, wall.long]);
    if (raw) return { piece, depth, raw, kind: "other" };
    return;
  }
  const clip = (margin: number) => {
    let span: Span = [0, wall.long];
    for (let axis = 0; axis < axes.length; axis++) {
      if (axis === vertical) continue;
      const center = offset.dot(axes[axis]), speed = wall.direction.dot(axes[axis]), half = piece.size[axis] / 2 - margin;
      if (half <= 0) return;
      if (Math.abs(speed) <= epsilon) {
        if (Math.abs(center) > half + epsilon) return;
        continue;
      }
      const first = (center - half) / speed, second = (center + half) / speed;
      const overlap = intersect(span, [Math.min(first, second), Math.max(first, second)]);
      if (!overlap) return;
      span = overlap;
    }
    return span;
  };
  const raw = clip(0);
  if (!raw || raw[1] - raw[0] <= epsilon) return;
  const intact = !moving.has(piece.id) && !piece.cutPlanes.length && !pieceThroughOpenings(piece).length;
  const kind = intact && isSubfloorPanel(piece) ? "sheet"
    : intact && isSawnFramingStock(piece.material) && levelFloorMember(piece) ? "wood" : "other";
  return { piece, raw, safe: kind !== "other" ? clip(edge) : undefined, depth, kind };
}

const meets = (a: number, b: number) => Math.abs(a - b) <= epsilon;
const inside = (station: number, span?: Span) => !!span && station >= span[0] - epsilon && station <= span[1] + epsilon;

function fitPartitionFloorNailGeometry(project: Project, review: PartitionReview, draft: FloorNailLayout): FloorNailFit {
  const checked = floorNailLayoutSchema.strip().safeParse(draft);
  const unavailable = (detail: string) => ({ detail, runs: [] });
  if (!checked.success) return unavailable("Enter the row offset, measured clearances and spacing limits.");
  const { nail, sequence, offsetIn, edgeIn, endIn, minimumSpacingIn, penetrationIn, clearanceIn } = checked.data;
  const reference = partitionFloorNails[nail];
  const plateId = review.joints.find(({ side }) => side === "bottom")?.plateId;
  const plate = project.pieces.find(({ id }) => id === plateId);
  const wall = plate && levelFloorMember(plate);
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  if (!plate || !wall || wall.depthAxis !== 1 || review.issue || moving.has(plate.id))
    return unavailable("Resolve the modeled partition fit before laying out fasteners through its fixed bottom plate.");
  if (Math.abs(offsetIn) + edgeIn > wall.wide / 2 + epsilon || 2 * edgeIn >= wall.long)
    return unavailable("The selected row falls outside the available plate width or end clearance.");
  if (minimumSpacingIn > reference.spacing || endIn > reference.spacing)
    return unavailable(`Enter a minimum spacing and maximum end setback no larger than the ${reference.spacing} in reference spacing.`);
  const plateThickness = plate.size[wall.depthAxis];
  const row = wall.origin.clone().addScaledVector(wall.across, offsetIn).setY(plate.position[1] + plateThickness / 2);
  const excluded = sequence === "plate-first" ? new Set(review.section.pieceIds) : new Set([plate.id]);
  const layers = project.pieces.flatMap((piece) => {
    if (excluded.has(piece.id) || piece.offcut) return [];
    const layer = pieceAtRow(piece, wall, row, edgeIn, moving);
    return layer && layer.depth[0] < reference.length - epsilon && layer.depth[1] > -clearanceIn + epsilon ? [layer] : [];
  });
  const start = edgeIn, stop = wall.long - edgeIn;
  const boundaries = [...new Set([start, stop, ...layers.flatMap(({ raw, safe }) => [...raw, ...safe ?? []])])]
    .filter((value) => value >= start && value <= stop).sort((a, b) => a - b);
  const runs: BackedRun[] = [];
  let shortReach = 0;
  for (let index = 1; index < boundaries.length; index++) {
    const from = boundaries[index - 1], to = boundaries[index];
    if (to - from <= epsilon) continue;
    const station = (from + to) / 2;
    const solids = layers.filter(({ raw }) => inside(station, raw)).sort((a, b) => a.depth[0] - b.depth[0]);
    if (solids.some(({ depth }) => depth[0] < plateThickness - epsilon && depth[1] > -clearanceIn + epsilon)) continue;
    const sheet = solids[0]?.kind === "sheet" ? solids[0] : undefined;
    const receiver = solids[sheet ? 1 : 0];
    if (!receiver || receiver.kind !== "wood" || solids.length !== (sheet ? 2 : 1) || !inside(station, receiver.safe)) continue;
    if (sheet && (!inside(station, sheet.safe) || !meets(sheet.depth[0], plateThickness))) continue;
    if (!meets(receiver.depth[0], sheet?.depth[1] ?? plateThickness) || receiver.depth[1] < reference.length - epsilon) continue;
    const penetration = reference.length - receiver.depth[0];
    if (penetration < penetrationIn - epsilon) {
      shortReach = Math.max(shortReach, penetration);
      continue;
    }
    const previous = runs.at(-1);
    if (previous && meets(previous.span[1], from) && previous.receiverId === receiver.piece.id && previous.sheetId === sheet?.piece.id) {
      previous.span[1] = to;
    } else runs.push({ span: [from, to], receiverId: receiver.piece.id, sheetId: sheet?.piece.id, penetration });
  }

  // Keep emitted stations in the interior of a qualified path, including at seams between receivers.
  for (const { span } of runs) {
    span[0] += epsilon * 2;
    span[1] -= epsilon * 2;
  }
  const safeRuns = runs.filter(({ span }) => span[0] <= span[1]);
  const positions = fitStations(safeRuns, wall.long, endIn, minimumSpacingIn, reference.spacing);
  const base = { plateId: plate.id, runs: safeRuns, rowStart: row.toArray() as V3 };
  if (!positions) {
    const gaps = merge(safeRuns.map(({ span }) => span));
    const endGaps = gaps.length && (gaps[0][0] > endIn + epsilon || wall.long - gaps.at(-1)![1] > endIn + epsilon);
    const spacingGap = gaps.slice(1).find(([from], i) => from - gaps[i][1] > reference.spacing + epsilon);
    const detail = !gaps.length ? shortReach
      ? `The nail reaches at most ${dim(shortReach)} into the floor framing, below the entered ${dim(penetrationIn)} minimum.`
      : "No modeled nail path reaches intact floor framing at this row and driving sequence."
      : endGaps ? "A plate end falls outside the entered setback from the nearest backed and accessible location."
      : spacingGap ? `Backing or access is interrupted before ${dim(spacingGap[0])} from the plate start. The gap exceeds ${reference.spacing} in.`
      : "The current backing and access do not fit the entered spacing and end setbacks.";
    return { ...base, detail };
  }
  const marks = positions.map((station) => {
    const { receiverId, sheetId, penetration } = safeRuns.find(({ span }) => inside(station, span))!;
    return { station, receiverId, sheetId, penetration };
  });
  const conflictingSequence = sequence === "plate-first" && review.nailing === "current" && review.section.partitionNailing?.input.bottom.method === "end";
  if (conflictingSequence) return { ...base, detail: "The row fits before studs are installed. Revise the saved bottom stud-to-plate end-nailing plan before using this sequence." };
  const actualSpacing = marks.slice(1).reduce((max, { station }, i) => Math.max(max, station - marks[i].station), 0);
  const code = project.projectCode;
  const backingIds = new Set(marks.flatMap(({ receiverId, sheetId }) => sheetId ? [receiverId, sheetId] : [receiverId]));
  const backing = layers.filter(({ piece }) => backingIds.has(piece.id)).map(({ piece: { id, size, position, material, rotation } }) =>
    ({ id, size, position, material, rotation })).sort((a, b) => a.id.localeCompare(b.id));
  return { ...base, marks, signature: bindingHash([plate.id, plate.size, plate.position, plate.rotation, plate.material, checked.data, marks, backing,
    code?.region, code?.siteReference, code?.buildingAuthority, code?.authorityBasis, code?.projectDate, code?.codePath]),
  detail: `${marks.length} backed marks · ${marks.length === 1 ? "single nail station" : `${dim(actualSpacing)} maximum spacing versus ${reference.spacing} in`} · ${dim(Math.min(...marks.map(({ penetration }) => penetration)))} minimum modeled reach into the framing.` };
}

function floorNailPaths(project: Project, fit: FloorNailFit, input: FloorNailLayout) {
  if (!fit.marks?.length || !fit.rowStart || !fit.plateId) return [];
  const plateId = fit.plateId;
  const plate = project.pieces.find(({ id }) => id === plateId);
  const frame = plate && levelFloorMember(plate);
  if (!frame) return [];
  const start = new Vector3(...fit.rowStart);
  const { length, diameter } = partitionNails[input.nail];
  return fit.marks.map(({ station, receiverId }) => {
    const at = start.clone().addScaledVector(frame.direction, station);
    const entrance = at.toArray();
    const tip = at.setY(at.y - length).toArray();
    return { plateId, station, receiverId, path: { entrance, tip, radius: diameter / 2 } };
  });
}

export function savedPartitionFloorNailPaths(project: Project, members: ReadonlySet<string>) {
  const ids = new Set(project.sections.filter(({ partitionFloorFastening }) => partitionFloorFastening).map(({ id }) => id));
  if (!ids.size) return [];
  return reviewPartitions(project, ids).flatMap((review) => {
    const saved = review.section.partitionFloorFastening!;
    const fit = fitPartitionFloorNailGeometry(project, review, saved.input);
    if (fit.signature !== saved.signature) return [];
    return floorNailPaths(project, fit, saved.input).filter(({ receiverId }) => members.has(receiverId));
  });
}

export function fitPartitionFloorNails(project: Project, review: PartitionReview, draft: FloorNailLayout): FloorNailFit {
  const fit = fitPartitionFloorNailGeometry(project, review, draft);
  if (!fit.marks || !fit.plateId) return fit;
  const occupied = savedBackingNailPaths(project, new Set(fit.marks.map(({ receiverId }) => receiverId)));
  if (!occupied.length) return fit;
  for (const { station, receiverId, path } of floorNailPaths(project, fit, draft)) {
    const hit = occupied.find(({ blockId, joistId, marks }) => (blockId === receiverId || joistId === receiverId) &&
      marks.some((mark) => fastenerSegmentsOverlap(path, mark)));
    if (hit) return { plateId: fit.plateId, rowStart: fit.rowStart, runs: fit.runs, blockedByBacking: true,
      detail: `The bottom plate nail at ${dim(station)} from the plate start conflicts with the saved backing row ${partLabel(project, hit.blockId)} to ${partLabel(project, hit.joistId)}. Adjust the plate row or the backing nail height and recheck both paths.` };
  }
  return fit;
}

export function savePartitionFloorNails(project: Project, review: PartitionReview, draft: FloorNailPlanInput | null): Project {
  const input = draft && floorNailPlanInputSchema.parse(draft);
  const fit = input && fitPartitionFloorNails(project, review, input);
  if (input && !fit?.signature) throw Error(`Fit a backed nail row and record the applicability basis before saving. ${fit?.detail ?? ""}`.trim());
  const partitionFloorFastening = input && fit && fit.signature ? { input, signature: fit.signature } : undefined;
  return { ...project, sections: project.sections.map((section) => section.id === review.section.id ? { ...section, partitionFloorFastening } : section) };
}

export function floorNailPlanLines(project: Project, fit: FloorNailFit, input: FloorNailLayout) {
  if (!fit.marks || !fit.plateId || !fit.rowStart) return [fit.detail];
  const [x, , z] = fit.rowStart;
  return [`${partLabel(project, fit.plateId)} bottom plate · ${partitionFloorNails[input.nail].name} · ${fit.detail}`,
    `Driving sequence · ${input.sequence === "plate-first" ? "Fasten the plate before installing the studs and top plate" : "Drive through clear bays after standing the wall"}.`,
    `Row offset · ${dim(input.offsetIn)} from the plate centerline. Measure stations from the end with row coordinates X ${dim(x)}, Z ${dim(z)}.`,
    ...fit.marks.map(({ station, receiverId, sheetId, penetration }) =>
      `${dim(station)} · ${sheetId ? `through ${partLabel(project, sheetId)} into ` : "into "}${partLabel(project, receiverId)} · ${dim(penetration)} modeled reach.`)];
}

export function savedPartitionFloorNailLines(project: Project, review: PartitionReview) {
  const saved = review.section.partitionFloorFastening;
  if (!saved) return [];
  const fit = fitPartitionFloorNails(project, review, saved.input);
  return fit.signature === saved.signature ? [...floorNailPlanLines(project, fit, saved.input), `Applicability and access · ${saved.input.basis}`]
    : [partitionFloorStale, ...(fit.blockedByBacking ? [fit.detail] : [])];
}

export function currentPartitionFloorNails(project: Project, review: PartitionReview) {
  const saved = review.section.partitionFloorFastening;
  return !!saved && fitPartitionFloorNails(project, review, saved.input).signature === saved.signature;
}
