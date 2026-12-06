import { continuousJoistPatterns, uniformJoistReactions, type FloorJoistDemand, type JoistPointLoad, type JoistWallLineLoad } from "./floorJoistLoads";
import type { SubfloorJoistLoad } from "./subfloorSchema";

export type JoistBearingStations = [number, number] | [number, number, number];

type Point = { station: number; force: number };
type Line = { start: number; end: number; intensity: number };
type LoadPattern = { label: string; reactions: readonly number[]; leftLoad: number; rightLoad: number; points?: Point[]; lines?: Line[] };
type BackingMode = { blocks: Set<string>; label: string };

function distributedPatterns(length: number, seats: JoistBearingStations, load: SubfloorJoistLoad): LoadPattern[] {
  if (seats.length === 3) return continuousJoistPatterns(length, seats, load);
  const lineLoad = (load.deadPsf + load.livePsf) * load.widthIn / 144;
  return [{ label: load.livePsf > 0 ? "Live on the span" : "Dead only",
    reactions: uniformJoistReactions(length, ...seats, lineLoad), leftLoad: lineLoad, rightLoad: lineLoad }];
}

export function pointReactions(seats: JoistBearingStations, { station, force }: Point): number[] {
  const start = seats[0], end = seats[seats.length - 1];
  const far = force * (station - start) / (end - start);
  const near = force - far;
  if (seats.length === 2) return [near, far];
  const middle = seats[1], span = end - start;
  const unitNear = (end - middle) / span;
  const critical = [...new Set([start, middle, end, ...(station > start && station < end ? [station] : [])])].sort((a, b) => a - b);
  let work = 0;
  // Both moment diagrams are linear between breakpoints. Simpson integration
  // is exact for their quadratic product.
  for (const [i, a] of critical.slice(0, -1).entries()) {
    const b = critical[i + 1];
    const product = (x: number) => (near * (x - start) - force * Math.max(0, x - station)) *
      (unitNear * (x - start) - Math.max(0, x - middle));
    work += (b - a) * (product(a) + 4 * product((a + b) / 2) + product(b)) / 6;
  }
  const arm = unitNear * (middle - start);
  const center = work / (arm ** 2 * span / 3);
  return [near - center * unitNear, center, far - center * (1 - unitNear)];
}

function lineReactions(seats: JoistBearingStations, { start, end, intensity }: Line) {
  const breaks = [start, ...seats.filter((seat) => seat > start && seat < end), end];
  const reactions = seats.map(() => 0);
  // A support influence line is at most cubic between bearing stations. Two
  // Gauss points per interval integrate it exactly under a uniform line load.
  for (const [i, low] of breaks.slice(0, -1).entries()) {
    const high = breaks[i + 1], half = (high - low) / 2, center = (high + low) / 2;
    for (const sign of [-1, 1]) {
      pointReactions(seats, { station: center + sign * half / Math.sqrt(3), force: intensity * half })
        .forEach((reaction, index) => { reactions[index] += reaction; });
    }
  }
  return reactions;
}

function loadPatterns(length: number, seats: JoistBearingStations, load: SubfloorJoistLoad,
  points: readonly JoistPointLoad[], lines: readonly JoistWallLineLoad[], backingModes: BackingMode[]) {
  const floor = distributedPatterns(length, seats, load);
  if (!points.length && !lines.length) return floor;
  if (seats.length === 2 && load.livePsf) floor.unshift(...distributedPatterns(length, seats, { ...load, livePsf: 0 }));
  const wallModes = points.some((point) => "wallId" in point && point.liveLbf !== 0) || lines.some(({ livePlf }) => livePlf !== 0) ? [false, true] : [false];
  return floor.flatMap((pattern): LoadPattern[] => wallModes.flatMap((wallLive) => backingModes.map((backingLive) => {
    const forces = points.map((point) => ({ station: point.station,
      force: point.deadLbf + (("backingBlockId" in point ? backingLive.blocks.has(point.backingBlockId) : wallLive) ? point.liveLbf : 0) }));
    const strips = lines.map(({ start, end, deadPlf, livePlf }) => ({ start, end, intensity: (deadPlf + (wallLive ? livePlf : 0)) / 12 }));
    const reactions = [...pattern.reactions];
    for (const force of forces) pointReactions(seats, force).forEach((reaction, index) => { reactions[index] += reaction; });
    for (const strip of strips) lineReactions(seats, strip).forEach((reaction, index) => { reactions[index] += reaction; });
    const floorLabel = (wallLive || backingLive.blocks.size) && pattern.label === "Dead only" ? "Floor dead only" : pattern.label;
    const label = [floorLabel,
      wallLive && "wall live load", backingLive.label].filter(Boolean).join(" + ");
    return { ...pattern, reactions, points: forces, lines: strips, label };
  })));
}

