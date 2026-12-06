import type { V3 } from "./model";
import { formatPreciseInches } from "./measurement";
import { sdwsLateralSpacing } from "./sdwsFramingReference";

const tolerance = 1e-6;
const dot = (a: V3, b: V3) => a.reduce((sum, component, i) => sum + component * b[i], 0);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function stations(values: number[]) {
  const groups: number[] = [];
  for (const value of [...values].sort((a, b) => a - b)) {
    if (!groups.length || value - groups.at(-1)! > tolerance) groups.push(value);
  }
  return { values: groups, indices: values.map((value) => groups.findIndex((station) => Math.abs(value - station) <= tolerance)),
    spacing: groups.length > 1 ? Math.min(...groups.slice(1).map((value, i) => value - groups[i])) : Infinity };
}

export function sdwsGroupGeometry(points: V3[], grain: V3, drive: V3) {
  const origin = points[0];
  if (!origin) return;
  const crossGrain = cross(drive, grain);
  const offsets = points.map((point) => point.map((value, i) => value - origin[i]) as V3);
  const along = stations(offsets.map((point) => dot(point, grain)));
  const across = stations(offsets.map((point) => dot(point, crossGrain)));
  const occupied = new Set(along.indices.map((index, i) => `${index}/${across.indices[i]}`));
  if (occupied.size !== points.length) return;
  return { along, across };
}

type MemberGeometry = NonNullable<ReturnType<typeof sdwsGroupGeometry>>;
type Stagger = { along: number; between: number };

export function sdwsLateralLayout(geometry: MemberGeometry, direction: "parallel" | "perpendicular") {
  const [along, across] = direction === "parallel" ? [geometry.along, geometry.across] : [geometry.across, geometry.along];
  const rows = across.values.map((): number[] => []);
  across.indices.forEach((row, screw) => rows[row].push(along.values[along.indices[screw]]));
  const inRow = Math.min(...rows.map((points) => stations(points).spacing));
  let stagger: Stagger | undefined;

  // Figure 20 measures a stagger in both projections. Check every pair of close rows,
  // including nonadjacent rows, for screws that line up too closely along the load.
  for (const [i, row] of rows.entries()) {
    for (let j = i + 1; j < rows.length; j++) {
      const between = across.values[j] - across.values[i];
      if (between >= sdwsLateralSpacing.betweenRows - tolerance) break;
      const offset = Math.min(...row.flatMap((a) => rows[j].map((b) => Math.abs(a - b))));
      stagger = { along: Math.min(offset, stagger?.along ?? Infinity), between: Math.min(between, stagger?.between ?? Infinity) };
    }
  }
  return {
    inRow, inRowShort: inRow < sdwsLateralSpacing.inRow - tolerance, stagger,
    staggerShort: !!stagger && Math.min(stagger.along, stagger.between) < sdwsLateralSpacing.stagger - tolerance,
    multipleRows: rows.length > 1,
  };
}

export function sdwsStaggerLine({ along, between }: Stagger) {
  return `minimum stagger · ${formatPreciseInches(along)} along the load · ${formatPreciseInches(between)} between rows.`;
}

export const sdwsStaggerRequirement = "Rows closer than 1 in need at least 7/16 in of offset along the load and 7/16 in between rows (ER-192 Table 26 and Figure 20).";
