import { Euler, Line3, Quaternion, Vector3 } from "three";
import type { V3 } from "./model";
import { rotate } from "./spatial";
import { prepareCollisionBox, solidOverlap, solidSegmentRanges, type CollisionSolid } from "./solidCollision";

export const roughInTrades = { electrical: "Electrical", plumbing: "Plumbing", hvac: "HVAC" } as const;
export type RoughInTrade = keyof typeof roughInTrades;

// All dimensions are in project inches. Rotations are the model's XYZ Euler radians.
// Diameter adds a conservative rectangular envelope to each straight span.
export type RoughInGeometry =
  | { kind: "point"; position: V3 }
  | { kind: "centerline"; points: readonly V3[]; diameter?: number }
  | { kind: "box"; center: V3; size: V3; rotation?: V3; role?: "occupied" | "clearance" };

export type RoughInFinding = {
  id: string;
  severity: "conflict" | "unresolved" | "info";
  title: string;
  detail: string;
  partIds?: readonly string[];
  point?: V3;
};

export type RoughInRecord = {
  id: string;
  trade: RoughInTrade;
  label: string;
  reference?: boolean;
  geometry: readonly RoughInGeometry[];
  partIds: readonly string[];
  sectionIds: readonly string[];
  findings: readonly RoughInFinding[];
};

export type RoughInReviewFinding = RoughInFinding & {
  /** Keys from roughInKey. The first record is the primary focus. */
  routeKeys: readonly string[];
};

export type RoughInFocus = { routeKeys: readonly string[]; findingId?: string };

export const roughInKey = ({ trade, id }: Pick<RoughInRecord, "trade" | "id">) => `${trade}:${id}`;

export type RoughInBounds = { min: V3; max: V3 };
type Segment = { start: V3; end: V3; length: number };
type Volume = { solid: CollisionSolid };
type Probe = (Volume | Segment) & { bounds: RoughInBounds };

export function roughInBounds(points: readonly V3[]): RoughInBounds {
  return {
    min: [0, 1, 2].map((axis) => Math.min(...points.map((point) => point[axis]))) as V3,
    max: [0, 1, 2].map((axis) => Math.max(...points.map((point) => point[axis]))) as V3,
  };
}

const axis = new Vector3(1, 0, 0);
const epsilon = 1e-5;
export function roughInSpanBoxes(points: readonly V3[], diameter: number) {
  return points.slice(1).flatMap((end, index) => {
    const start = new Vector3(...points[index]);
    const delta = new Vector3(...end).sub(start);
    const length = delta.length();
    if (length <= epsilon) return [];
    return [{
      size: [length, diameter, diameter] as V3,
      center: start.addScaledVector(delta, 0.5).toArray(),
      rotation: new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(axis, delta.normalize())).toArray().slice(0, 3) as V3,
    }];
  });
}

export function roughInGeometryBounds(geometry: RoughInGeometry): RoughInBounds {
  if (geometry.kind === "point") return { min: geometry.position, max: geometry.position };
  if (geometry.kind === "centerline") {
    const spans = geometry.diameter && roughInSpanBoxes(geometry.points, geometry.diameter);
    return spans && spans.length
      ? roughInBounds(spans.flatMap((box) => {
        const { min, max } = roughInGeometryBounds({ kind: "box", ...box });
        return [min, max];
      }))
      : roughInBounds(geometry.points);
  }
  const padding = geometry.size.reduce<V3>((extent, size, axis) => {
    const vector: V3 = [0, 0, 0];
    vector[axis] = size / 2;
    return rotate(vector, geometry.rotation ?? [0, 0, 0]).map((value, i) => extent[i] + Math.abs(value)) as V3;
  }, [0, 0, 0]);
  return {
    min: geometry.center.map((value, i) => value - padding[i]) as V3,
    max: geometry.center.map((value, i) => value + padding[i]) as V3,
  };
}

export function roughInBoundsTouch(a: RoughInBounds, b: RoughInBounds) {
  return a.min.every((value, i) => value <= b.max[i] + epsilon && a.max[i] + epsilon >= b.min[i]);
}