function elasticRegions(length: number, seats: JoistBearingStations,
  { reactions, leftLoad, rightLoad, points = [], lines = [] }: LoadPattern, extraStations: number[] = []) {
  const actions = new Map(seats.map((at, i) => [at, reactions[i]]));
  for (const { station, force } of points) actions.set(station, (actions.get(station) ?? 0) - force);
  const changes = new Map<number, number>();
  for (const { start, end, intensity } of lines) {
    changes.set(start, (changes.get(start) ?? 0) + intensity);
    changes.set(end, (changes.get(end) ?? 0) - intensity);
  }
  const stations = [...new Set([0, ...actions.keys(), ...changes.keys(), ...extraStations, length])].sort((a, b) => a - b);
  const split = seats.length === 3 ? seats[1] : length;
  let shear = 0, moment = 0, slope = 0, displacement = 0, wallLoad = 0;
  return stations.slice(0, -1).map((from, i) => {
    const to = stations[i + 1];
    const width = to - from;
    wallLoad += changes.get(from) ?? 0;
    const load = (from < split ? leftLoad : rightLoad) + wallLoad;
    shear += actions.get(from) ?? 0;
    const region = { from, to, width, load, shear, moment };
    // Integrate M = EI y'' with an arbitrary initial slope. The support chord
    // removes that arbitrary slope when computing displacement within a span.
    const rotation = slope;
    const start = displacement;
    const displacementAt = (x: number) => start + rotation * x + region.moment * x ** 2 / 2 + region.shear * x ** 3 / 6 - load * x ** 4 / 24;
    const slopeAt = (x: number) => rotation + region.moment * x + region.shear * x ** 2 / 2 - load * x ** 3 / 6;
    displacement = displacementAt(width);
    slope = slopeAt(width);
    moment += shear * width - load * width ** 2 / 2;
    shear -= load * width;
    return { ...region, slopeAt, displacementAt };
  });
}

function regionMomentExtremes({ width, moment, shear, load }: ReturnType<typeof elasticRegions>[number]) {
  const stations = [0, width];
  if (load > 0 && shear > 0 && shear < load * width) stations.push(shear / load);
  return stations.map((x) => moment + shear * x - load * x ** 2 / 2);
}

function peakSpanDisplacement(region: ReturnType<typeof elasticRegions>[number], chord: number, chordStart: number) {
  const { width, moment, shear, load, slopeAt, displacementAt } = region;
  const relativeSlope = (x: number) => slopeAt(x) - chord;
  const displacement = (x: number) => Math.abs(displacementAt(x) - chordStart - chord * x);
  // Points of zero bending moment split the deflection slope into monotonic intervals.
  const discriminant = shear ** 2 + 2 * load * moment;
  let turns = shear ? [-moment / shear] : [];
  if (load > 0) {
    const root = Math.sqrt(discriminant);
    const stable = shear + (shear >= 0 ? root : -root);
    turns = stable ? [stable / load, -2 * moment / stable] : [];
  }
  const stops = [0, ...turns.filter((x) => x > 0 && x < width).sort((a, b) => a - b), width];
  let peak = Math.max(...stops.map(displacement));
  for (const [i, start] of stops.slice(0, -1).entries()) {
    let low = start, high = stops[i + 1];
    const sign = Math.sign(relativeSlope(low));
    if (sign * Math.sign(relativeSlope(high)) >= 0) continue;
    for (let step = 0; step < 45; step++) {
      const mid = (low + high) / 2;
      if (relativeSlope(mid) * sign > 0) low = mid;
      else high = mid;
    }
    peak = Math.max(peak, displacement((low + high) / 2));
  }
  return peak;
}

