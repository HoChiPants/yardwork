import { subfloorPanel } from "../../src/bottomPlateSealReference";
import { saveFloorHangerPlan } from "../../src/floorHangerPlans";
import { saveFloorJoistUplift } from "../../src/floorJoistUplift";
import { floorServiceCaseKey } from "../../src/floorReceiverLoads";
import { floorBaseRoles } from "../../src/homeDepotTreatedLumber";
import { blank, part, uid, type Piece, type Project, type V3 } from "../../src/model";
import { ensurePartLabels } from "../../src/partLabels";
import { emptyWallTrace, reviewWallTrace } from "../../src/wallTrace";
import { backingReactionForEnd, saveBackingBlockLoad, type PartitionBackingRecord } from "../../src/partitionBackingLoads";
import type { BackingBlockLoad } from "../../src/partitionBackingLoadsSchema";
import { saveBackingNails, savedBackingNails } from "../../src/partitionBackingNails";
import { trialBackingNails } from "../../src/partitionBackingNailsSchema";
import { backingTransferReviews, saveBackingTransfer, saveSharedBackingRestraint } from "../../src/partitionBackingTransfer";
import { previewPartitionFloorBacking } from "../../src/partitionFloorBacking";
import { trialFloorNailLayout } from "../../src/partitionFloorFasteningSchema";
import { reviewPartitions } from "../../src/partitionFraming";
import { saveSubfloorJoists, subfloorJoistReviews } from "../../src/subfloorJoists";

export function partitionFloorFixture(stations = [4, 20, 36, 52, 68, 76]) {
  const empty = blank("Partition over floor framing");
  const depth = 7.25, thickness = subfloorPanel.size[1], step = empty.steps[0].id;
  const wall = reviewWallTrace(empty, { ...emptyWallTrace(), a: [0, 0], b: [80, 0],
    elevation: depth + thickness, reuse: false }).candidate;
  const sheet = { ...part("Wood subfloor", subfloorPanel.id, [84, thickness, 32], [40, depth + thickness / 2, 0], step, "Floor"),
    stockLengthAxis: 0 as const };
  const joists = stations.map((x) => ({
    ...part("Floor joist", "two-eight", [1.5, depth, 28], [x, depth / 2, 0], step, "Floor"), stockLengthAxis: 2 as const,
  }));
  const project = ensurePartLabels({ ...wall, pieces: [...wall.pieces, sheet, ...joists] });
  const plate = wall.pieces.find(({ designRole }) => designRole === "wall-bottom-plate")!;
  return { project, sheet, joists, plate };
}

export function floorWithBackingLoads() {
  const { project, sheet, joists } = partitionFloorFixture([4, 20, 52, 68, 76]);
  const step = project.steps[0].id;
  const rails = [-13.25, 13.25].map((z) => part("Wood floor support", "two-six", [84, 1.5, 5.5], [40, 2.25, z], step, "Floor"));
  const seats = rails.flatMap(({ position: [, , z] }) => [0.75, 79.25].map((x) =>
    part("Wood seat under floor support", "two-six", [5.5, 1.5, 5.5], [x, 0.75, z], step, "Floor")));
  const raised = ensurePartLabels({ ...project, sections: project.sections.map((section) => ({
    ...section, origin: [section.origin[0], section.origin[1] + 3, section.origin[2]],
  })), pieces: [...project.pieces.map((piece) => ({
    ...piece, position: [piece.position[0], piece.position[1] + 3, piece.position[2]] as V3,
    size: joists.some(({ id }) => id === piece.id) ? [1.5, 7.25, 32] as V3 : piece.size,
  })), ...rails, ...seats] });
  const candidate = previewPartitionFloorBacking(raised, reviewPartitions(raised)[0], trialFloorNailLayout);
  if (!candidate.project) throw Error(candidate.detail);
  const record = candidate.project.sections[0].partitionFloorBacking![0];
  const floorLoad = { deadPsf: 10, livePsf: 40, widthIn: 32, basis: "Synthetic receiving floor", normalDuration: true as const };
  const blockLoad: BackingBlockLoad = { name: "Supplemental fixture loads", basis: "Synthetic equipment on this backing block",
    uniformLbf: 10, points: [{ from: "block-end", stationIn: 7.625, direction: "down", forceLbf: 90 }],
    section: { bendingPsi: 100, shearPsi: 50, basis: "Synthetic adjusted block values" } };
  let loaded = saveSubfloorJoists(candidate.project, sheet.id, { load: floorLoad });
  loaded = saveBackingBlockLoad(loaded, record.blockId, blockLoad);
  for (const joistId of record.joistIds) {
    const reaction = backingReactionForEnd(loaded, loaded.sections[0].partitionFloorBacking![0], joistId)!;
    loaded = saveBackingNails(loaded, record.blockId, joistId, { ...trialBackingNails, action: "lateral",
      demandLbf: reaction.demandLbf, allowableLbf: 150, basis: "Synthetic adjusted allowable for upward block reaction",
      blockReaction: { basisSignature: reaction.basisSignature, direction: reaction.direction } });
  }
  return { project: loaded, sheet, rails, record: loaded.sections[0].partitionFloorBacking![0], floorLoad, blockLoad };
}

