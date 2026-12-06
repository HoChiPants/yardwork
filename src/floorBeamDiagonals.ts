import { Vector3 } from "three";
import { braceBoltLayouts, type BoltSupport, type BraceBoltLayoutsCheck } from "./braceBoltLayout";
import { touchingWoodPatches } from "./connectionContacts";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { floorPostSource, sawnPostCompression } from "./floorPostChecks";
import type { BeamDiagonalCompressionInput, BeamDiagonalInput, BeamDiagonalTensionInput } from "./floorPostLateralSchema";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { bindingHash } from "./ideaBindingState";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { pieceThroughOpenings } from "./throughOpenings";

export const beamDiagonalSource = "https://engineeringstatics.org/Chapter_06-trusses";
export const beamDiagonalCompressionSource = floorPostSource;
export const beamDiagonalTensionSource = floorPostSource;
export const beamDiagonalCompressionScope = "The NDS 2018 calculation uses the full distance between pins for buckling about both axes. The pins must restrain translation in both axes. For a profiled brace, also use a documented whole-brace compression allowance covering the actual reduced section and end detail.";
export const beamDiagonalTensionScope = "Use the smallest documented net area of the brace after cuts and fastener holes, including both pin regions. The optional row tear-out check applies to one row of through-bolts parallel to grain per pin. Use the smallest shear-plane area across all bolts and both sides of the row, accounting for the actual retained wood and loaded end distance. The cited design must also cover bolt spacing, load sharing, fastener strength, hardware and the supporting members.";
export const beamDiagonalScope = "A centered diagonal with pin-ended connections can carry the cross-beam action at its station. Use the signed axial demand to select project ASD design values for the brace and both connections. Include the calculated vertical forces and roll in the combined design, and trace the lower support onward.";

type Diagonal = {
  pieceId: string;
  anchorId: string;
  label: string;
  stationIn: number;
  lengthIn: number;
  stockLengthIn: number;
  widthIn: number;
  depthIn: number;
  hasProfileCuts: boolean;
  across: number;
  down: number;
  upperAcrossIn: number;
  upperUpIn: number;
  angleDegrees: number;
  supports: Record<"upper" | "lower", BoltSupport>;
  basis: string;
};

function centerlineEnds(piece: Piece, axis: number) {
  let start = -piece.size[axis] / 2, end = piece.size[axis] / 2;
  for (const { normal, constant } of piece.cutPlanes) {
    if (normal[axis] === 0) {
      if (constant < 0) return;
      continue;
    }
    const station = constant / normal[axis];
    if (normal[axis] < 0) start = Math.max(start, station);
    else end = Math.min(end, station);
  }
  if (end - start <= epsilon) return;
  return [start, end].map((station) => {
    const local: V3 = [0, 0, 0];
    local[axis] = station;
    return new Vector3(...rotate(local, piece.rotation)).add(new Vector3(...piece.position));
  }).sort((a, b) => b.y - a.y);
}

function contactAt(brace: Piece, mate: Piece, point: Vector3) {
  return touchingWoodPatches(brace, mate).some(({ outline, normal }) => {
    const perpendicular = new Vector3(...normal);
    const vertices = outline.map((vertex) => new Vector3(...vertex).sub(point));
    if (Math.abs(vertices[0].dot(perpendicular)) > epsilon) return false;
    // A convex contact patch surrounds the point if every edge has the same winding about it.
    const winding = vertices.map((vertex, index) => vertex.clone().cross(vertices[(index + 1) % vertices.length]).dot(perpendicular));
    return winding.every((side) => side > 0) || winding.every((side) => side < 0);
  });
}

const pieceFacts = ({ id, material, position, size, rotation, stockLengthAxis, cutStock, cutPlanes }: Piece) =>
  [id, material, position, size, rotation, stockLengthAxis, cutStock?.sourceAxes, cutPlanes];

function boltSupport(project: Project, piece: Piece, direction: Vector3, boltAxis: Vector3): BoltSupport {
  const { length, width, thickness } = stockAxes(piece);
  const along = (index: number) => {
    const axis: V3 = [0, 0, 0];
    axis[index] = 1;
    return Math.abs(direction.dot(new Vector3(...rotate(axis, piece.rotation))));
  };
  const grain = Math.hypot(along(width), along(thickness)) <= epsilon ? "parallel" : along(length) <= epsilon ? "perpendicular" : "oblique";
  const crossSpanIn = grain === "perpendicular" ? along(width) * piece.size[width] + along(thickness) * piece.size[thickness]
    : Math.hypot(piece.size[width], piece.size[thickness]);
  const grainAxis: V3 = [0, 0, 0];
  grainAxis[length] = 1;
  const sharedAxisFits = Math.abs(boltAxis.dot(new Vector3(...rotate(grainAxis, piece.rotation)))) <= epsilon;
  return { label: partLabel(project, piece.id), grain, stockLengthIn: piece.size[length], crossSpanIn, sharedAxisFits };
}