function spanChord(start: number, end: number, regions: ReturnType<typeof elasticRegions>) {
  const group = regions.filter(({ from, to }) => from >= start && to <= end);
  const first = group[0].displacementAt(0), last = group[group.length - 1];
  const chord = (last.displacementAt(last.width) - first) / (end - start);
  return { group, first, chord };
}

function chordDisplacement(start: number, end: number, regions: ReturnType<typeof elasticRegions>, includeOverhangs = false) {
  const { group, first, chord } = spanChord(start, end, regions);
  return Math.max(...(includeOverhangs ? regions : group).map((region) =>
    peakSpanDisplacement(region, chord, first + chord * (region.from - start))));
}

type Cubic = [constant: number, linear: number, quadratic: number, cubic: number];
const cubicValue = ([a, b, c, d]: Cubic, x: number) => a + x * (b + x * (c + x * d));

function cubicSignChanges(coefficients: Cubic) {
  const scale = Math.max(...coefficients.map(Math.abs));
  if (!scale) return [];
  const normalized = coefficients.map((value) => value / scale) as Cubic;
  const [, b, c, d] = normalized;
  const aDerivative = 3 * d, bDerivative = 2 * c;
  const turns: number[] = [];
  if (aDerivative === 0) {
    if (bDerivative !== 0) turns.push(-b / bDerivative);
  } else {
    const discriminant = bDerivative ** 2 - 4 * aDerivative * b;
    if (discriminant >= 0) {
      const q = -(bDerivative + (bDerivative < 0 ? -1 : 1) * Math.sqrt(discriminant)) / 2;
      if (q) turns.push(q / aDerivative, b / q);
    }
  }
  const limits = [0, ...new Set(turns.filter((x) => x > 0 && x < 1))].sort((a, b) => a - b);
  limits.push(1);
  const roots: number[] = [];
  for (const [i, start] of limits.slice(0, -1).entries()) {
    let low = start, high = limits[i + 1];
    const sign = Math.sign(cubicValue(normalized, low));
    if (!sign && start > 0) roots.push(start);
    if (sign * Math.sign(cubicValue(normalized, high)) >= 0) continue;
    for (let step = 0; step < 45; step++) {
      const mid = (low + high) / 2;
      if (sign * cubicValue(normalized, mid) > 0) low = mid;
      else high = mid;
    }
    roots.push((low + high) / 2);
  }
  return roots;
}

