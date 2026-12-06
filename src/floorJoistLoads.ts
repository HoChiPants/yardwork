import type { FloorHangerCapacityReview } from "./floorHangerPlans";
import type { SubfloorJoistLoad } from "./subfloorSchema";

export const floorJoistLoadSource = "https://engineering.purdue.edu/~ce371/Docs/Newmark_calculating%20deflections%20moments%20buckling%20loads_1942.pdf";
export const continuousJoistSource = "https://concrete.ethz.ch/assets/asc/supplementary-documents/asc-info-forcemethod_v3.pdf";

export const floorJoistLoadScope =
  "Estimates vertical demand from the recorded floor load, wall reactions and backing blocks. A continuous sawn joist on three wood seats assumes a constant section and level supports that remain in contact. Occupancy live loads can act on either span or both spans, and backing live loads vary independently by block. Verify settlement, member strength, restraint and the receiving structure.";

type Bearing = { kind: "wood-seat"; supportId: string; station: number; area: number };
type Hanger = { kind: "hanger"; supportId: string; station: number; sectionId: string; model: string; capacity: FloorHangerCapacityReview };
export type JoistSupport = Bearing | Hanger;
export type JoistPointLoad = ({ wallId: string } | { backingBlockId: string }) & { station: number; deadLbf: number; liveLbf: number };
export type JoistWallLineLoad = { wallId: string; start: number; end: number; deadPlf: number; livePlf: number };
type JoistReaction = JoistSupport & {
  position: "start" | "interior" | "far";
  force: number;
  minimumForce?: number;
  deadForce?: number;
  pressure: number | null;
};
export type FloorJoistDemand = {
  total: number;
  lineLoad: number;
  peakMoment: number;
  ends: JoistReaction[];
  wallPoints?: JoistPointLoad[];
  wallLines?: JoistWallLineLoad[];
  wallUplift?: true;
  continuous?: {
    patterns: ReturnType<typeof continuousJoistPatterns>;
    uplift: boolean;
  };
};

export function uniformJoistReactions(lengthIn: number, startIn: number, endIn: number, loadPerInch: number) {
  const total = loadPerInch * lengthIn;
  const farForce = total * (lengthIn / 2 - startIn) / (endIn - startIn);
  return [total - farForce, farForce] as const;
}

export function floorJoistDemand(lengthIn: number, start: JoistSupport, end: JoistSupport, load: SubfloorJoistLoad): FloorJoistDemand {
  // Summing moments about the start reaction retains the small loads outboard of unequal seat centers.
  const loadPerInch = (load.livePsf + load.deadPsf) * (load.widthIn / 12) / 12;
  const total = loadPerInch * lengthIn;
  const [nearForce, farForce] = uniformJoistReactions(lengthIn, start.station, end.station, loadPerInch);
  const midStation = Math.max(start.station, Math.min(end.station, nearForce / loadPerInch));
  const momentAt = (x: number) => nearForce * (x - start.station) - loadPerInch * x ** 2 / 2;
  const peakMoment = Math.max(...[start.station, midStation, end.station].map((x) => Math.abs(momentAt(x)))) / 12;
  const forces = [nearForce, farForce] as const;
  return {
    total,
    lineLoad: loadPerInch * 12,
    peakMoment,
    ends: [start, end].map((support, i) => ({
      ...support,
      position: i === 0 ? "start" : "far",
      force: forces[i],
      pressure: support.kind === "wood-seat" ? forces[i] / support.area : null,
    })),
  };
}

type Stations = [number, number, number];
type ReactionPattern = { label: string; reactions: Stations; leftLoad: number; rightLoad: number; peakMoment: number; middleMoment: number };

/** Constant EI, three unyielding supports with free end rotations. Loads split at the middle seat center. */
function twoSpanEffects(length: number, [start, middle, end]: Stations, leftLoad: number, rightLoad: number) {
  const span = end - start;
  const right = (middle - start) / span;
  const left = 1 - right;
  const total = middle * leftLoad + (length - middle) * rightLoad;
  const outerFar = (middle * leftLoad * (middle / 2 - start) +
    (length - middle) * rightLoad * ((middle + length) / 2 - start)) / span;
  const outerNear = total - outerFar;
  const positive = (x: number) => Math.max(0, x);
  const loadMoment = (x: number) => (leftLoad * x ** 2 + (rightLoad - leftLoad) * positive(x - middle) ** 2) / 2;
  const unitMoment = (x: number) => left * (x - start) - positive(x - middle);
  let flexibility = 0;
  let deflection = 0;
  // Release the middle seat. The unit-load moment is piecewise linear and
  // the real load moment is quadratic, so two Gauss points integrate each span exactly.
  for (const [a, b] of [[start, middle], [middle, end]]) {
    const half = (b - a) / 2;
    for (const sign of [-1, 1]) {
      const x = (a + b) / 2 + sign * half / Math.sqrt(3);
      const unit = unitMoment(x);
      deflection += (outerNear * (x - start) - loadMoment(x)) * unit * half;
      flexibility += unit ** 2 * half;
    }
  }
  const center = deflection / flexibility;
  const reactions: Stations = [outerNear - left * center, center, outerFar - right * center];
  const momentAt = (x: number) => reactions[0] * positive(x - start) + center * positive(x - middle) +
    reactions[2] * positive(x - end) - loadMoment(x);
  const nearShear = reactions[0] - leftLoad * start;
  const farShear = reactions[0] + center - leftLoad * middle;
  const maxima = [start, middle, end];
  for (const [x, stop, shear, load] of [[start, middle, nearShear, leftLoad], [middle, end, farShear, rightLoad]]) {
    if (load > 0 && shear > 0 && shear < load * (stop - x)) maxima.push(x + shear / load);
  }
  return { reactions, peakMoment: Math.max(...maxima.map((x) => Math.abs(momentAt(x)))) / 12,
    middleMoment: momentAt(middle) / 12 };
}

export function continuousJoistPatterns(length: number, stations: Stations, load: SubfloorJoistLoad): ReactionPattern[] {
  const dead = load.deadPsf * load.widthIn / 144;
  const live = load.livePsf * load.widthIn / 144;
  const patterns = [{ label: "Dead only", left: dead, right: dead }];
  if (live > 0) patterns.push({ label: "Live on both spans", left: dead + live, right: dead + live },
    { label: "Live on start span", left: dead + live, right: dead },
    { label: "Live on far span", left: dead, right: dead + live });
  return patterns.map(({ label, left, right }) => ({ label, leftLoad: left, rightLoad: right, ...twoSpanEffects(length, stations, left, right) }));
}

export function continuousJoistDemand(length: number, supports: [Bearing, Bearing, Bearing], load: SubfloorJoistLoad): FloorJoistDemand {
  const patterns = continuousJoistPatterns(length, [supports[0].station, supports[1].station, supports[2].station], load);
  const positions = ["start", "interior", "far"] as const;
  const ends = supports.map((support, index) => {
    const forces = patterns.map(({ reactions }) => reactions[index]);
    const force = Math.max(...forces);
    return { ...support, position: positions[index], force, minimumForce: Math.min(...forces),
      deadForce: patterns[0].reactions[index], pressure: Math.max(0, force) / support.area };
  });
  const lineLoad = (load.deadPsf + load.livePsf) * load.widthIn / 12;
  return { total: lineLoad * length / 12, lineLoad, peakMoment: Math.max(...patterns.map(({ peakMoment }) => peakMoment)), ends,
    continuous: { patterns, uplift: ends.some(({ minimumForce }) => minimumForce < -0.00001) } };
}
