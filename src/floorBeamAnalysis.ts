import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { continuousBeamEffects } from "./floorContinuousBeam";

export type FloorBeamPointLoad = { station: number; force: number; stationRange?: [number, number]; minimumForce?: number; deadForce?: number };
type ReactionBounds = { nearMin: number; farMin: number };
const varies = ({ stationRange, minimumForce }: FloorBeamPointLoad) => !!stationRange || minimumForce !== undefined;

function loadRegions(start: number, end: number, loads: FloorBeamPointLoad[], length: number, uniform: number) {
  const actions = new Map<number, number>();
  const add = (station: number, force: number) => {
    actions.set(station, (actions.get(station) ?? 0) + force);
  };
  let total = uniform * length;
  let momentAtStart = total * (length / 2 - start);
  for (const { station, force } of loads) {
    // A point at a seat center and its reaction act at the same station.
    const at = Math.abs(station - start) <= epsilon ? start
      : Math.abs(station - end) <= epsilon ? end : station;
    total += force;
    momentAtStart += force * (at - start);
    add(at, -force);
  }
  const farForce = momentAtStart / (end - start);
  const nearForce = total - farForce;
  add(start, nearForce);
  add(end, farForce);
  if (uniform) {
    add(0, 0);
    add(length, 0);
  }
  const stations = [...actions.keys()].sort((a, b) => a - b);
  let shear = 0;
  let moment = 0;
  let peakShear = 0;
  let peakMoment = 0;
  const regions = stations.slice(0, -1).map((from, i) => {
    const to = stations[i + 1];
    const dx = to - from;
    shear += actions.get(from)!;
    const region = { from, to, shear, moment };
    if (uniform && shear > 0 && shear < uniform * dx)
      peakMoment = Math.max(peakMoment, Math.abs(moment + shear ** 2 / (2 * uniform)));
    moment += shear * dx - uniform * dx ** 2 / 2;
    peakMoment = Math.max(peakMoment, Math.abs(moment));
    peakShear = Math.max(peakShear, Math.abs(shear), Math.abs(shear - uniform * dx));
    shear -= uniform * dx;
    return region;
  });
  return { regions, total, nearForce, farForce, peakShear, peakMoment: peakMoment / 12 };
}

export function receiverPointLoadEffects(start: number, end: number, loads: FloorBeamPointLoad[],
  memberLength = 0, weightPlf = 0): Omit<ReturnType<typeof loadRegions>, "regions"> & { bounds?: ReactionBounds } {
  const fixed = loads.filter((load) => !varies(load));
  const { regions: _, ...effects } = loadRegions(start, end, fixed, memberLength, weightPlf / 12);
  const ranged = loads.filter(varies);
  if (!ranged.length) return effects;

  // A signed reaction can vary in force and location. Bound each seat by the
  // corner products of those intervals and superpose the independent bounds.
  const span = end - start;
  const bounds: ReactionBounds = { nearMin: effects.nearForce, farMin: effects.farForce };
  for (const { force, minimumForce = force, station, stationRange } of ranged) {
    const [first, last] = stationRange ?? [station, station];
    const left = Math.max(0, first - start);
    const right = Math.min(span, last - start);
    const near = [minimumForce * (span - left), minimumForce * (span - right), force * (span - left), force * (span - right)];
    const far = [minimumForce * left, minimumForce * right, force * left, force * right];
    const maxMagnitude = Math.max(Math.abs(minimumForce), Math.abs(force));
    const nearestMidspan = Math.max(left, Math.min(right, span / 2));
    effects.total += force;
    effects.nearForce += Math.max(...near) / span;
    effects.farForce += Math.max(...far) / span;
    bounds.nearMin += Math.min(...near) / span;
    bounds.farMin += Math.min(...far) / span;
    effects.peakShear += maxMagnitude * Math.max(span - left, right) / span;
    effects.peakMoment += maxMagnitude * nearestMidspan * (span - nearestMidspan) / span / 12;
  }
  return { ...effects, bounds };
}

export type FloorBeamSectionStations = { length: number; start: number; middle?: number; end: number };