export function beamDiagonalOptions(project: Project, beam: Piece, frame: NonNullable<ReturnType<typeof levelFloorMember>>): Diagonal[] {
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const wood = project.pieces.filter((piece) => piece.id !== beam.id && !piece.offcut && !moving.has(piece.id) &&
    isSawnFramingStock(piece.material) && !pieceThroughOpenings(piece).length);
  return wood.flatMap((brace) => {
    const { length, width, thickness } = stockAxes(brace);
    const ends = centerlineEnds(brace, length);
    if (!ends) return [];
    const [upper, lower] = ends;
    const delta = lower.clone().sub(upper);
    const lengthIn = delta.length();
    const run = delta.dot(frame.across);
    if (-delta.y <= epsilon || Math.abs(run) <= epsilon || Math.abs(delta.dot(frame.direction)) > epsilon) return [];
    const offset = upper.clone().sub(frame.origin);
    const stationIn = offset.dot(frame.direction);
    const upperAcrossIn = offset.dot(frame.across);
    const upperUpIn = offset.y - stationIn * frame.direction.y;
    if (stationIn < -epsilon || stationIn > frame.long + epsilon ||
      Math.abs(upperAcrossIn) > frame.wide / 2 + epsilon || Math.abs(upperUpIn) > beam.size[frame.depthAxis] / 2 + epsilon ||
      !contactAt(brace, beam, upper)) return [];
    const direction = delta.clone().normalize();
    const localBolt: V3 = [0, 0, 0];
    localBolt[thickness] = 1;
    const boltAxis = new Vector3(...rotate(localBolt, brace.rotation));
    const upperSupport = boltSupport(project, beam, direction, boltAxis);

    return wood.flatMap((anchor) => {
      if (anchor.id === brace.id || lower.distanceTo(new Vector3(...anchor.position)) > Math.hypot(...anchor.size) / 2 + epsilon ||
        !contactAt(brace, anchor, lower)) return [];
      const fasteners = project.fastenerPlans.filter(({ head, receiver }) =>
        (head.pieceId === brace.id && (receiver.pieceId === anchor.id || receiver.pieceId === beam.id)) ||
        (receiver.pieceId === brace.id && (head.pieceId === anchor.id || head.pieceId === beam.id))).map(fastenerPhysicalIntent);
      return [{ pieceId: brace.id, anchorId: anchor.id, stationIn: Math.min(frame.long, Math.max(0, stationIn)),
        label: `${partLabel(project, brace.id)} to lower support ${partLabel(project, anchor.id)}`, widthIn: brace.size[width], depthIn: brace.size[thickness],
        hasProfileCuts: brace.cutPlanes.some(({ normal }) => normal.some((component, axis) => axis !== length && Math.abs(component) > 1e-9)),
        lengthIn, stockLengthIn: brace.size[length], across: run / lengthIn, down: -delta.y / lengthIn, upperAcrossIn, upperUpIn,
        angleDegrees: Math.atan2(-delta.y, Math.abs(run)) * 180 / Math.PI,
        supports: { upper: upperSupport, lower: boltSupport(project, anchor, direction, boltAxis) },
        basis: bindingHash([pieceFacts(brace), pieceFacts(anchor), fasteners]) }];
    });
  });
}

export function beamDiagonalAction(geometry: Pick<Diagonal, "across" | "down" | "upperAcrossIn" | "upperUpIn">, crossLbf: number) {
  // Positive tension pulls the beam toward the lower pin. The brace takes only the cross-beam reaction.
  const axialLbf = crossLbf === 0 ? 0 : -crossLbf / geometry.across;
  const lowerUpLbf = axialLbf * geometry.down;
  const beamUpLbf = -lowerUpLbf;
  const beamRollLbfIn = -geometry.upperUpIn * crossLbf - geometry.upperAcrossIn * beamUpLbf;
  return { axialLbf, lowerUpLbf, beamUpLbf, beamRollLbfIn };
}

type Section = Pick<Diagonal, "lengthIn" | "widthIn" | "depthIn" | "hasProfileCuts">;
type CompressionCheck = Omit<Section, "hasProfileCuts"> & {
  grade: string; widthSlenderness: number; depthSlenderness: number; memberLbf?: number;
} & ({ slender: true; allowableLbf: null; columnLbf: null } | { slender: false; allowableLbf: number; columnLbf: number });

