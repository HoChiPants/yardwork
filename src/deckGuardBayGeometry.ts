import { Vector3 } from "three";
import { type GuardBayInput } from "./deckGuardBaySchema";
import { deckGuardParts } from "./deckGuardChecks";
import { minimumGuardHeightIn } from "./deckGuardDemand";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { type Piece, type Project, type V3 } from "./model";
import { partLabel } from "./partLabels";
import { rotate } from "./spatial";
import { pieceThroughOpenings } from "./throughOpenings";

export const guardSphereDiameterIn = 4;
export const preferredGuardGapIn = 3.75;

const up = new Vector3(0, 1, 0);
const intact = (piece: Piece) => !piece.cutPlanes.length && !pieceThroughOpenings(piece).length;
const close = (a: number, b: number) => Math.abs(a - b) <= epsilon;
type Bounds = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
type Frame = [Vector3, Vector3, Vector3];
type Layout = Omit<GuardBayInput, "balusterIds" | "capacity">;

function rectangularBounds(piece: Piece, frame: Frame): Bounds | undefined {
  if (!intact(piece)) return;
  const center = new Vector3(...piece.position);
  const axes = piece.size.map((size, index) => {
    const local: V3 = [0, 0, 0];
    local[index] = 1;
    return { size, unit: new Vector3(...rotate(local, piece.rotation)) };
  });
  const spans = frame.map((direction) => {
    const match = axes.find(({ unit }) => Math.abs(direction.dot(unit)) > 1 - epsilon &&
      frame.filter((axis) => axis !== direction).every((axis) => Math.abs(axis.dot(unit)) <= epsilon));
    if (!match) return;
    const midpoint = center.dot(direction), radius = match.size / 2;
    return { min: midpoint - radius, max: midpoint + radius };
  });
  const [x, y, z] = spans;
  if (x && y && z) return { x0: x.min, x1: x.max, y0: y.min, y1: y.max, z0: z.min, z1: z.max };
}

function sharedPlane(bounds: Bounds[]) {
  return Math.min(...bounds.map(({ z1 }) => z1)) - Math.max(...bounds.map(({ z0 }) => z0)) > epsilon;
}

function bayFrame(project: Project, input: Layout) {
  const { posts, level, framing } = deckGuardParts(project);
  const [left, right] = input.postIds.map((id) => posts.find((piece) => piece.id === id));
  const top = framing.find(({ id }) => id === input.topId);
  const bottom = framing.find(({ id }) => id === input.bottomId);
  const deck = level.find(({ id }) => id === input.deckingId);
  if (!left || !right || !top || !bottom || !deck || new Set([left.id, right.id, top.id, bottom.id, deck.id]).size !== 5)
    return { error: "Select two fixed wood posts, both rails and a finished decking member." };
  const along = new Vector3(right.position[0] - left.position[0], 0, right.position[2] - left.position[2]);
  if (along.length() <= epsilon) return { error: "Choose two posts with a measurable bay between them." };
  along.normalize();
  const axes: Frame = [along, up, new Vector3().crossVectors(along, up)];
  const [a, b, upper, lower, floor] = [left, right, top, bottom, deck].map((piece) => rectangularBounds(piece, axes));
  if (!a || !b || !upper || !lower || !floor) return { error: "Use uncut rectangular members aligned to one straight, level bay." };
  if (b.x0 <= a.x1 + epsilon || lower.y0 < floor.y1 - epsilon || upper.y0 <= lower.y1 + epsilon)
    return { error: "The bay needs a clear span, an upper rail above the lower rail and a lower rail at or above decking." };
  const endsMeet = [upper, lower].every(({ x0, x1 }) => close(x0, a.x1) && close(x1, b.x0));
  if (!endsMeet || [a, b].some(({ y0, y1 }) => y0 > floor.y1 + epsilon || y1 < upper.y1 - epsilon))
    return { error: "Both rails need to meet the inside post faces, and both posts need to extend from decking to the top of the bay." };
  if (floor.x0 > a.x1 + epsilon || floor.x1 < b.x0 - epsilon || !sharedPlane([a, b, upper, lower, floor]))
    return { error: "Choose decking that spans the bay and occupies the same vertical section as the rails and posts." };
  return { axes, bounds: [a, b, upper, lower, floor], start: a.x1, end: b.x0, deckY: floor.y1, topY: upper.y1,
    rail: upper, lower, excluded: new Set([left.id, right.id, top.id, bottom.id, deck.id]) };
}

export function guardBayMembers(project: Project, input: Layout) {
  const frame = bayFrame(project, input);
  if ("error" in frame) return { error: frame.error, candidates: [] } as const;
  const pieces = new Map(project.pieces.map((piece) => [piece.id, piece]));
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const getBaluster = (id: string) => {
    const piece = pieces.get(id);
    if (!piece || frame.excluded.has(id) || piece.offcut || moving.has(id) || !isSawnFramingStock(piece.material)) return;
    const box = rectangularBounds(piece, frame.axes);
    if (!box || box.x0 < frame.start - epsilon || box.x1 > frame.end + epsilon ||
      !close(box.y0, frame.lower.y1) || !close(box.y1, frame.rail.y0) || !sharedPlane([...frame.bounds, box])) return;
    return { piece, box };
  };
  const candidates = project.pieces.flatMap(({ id }) => {
    const baluster = getBaluster(id);
    return baluster ? [baluster] : [];
  }).sort((left, right) => left.box.x0 - right.box.x0);
  return { frame, candidates };
}