export function adjacentBackingFixture() {
  const { project, record, floorLoad, blockLoad, sheet } = floorWithBackingLoads();
  const sharedId = record.joistIds[0];
  const left = project.pieces.find(({ position, stockLengthAxis }) => position[0] === 4 && stockLengthAxis === 2)!;
  const right = project.pieces.find(({ id }) => id === record.blockId)!;
  const adjacent = { ...part("Adjacent backing block", right.material, [1.5, 14.5, 7.25], [12, right.position[1], 0], right.stepId, "Floor"),
    stockLengthAxis: right.stockLengthAxis, rotation: right.rotation };
  const neighbor: PartitionBackingRecord = { blockId: adjacent.id, joistIds: [left.id, sharedId] };
  const modeled = ensurePartLabels({ ...project, pieces: [...project.pieces, adjacent],
    sections: project.sections.map((section) => section.partitionFloorBacking?.some(({ blockId }) => blockId === right.id)
      ? { ...section, partitionFloorBacking: [...section.partitionFloorBacking, neighbor] } : section) });
  const end = savedBackingNails(project, record, sharedId)!.input;
  return { project: saveBackingNails(modeled, right.id, sharedId, { ...end, method: "toe-first" }),
    rightId: right.id, leftId: adjacent.id, sharedId, floorLoad, blockLoad, sheet };
}

export function sharedBackingRestraintFixture(leftDirection: "down" | "up" = "down") {
  const setup = adjacentBackingFixture();
  const { leftId, rightId, sharedId, floorLoad, blockLoad } = setup;
  const leftLoad: BackingBlockLoad = { ...blockLoad, name: "Left supplemental load",
    uniformLbf: leftDirection === "up" ? 0 : blockLoad.uniformLbf,
    points: [{ ...blockLoad.points[0], stationIn: 7.25, direction: leftDirection, forceLbf: leftDirection === "up" ? 165 : 135 }] };
  let project = saveBackingBlockLoad(setup.project, leftId, leftLoad);
  const left = project.sections[0].partitionFloorBacking!.find(({ blockId }) => blockId === leftId)!;
  for (const joistId of left.joistIds) {
    const reaction = backingReactionForEnd(project, left, joistId)!;
    project = saveBackingNails(project, leftId, joistId, { ...trialBackingNails, method: joistId === sharedId ? "toe-opposite" : "end",
      action: "lateral", demandLbf: reaction.demandLbf, allowableLbf: 200, basis: "Synthetic allowable for left end reaction",
      blockReaction: { basisSignature: reaction.basisSignature, direction: reaction.direction } });
  }
  for (const blockId of [leftId, rightId]) {
    const record = project.sections[0].partitionFloorBacking!.find((item) => item.blockId === blockId)!;
    project = saveBackingTransfer(project, blockId, { caseKey: floorServiceCaseKey(floorLoad), basis: "Additional synthetic loads",
      uniformKind: "dead", pointKinds: ["live"], restraint: record.joistIds.map((joistId) => ({
        joistId, allowableLbfIn: 100, basis: "Synthetic independent end restraint",
      })) });
  }
  return { ...setup, project, leftLoad };
}

export function hangerReversalFixture() {
  const setup = sharedBackingRestraintFixture("up");
  const { project, sharedId } = setup;
  const rails = project.pieces.filter(({ name }) => name === "Wood floor support");
  const joists = project.pieces.filter(({ name }) => name === "Floor joist");
  const sectionId = uid();
  const pieces = project.pieces.map((piece): Piece => {
    const index = rails.findIndex(({ id }) => id === piece.id);
    if (index !== -1) return { ...piece, material: "two-eight", designRole: index ? floorBaseRoles.front : floorBaseRoles.back,
      position: [40, 6.625, index ? 17.25 : -17.25], size: [84, 7.25, 2.5] };
    if (piece.name === "Wood seat under floor support") return { ...piece,
      position: [piece.position[0], 1.5, piece.position[2] < 0 ? -17.25 : 17.25], size: [5.5, 3, 5.5] };
    return joists.some(({ id }) => id === piece.id) ? { ...piece, designRole: floorBaseRoles.joist } : piece;
  });
  const modeled: Project = { ...project, pieces, sections: [...project.sections, {
    id: sectionId, name: "Hanger-supported floor", origin: [40, 3, 0], rotation: [0, 0, 0], recipe: null,
    generator: { type: "foundation", width: 84, depth: 37, height: 48, spacing: 16 },
    pieceIds: [...joists, ...rails].map(({ id }) => id),
  }] };
  const hung = saveFloorHangerPlan(modeled, sectionId, { productId: "simpson-lus28z", flangeReach: 1.25,
    checkedAt: "2026-11-20T19:00:00.000Z", ends: joists.flatMap(({ id: joistId }) => rails.map(({ id: rimId }) => ({ joistId, rimId }))) });
  const group = backingTransferReviews(hung)[0].ends.find(({ joistId }) => joistId === sharedId)!.shared!;
  const linked = saveSharedBackingRestraint(hung, group.id, { clockwiseLbfIn: 200, counterclockwiseLbfIn: 200,
    basis: "Synthetic shared restraint capacities" });
  return { ...setup, project: linked, sectionId };
}

export function checkedHangerReversalFixture() {
  const setup = hangerReversalFixture();
  let project: Project = setup.project;
  const required = subfloorJoistReviews(project)[0].rows.flatMap(({ uplift }) => uplift ?? []);
  for (const { key } of required) project = saveFloorJoistUplift(project, subfloorJoistReviews(project)[0], key, {
    allowableLbf: 10, hangerDownwardLbf: 250, source: "Synthetic direction-specific hanger detail", engagesAtSeat: true,
  });
  return { ...setup, project };
}
