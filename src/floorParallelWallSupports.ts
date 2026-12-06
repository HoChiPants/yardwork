import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { bindingHash } from "./ideaBindingState";
import type { Piece, Project } from "./model";
import { pieceThroughOpenings } from "./throughOpenings";

type Frame = NonNullable<ReturnType<typeof levelFloorMember>>;
type ParallelMember = { joistId: string; start: number; end: number; side: number; width: number; bottom: number; top: number };
export type ParallelSupportRun = { key: string; from: number; to: number; members: ParallelMember[] };

export function parallelSupportRuns(wall: Frame, joists: Piece[]) {
  const spans = joists.flatMap((joist) => {
    const frame = levelFloorMember(joist);
    if (!frame) return [];
    const offset = frame.origin.clone().sub(wall.origin);
    const axis = Math.sign(frame.direction.dot(wall.direction));
    const root = offset.dot(wall.direction), tip = root + axis * frame.long;
    const from = Math.max(0, Math.min(root, tip)), to = Math.min(wall.long, Math.max(root, tip));
    if (to - from <= epsilon) return [];
    return [{ joist, frame, axis, root, from, to, side: offset.dot(wall.across) }];
  });
  const cuts = [...new Set([0, wall.long, ...spans.flatMap(({ from, to }) => [from, to])])].sort((a, b) => a - b);
  return cuts.slice(0, -1).flatMap((from, index): ParallelSupportRun[] => {
    const to = cuts[index + 1];
    if (to - from <= epsilon) return [];
    const members = spans.filter((span) => span.from <= from + epsilon && span.to >= to - epsilon)
      .map(({ joist, frame, axis, root, side }) => {
        const a = (from - root) * axis, b = (to - root) * axis;
        const halfDepth = joist.size[frame.depthAxis] / 2;
        return { joistId: joist.id, start: Math.max(0, Math.min(a, b)), end: Math.min(frame.long, Math.max(a, b)),
          side, width: frame.wide, bottom: joist.position[1] - halfDepth, top: joist.position[1] + halfDepth };
      }).sort((a, b) => a.side - b.side || a.joistId.localeCompare(b.joistId));
    return [{ key: bindingHash([from, to, members.map(({ joistId }) => joistId)]), from, to, members }];
  });
}

const gap = (first: ParallelMember, second: ParallelMember) => second.side - second.width / 2 - first.side - first.width / 2;

export function canReviewSeparatedPair(run: ParallelSupportRun) {
  return run.members.slice(1).some((other, i) => gap(run.members[i], other) > epsilon);
}

export function separatedRunPair(run: ParallelSupportRun, active: ReadonlySet<string>) {
  const first = run.members.findIndex(({ joistId }) => active.has(joistId));
  const second = run.members[first + 1];
  if (active.size !== 2 || first < 0 || !second || !active.has(second.joistId) || gap(run.members[first], second) <= epsilon) return;
  return [run.members[first], second] as const;
}

export function separatedPairBlocking(project: Project, wall: Frame, run: ParallelSupportRun, active: ReadonlySet<string>, moving: Set<string>) {
  const pair = separatedRunPair(run, active);
  if (!pair) return;
  const [first, second] = pair;
  const insideFirst = first.side + first.width / 2;
  const insideSecond = second.side - second.width / 2;
  const centers = project.pieces.flatMap((piece) => {
    if (piece.offcut || moving.has(piece.id) || active.has(piece.id) || !isSawnFramingStock(piece.material) ||
      piece.cutPlanes.length || pieceThroughOpenings(piece).length) return [];
    const block = levelFloorMember(piece);
    if (!block || Math.abs(Math.abs(block.direction.dot(wall.across)) - 1) > epsilon || block.wide < 1.5 - epsilon) return [];
    const depth = piece.size[block.depthAxis];
    // Require flush fit within the pair. Bearing geometry alone says nothing about the fastening.
    if (Math.abs(piece.position[1] - depth / 2 - first.bottom) > epsilon || Math.abs(first.bottom - second.bottom) > epsilon ||
      Math.abs(piece.position[1] + depth / 2 - first.top) > epsilon || Math.abs(first.top - second.top) > epsilon) return [];
    const relative = block.origin.clone().sub(wall.origin);
    const side = relative.dot(wall.across);
    const end = side + block.direction.dot(wall.across) * block.long;
    const at = relative.dot(wall.direction);
    return Math.abs(Math.min(side, end) - insideFirst) <= epsilon && Math.abs(Math.max(side, end) - insideSecond) <= epsilon &&
      at >= run.from - epsilon && at <= run.to + epsilon ? [{ id: piece.id, at }] : [];
  }).sort((a, b) => a.at - b.at);
  const stations = [run.from, ...centers.map(({ at }) => at), run.to];
  const widest = Math.max(...stations.slice(1).map((at, i) => at - stations[i]));
  return { ids: centers.map(({ id }) => id), widest, within: centers.length > 0 && widest <= 48 + epsilon };
}
