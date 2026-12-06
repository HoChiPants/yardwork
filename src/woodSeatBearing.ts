import type { WoodSeatBearingInput } from "./floorBeamSchema";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { floorJoistReference } from "./floorJoistReference";
import { material, type Project, type V3 } from "./model";
import { inverseRotation, rotate } from "./spatial";
import { stockAxes } from "./stockAxes";

export type WoodSeatGrain = "parallel" | "perpendicular";
export function directWoodSeatGeometry(project: Project, loadedId: string, supportId: string,
  point: V3, inches: number, width: number) {
  const loaded = project.pieces.find(({ id, offcut }) => id === loadedId && !offcut);
  const support = project.pieces.find(({ id, offcut }) => id === supportId && !offcut);
  const frame = loaded && levelFloorMember(loaded);
  if (!loaded || !support || !frame ||
    [loaded, support].some(({ material: stock }) => material(stock).stockKind !== "linear")) return;
  const axis = stockAxes(support).length;
  const localDirection: V3 = [0, 0, 0];
  localDirection[axis] = 1;
  const vertical = Math.abs(rotate(localDirection, support.rotation)[1]);
  const grain: WoodSeatGrain | undefined = vertical >= 1 - epsilon ? "parallel" : vertical <= epsilon ? "perpendicular" : undefined;
  if (!grain) return;
  const relativeCenter = point.map((value, i) => value - support.position[i]) as V3;
  const inverse = inverseRotation(support.rotation);
  const round = (values: number[]) => values.map((value) => Number(value.toFixed(6)));
  // Existing beam evidence uses this same contact signature.
  const signature = JSON.stringify([
    loaded.material, loaded.cutStock?.id, support.material, support.cutStock?.id, round(support.size), axis, grain,
    round([inches, width]), round(rotate(relativeCenter, inverse)), round(rotate(frame.direction.toArray(), inverse)),
  ]);
  return { grain, signature, area: inches * width, width };
}

export function compareWoodSeatBearing(force: number, area: number, width: number, { loadedPsi, supportPsi }: WoodSeatBearingInput,
  minimumIn: number = floorJoistReference.woodSeat) {
  const pressure = force / area;
  return {
    requiredLength: Math.max(minimumIn, force / (width * Math.min(loadedPsi, supportPsi))),
    loadedExceeded: pressure > loadedPsi,
    supportExceeded: pressure > supportPsi,
  };
}
