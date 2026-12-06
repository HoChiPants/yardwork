import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { floorJoistReference } from "./floorJoistReference";
import { homeDepotFraming } from "./homeDepotFramingReference";
import { homeDepotTreatedLumber } from "./homeDepotTreatedLumber";
import { formatPreciseInches as dim } from "./measurement";
import { material, type MaterialId, type Piece, type V3 } from "./model";
import { saunaCeilingJoists } from "./saunaCeilingReference";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import type { JoistClearSpan } from "./subfloorJoists";
import { openingAxes, openingHalfSpans, pieceThroughOpenings } from "./throughOpenings";

export const floorJoistCutSource = floorJoistReference.code;
export const floorJoistCutScope =
  "2021 Seattle Residential Code R502.8 screens modeled cut dimensions. Verify the locally adopted requirements, the actual stock, remaining bearing and fastener locations before cutting. The joist load calculation still requires intact stock.";

const sawnStock = new Set<MaterialId>([
  "two-two", "stud", "stud-10", "stud-12", "two-six", "two-eight", "two-ten", "treated", "post", "four-four", "six-six", "lowes-syp-2x4-8",
  "lowes-syp-2x6", "lowes-treated-post-4x4-8", "hd-treated-4x4-8", "hd-treated-4x4-12",
  ...Object.values(homeDepotFraming).map(({ materialId }) => materialId),
  ...homeDepotTreatedLumber.map(({ materialId }) => materialId),
  ...saunaCeilingJoists.map(({ materialId }) => materialId),
]);
export const isSawnFramingStock = (id: MaterialId) => sawnStock.has(id);

export type JoistCutContext = { spans: readonly JoistClearSpan[]; moving: boolean };
type Status = "within" | "outside" | "review";
type Comparison = { state: Status; detail: string };
export type JoistCutReview = { state: Status; details: string[] };
type Bore = { title: string; station: number; height: number; radius: number };
type Notch = { title: string; start: number; end: number; low: number; high: number; depth: number; atEnd: boolean };

const compare = (ok: boolean, detail: string): Comparison => ({ state: ok ? "within" : "outside", detail });
const review = (detail: string): Comparison => ({ state: "review", detail });
const max = (actual: number, limit: number, label: string) =>
  compare(actual <= limit + epsilon, `${label} ${dim(actual)} · maximum ${dim(limit)}.`);
const clearance = (gap: number, label: string) =>
  compare(gap >= 2 - epsilon, `${label} ${dim(gap)} · minimum 2 in.`);

export const joistCutStatusLabel: Record<Status, string> = {
  within: "Within modeled cut limits", outside: "Cut limit exceeded", review: "Cut needs more evidence",
};

export const joistCutHold = "Resolve the joist cut review before cutting.";