export function beamDiagonalCompression(section: Section, axialLbf: number, input: BeamDiagonalCompressionInput, memberLbf?: number):
  CompressionCheck | { problem: string } {
  if (axialLbf >= 0) return { problem: "Use calculated NDS compression for a brace loaded in compression." } as const;
  if (section.hasProfileCuts && memberLbf === undefined)
    return { problem: "Record the whole-brace compression allowance for the actual profile cuts and connections." } as const;
  const { widthIn, depthIn, lengthIn } = section;
  const widthSlenderness = lengthIn / widthIn, depthSlenderness = lengthIn / depthIn;
  const slenderness = Math.max(widthSlenderness, depthSlenderness);
  const facts = { grade: input.grade, lengthIn, widthIn, depthIn, widthSlenderness, depthSlenderness, memberLbf };
  if (slenderness > 50) return { ...facts, slender: true, allowableLbf: null, columnLbf: null } as const;
  const columnLbf = widthIn * depthIn * sawnPostCompression(slenderness, input.compressionPsi, input.stabilityPsi);
  return { ...facts, slender: false, allowableLbf: Math.min(columnLbf, memberLbf ?? columnLbf), columnLbf } as const;
}

type BoltRow = NonNullable<NonNullable<BeamDiagonalTensionInput["rowTearOut"]>["upper"]>;
type RowTearOut = BoltRow & { allowableLbf: number };
type TensionCheck = {
  grade: string;
  grossAreaIn2: number;
  netAreaIn2: number;
  adjustedFtPsi: number;
  netStressPsi: number;
  netSectionLbf: number;
  allowableLbf: number;
  memberLbf?: number;
  adjustedFvPsi?: number;
  upper?: RowTearOut;
  lower?: RowTearOut;
};

export function beamDiagonalTension(section: Pick<Diagonal, "stockLengthIn" | "widthIn" | "depthIn">,
  axialLbf: number, input: BeamDiagonalTensionInput, memberLbf?: number): TensionCheck | { problem: string } {
  if (axialLbf <= 0) return { problem: "Use calculated NDS tension for a brace loaded in tension." };
  const grossAreaIn2 = section.widthIn * section.depthIn;
  if (input.netAreaIn2 > grossAreaIn2 + epsilon)
    return { problem: "The documented net area exceeds the modeled gross brace section." };
  const netAreaIn2 = Math.min(input.netAreaIn2, grossAreaIn2);
  const { grade, adjustedFtPsi, rowTearOut } = input;
  const netSectionLbf = netAreaIn2 * adjustedFtPsi;
  // Appendix E.3 uses half the adjusted shear stress on each of the two shear planes.
  const row = (entry?: BoltRow): RowTearOut | undefined => entry && rowTearOut && {
    ...entry, allowableLbf: entry.boltCount * rowTearOut.adjustedFvPsi * entry.criticalShearAreaIn2,
  };
  const upper = row(rowTearOut?.upper), lower = row(rowTearOut?.lower);
  const areaFor = (entry?: BoltRow) => entry ? entry.boltCount * entry.criticalShearAreaIn2 : 0;
  if (areaFor(upper) + areaFor(lower) > section.stockLengthIn * section.depthIn + epsilon)
    return { problem: "The entered bolt rows require more shear area along one face than the modeled brace stock provides." };
  return { grade, grossAreaIn2, netAreaIn2, adjustedFtPsi, netStressPsi: axialLbf / netAreaIn2,
    netSectionLbf, allowableLbf: Math.min(netSectionLbf, memberLbf ?? netSectionLbf), memberLbf,
    adjustedFvPsi: rowTearOut?.adjustedFvPsi, upper, lower };
}

export type BeamDiagonalCheck = {
  geometry: Diagonal;
  action: ReturnType<typeof beamDiagonalAction>;
  wrongSense: boolean;
  memberRatio: number | null;
  upperRatio: number;
  lowerRatio: number;
  pins: Pick<BeamDiagonalInput, "upperJointLbf" | "lowerJointLbf">;
  compression?: CompressionCheck;
  tension?: TensionCheck;
  boltLayouts?: BraceBoltLayoutsCheck;
  exceeded: boolean;
};

