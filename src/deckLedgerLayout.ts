import type { DeckLedgerInput } from "./deckLedgerSchema";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";

export type LedgerGeometry = {
  bandId: string;
  lengthIn: number;
  depthIn: number;
  widthIn: number;
  bandDepthIn: number;
  bandWidthIn: number;
  bandStartIn: number;
  bandEndIn: number;
  bandTopFromLedgerIn: number;
  gapIn: number;
};

type Method = Pick<DeckLedgerInput, "method" | "sheathing">;
type Layout = Pick<DeckLedgerInput, "upperFromTopIn" | "lowerFromTopIn" | "fasteners">;
const lag = [30, 23, 18, 15, 13, 11, 10];
const boltHalf = [36, 36, 34, 29, 24, 21, 19];
const boltOne = [36, 36, 29, 24, 21, 18, 16];

export function deckLedgerSpacing(spanIn: number, method: Method, gap: number) {
  if (spanIn <= 0 || spanIn > 216 + epsilon || gap < 0 || gap > 1 + epsilon) return;
  if (method.sheathing === "direct" ? gap > epsilon : gap <= epsilon) return;
  if (method.method === "lag" && (gap > 0.5 + epsilon || method.sheathing === "other-bolt")) return;
  const values = method.method === "lag" ? lag : gap > 0.5 + epsilon || method.sheathing === "other-bolt" ? boltOne : boltHalf;
  // The first entry covers spans through 6 ft. Interpolate down to the
  // next entry only within the remaining table range.
  const position = Math.max(0, Math.min(6, (spanIn - 72) / 24));
  const index = Math.floor(position);
  return values[index] + (position - index) * ((values[index + 1] ?? values[index]) - values[index]);
}

const close = (a: number, b: number) => Math.abs(a - b) <= epsilon;
const ceilSixteenth = (value: number) => Math.ceil((value - epsilon) * 16) / 16;
const floorSixteenth = (value: number) => Math.floor((value + epsilon) * 16) / 16;
const isTwoByEightPair = ({ depthIn, widthIn, bandDepthIn, bandWidthIn }: LedgerGeometry) =>
  close(depthIn, 7.25) && close(widthIn, 1.5) && close(bandDepthIn, 7.25) && close(bandWidthIn, 1.5);

function limits(geometry: LedgerGeometry, method: Method, lagSpacing: boolean) {
  const { lengthIn, depthIn, bandDepthIn, bandStartIn, bandEndIn, bandTopFromLedgerIn } = geometry;
  const narrow = isTwoByEightPair(geometry) && (method.method === "lag" || lagSpacing);
  return {
    minTop: Math.max(2, bandTopFromLedgerIn + 0.75),
    maxBottom: Math.min(depthIn - 0.75, bandTopFromLedgerIn + bandDepthIn - 2),
    minLower: narrow ? 4.5 : 5.5 + (depthIn - 7.25) / 2,
    left: Math.max(2, bandStartIn + 2),
    right: Math.min(lengthIn - 2, bandEndIn - 2),
    maxLeft: Math.min(5, bandStartIn + 5),
    minRight: Math.max(lengthIn - 5, bandEndIn - 5),
  };
}

export function reviewDeckLedgerLayout(geometry: LedgerGeometry, spanIn: number, method: Method, layout: Layout) {
  const tableSpacing = deckLedgerSpacing(spanIn, method, geometry.gapIn);
  if (tableSpacing === undefined) return { issues: ["Use a table-supported joist span, sheathing and fastener combination."] };
  const lagSpacing = deckLedgerSpacing(spanIn, { ...method, method: "lag" }, geometry.gapIn);
  const reducedRow = method.method === "bolt" && isTwoByEightPair(geometry)
    && layout.lowerFromTopIn < 5.5 - epsilon && lagSpacing !== undefined;
  const spacing = reducedRow ? lagSpacing! : tableSpacing;
  const bounds = limits(geometry, method, reducedRow);
  const { upperFromTopIn: upper, lowerFromTopIn: lower } = layout;
  const rows = [...layout.fasteners].sort((a, b) => a.atIn - b.atIn);
  const first = rows[0].atIn, last = rows[rows.length - 1].atIn;
  const intervals = rows.slice(1).map(({ atIn }, i) => atIn - rows[i].atIn);
  const widest = Math.max(...intervals);
  const issues = [
    upper < bounds.minTop - epsilon || lower > bounds.maxBottom + epsilon ? "The rows miss a top or bottom edge clearance at the ledger or band." : undefined,
    lower < bounds.minLower - epsilon ? `Place the lower row at least ${bounds.minLower} in below the ledger top.` : undefined,
    lower - upper < 1.625 - epsilon || lower - upper > 5 + epsilon ? "Separate the two rows vertically by 1⅝ to 5 in." : undefined,
    first < bounds.left - epsilon || first > bounds.maxLeft + epsilon || last > bounds.right + epsilon || last < bounds.minRight - epsilon
      ? "The outer fasteners must meet the 2 to 5 in end distances at the ledger and band for this 2021 reference." : undefined,
    intervals.some((distance, i) => distance <= epsilon || rows[i].row === rows[i + 1].row)
      ? "Stagger the fasteners between the two rows at distinct positions along the ledger." : undefined,
    widest > spacing + epsilon ? "The widest on-center interval exceeds the applicable table spacing." : undefined,
  ].filter((issue): issue is string => !!issue);
  return { issues, tableSpacing, spacing, widest, reducedRow };
}

export function proposeDeckLedgerLayout(geometry: LedgerGeometry, spanIn: number, method: Method): Layout | undefined {
  const tableSpacing = deckLedgerSpacing(spanIn, method, geometry.gapIn);
  if (tableSpacing === undefined) return;
  const reducedSpacing = method.method === "bolt" && isTwoByEightPair(geometry)
    ? deckLedgerSpacing(spanIn, { ...method, method: "lag" }, geometry.gapIn) : undefined;
  for (const spacing of [tableSpacing, ...(reducedSpacing === undefined ? [] : [reducedSpacing])]) {
    const bounds = limits(geometry, method, spacing === reducedSpacing);
    const left = ceilSixteenth(bounds.left);
    const right = floorSixteenth(bounds.right);
    if (left > bounds.maxLeft + epsilon || right < bounds.minRight - epsilon || right <= left) return;
    const lower = ceilSixteenth(Math.max(bounds.minLower, bounds.minTop + 1.625));
    const upper = ceilSixteenth(Math.max(bounds.minTop, lower - 5));
    if (lower > bounds.maxBottom + epsilon || lower - upper < 1.625 - epsilon) continue;
    const intervals = Math.ceil((right - left) / floorSixteenth(spacing));
    const fasteners = Array.from({ length: intervals + 1 }, (_, i) => ({
      atIn: left + floorSixteenth((right - left) * i / intervals),
      row: i % 2 ? "lower" as const : "upper" as const,
    }));
    const layout = { upperFromTopIn: upper, lowerFromTopIn: lower, fasteners };
    if (!reviewDeckLedgerLayout(geometry, spanIn, method, layout).issues.length) return layout;
  }
}