function boxProbe({ size, center, rotation }: { size: V3; center: V3; rotation?: V3 }): Probe {
  const solid = prepareCollisionBox(size, center, rotation ?? [0, 0, 0]);
  return { solid, bounds: solid.bounds };
}

export function roughInProbes(geometry: RoughInGeometry): Probe[] {
  if (geometry.kind === "point") return [];
  if (geometry.kind === "box") return [boxProbe(geometry)];
  if (geometry.diameter) return roughInSpanBoxes(geometry.points, geometry.diameter).map(boxProbe);
  return geometry.points.slice(1).flatMap((end, index) => {
    const start = geometry.points[index];
    const length = new Vector3(...start).distanceTo(new Vector3(...end));
    return length > epsilon ? [{ start, end, length, bounds: roughInBounds([start, end]) }] : [];
  });
}

export function roughInProbeHitsSolid(probe: Probe, solid: CollisionSolid) {
  return roughInBoundsTouch(probe.bounds, solid.bounds) && ("solid" in probe
    ? solidOverlap(probe.solid, solid, epsilon)
    : solidSegmentRanges(solid, probe.start, probe.end).some(([from, to]) => (to - from) * probe.length > epsilon));
}

/** Compare modeled occupancy across trades. Within-trade mates and disconnected
 * ends are checked by the owning adapter, which has the actual connection data. */
export function reviewRoughIn(records: readonly RoughInRecord[]): RoughInReviewFinding[] {
  const findings: RoughInReviewFinding[] = records.flatMap((record) => {
    const key = roughInKey(record);
    const findings: RoughInReviewFinding[] = record.findings.map((finding) => ({
      ...finding, id: JSON.stringify([key, finding.id]), routeKeys: [key],
    }));
    if (!record.geometry.length) findings.push({
      id: JSON.stringify([key, "shared-missing-geometry"]), routeKeys: [key], severity: "unresolved",
      title: `${record.label} · modeled geometry needed`, detail: "There is no modeled geometry to compare with other trades.",
      partIds: record.partIds,
    });
    return findings;
  });
  if (new Set(records.map(({ trade }) => trade)).size < 2) return findings;
  const entries = records.map((record) => ({
    record,
    key: roughInKey(record),
    probes: record.geometry.flatMap((geometry) => roughInProbes(geometry).map((probe) => ({
      ...probe, clearance: geometry.kind === "box" && geometry.role === "clearance",
    }))),
  }));
  for (const [index, a] of entries.entries()) {
    for (const b of entries.slice(index + 1)) {
      if (a.record.trade === b.record.trade) continue;
      let severity: RoughInFinding["severity"] | undefined;
      let detail = "";
      for (const first of a.probes) {
        for (const second of b.probes) {
          if (!roughInBoundsTouch(first.bounds, second.bounds)) continue;
          if ("solid" in first || "solid" in second) {
            const hit = "solid" in second ? roughInProbeHitsSolid(first, second.solid)
              : "solid" in first && roughInProbeHitsSolid(second, first.solid);
            if (!hit) continue;
            if (first.clearance || second.clearance) {
              severity ??= "unresolved";
              if (severity === "unresolved") detail = "A clearance envelope overlaps the other trade’s modeled route. Verify actual fit and clearance.";
            } else {
              severity = "conflict";
              detail = "solid" in first && "solid" in second
                ? "The modeled envelopes overlap. Verify clearances and revise the layout."
                : "A drawn centerline crosses the other trade’s modeled envelope. Verify both actual extents.";
            }
          } else if (!severity && new Line3(new Vector3(...first.start), new Vector3(...first.end))
            .distanceSqToLine3(new Line3(new Vector3(...second.start), new Vector3(...second.end))) <= epsilon ** 2) {
            severity = "unresolved";
            detail = "The drawn centerlines meet. Enter both actual extents to review fit.";
          }
        }
      }
      if (!severity) continue;
      const routeKeys = [a.key, b.key].sort();
      findings.push({
        id: JSON.stringify(["overlap", ...routeKeys]), severity,
        title: `${a.record.label} / ${b.record.label}`,
        detail,
        routeKeys,
        partIds: [...new Set([...a.record.partIds, ...b.record.partIds])],
      });
    }
  }
  return findings;
}