export function beamDiagonalComparison(geometry: Diagonal, crossLbf: number, input: BeamDiagonalInput): BeamDiagonalCheck | { problem: string } {
  const action = beamDiagonalAction(geometry, crossLbf);
  const { axialLbf } = action;
  const wrongSense = (input.mode === "tension-only" && axialLbf < 0) || (input.mode === "compression-only" && axialLbf > 0);
  const compression = "compression" in input ? beamDiagonalCompression(geometry, axialLbf, input.compression, input.memberLbf) : undefined;
  if (compression && "problem" in compression) return { problem: compression.problem } as const;
  const tensionInput = "tension" in input ? input.tension : undefined;
  const tension = tensionInput ? beamDiagonalTension(geometry, axialLbf, tensionInput, input.memberLbf) : undefined;
  if (tension && "problem" in tension) return { problem: tension.problem };
  const boltLayouts = input.boltLayouts ? braceBoltLayouts(geometry, axialLbf, input.boltLayouts, tensionInput, geometry.supports) : undefined;
  if (boltLayouts && "problem" in boltLayouts) return { problem: boltLayouts.problem };
  const allowable = compression ? compression.allowableLbf : tension?.allowableLbf ?? input.memberLbf;
  const magnitude = Math.abs(axialLbf);
  const memberRatio = allowable == null ? null : magnitude / allowable;
  const upperRatio = magnitude / Math.min(input.upperJointLbf, tension?.upper?.allowableLbf ?? Infinity, boltLayouts?.upper?.governingLbf ?? Infinity);
  const lowerRatio = magnitude / Math.min(input.lowerJointLbf, tension?.lower?.allowableLbf ?? Infinity, boltLayouts?.lower?.governingLbf ?? Infinity);
  const exceeded = wrongSense || compression?.slender === true || boltLayouts?.exceeded === true || (memberRatio ?? 0) > 1 || upperRatio > 1 || lowerRatio > 1;
  return { geometry, action, wrongSense, memberRatio, upperRatio, lowerRatio,
    pins: { upperJointLbf: input.upperJointLbf, lowerJointLbf: input.lowerJointLbf }, compression, tension, boltLayouts, exceeded } as const;
}

const amount = (value: number) => Number(value.toPrecision(7));

export function beamDiagonalCompressionLines(result: ReturnType<typeof beamDiagonalCompression>) {
  if ("problem" in result) return [result.problem];
  const { grade, lengthIn, widthIn, depthIn, widthSlenderness, depthSlenderness, columnLbf, memberLbf, allowableLbf, slender } = result;
  const inputs = `NDS 2018 solid sawn compression · ${grade} · ${amount(lengthIn)} in effective length each axis · ${amount(widthIn)} × ${amount(depthIn)} in gross section · Lₑ/d ${amount(widthSlenderness)} and ${amount(depthSlenderness)}.`;
  if (slender) return [inputs, "The governing effective slenderness exceeds the NDS limit of 50."];
  return [inputs,
    `Calculated gross-section ASD compression allowance ${amount(columnLbf)} lbf${memberLbf === undefined ? "" : ` · documented whole-brace allowance ${amount(memberLbf)} lbf`} · governing ${amount(allowableLbf)} lbf.`];
}

export function beamDiagonalTensionLines(result: ReturnType<typeof beamDiagonalTension>, pins: Partial<BeamDiagonalCheck["pins"]>) {
  if ("problem" in result) return [result.problem];
  const { grade, grossAreaIn2, netAreaIn2, adjustedFtPsi, netStressPsi, netSectionLbf, memberLbf, allowableLbf, adjustedFvPsi, upper, lower } = result;
  const rows = [["Beam pin", upper, pins.upperJointLbf], ["Lower pin", lower, pins.lowerJointLbf]] as const;
  return [
    `NDS 2018 net-section tension · ${grade} · ${amount(netAreaIn2)} in² net of ${amount(grossAreaIn2)} in² gross · ${amount(netStressPsi)} psi demand vs ${amount(adjustedFtPsi)} psi adjusted allowable.`,
    `Calculated net-section ASD tension allowance ${amount(netSectionLbf)} lbf${memberLbf === undefined ? "" : ` · documented whole-brace allowance ${amount(memberLbf)} lbf`} · governing ${amount(allowableLbf)} lbf.`,
    ...rows.flatMap(([label, row, documented]) => {
      if (!row || adjustedFvPsi === undefined) return [];
      const limit = documented !== undefined && documented > 0
        ? ` · ${amount(documented)} lbf documented pin allowance · governing ${amount(Math.min(row.allowableLbf, documented))} lbf` : "";
      return [`${label} Appendix E row tear-out · ${row.boltCount} bolts · ${amount(row.criticalShearAreaIn2)} in² critical area on one shear plane · ${amount(adjustedFvPsi)} psi adjusted shear · ${amount(row.allowableLbf)} lbf calculated${limit}.`];
    }),
  ];
}
export function beamDiagonalActionLine(geometry: Diagonal, action: ReturnType<typeof beamDiagonalAction>) {
  const { axialLbf, lowerUpLbf, beamUpLbf, beamRollLbfIn } = action;
  const sense = axialLbf === 0 ? "" : axialLbf > 0 ? " tension" : " compression";
  return `${geometry.label} · ${amount(geometry.lengthIn)} in between pins at ${amount(geometry.angleDegrees)}° above horizontal · ${amount(Math.abs(axialLbf))} lbf${sense} at each pin · vertical on beam ${amount(beamUpLbf)} lbf · vertical on lower support ${amount(lowerUpLbf)} lbf · roll on beam ${amount(beamRollLbfIn)} lbf·in. Positive vertical is upward.`;
}