function backingLiveModes(length: number, seats: JoistBearingStations, points: readonly JoistPointLoad[], includeDisplacement: boolean) {
  const loads = new Map<string, Point[]>();
  for (const point of points) if ("backingBlockId" in point && point.liveLbf !== 0) {
    const block = loads.get(point.backingBlockId) ?? [];
    block.push({ station: point.station, force: point.liveLbf });
    loads.set(point.backingBlockId, block);
  }
  const ids = [...loads.keys()];
  const modes = new Map<string, BackingMode>();
  function add(indices: number[]) {
    const key = indices.join(",");
    if (!modes.has(key)) modes.set(key, { blocks: new Set(indices.map((i) => ids[i])),
      label: indices.length === 0 ? "" : indices.length === ids.length ? "backing live load" : `backing live on ${indices.length} of ${ids.length} blocks` });
  }
  add([]);
  add(ids.map((_, i) => i));
  if (ids.length < 2) return [...modes.values()];

  // For a linear response, the largest and smallest values at each location
  // select the whole-block contributions of either sign. Only the sign changes
  // of their influence curves can change those selections.
  function addSigns(values: number[]) {
    add(values.flatMap((value, i) => value > 0 ? [i] : []));
    add(values.flatMap((value, i) => value < 0 ? [i] : []));
  }
  function addIntervals(cuts: number[], valuesAt: (x: number) => number[]) {
    const limits = [0, ...new Set(cuts), 1].sort((a, b) => a - b);
    for (const [i, start] of limits.slice(0, -1).entries()) {
      const end = limits[i + 1];
      if (end > start) addSigns(valuesAt((start + end) / 2));
    }
  }
  const stations = [...loads.values()].flatMap((block) => block.map(({ station }) => station));
  const responses = [...loads.values()].map((block) => {
    const reactions = seats.map(() => 0);
    for (const point of block) pointReactions(seats, point).forEach((force, i) => { reactions[i] += force; });
    const regions = elasticRegions(length, seats, { label: "", reactions, leftLoad: 0, rightLoad: 0, points: block }, stations);
    const chords = includeDisplacement ? seats.slice(1).map((end, i) => spanChord(seats[i], end, regions)) : [];
    return { reactions, regions, chords };
  });
  seats.forEach((_, i) => addSigns(responses.map(({ reactions }) => reactions[i])));
  for (const [i, region] of responses[0].regions.entries()) {
    const shear = responses.map(({ regions }) => regions[i].shear);
    addSigns(shear);
    const moments = responses.map(({ regions }, j) => ({ start: regions[i].moment, change: shear[j] * region.width }));
    addIntervals(moments.map(({ start, change }) => -start / change).filter((x) => x > 0 && x < 1),
      (x) => moments.map(({ start, change }) => start + change * x));

    const span = seats.findIndex((start, index) => region.from >= start && region.to <= seats[index + 1]);
    if (!includeDisplacement || span < 0) continue;
    const displacements = responses.map(({ regions, chords }): Cubic => {
      const { first, chord } = chords[span];
      const { from, width, displacementAt, slopeAt, moment, shear } = regions[i];
      return [displacementAt(0) - first - chord * (from - seats[span]), (slopeAt(0) - chord) * width,
        moment * width ** 2 / 2, shear * width ** 3 / 6];
    });
    addIntervals(displacements.flatMap(cubicSignChanges), (x) => displacements.map((curve) => cubicValue(curve, x)));
  }
  return [...modes.values()];
}

function spanDisplacements(seats: JoistBearingStations, regions: ReturnType<typeof elasticRegions>) {
  return seats.slice(1).map((end, index) => chordDisplacement(seats[index], end, regions));
}

function elasticSectionActions(regions: ReturnType<typeof elasticRegions>) {
  const moments = regions.flatMap(regionMomentExtremes);
  return {
    positive: Math.max(0, ...moments),
    negative: -Math.min(0, ...moments),
    shear: Math.max(...regions.map(({ shear, load, width }) => Math.max(Math.abs(shear), Math.abs(shear - load * width)))),
  };
}

export function elasticPointLoadEffects(length: number, seats: JoistBearingStations, points: Point[], intensity: number) {
  const reactions = lineReactions(seats, { start: 0, end: length, intensity });
  for (const point of points) pointReactions(seats, point).forEach((force, index) => { reactions[index] += force; });
  const regions = elasticRegions(length, seats, { label: "", reactions, leftLoad: intensity, rightLoad: intensity, points });
  return { reactions, ...elasticSectionActions(regions), deflections: spanDisplacements(seats, regions) };
}

/** Uses the supplied equilibrated reactions and includes overhangs in peak flexural displacement. */
export function elasticBearingPointEffects(length: number, seats: [number, number], points: Point[], reactions: [number, number]) {
  const regions = elasticRegions(length, seats, { label: "", reactions, leftLoad: 0, rightLoad: 0, points });
  return {
    ...elasticSectionActions(regions),
    deflection: chordDisplacement(seats[0], seats[1], regions, true),
  };
}