export function suggestedGuardBay(project: Project, topId: string): Layout | undefined {
  const { posts, level, framing } = deckGuardParts(project);
  const top = framing.find(({ id }) => id === topId);
  const railFrame = top && levelFloorMember(top);
  if (!top || !railFrame) return;
  const along = railFrame.direction;
  const axes: Frame = [along, up, new Vector3().crossVectors(along, up)];
  const upper = rectangularBounds(top, axes);
  if (!upper) return;
  const ends = posts.flatMap((post) => {
    const box = rectangularBounds(post, axes);
    return box && box.y0 <= upper.y0 + epsilon && box.y1 >= upper.y1 - epsilon && sharedPlane([upper, box]) ? [{ post, box }] : [];
  });
  const left = ends.filter(({ box }) => close(box.x1, upper.x0));
  const right = ends.filter(({ box }) => close(box.x0, upper.x1));
  if (left.length !== 1 || right.length !== 1) return;
  const postIds: [string, string] = [left[0].post.id, right[0].post.id];
  const common = [upper, left[0].box, right[0].box];
  const floors = level.flatMap((piece) => {
    const box = rectangularBounds(piece, axes);
    return box && box.x0 <= upper.x0 + epsilon && box.x1 >= upper.x1 - epsilon && sharedPlane([...common, box]) ? [{ piece, box }] : [];
  }).sort((a, b) => b.box.y1 - a.box.y1);
  const lowers = framing.flatMap((piece) => {
    const box = rectangularBounds(piece, axes);
    return box && box.y1 < upper.y0 - epsilon && close(box.x0, upper.x0) && close(box.x1, upper.x1) && sharedPlane([...common, box])
      ? [{ piece, box }] : [];
  });
  const matches = lowers.flatMap(({ piece, box }) => {
    const floor = floors.find(({ piece: deck, box: datum }) => box.y0 >= datum.y1 - epsilon && sharedPlane([...common, box, datum]) && deck.id !== piece.id);
    if (!floor) return [];
    const input = { topId, bottomId: piece.id, deckingId: floor.piece.id, postIds };
    return "error" in bayFrame(project, input) ? [] : [input];
  });
  if (matches.length === 1) return matches[0];
}

export function equalGuardSpacing(spanIn: number, balusterWidthIn: number, targetIn = preferredGuardGapIn) {
  if (!Number.isFinite(spanIn) || spanIn <= 0 || !Number.isFinite(balusterWidthIn) || balusterWidthIn <= 0 ||
    !Number.isFinite(targetIn) || targetIn <= 0 || targetIn >= guardSphereDiameterIn) return;
  const count = Math.max(0, Math.ceil((spanIn - targetIn) / (balusterWidthIn + targetIn) - 1e-10));
  const gapIn = (spanIn - count * balusterWidthIn) / (count + 1);
  if (count > 160 || gapIn < 0) return;
  return { count, gapIn, centersIn: Array.from({ length: count }, (_, index) =>
    gapIn + balusterWidthIn / 2 + index * (balusterWidthIn + gapIn)) };
}

export function evaluateGuardBayGeometry(project: Project, input: GuardBayInput) {
  const members = guardBayMembers(project, input);
  if (!("frame" in members) || !members.frame) return { error: members.error ?? "The selected bay cannot be measured." };
  const { frame, candidates } = members;
  const byId = new Map(candidates.map((item) => [item.piece.id, item]));
  const active = candidates.filter(({ piece }) => input.balusterIds.includes(piece.id));
  const issues = input.balusterIds.filter((id) => !byId.has(id)).map((id) =>
    `${partLabel(project, id)} must be a fixed rectangular baluster meeting both rails in the bay.`);
  if (!sharedPlane([...frame.bounds, ...active.map(({ box }) => box)]))
    return { error: "The selected members do not share a single solid cross-section through the bay. Review the offset infill separately." };
  const heightIn = frame.topY - frame.deckY;
  if (heightIn < minimumGuardHeightIn - epsilon) issues.push(`The upper rail is below ${minimumGuardHeightIn} in above the modeled decking.`);
  const gaps = [{ kind: "below" as const, widthIn: frame.end - frame.start, heightIn: frame.lower.y0 - frame.deckY, fromIn: 0 }];
  const between: Array<{ kind: "between"; widthIn: number; heightIn: number; fromIn: number }> = [];
  let previous = frame.start;
  const clearHeight = frame.rail.y0 - frame.lower.y1;
  for (const { piece, box } of active) {
    if (box.x0 < previous - epsilon) issues.push(`${partLabel(project, piece.id)} overlaps another selected baluster.`);
    between.push({ kind: "between", widthIn: Math.max(0, box.x0 - previous), heightIn: clearHeight, fromIn: previous - frame.start });
    previous = Math.max(previous, box.x1);
  }
  between.push({ kind: "between", widthIn: Math.max(0, frame.end - previous), heightIn: clearHeight, fromIn: previous - frame.start });
  const openings = [...gaps, ...between].map((gap) => ({ ...gap, sphereIn: Math.min(gap.widthIn, gap.heightIn) }));
  for (const gap of openings) {
    if (gap.sphereIn < guardSphereDiameterIn - epsilon) continue;
    issues.push(gap.kind === "below" ? "The opening below the lower rail can pass a 4 in sphere."
      : `The opening starting ${guardDimension(gap.fromIn)} in from the first post can pass a 4 in sphere.`);
  }
  return { heightIn, spanIn: frame.end - frame.start, openings, issues, balusterCutLengthIn: clearHeight, railDepthIn: frame.rail.y1 - frame.rail.y0,
    railWidthIn: frame.rail.z1 - frame.rail.z0, commonBalusterWidthIn: active.length && active.every(({ box }) =>
      close(box.x1 - box.x0, active[0].box.x1 - active[0].box.x0)) ? active[0].box.x1 - active[0].box.x0 : undefined };
}

export const guardDimension = (value: number) => Number(value.toFixed(3));
