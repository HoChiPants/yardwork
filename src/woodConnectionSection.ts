import type { Piece, V3 } from "./model";
import { inverseRotation, rotate } from "./spatial";
import { bearingGrain } from "./woodBearingPressure";

const axes = [0, 1, 2] as const;

export function woodConnectionSection(piece: Piece, drive: V3, points: readonly V3[]) {
  const grain = bearingGrain(piece).axis;
  const inverse = inverseRotation(piece.rotation);
  const localDrive = rotate(drive, inverse);
  const thicknessAxis = axes.find((axis) => Math.abs(1 - Math.abs(localDrive[axis])) <= 1e-6);
  if (grain == null || thicknessAxis == null || grain === thicknessAxis || !points.length) return;
  const widthAxis = axes.find((axis) => axis !== grain && axis !== thicknessAxis)!;
  const locations = points.map((point) => {
    const relative: V3 = [point[0] - piece.position[0], point[1] - piece.position[1], point[2] - piece.position[2]];
    const local = rotate(relative, inverse);
    return { along: local[grain], across: local[widthAxis] };
  });
  return { widthAxis, width: piece.size[widthAxis], thickness: piece.size[thicknessAxis], length: piece.size[grain], locations };
}
