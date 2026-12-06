import type { LandingFrameFace } from "./deckLandingLateralSchema";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";

export type LandingCorner = { id: string; travelIn: number; crossIn: number };
export type BracedLandingFrame = {
  face: LandingFrameFace; axis: "travel" | "cross"; stationIn: number; spanIn: number; heightIn: number;
  stiffnessLbfPerIn: number; directionCosine: number; lowerPostId: string; posts: [string, string];
};
type Load = { travelLbf: number; crossLbf: number; torqueLbfIn: number; axial: { postId: string; downwardLbf: number }[] };

/** Rigid plan translation and twist from orthogonal elastic lines with known stiffness. */
export function landingLateralForces(frames: BracedLandingFrame[], corners: LandingCorner[], load: Load) {
  const travel = frames.filter(({ axis }) => axis === "travel"), cross = frames.filter(({ axis }) => axis === "cross");
  const total = (lines: BracedLandingFrame[]) => lines.reduce((sum, row) => sum + row.stiffnessLbfPerIn, 0);
  const kTravel = total(travel), kCross = total(cross);
  if (!(kTravel > 0 && kCross > 0)) return;
  const center = (lines: BracedLandingFrame[], sum: number) => lines.reduce((value, row) => value + row.stiffnessLbfPerIn * row.stationIn, 0) / sum;
  const centerCross = center(travel, kTravel), centerTravel = center(cross, kCross);
  const thetaK = [...travel.map((row) => row.stiffnessLbfPerIn * (row.stationIn - centerCross) ** 2),
    ...cross.map((row) => row.stiffnessLbfPerIn * (row.stationIn - centerTravel) ** 2)].reduce((sum, value) => sum + value, 0);
  if (thetaK <= epsilon) return;
  const twist = (load.torqueLbfIn + centerCross * load.travelLbf - centerTravel * load.crossLbf) / thetaK;
  const travelIn = load.travelLbf / kTravel + twist * centerCross;
  const crossIn = load.crossLbf / kCross - twist * centerTravel;
  const bases = new Map(corners.map((corner) => [corner.id, { postId: corner.id, travelLbf: 0, crossLbf: 0,
    overturningLbf: 0, concurrentAxialLbf: load.axial.find(({ postId }) => postId === corner.id)?.downwardLbf ?? 0,
    driftIn: Math.hypot(travelIn - twist * corner.crossIn, crossIn + twist * corner.travelIn),
  }]));
  const actions = frames.map((row) => {
    const translation = row.axis === "travel" ? travelIn - twist * row.stationIn : crossIn + twist * row.stationIn;
    const shearLbf = row.stiffnessLbfPerIn * translation;
    const diagonalLbf = shearLbf * (row.lowerPostId === row.posts[0] ? 1 : -1) / row.directionCosine;
    const overturningLbf = shearLbf * row.heightIn / row.spanIn;
    const first = bases.get(row.posts[0])!, second = bases.get(row.posts[1])!;
    const anchor = bases.get(row.lowerPostId)!;
    if (row.axis === "travel") anchor.travelLbf += shearLbf;
    else anchor.crossLbf += shearLbf;
    first.overturningLbf -= overturningLbf;
    second.overturningLbf += overturningLbf;
    return { face: row.face, shearLbf, diagonalLbf, overturningLbf };
  });
  const supports = [...bases.values()].map((base) => ({ ...base, netDownLbf: base.concurrentAxialLbf + base.overturningLbf }));
  return { travelIn, crossIn, twist, frames: actions, bases: supports, maxDriftIn: Math.max(...supports.map(({ driftIn }) => driftIn)) };
}
