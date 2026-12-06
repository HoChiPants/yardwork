import { Vector3 } from "three";
import { touchingWoodPatches } from "./connectionContacts";
import { levelFloorMember } from "./floorBearingSeats";
import { elasticPointLoadEffects } from "./floorJoistElastic";
import { isSawnFramingStock } from "./floorJoistCuts";
import { bindingHash } from "./ideaBindingState";
import { formatPreciseInches as dim } from "./measurement";
import type { Project, Section } from "./model";
import { partLabel } from "./partLabels";
import { backingBlockLoadSchema, type BackingBlockLoad, type BackingReactionLink } from "./partitionBackingLoadsSchema";
import { fitPartitionFloorNails } from "./partitionFloorFastening";
import { reviewPartitions } from "./partitionFraming";
import { pieceThroughOpenings } from "./throughOpenings";

export type PartitionBackingRecord = NonNullable<Section["partitionFloorBacking"]>[number];
export const backingBlockLoadId = (id: string) => `partition-backing-load-${id}`;
export const backingBlockLoadSource = "https://awc.org/wp-content/uploads/2021/12/AWC-DA6-BeamFormulas-0710.pdf";
export const backingBlockLoadScope = "Simple span between the two fitted joist faces. Enter concurrent vertical forces transmitted into this block along its center plane. Confirm load sharing, connection restraint and the supporting joists separately.";
export const backingBlockLoadStale = "Reconfirm the saved block load case after changes to its supporting geometry, modeled nail positions or project code basis.";
const epsilon = 1e-6;
const rounded = (value: number) => Number(value.toFixed(4));

function geometry(project: Project, record: PartitionBackingRecord) {
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const members = [record.blockId, ...record.joistIds].map((id) => project.pieces.find((piece) => piece.id === id && !piece.offcut));
  const [block, first, second] = members;
  if (!block || !first || !second || [block, first, second].some((piece) => moving.has(piece.id) ||
    !isSawnFramingStock(piece.material) || piece.cutPlanes.length || pieceThroughOpenings(piece).length)) return;
  const frame = levelFloorMember(block);
  if (!frame || !levelFloorMember(first) || !levelFloorMember(second)) return;
  const depth = block.size[frame.depthAxis];
  const area = frame.wide * depth;
  const patches = [first, second].map((piece) => touchingWoodPatches(block, piece).find(({ normal, area: contactArea }) =>
    Math.abs(new Vector3(...normal).dot(frame.direction)) >= 1 - epsilon && Math.abs(contactArea - area) <= epsilon));
  const [start, end] = patches;
  if (!start || !end) return;
  const origin = new Vector3(...start.center);
  const axis = new Vector3(...end.center).sub(origin);
  const span = axis.length();
  if (Math.abs(span - frame.long) > epsilon || span <= epsilon || Math.abs(axis.y) > epsilon) return;
  axis.normalize();
  if (new Vector3(...start.normal).dot(axis) > -1 + epsilon || new Vector3(...end.normal).dot(axis) < 1 - epsilon) return;
  return { origin, axis, across: new Vector3(-axis.z, 0, axis.x), span, depth, width: frame.wide,
    contactPoints: [start.center, end.center],
    members: [block, first, second].map(({ id, material, size, position, rotation, stockLengthAxis }) =>
      [id, material, size, position, rotation, stockLengthAxis]) };
}

export function backingPlateMarks(project: Project, record: PartitionBackingRecord, block = geometry(project, record)) {
  const section = project.sections.find(({ partitionFloorBacking }) => partitionFloorBacking?.some(({ blockId }) => blockId === record.blockId));
  const saved = section?.partitionFloorFastening;
  const panel = section && saved && reviewPartitions(project, new Set([section.id]))[0];
  if (!block || !saved || !panel) return { marks: [] };
  const fit = fitPartitionFloorNails(project, panel, saved.input);
  const plate = project.pieces.find(({ id }) => id === fit.plateId);
  const frame = plate && levelFloorMember(plate);
  if (!fit.marks || !fit.rowStart || !frame || fit.signature !== saved.signature) return { marks: [] };
  const start = new Vector3(...fit.rowStart).sub(block.origin);
  const marks = fit.marks.flatMap(({ station, receiverId }) => {
    if (receiverId !== record.blockId) return [];
    const offset = start.clone().addScaledVector(frame.direction, station);
    // The two end reactions alone cannot resolve torsion from an off-center load line.
    if (Math.abs(offset.dot(block.across)) > epsilon) return [];
    return [{ plateIn: station, blockIn: offset.dot(block.axis) }];
  });
  return { marks, signature: fit.signature };
}

