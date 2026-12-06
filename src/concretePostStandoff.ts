import { concretePostBaseForMaterial } from "./concretePostBaseReference";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { material, type Piece, type Project, type V3 } from "./model";
import { prepareCollisionBox, prepareCollisionSolid, solidOverlap } from "./solidCollision";
import { inverseRotation, rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { pieceThroughOpenings } from "./throughOpenings";

const close = (a: number, b: number) => Math.abs(a - b) <= epsilon;

export function concreteStandoffSeat(base: Piece) {
  const reference = concretePostBaseForMaterial(base.material);
  return !!reference && !base.offcut && !base.cutPlanes.length && !pieceThroughOpenings(base).length &&
    base.size.every((value, index) => close(value, reference.size[index])) &&
    close(rotate([0, 1, 0], base.rotation)[1], 1) && close(base.position[1], reference.size[1] / 2);
}

export function concreteStandoffPost(post: Piece) {
  if (post.offcut || !isSawnFramingStock(post.material) || post.cutPlanes.length || pieceThroughOpenings(post).length) return;
  const axes = stockAxes(post);
  const localGrain: V3 = [0, 0, 0];
  localGrain[axes.length] = 1;
  if (!close(Math.abs(rotate(localGrain, post.rotation)[1]), 1) || !close(post.size[axes.width], 3.5) ||
    !close(post.size[axes.thickness], 3.5)) return;
  return axes;
}

export function concreteStandoffMatches(base: Piece, post: Piece) {
  const axes = concreteStandoffPost(post);
  if (!axes || !concreteStandoffSeat(base) || !close(post.position[0], base.position[0]) ||
    !close(post.position[2], base.position[2]) || !close(post.position[1] - post.size[axes.length] / 2, 1)) return false;
  const width: V3 = [0, 0, 0];
  width[axes.width] = 1;
  const inBase = rotate(rotate(width, post.rotation), inverseRotation(base.rotation));
  return close(Math.max(Math.abs(inBase[0]), Math.abs(inBase[2])), 1);
}

export function concreteStandoffObstruction(project: Project, base: Piece, replacedPostId?: string) {
  const seat = prepareCollisionBox(base.size, base.position, base.rotation);
  return project.pieces.find((piece) => {
    if (piece.offcut || piece.id === base.id || piece.id === replacedPostId) return false;
    const stock = material(piece.material);
    if (!stock.wood && stock.stockKind !== "equipment" && !concretePostBaseForMaterial(piece.material)) return false;
    const solid = prepareCollisionSolid(piece) ?? prepareCollisionBox(piece.size, piece.position, piece.rotation);
    return solidOverlap(seat, solid, epsilon);
  });
}
