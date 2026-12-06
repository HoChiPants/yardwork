import { Vector3 } from "three";
import type { woodBearingSurfaces } from "./connectionContacts";
import type { Piece, V3 } from "./model";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";

export const floorBearingTolerance = 0.00001;
export type WoodBearingSurface = ReturnType<typeof woodBearingSurfaces>[number];
export type FloorBearingSeat = {
  pieceId: string; start: number; end: number; fullWidth: boolean; inches: number;
};

export function levelFloorMember(piece: Piece) {
  const { length, width, thickness } = stockAxes(piece);
  const axis = (index: number) => {
    const local: V3 = [0, 0, 0];
    local[index] = 1;
    return new Vector3(...rotate(local, piece.rotation));
  };
  const direction = axis(length);
  const depthAxis = [width, thickness].find((index) => Math.abs(axis(index).y) > 1 - floorBearingTolerance);
  if (depthAxis === undefined || Math.abs(direction.y) > floorBearingTolerance) return;
  const long = piece.size[length];
  return {
    direction, long, depthAxis,
    wide: piece.size[depthAxis === width ? thickness : width],
    across: new Vector3(-direction.z, 0, direction.x),
    origin: new Vector3(...piece.position).addScaledVector(direction, -long / 2),
  };
}

export function floorBearingSeats(surface: WoodBearingSurface, frame: NonNullable<ReturnType<typeof levelFloorMember>>,
  moving: ReadonlySet<string>): FloorBearingSeat[] {
  const { origin, direction, across, long, wide } = frame;
  const epsilon = floorBearingTolerance;
  return surface.contacts.map(({ pieceId, area, outline }) => {
    const offsets = outline.map((point) => new Vector3(...point).sub(origin));
    const l = offsets.map((point) => point.dot(direction)), w = offsets.map((point) => point.dot(across));
    const start = Math.max(0, Math.min(...l)), end = Math.min(long, Math.max(...l));
    const low = Math.min(...w), high = Math.max(...w);
    const fullWidth = low <= -wide / 2 + epsilon && high >= wide / 2 - epsilon &&
      Math.abs(area - (end - start) * (high - low)) <= epsilon && !moving.has(pieceId);
    return { pieceId, start, end, fullWidth, inches: end - start };
  }).sort((a, b) => a.start - b.start);
}