export function evaluateBackingBlockLoad(project: Project, record: PartitionBackingRecord, input: BackingBlockLoad) {
  const block = geometry(project, record);
  if (!block) return { issue: "Restore the two full, fixed joist contacts at the fitted block ends." } as const;
  const plate = input.points.some(({ from }) => from === "plate-mark") ? backingPlateMarks(project, record, block) : { marks: [] };
  const points = [];
  for (const { from, stationIn, forceLbf, direction } of input.points) {
    const station = from === "plate-mark" ? plate.marks.find(({ plateIn }) => Math.abs(plateIn - stationIn) <= epsilon)?.blockIn : stationIn;
    if (station === undefined) return { issue: "Choose a current saved floor nail mark on the center plane of this block." } as const;
    if (station < -epsilon || station > block.span + epsilon) return { issue: `Keep each load station between the two contacts over the ${dim(block.span)} span.` } as const;
    points.push({ station: Math.max(0, Math.min(station, block.span)), force: direction === "down" ? forceLbf : -forceLbf });
  }
  const effects = elasticPointLoadEffects(block.span, [0, block.span], points, input.uniformLbf / block.span);
  const moment = Math.max(effects.positive, effects.negative);
  const bendingPsi = 6 * moment / (block.width * block.depth ** 2);
  const shearPsi = 1.5 * effects.shear / (block.width * block.depth);
  const reactions = record.joistIds.map((joistId, index) => {
    const reaction = effects.reactions[index];
    return { joistId, demandLbf: Math.abs(reaction), direction: reaction < 0 ? "down" as const : "up" as const };
  });
  const context = project.projectCode;
  return { block, reactions, effects, points, moment, bendingPsi, shearPsi,
    exceeded: !!input.section && (bendingPsi > input.section.bendingPsi + epsilon || shearPsi > input.section.shearPsi + epsilon),
    signature: bindingHash([block.members, plate.signature, context?.region, context?.siteReference, context?.buildingAuthority,
      context?.authorityBasis, context?.projectDate, context?.codePath]), basisSignature: bindingHash([input.name, input.basis]) };
}

export function savedBackingBlockLoad(project: Project, record: PartitionBackingRecord) {
  if (!record.load) return;
  const { input, signature } = record.load;
  const result = evaluateBackingBlockLoad(project, record, input);
  return { input, result, current: "signature" in result && result.signature === signature };
}

export function backingReactionForEnd(project: Project, record: PartitionBackingRecord, joistId: string) {
  const saved = savedBackingBlockLoad(project, record);
  if (!saved?.current || !("reactions" in saved.result) || !saved.result.reactions) return;
  const reaction = saved.result.reactions.find((item) => item.joistId === joistId);
  if (reaction) return { ...reaction, basisSignature: saved.result.basisSignature!, caseName: saved.input.name };
}

export function linkedBackingReaction(project: Project, record: PartitionBackingRecord, joistId: string, link: BackingReactionLink) {
  const reaction = backingReactionForEnd(project, record, joistId);
  return reaction && reaction.basisSignature === link.basisSignature &&
    (reaction.demandLbf <= epsilon || reaction.direction === link.direction) ? reaction : undefined;
}

export function saveBackingBlockLoad(project: Project, blockId: string, draft: BackingBlockLoad | null): Project {
  const record = project.sections.flatMap(({ partitionFloorBacking }) => partitionFloorBacking ?? []).find((row) => row.blockId === blockId);
  if (!record) throw Error("Choose a recorded floor backing block.");
  const input = draft && backingBlockLoadSchema.parse(draft);
  let load: PartitionBackingRecord["load"];
  if (input) {
    const result = evaluateBackingBlockLoad(project, record, input);
    if (!("signature" in result) || !result.signature) throw Error(result.issue);
    load = { input, signature: result.signature };
  }
  return { ...project, sections: project.sections.map((section) => section.partitionFloorBacking?.some((row) => row.blockId === blockId)
    ? { ...section, partitionFloorBacking: section.partitionFloorBacking.map((row) => row.blockId === blockId ? { ...row, load } : row) }
    : section) };
}

export function backingBlockLoadLines(project: Project, input: BackingBlockLoad, result: ReturnType<typeof evaluateBackingBlockLoad>) {
  if ("issue" in result && result.issue) return [result.issue];
  if (!result.reactions || !result.effects || !result.block) return [];
  return [`${input.name} · ${dim(result.block.span)} between joist faces.`,
    ...result.reactions.map(({ joistId, demandLbf, direction }) => `${partLabel(project, joistId)} · ${rounded(demandLbf)} lbf ${direction === "up" ? "upward" : "downward"} reaction on the block.`),
    `${rounded(result.moment)} lbf·in peak moment · ${rounded(result.effects.shear)} lbf peak shear.`,
    input.section ? `${result.exceeded ? "Section limit exceeded." : "Within the entered section limits."} ` +
      `${rounded(result.bendingPsi)} psi bending versus ${input.section.bendingPsi} psi · ${rounded(result.shearPsi)} psi shear versus ${input.section.shearPsi} psi. ${input.section.basis}`
      : `${rounded(result.bendingPsi)} psi bending · ${rounded(result.shearPsi)} psi shear. Enter adjusted section allowables to compare.`];
}