export function reviewJoistCuts(piece: Piece, { spans, moving }: JoistCutContext): JoistCutReview | undefined {
  const openings = pieceThroughOpenings(piece);
  if (!piece.cutPlanes.length && !openings.length) return;
  if (!isSawnFramingStock(piece.material)) return { state: "review", details: [
    "Confirm that this is solid sawn framing lumber. For engineered wood, use the manufacturer's detail or a design that specifically checks the alteration under R502.8.2.",
  ] };
  const frame = levelFloorMember(piece);
  if (!frame || moving) return { state: "review", details: ["Verify the joist's fixed orientation and installed bearing before applying the cut limits."] };

  const { length } = stockAxes(piece);
  const { long, depthAxis } = frame;
  const depth = piece.size[depthAxis];
  const basis: V3 = [0, 0, 0];
  basis[depthAxis] = 1;
  const up = Math.sign(rotate(basis, piece.rotation)[1]);
  const thickStock = Math.min(...material(piece.material).size) >= 3.5 - epsilon || frame.wide >= 3.5 - epsilon;
  const bores: Bore[] = [];
  const notches: Notch[] = [];
  const checks: Comparison[] = [];
  if (piece.cutPlanes.length) checks.push(review("Verify the profiled ends, retained bearing and distances to the cuts separately."));
  openings.forEach((opening, index) => {
    const axes = openingAxes(opening.axis);
    const along = axes.findIndex((axis) => axis === length);
    const vertical = axes.findIndex((axis) => axis === depthAxis);
    const number = index + 1 - ("spans" in opening ? piece.roundOpenings?.length ?? 0 : 0);
    if (along === -1 || vertical === -1) {
      checks.push(review(`Cut ${number} needs a separate check for its through-axis. The sheathing and bearing faces must remain supported.`));
      return;
    }
    const station = long / 2 + opening.center[along];
    const height = depth / 2 + up * opening.center[vertical];
    const half = openingHalfSpans(opening);
    if ("diameter" in opening) {
      const title = `Bore ${number} at ${dim(station)} from the start end`;
      const radius = opening.diameter / 2;
      bores.push({ title: `Bore ${number}`, station, height, radius });
      checks.push(max(opening.diameter, depth / 3, `${title} has diameter`),
        clearance(depth - height - radius, `Bore ${number} clearance to top`),
        clearance(height - radius, `Bore ${number} clearance to bottom`));
      if (station - radius <= epsilon || station + radius >= long - epsilon)
        checks.push(review(`Bore ${number} reaches the end of the blank. Verify the end cut and remaining bearing.`));
      return;
    }

    const low = Math.max(0, height - half[vertical]);
    const high = Math.min(depth, height + half[vertical]);
    const start = Math.max(0, station - half[along]);
    const end = Math.min(long, station + half[along]);
    const bottom = low <= epsilon;
    const top = high >= depth - epsilon;
    if (bottom === top || end - start <= epsilon || high - low <= epsilon) {
      checks.push(review(`Rectangular cut ${number} needs a separate check. An edge notch must remove stock from exactly one of the top and bottom edges.`));
      return;
    }
    const atEnd = start <= epsilon || end >= long - epsilon;
    const title = `${top ? "Top" : "Bottom"} ${atEnd ? "end notch" : "notch"} ${number}`;
    notches.push({ title, start, end, low, high, depth: high - low, atEnd });
  });

  for (const { title, start, end, depth: removed, atEnd } of notches) {
    const location = `${title} from ${dim(start)} to ${dim(end)} along the stock`;
    checks.push(max(removed, depth / (atEnd ? 4 : 6), `${location} has depth`));
    if (atEnd) {
      checks.push(review(`${title} reaches a member end. Verify the retained bearing and hanger or rim attachment detail.`));
      continue;
    }
    checks.push(max(end - start, depth / 3, `${title} length`));
    const inMiddle = spans.some((span) => {
      const third = (span.end - span.start) / 3;
      return end > span.start + third + epsilon && start < span.end - third - epsilon;
    });
    if (inMiddle) checks.push(compare(false, `${title} enters the middle third of a modeled clear span.`));
    else if (spans.length !== 1 || start < spans[0].start - epsilon || end > spans[0].end + epsilon)
      checks.push(review(`Verify ${title.toLowerCase()} against the supported spans and bearing zones before cutting.`));
    else checks.push(compare(true, `${title} lies in an outer third of the modeled clear span.`));
    if (thickStock) checks.push(review(`${title} is on nominal 4 in or thicker stock. Verify the tension face. That face may only be notched at a member end.`));
  }

  bores.forEach((bore, i) => {
    for (const other of bores.slice(i + 1)) {
      const gap = Math.hypot(bore.station - other.station, bore.height - other.height) - bore.radius - other.radius;
      checks.push(clearance(gap, `${bore.title} to ${other.title.toLowerCase()} edge clearance`));
    }
    for (const { title, start, end, low, high } of notches) {
      const gap = Math.hypot(Math.max(0, start - bore.station, bore.station - end),
        Math.max(0, low - bore.height, bore.height - high)) - bore.radius;
      checks.push(clearance(gap, `${bore.title} to ${title.toLowerCase()} edge clearance`));
    }
  });
  const outside = checks.filter(({ state }) => state === "outside");
  const pending = checks.filter(({ state }) => state === "review");
  return {
    state: outside.length ? "outside" : pending.length ? "review" : "within",
    details: [...outside, ...pending, ...checks.filter(({ state }) => state === "within")].map(({ detail }) => detail),
  };
}