export function floorReceiverEffects({ start, middle, end, length }: FloorBeamSectionStations,
  points: FloorBeamPointLoad[], weightPlf = 0): ReturnType<typeof receiverPointLoadEffects> & {
  continuous?: ReturnType<typeof continuousBeamEffects>;
} {
  if (middle === undefined) return receiverPointLoadEffects(start, end, points, length, weightPlf);
  const continuous = continuousBeamEffects(length, [start, middle, end], points, weightPlf);
  return { continuous, total: points.reduce((total, { force }) => total + force, length * weightPlf / 12),
    peakShear: continuous.shear, peakMoment: Math.max(continuous.positive, continuous.negative) / 12,
    nearForce: continuous.reactions[0].force, farForce: continuous.reactions[2].force };
}

export function receiverSeatReaction(effects: ReturnType<typeof floorReceiverEffects>, index: number) {
  const continuous = effects.continuous?.reactions[index];
  if (continuous) return continuous;
  return { force: index ? effects.farForce : effects.nearForce,
    minimumForce: effects.bounds && (index ? effects.bounds.farMin : effects.bounds.nearMin) };
}

export function receiverEffectsNeedUplift(effects: ReturnType<typeof floorReceiverEffects>) {
  return effects.continuous ? effects.continuous.reactions.some(({ minimumForce }) => minimumForce < -epsilon)
    : Math.min(effects.bounds?.nearMin ?? effects.nearForce, effects.bounds?.farMin ?? effects.farForce) < -epsilon;
}
export function receiverSeatName(index: number, count: number) {
  return index === 0 ? "Start" : index === count - 1 ? "Far" : "Middle";
}

/** Peak absolute flexural deflection between the seat centers under live point loads. */
export function floorBeamLiveDeflection(start: number, end: number, loads: FloorBeamPointLoad[], rigidity: number) {
  const fixed = loads.filter((load) => !varies(load));
  const { regions } = loadRegions(start, end, fixed, 0, 0);
  // Work in EI-scaled displacement and slope. Integration constants are
  // chosen to make displacement zero at the centers of both supports.
  let slope = 0;
  let displacement = 0;
  const spanRegions = regions.filter(({ from, to }) => from >= start && to <= end).map((region) => {
    const { from, to, shear, moment } = region;
    const dx = to - from;
    const initial = { ...region, slope, displacement };
    displacement += slope * dx + moment * dx ** 2 / 2 + shear * dx ** 3 / 6;
    slope += moment * dx + shear * dx ** 2 / 2;
    return initial;
  });
  const slopeCorrection = displacement / (end - start);
  let peak = 0;
  for (const { from, to, moment, shear, slope, displacement } of spanRegions) {
    const dx = to - from;
    const initialSlope = slope - slopeCorrection;
    // Slope is quadratic over a point-load interval. Split at its turning
    // point so each subinterval contains at most one slope sign change.
    const turn = shear ? -moment / shear : 0;
    const stops = turn > 0 && turn < dx ? [0, turn, dx] : [0, dx];
    const slopeAt = (x: number) => initialSlope + moment * x + shear * x ** 2 / 2;
    const magnitude = (x: number) => Math.abs(displacement - slopeCorrection * (from - start) +
      initialSlope * x + moment * x ** 2 / 2 + shear * x ** 3 / 6);
    for (const [i, low] of stops.slice(0, -1).entries()) {
      const high = stops[i + 1];
      peak = Math.max(peak, magnitude(low), magnitude(high));
      if (slopeAt(low) * slopeAt(high) >= 0) continue;
      let a = low, b = high;
      const increasing = slopeAt(high) > slopeAt(low);
      for (let step = 0; step < 45; step++) {
        const x = (a + b) / 2;
        if ((slopeAt(x) < 0) === increasing) a = x;
        else b = x;
      }
      peak = Math.max(peak, magnitude((a + b) / 2));
    }
  }
  // A centered point load gives the maximum flexural displacement over all
  // interior positions of that load on a simply supported span.
  const movingForce = loads.filter(varies).reduce((total, { force, minimumForce = force }) =>
    total + Math.max(Math.abs(force), Math.abs(minimumForce)), 0);
  return (peak + movingForce * (end - start) ** 3 / 48) / rigidity;
}
