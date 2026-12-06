import { convexHull, type Point2 } from "./convexHull";
import type { BlueprintView } from "./blueprintDimensions";
import { clipBox } from "./cutProfiles";
import { polygonCover } from "./depthCoverage";
import type { Piece, V3 } from "./model";
import { rotate } from "./spatial";
import { pieceThroughOpenings, throughOpeningSurface } from "./throughOpenings";

type Edge = [V3, V3];
type Face = { points: V3[]; normal: V3 };
type Shape = { id: string; faces: Face[]; edges: Edge[] };
type Interval = [number, number];
type ProjectedEdge = [Point2, Point2];
const tolerance = 1e-7;

export const blueprintViews = {
  front: { label: "Front", dimensions: ["Width", "Height"], project: ([x, y, z]: V3): V3 => [x, -y, z] },
  top: { label: "Top", dimensions: ["Width", "Depth"], project: ([x, y, z]: V3): V3 => [x, z, y] },
  left: { label: "Left", dimensions: ["Depth", "Height"], project: ([x, y, z]: V3): V3 => [z, -y, -x] },
  right: { label: "Right", dimensions: ["Depth", "Height"], project: ([x, y, z]: V3): V3 => [-z, -y, x] },
  back: { label: "Back", dimensions: ["Width", "Height"], project: ([x, y, z]: V3): V3 => [-x, -y, -z] },
  bottom: { label: "Bottom", dimensions: ["Width", "Depth"], project: ([x, y, z]: V3): V3 => [x, -z, -y] },
} as const satisfies Record<BlueprintView, { label: string; dimensions: readonly [string, string]; project: (point: V3) => V3 }>;

function localShape(piece: Piece): Omit<Shape, "id"> {
  const openings = pieceThroughOpenings(piece);
  if (openings.length) {
    const { faces, outline } = throughOpeningSurface(piece.size, openings);
    const edges: Edge[] = [];
    for (let index = 0; index < outline.length; index += 6) {
      edges.push([outline.slice(index, index + 3) as V3, outline.slice(index + 3, index + 6) as V3]);
    }
    return { faces, edges };
  }
  const { vertices, faces } = clipBox(piece.size, piece.cutPlanes ?? []);
  const edges = new Map<string, Edge>();
  for (const { indices } of faces) {
    for (const [index, a] of indices.entries()) {
      const b = indices[(index + 1) % indices.length];
      edges.set(a < b ? `${a}/${b}` : `${b}/${a}`, [vertices[a], vertices[b]]);
    }
  }
  return {
    faces: faces.map(({ indices, normal }) => ({ normal, points: indices.map((index) => vertices[index]) })),
    edges: [...edges.values()],
  };
}

export function blueprintShapes(pieces: readonly Piece[]): Shape[] {
  return pieces.filter(({ offcut }) => !offcut).map((piece) => {
    const shape = localShape(piece);
    const world = (local: V3) => rotate(local, piece.rotation)
      .map((value, axis) => value + piece.position[axis]) as V3;
    return {
      id: piece.id,
      faces: shape.faces.map(({ points, normal }) => ({
        points: points.map(world),
        normal: rotate(normal, piece.rotation),
      })),
      edges: shape.edges.map(([a, b]) => [world(a), world(b)]),
    };
  });
}

function screenBounds(points: readonly V3[]) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

// Intersect an edge's remaining parameter range with a linear half-plane.
function clipInterval(interval: Interval, start: number, end: number) {
  if (start > 0 && end > 0) return false;
  if (start > 0) interval[0] = Math.max(interval[0], start / (start - end));
  if (end > 0) interval[1] = Math.min(interval[1], start / (start - end));
  return interval[1] - interval[0] > tolerance;
}

export function blueprintProjection(shapes: readonly Shape[], view: BlueprintView) {
  const { project } = blueprintViews[view];
  const occluders = shapes.flatMap(({ faces }) => faces.flatMap(({ points, normal }) => {
    const [nx, ny, nz] = project(normal);
    if (nz < tolerance) return [];
    const projected = points.map(project);
    const hull = convexHull(projected.map(([x, y]) => [x, y]));
    if (hull.length < 3) return [];
    const [x, y, z] = projected[0];
    const dx = -nx / nz, dy = -ny / nz;
    return [{
      ...screenBounds(projected),
      maxDepth: Math.max(...projected.map((point) => point[2])),
      cover: polygonCover(hull),
      depthAt: (point: V3) => z + dx * (point[0] - x) + dy * (point[1] - y),
    }];
  }));
  const edges = shapes.map(({ id, edges }) => ({
    id,
    edges: edges.map(([a, b]): Edge => [project(a), project(b)]),
  }));
  const bounds = screenBounds(edges.flatMap(({ edges }) => edges.flat()));

  return {
    ...bounds,
    parts: edges.map(({ id, edges }) => {
      const visible: ProjectedEdge[] = [];
      const hidden: ProjectedEdge[] = [];
      for (const [a, b] of edges) {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        if (Math.hypot(dx, dy) < tolerance) continue;
        const { left, right, top, bottom } = screenBounds([a, b]);
        const minimumDepth = Math.min(a[2], b[2]);
        const covered: Interval[] = [];
        for (const face of occluders) {
          if (face.maxDepth <= minimumDepth + tolerance ||
              face.right < left - tolerance || face.left > right + tolerance ||
              face.bottom < top - tolerance || face.top > bottom + tolerance) continue;
          const interval: Interval = [0, 1];
          if (clipInterval(interval, a[2] - face.depthAt(a) + tolerance, b[2] - face.depthAt(b) + tolerance) &&
              face.cover.every(({ x, y, limit }) => clipInterval(interval,
                x * a[0] + y * a[1] - limit - tolerance, x * b[0] + y * b[1] - limit - tolerance))) {
            covered.push(interval);
            if (interval[0] <= tolerance && interval[1] >= 1 - tolerance) break;
          }
        }
        const at = (fraction: number): Point2 => [a[0] + dx * fraction, a[1] + dy * fraction];
        let start = 0;
        for (const [from, to] of covered.sort((a, b) => a[0] - b[0])) {
          if (to <= start + tolerance) continue;
          if (from > start + tolerance) visible.push([at(start), at(from)]);
          hidden.push([at(Math.max(start, from)), at(to)]);
          start = to;
        }
        if (start < 1 - tolerance) visible.push([at(start), at(1)]);
      }
      return { id, visible, hidden };
    }),
  };
}
