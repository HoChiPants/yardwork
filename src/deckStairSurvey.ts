import { Vector3 } from "three";
import { reviewConnectionContact } from "./connectionContacts";
import { stairHeadroomIn, stairLandingDepthIn } from "./deckStairLayout";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { isHardware, material, type Piece, type Project, type V3 } from "./model";
import { prepareCollisionBox, prepareCollisionSolid, solidOverlap } from "./solidCollision";
import { pieceThroughOpenings } from "./throughOpenings";

const parallel = (a: Vector3, b: Vector3) => a.clone().cross(b).length() <= epsilon;
const dot = (axis: Vector3, point: V3) => axis.x * point[0] + axis.y * point[1] + axis.z * point[2];
const movingIds = (project: Project) => new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
const hasSolidSurfaces = (piece: Piece) => material(piece.material).wood && !piece.offcut && !piece.cutPlanes.length && !pieceThroughOpenings(piece).length;

export function stairLandingMembers(project: Project) {
  const moving = movingIds(project);
  return project.pieces.filter((piece) => hasSolidSurfaces(piece) && !moving.has(piece.id) && levelFloorMember(piece));
}

function range(piece: Piece, frame: NonNullable<ReturnType<typeof levelFloorMember>>, axis: Vector3) {
  const center = dot(axis, piece.position);
  const radius = (Math.abs(frame.direction.dot(axis)) * frame.long + Math.abs(frame.across.dot(axis)) * frame.wide) / 2;
  return { low: center - radius, high: center + radius };
}

export function surveyDeckStair(project: Project, upperId: string, lowerId: string) {
  const candidates = stairLandingMembers(project);
  const upper = candidates.find(({ id }) => id === upperId);
  const lower = candidates.find(({ id }) => id === lowerId);
  const top = upper && levelFloorMember(upper), toe = lower && levelFloorMember(lower);
  if (!upper || !lower || !top || !toe || upper.id === lower.id)
    return { error: "Choose two distinct fixed, uncut rectangular members that represent the finished landing surfaces." };
  if (!parallel(top.direction, toe.direction) && !parallel(top.direction, toe.across))
    return { error: "A straight flight needs parallel landing edges with a common stair width." };
  const upperY = upper.position[1] + upper.size[top.depthAxis] / 2;
  const lowerY = lower.position[1] + lower.size[toe.depthAxis] / 2;
  const riseIn = upperY - lowerY;
  if (riseIn <= epsilon) return { error: "The finished upper landing needs to be higher than the lower landing." };
  for (const direction of [top.direction, top.across]) {
    const along = direction.clone();
    if (dot(along, upper.position) < dot(along, lower.position)) along.negate();
    const across = new Vector3(along.z, 0, -along.x);
    const upperX = range(upper, top, along), lowerX = range(lower, toe, along);
    const upperZ = range(upper, top, across), lowerZ = range(lower, toe, across);
    const left = Math.max(upperZ.low, lowerZ.low), right = Math.min(upperZ.high, lowerZ.high);
    const runIn = upperX.low - lowerX.high;
    if (runIn <= epsilon || right - left <= epsilon) continue;
    return { frame: { upper, lower, along, across, upperY, lowerY, left, right, riseIn, runIn,
      start: lowerX.high, finish: upperX.low, lowerDepthIn: lowerX.high - lowerX.low, upperDepthIn: upperX.high - upperX.low } };
  }
  return { error: "Move the landing edges apart in the travel direction and align their widths so a straight flight can connect them." };
}

export type StairSurvey = NonNullable<ReturnType<typeof surveyDeckStair>["frame"]>;

export function surveyStairReceiver(project: Project, survey: StairSurvey, receiverId: string, width: number) {
  const piece = project.pieces.find(({ id }) => id === receiverId);
  const frame = piece && levelFloorMember(piece);
  if (!piece || !frame || !hasSolidSurfaces(piece) || movingIds(project).has(piece.id) || !isSawnFramingStock(piece.material) ||
    !parallel(frame.direction, survey.across)) return { error: "Select a fixed rectangular sawn rim or structural header running across the top of the flight." };
  if (reviewConnectionContact(survey.upper, piece, 0, [0, -1, 0]).state !== "face-contact")
    return { error: "The selected structural receiver needs modeled contact beneath the upper decking." };
  const band = range(piece, frame, survey.across);
  const middle = (survey.left + survey.right) / 2;
  if (band.low > middle - width / 2 + epsilon || band.high < middle + width / 2 - epsilon)
    return { error: "The selected top receiver does not cover the planned flight width." };
  const setbackIn = range(piece, frame, survey.along).low - survey.finish;
  return { setbackIn };
}

function volume(survey: StairSurvey, start: number, end: number, fromY: number, toY: number, width: number) {
  const { along, across, left, right, upper } = survey;
  const position = along.clone().multiplyScalar((start + end) / 2).addScaledVector(across, (left + right) / 2);
  position.y = (fromY + toY + stairHeadroomIn) / 2;
  const rotation: V3 = [0, Math.atan2(-along.z, along.x), 0];
  const size: V3 = [end - start, toY - fromY + stairHeadroomIn, width];
  const slope = (toY - fromY) / (end - start), length = Math.hypot(slope, 1);
  return prepareCollisionSolid({
    ...upper, position: position.toArray() as V3, size, rotation,
    cutPlanes: [{ normal: [slope / length, -1 / length, 0], constant: stairHeadroomIn / 2 / length },
      { normal: [-slope / length, 1 / length, 0], constant: stairHeadroomIn / 2 / length }],
  })!;
}

export function surveyStairHeadroom(project: Project, frame: StairSurvey, riserIn: number, width: number) {
  const landings = [{ name: "lower landing", start: frame.start - Math.min(stairLandingDepthIn, frame.lowerDepthIn),
    finish: frame.start, elevation: frame.lowerY }, { name: "upper landing", start: frame.finish,
    finish: frame.finish + Math.min(stairLandingDepthIn, frame.upperDepthIn), elevation: frame.upperY }];
  const clearances = [{ name: "flight", solid: volume(frame, frame.start, frame.finish, frame.lowerY + riserIn, frame.upperY, width) },
    ...landings.map(({ name, start, finish, elevation }) => ({ name, solid: volume(frame, start, finish, elevation, elevation, width) }))];
  const moving = movingIds(project);
  return project.pieces.flatMap((piece) => {
    if ([frame.upper.id, frame.lower.id].includes(piece.id) || piece.offcut || isHardware(piece.material)) return [];
    const envelope = prepareCollisionBox(piece.size, piece.position, piece.rotation);
    const candidates = clearances.filter(({ solid }) => solidOverlap(solid, envelope, epsilon));
    if (!candidates.length) return [];
    let retained;
    try { retained = prepareCollisionSolid(piece); } catch { retained = null; }
    const overlaps = retained ? candidates.filter(({ solid }) => solidOverlap(solid, retained, epsilon)) : candidates;
    return overlaps.map(({ name }) => ({ pieceId: piece.id, location: name, approximate: !retained || retained.kind !== "solid" || moving.has(piece.id) }));
  });
}
