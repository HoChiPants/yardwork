import { useId } from "react";
import { Vector3 } from "three";
import type { IllustratedPart } from "./illustratedGuide";
import type { Piece, V3 } from "./model";
import { prepareCollisionBox, prepareCollisionSolid } from "./solidCollision";

const camera = new Vector3(1, 0.84, 1).normalize();
const project = ([x, y, z]: V3) => [x - z, (x + z) * 0.42 - y] as const;
type Point = ReturnType<typeof project>;

function faces(piece: Piece) {
  const solid = prepareCollisionSolid(piece) ?? prepareCollisionBox(piece.size, piece.position, piece.rotation);
  const center = solid.vertices.reduce((sum, point) => sum.add(new Vector3(...point)), new Vector3())
    .divideScalar(solid.vertices.length);
  const polygons = (solid.faceLoops ?? []).flatMap((indices) => {
    const vertices = indices.map((i) => solid.vertices[i]);
    const vectors = vertices.map((point) => new Vector3(...point));
    const edge = vectors[1].clone().sub(vectors[0]);
    const normal = vectors.slice(2).map((v) => edge.clone().cross(v.clone().sub(vectors[0])))
      .find((n) => n.lengthSq() > 1e-12);
    if (!normal) return [];
    const midpoint = vectors.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(vectors.length);
    if (normal.dot(midpoint.clone().sub(center)) < 0) normal.negate();
    if (normal.normalize().dot(camera) <= 1e-6) return [];
    return [{ points: vertices.map(project), depth: midpoint.dot(camera), top: normal.y > 0.5 }];
  });
  return { polygons, simplified: solid.kind === "envelope" || !!solid.cells?.length };
}

export function AssemblyPlacementFigure({ member, installed, approach, overview = false }: {
  member: IllustratedPart;
  installed: readonly IllustratedPart[];
  approach?: V3;
  overview?: boolean;
}) {
  const arrowId = useId();
  try {
    const target = faces(member.piece);
    const moving = approach ? faces({ ...member.piece, position: approach }) : target;
    const context = installed.flatMap(({ piece }) => faces(piece).polygons.map((face) => ({ ...face, context: true })));
    const polygons = [...context, ...moving.polygons.map((face) => ({ ...face, context: false }))]
      .sort((a, b) => a.depth - b.depth);
    const center = project((approach ?? member.piece.position));
    const final = project(member.piece.position);
    const points = [...polygons, ...target.polygons].flatMap(({ points }) => points);
    if (!points.length) return null;
    const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    const w = 440, h = 240;
    const scale = Math.min((w - 64) / Math.max(right - left, 1), (h - 56) / Math.max(bottom - top, 1));
    const screen = ([x, y]: Point) => [w / 2 + (x - (left + right) / 2) * scale, h / 2 + (y - (top + bottom) / 2) * scale];
    const pointsText = (face: Point[]) => face.map((p) => screen(p).join(",")).join(" ");
    const start = screen(center), end = screen(final);
    const dx = end[0] - start[0], dy = end[1] - start[1], travel = Math.hypot(dx, dy);
    const arrow = approach && travel >= 16 ? {
      from: [start[0] + dx * 0.23, start[1] + dy * 0.23],
      to: [start[0] + dx * 0.84, start[1] + dy * 0.84],
    } : undefined;
    const chip = screen(center);
    return <figure className="manual-drawing">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={overview ? "Finished assembly" : `Labeled part positions for this guide step · ${member.label} ${member.piece.name}`}>
        <defs><marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4.4" markerHeight="4.4" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
        </marker></defs>
        <g strokeLinejoin="round">
          {polygons.map(({ points, top, context }, index) => <polygon key={index} points={pointsText(points)}
            className={context && !overview ? "manual-installed-face" : top ? "manual-new-top" : "manual-new-face"} />)}
          {arrow && target.polygons.map(({ points }, index) => <polygon key={index} points={pointsText(points)} className="manual-target-face" />)}
        </g>
        {arrow && <>
          <line x1={arrow.from[0]} y1={arrow.from[1]} x2={arrow.to[0]} y2={arrow.to[1]} className="manual-arrow-halo" />
          <line x1={arrow.from[0]} y1={arrow.from[1]} x2={arrow.to[0]} y2={arrow.to[1]}
            className="manual-arrow" markerEnd={`url(#${arrowId})`} />
        </>}
        {!overview && <g transform={`translate(${chip[0]} ${chip[1] - (arrow ? 13 : 0)})`}>
          <rect className="manual-part-tag" x="-24" y="-11" width="48" height="22" rx="4" />
          <text className="manual-part-tag-text" x="0" y="5" textAnchor="middle">{member.label}</text>
        </g>}
      </svg>
      {target.simplified && <figcaption>Part outline · check the cut or hardware detail for openings and profiles.</figcaption>}
    </figure>;
  } catch {
    return <p className="manual-check">Use the part detail to confirm its shape and orientation.</p>;
  }
}
