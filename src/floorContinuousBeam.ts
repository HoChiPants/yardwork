import type { FloorBeamPointLoad } from "./floorBeamAnalysis";
import { elasticPointLoadEffects, pointReactions } from "./floorJoistElastic";

export type ContinuousBeamSeats = [number, number, number];
type Range = [number, number];

const magnitude = ([low, high]: Range) => Math.max(Math.abs(low), Math.abs(high));
const sum = ([a, b]: Range, [c, d]: Range): Range => [a + c, b + d];
function multiply([a, b]: Range, [c, d]: Range): Range {
  const products = [a * c, a * d, b * c, b * d];
  return [Math.min(...products), Math.max(...products)];
}

function unitReactionBounds(seats: ContinuousBeamSeats, start: number, end: number): Range[] {
  const samples = [0, 1 / 3, 2 / 3, 1].map((t) => pointReactions(seats, { station: start + (end - start) * t, force: 1 }));
  return seats.map((_, i) => {
    const [first, atThird, atTwoThirds, last] = samples.map((sample) => sample[i]);
    // The influence curve is at most cubic between any two bearings.
    // A Bernstein polynomial lies within the range of its control values.
    const u = (27 * atThird - 8 * first - last) / 6;
    const v = (27 * atTwoThirds - first - 8 * last) / 6;
    const inner = [(2 * u - v) / 3, (2 * v - u) / 3];
    return [Math.min(first, last, ...inner), Math.max(first, last, ...inner)];
  });
}

function movingUnitLoad(seats: ContinuousBeamSeats, range: Range) {
  const [low, high] = range;
  const cuts = [low, ...seats.filter((at) => at > low && at < high), high];
  const reactions: Range[] = seats.map(() => [Infinity, -Infinity]);
  let moment = 0, shear = 0;
  for (const [index, from] of cuts.slice(0, -1).entries()) {
    const segment = (cuts[index + 1] - from) / 8;
    for (let step = 0; step < 8; step++) {
      const start = from + step * segment, end = start + segment;
      const bounds = unitReactionBounds(seats, start, end);
      bounds.forEach(([a, b], i) => {
        reactions[i][0] = Math.min(reactions[i][0], a);
        reactions[i][1] = Math.max(reactions[i][1], b);
      });
      // With a single point load, moment extrema occur at a seat or at the
      // load itself. Shear is constant between these same locations.
      for (const seat of seats) {
        const dueToLoad: Range = [-Math.max(0, seat - start), -Math.max(0, seat - end)];
        const atSeat = seats.reduce((total, at, i) => sum(total,
          multiply(bounds[i], [Math.max(0, seat - at), Math.max(0, seat - at)])), dueToLoad);
        moment = Math.max(moment, magnitude(atSeat));
      }
      const atLoad = seats.reduce((total, at, i) => sum(total,
        multiply(bounds[i], [Math.max(0, start - at), Math.max(0, end - at)])), [0, 0] as Range);
      moment = Math.max(moment, magnitude(atLoad));
      let prefix: Range = [0, 0];
      for (let i = 0; i <= seats.length; i++) {
        if (i > 0) prefix = sum(prefix, bounds[i - 1]);
        if (i < seats.length && start < seats[i]) shear = Math.max(shear, magnitude(prefix));
        if (i > 0 && end > seats[i - 1]) shear = Math.max(shear, magnitude(sum(prefix, [-1, -1])));
      }
    }
  }
  // Between seats, displacement vanishes at both ends and EI y'' = M.
  return { reactions, moment, shear, deflections: seats.slice(1).map((end, i) => moment * (end - seats[i]) ** 2 / 8) };
}

/** Bounds allow the force and location of each incoming reaction to vary independently. */
export function continuousBeamEffects(length: number, seats: ContinuousBeamSeats, loads: FloorBeamPointLoad[], weightPlf = 0) {
  const fixed = loads.flatMap(({ station, force, minimumForce = force, stationRange }) =>
    stationRange ? [] : [{ station, force: (force + minimumForce) / 2 }]);
  const base = elasticPointLoadEffects(length, seats, fixed, weightPlf / 12);
  const deflections = [...base.deflections];
  const reactions: Range[] = base.reactions.map((force) => [force, force]);
  let { positive, negative, shear } = base;
  let bounded = false;
  for (const { station, force, minimumForce = force, stationRange } of loads) {
    if (stationRange) {
      bounded = true;
      const unit = movingUnitLoad(seats, stationRange);
      const load: Range = [minimumForce, force];
      const upper = magnitude(load);
      unit.reactions.forEach((reaction, i) => { reactions[i] = sum(reactions[i], multiply(reaction, load)); });
      positive += upper * unit.moment;
      negative += upper * unit.moment;
      shear += upper * unit.shear;
      unit.deflections.forEach((deflection, i) => { deflections[i] += upper * deflection; });
    } else if (force > minimumForce) {
      bounded = true;
      const shift = elasticPointLoadEffects(length, seats, [{ station, force: (force - minimumForce) / 2 }], 0);
      shift.reactions.forEach((reaction, i) => { reactions[i] = sum(reactions[i], [-Math.abs(reaction), Math.abs(reaction)]); });
      positive += Math.max(shift.positive, shift.negative);
      negative += Math.max(shift.positive, shift.negative);
      shear += shift.shear;
      shift.deflections.forEach((deflection, i) => { deflections[i] += deflection; });
    }
  }
  return { deflections, positive, negative, shear, bounded,
    reactions: reactions.map(([minimumForce, force]) => ({ force, minimumForce })) };
}

export function beamDeadPoints(points: FloorBeamPointLoad[], liveFraction: number): FloorBeamPointLoad[] {
  return points.map(({ station, stationRange, deadForce, minimumForce, force }) => ({
    station, stationRange, force: deadForce ?? force * (1 - liveFraction),
    ...(deadForce === undefined && minimumForce !== undefined && { minimumForce: minimumForce * (1 - liveFraction) }),
  }));
}

export function beamLivePoints(points: FloorBeamPointLoad[], liveFraction: number): FloorBeamPointLoad[] {
  return points.map(({ station, stationRange, deadForce, minimumForce, force }) => ({
    station, stationRange, force: Math.max(0, deadForce === undefined ? force * liveFraction : force - deadForce),
    minimumForce: Math.min(0, deadForce === undefined ? (minimumForce ?? force) * liveFraction : (minimumForce ?? force) - deadForce),
  }));
}

export function continuousBeamStrengthPoints(points: FloorBeamPointLoad[], liveFraction: number): FloorBeamPointLoad[] {
  return points.map((point) => ({ ...point, minimumForce: Math.min(point.minimumForce ?? point.force,
    point.deadForce ?? point.force * (1 - liveFraction)) }));
}