type Governing = { value: number; pattern: string };
const governing = (cases: Governing[]) => cases.reduce((max, row) => row.value > max.value ? row : max, cases[0]);

/** Elastic section actions (lbf, lbf·in) and EI-scaled live flexural deflection (lbf·in³). */
export function joistMemberDemand(length: number, seats: JoistBearingStations, load: SubfloorJoistLoad, points: JoistPointLoad[] = [], lines: JoistWallLineLoad[] = []) {
  const backing = backingLiveModes(length, seats, points, true);
  const strength = loadPatterns(length, seats, load, points, lines, backing).map((pattern) => {
    const regions = elasticRegions(length, seats, pattern);
    const moments = regions.flatMap(regionMomentExtremes);
    return { pattern: pattern.label.replace(/^Live/, "Dead plus live"), positive: Math.max(0, ...moments), negative: -Math.min(0, ...moments),
      shear: Math.max(...regions.map(({ shear, load, width }) => Math.max(Math.abs(shear), Math.abs(shear - load * width)))) };
  });
  const live = load.livePsf > 0 || points.some(({ liveLbf }) => liveLbf !== 0) || lines.some(({ livePlf }) => livePlf !== 0)
    ? loadPatterns(length, seats, { ...load, deadPsf: 0 }, points.map((point) => ({ ...point, deadLbf: 0 })),
      lines.map((line) => ({ ...line, deadPlf: 0 })), backing).map((pattern) => {
      const regions = elasticRegions(length, seats, pattern);
      const spans = spanDisplacements(seats, regions);
      return { pattern: pattern.label, spans };
    }) : [];
  return {
    positive: governing(strength.map(({ positive, pattern }) => ({ value: positive, pattern }))),
    negative: governing(strength.map(({ negative, pattern }) => ({ value: negative, pattern }))),
    shear: governing(strength.map(({ shear, pattern }) => ({ value: shear, pattern }))),
    liveDeflection: live.length ? seats.slice(1).map((end, i) => ({ ...governing(live.map(({ pattern, spans }) => ({ value: spans[i], pattern }))),
      span: end - seats[i] })) : [],
  };
}

export function addPartitionReactions(length: number, demand: FloorJoistDemand, load: SubfloorJoistLoad, points: JoistPointLoad[], lines: JoistWallLineLoad[] = []): FloorJoistDemand {
  const [start, middle, far] = demand.ends;
  const seats: JoistBearingStations = far ? [start.station, middle.station, far.station] : [start.station, middle.station];
  const patterns = loadPatterns(length, seats, load, points, lines, backingLiveModes(length, seats, points, false));
  const ends = demand.ends.map((end, index) => {
    const values = patterns.map(({ reactions }) => reactions[index]);
    const force = Math.max(...values);
    return { ...end, force, minimumForce: Math.min(...values), deadForce: patterns[0].reactions[index],
      pressure: end.kind === "wood-seat" ? Math.max(0, force) / end.area : null };
  });
  const peakMoment = Math.max(...patterns.flatMap((pattern) => elasticRegions(length, seats, pattern)
    .flatMap(regionMomentExtremes).map(Math.abs))) / 12;
  const uplift = ends.some(({ minimumForce }) => minimumForce < -0.00001);
  const wallTotal = points.reduce((sum, point) => sum + point.deadLbf + point.liveLbf, 0) +
    lines.reduce((sum, line) => sum + (line.deadPlf + line.livePlf) * (line.end - line.start) / 12, 0);
  return { ...demand, ends, peakMoment, total: demand.total + wallTotal,
    ...(points.length && { wallPoints: points }), ...(lines.length && { wallLines: lines }), ...(uplift && { wallUplift: true }),
    ...(demand.continuous && { continuous: { ...demand.continuous, uplift } }) };
}
