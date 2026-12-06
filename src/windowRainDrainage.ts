import { Vector3 } from "three";
import type { TestFace, TestGeometry } from "./designTestGeometry";
import type { Piece, Project } from "./model";
import { checkOpeningFlashing } from "./openingFlashing";

const tolerance = 0.001;
const aboveSill = 1 / 32;
const beyondOutlet = 1 / 4;
const down = new Vector3(0, -1, 0);

export type WindowRainOutlet = {
  left: Vector3;
  along: Vector3;
  outward: Vector3;
  width: number;
  bed: number;
  gaps: { from: number; to: number }[];
};

type DrainageOutcome = { kind: "ground" } | { kind: "part" | "blocked"; piece: Piece } | { kind: "between-gaps" };
export type WindowDrainageTrace = { sill: Piece; points: Vector3[]; outcome: DrainageOutcome };

export function passesWindowOutlet({ outcome }: WindowDrainageTrace) {
  return outcome.kind === "ground" || outcome.kind === "part";
}

export function windowRainOutlets(project: Project) {
  const bySill = new Map<string, WindowRainOutlet>();
  let unavailable = 0;
  for (const { members, measurements, signature } of project.openingFlashings ?? []) {
    if (measurements.unit !== "window") continue;
    try {
      const { frame, preview, bed, issues, interiorDirection } = checkOpeningFlashing(project, members, measurements);
      if (issues.length || frame.signature !== signature) {
        unavailable++;
        continue;
      }
      const left = new Vector3(...preview.apron[0]);
      const along = new Vector3(...preview.apron[3]).sub(left).normalize();
      const coordinate = (point: Vector3) => point.sub(left).dot(along);
      const gaps = preview.drainage.map(([start, end]) => {
        const a = coordinate(new Vector3(...start)), b = coordinate(new Vector3(...end));
        return { from: Math.min(a, b), to: Math.max(a, b) };
      });
      bySill.set(members.sill, {
        left, along, width: frame.width, bed, gaps, outward: new Vector3(...interiorDirection).negate(),
      });
    } catch {
      unavailable++;
    }
  }
  return { bySill, unavailable };
}

export function traceWindowDrainage(model: TestGeometry, outlet: WindowRainOutlet, landing: Vector3,
  face: TestFace): WindowDrainageTrace | undefined {
  if (face.normal.y < 0.999) return undefined;
  const offset = landing.clone().sub(outlet.left);
  const lateral = offset.dot(outlet.along);
  const inset = -offset.dot(outlet.outward);
  if (lateral < -tolerance || lateral > outlet.width + tolerance ||
      inset < -tolerance || inset > outlet.bed + tolerance) return undefined;

  // Test a straight path at the sample's lateral position. The saved record gives the gaps and pan extent.
  const gap = outlet.gaps.some(({ from, to }) => lateral >= from - tolerance && lateral <= to + tolerance);
  const entry = landing.clone().addScaledVector(down, -aboveSill);
  const travel = Math.max(0, inset) + (gap ? beyondOutlet : 0);
  const edge = entry.clone().addScaledVector(outlet.outward, travel);
  const obstruction = model.cast(entry, outlet.outward, travel);
  if (obstruction) return {
    sill: face.piece, points: [entry, obstruction.point], outcome: { kind: "blocked", piece: obstruction.face.piece },
  };
  if (!gap) return { sill: face.piece, points: [entry, edge], outcome: { kind: "between-gaps" } };

  const next = model.cast(edge, down, edge.y - model.floor);
  return {
    sill: face.piece,
    points: [entry, edge, next?.point ?? edge.clone().setY(model.floor)],
    outcome: next ? { kind: "part", piece: next.face.piece } : { kind: "ground" },
  };
}
