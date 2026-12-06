import { bounds } from "./engine";
import type { Piece } from "./model";

export function isCabinetElevationPart({ name, offcut }: Piece) {
  return !offcut && /^Cabinet \d+\.\d+ · /.test(name);
}

export function CabinetElevation({ pieces, poses = [] }: { pieces: readonly Piece[]; poses?: readonly Piece[] }) {
  const moved = new Map(poses.map((piece) => [piece.id, piece]));
  const cabinet = pieces.filter(isCabinetElevationPart).map((piece) => moved.get(piece.id) ?? piece);
  if (!cabinet.length) return <div className="empty">3D is unavailable. You can still use chat, the list, and the guide.</div>;
  const parts = cabinet.map((piece) => ({ piece, ...bounds(piece) })).sort((a, b) => a.max[2] - b.max[2]);
  const left = Math.min(...parts.map(({ min }) => min[0]));
  const bottom = Math.min(...parts.map(({ min }) => min[1]));
  const width = Math.max(...parts.map(({ max }) => max[0])) - left;
  const height = Math.max(...parts.map(({ max }) => max[1])) - bottom;
  return <figure className="cabinet-elevation">
    <div role="img" aria-label="Cabinet grid front view" className="cabinet-elevation-drawing"
      style={{ aspectRatio: width / height, width: `min(80%, ${65 * width / height}cqh)` }}>
      {parts.map(({ piece, min, max }) => <span key={piece.id}
        data-face={piece.designRole?.startsWith("cabinet-inset-door") || piece.name.endsWith("finished front") || undefined}
        data-pull={piece.name.endsWith("bar pull") || piece.designRole?.startsWith("cabinet-inset-pull") || undefined}
        style={{ left: `${100 * (min[0] - left) / width}%`, bottom: `${100 * (min[1] - bottom) / height}%`,
          width: `${100 * (max[0] - min[0]) / width}%`, height: `${100 * (max[1] - min[1]) / height}%` }} />)}
    </div>
    <figcaption>Front view · 3D is unavailable</figcaption>
  </figure>;
}
