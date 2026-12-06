import { Vector3 } from "three";
import { touchingWoodPatches } from "./connectionContacts";
import { backingNailYield, backingNailYieldLine } from "./backingNailYield";
import { fastenerEntryThroughContact, fastenerLineProbe, fastenerReviews } from "./fastenings";
import { fastenerSegmentsOverlap } from "./fastenerPathConflicts";
import { levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { bindingHash } from "./ideaBindingState";
import { formatPreciseInches as dim } from "./measurement";
import type { Project, Section, V3 } from "./model";
import { backingNailLayoutSchema, backingNailPlanSchema, backingToeAngle, type BackingNailLayout, type BackingNailPlan } from "./partitionBackingNailsSchema";
import { partitionNails } from "./partitionNailingSchema";
import { linkedBackingReaction } from "./partitionBackingLoads";
import { savedPartitionFloorNailPaths } from "./partitionFloorFastening";
import { partLabel } from "./partLabels";
import { pieceThroughOpenings } from "./throughOpenings";

type Mark = { entrance: V3; tip: V3; radius: number; penetration: number; sideBearingIn: number };
type Placement = { edge: number; minimumEdge: number; pitch?: number; minimumPitch: number; below: boolean };
type Fit = { marks: Mark[]; issues: string[]; headId?: string; receiverId?: string; placement?: Placement };
type Backing = NonNullable<Section["partitionFloorBacking"]>[number];
const epsilon = 1e-6;
const vec = (xyz: V3) => new Vector3(...xyz);
export const backingNailSource = "https://awc.org/wp-content/uploads/2021/10/AWC_NDS2018-withCommentary_20210928_AWCWebsite_Chapter12.pdf";
export const backingNailSpacingSource = "https://awc.org/wp-content/uploads/2021/10/AWC_NDS2018-withCommentary_20200827_AWCWebsite_Commentary.pdf";
export const backingNailScope = "The 2018 NDS toe-nail trial starts one third of a nail length from the block end and drives at 30° to the side face. Compare one documented load direction with the adjusted allowable for the complete end connection. Verify the adopted standard, edge and spacing requirements, actual tool clearance, wood condition and any concurrent forces.";
export const backingNailNames = { end: "End nails through joist", "toe-first": "Toe nails from side A", "toe-opposite": "Toe nails from side B" } as const;
export const backingNailFindingId = (blockId: string, joistId: string) => `partition-backing-nails-${blockId}/${joistId}`;

function backingRecord(project: Project, blockId: string, joistId: string) {
  return project.sections.flatMap(({ partitionFloorBacking }) => partitionFloorBacking ?? [])
    .find((row) => row.blockId === blockId && row.joistIds.includes(joistId));
}

function layoutNails(project: Project, row: Backing, joistId: string, layout: BackingNailLayout,
  probe: ReturnType<typeof fastenerLineProbe>): Fit {
  const fail = (issue: string) => ({ marks: [], issues: [issue] });
  const { method, nail, count, spacingIn, rowRiseIn = 0, edgeIn, entryClearanceIn, pilot } = layout;
  const { length, diameter } = partitionNails[nail];
  const block = project.pieces.find(({ id }) => id === row.blockId);
  const joist = project.pieces.find(({ id }) => id === joistId);
  const frame = block && levelFloorMember(block);
  const joistFrame = joist && levelFloorMember(joist);
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  if (!block || !frame || !joist || [block, joist].some((piece) => piece.offcut || moving.has(piece.id) ||
    !isSawnFramingStock(piece.material) || piece.cutPlanes.length || pieceThroughOpenings(piece).length) || !joistFrame)
    return fail("Use two fixed, intact sawn members at this backing end.");
  if (Math.abs(frame.direction.dot(joistFrame.direction)) > epsilon)
    return fail("Restore the backing block perpendicular to the joist at this joint.");
  const area = frame.wide * block.size[frame.depthAxis];
  const contact = touchingWoodPatches(block, joist).find((patch) =>
    Math.abs(vec(patch.normal).dot(frame.direction)) >= 1 - epsilon && Math.abs(patch.area - area) <= epsilon);
  if (!contact) return fail("Restore full contact at this fitted block end before laying out nails.");
  if (count > 1 && spacingIn <= diameter + epsilon) return fail("Increase the entered nail spacing to separate the shafts.");
  const end = method === "end";
  const head = end ? joist : block, receiver = end ? block : joist;
  if (pilot) {
    const sideGravity = end ? pilot.joistGravity : pilot.blockGravity;
    const maximumPilot = diameter * (sideGravity > 0.60 ? 0.90 : 0.75);
    if (pilot.diameterIn > maximumPilot + epsilon)
      return fail(`Pilot diameter ${dim(pilot.diameterIn)} exceeds the ${dim(maximumPilot)} NDS limit in ${partLabel(project, head.id)} at G = ${sideGravity}.`);
  }
  const towardJoist = vec(contact.normal);
  const side = frame.across.clone().multiplyScalar(method === "toe-opposite" ? -1 : 1);
  const drive = end ? towardJoist.clone().negate().toArray()
    : towardJoist.clone().multiplyScalar(Math.cos(backingToeAngle)).addScaledVector(side, -Math.sin(backingToeAngle)).toArray();
  const marks: Mark[] = [], issues: string[] = [];
  let leastEdge = Infinity;
  for (let index = 0; index < count; index++) {
    const center = vec(contact.center);
    center.y += rowRiseIn + (index - (count - 1) / 2) * spacingIn;
    let entrance: V3;
    if (end) {
      try {
        entrance = fastenerEntryThroughContact(project, head, receiver, center.toArray(), drive).entrance;
      } catch {
        issues.push(`Nail ${index + 1} needs an exposed opposite joist face at the selected height.`);
        continue;
      }
    } else entrance = center.addScaledVector(towardJoist, -length / 3).addScaledVector(side, frame.wide / 2).toArray();
    const path = probe(head.id, receiver.id, entrance, drive, length, entryClearanceIn, diameter / 2);
    if (!path) {
      issues.push(`Nail ${index + 1} does not cross both retained wood members from the selected face.`);
      continue;
    }
    leastEdge = Math.min(leastEdge, path.edgeDistance);
    const penetration = Math.max(0, Math.min(length, path.receiverExit) - path.receiverEntry);
    marks.push({ entrance, tip: vec(entrance).addScaledVector(vec(drive), length).toArray(), radius: diameter / 2,
      penetration, sideBearingIn: path.receiverEntry });
    const label = `Nail ${index + 1}`;
    if (path.edgeDistance < edgeIn - epsilon) issues.push(`${label} has ${dim(path.edgeDistance)} at the closest face edge versus ${dim(edgeIn)} entered.`);
    if (length >= path.receiverExit - epsilon) issues.push(`${label} reaches or exits a far receiver face.`);
    else if (!path.clearOfSides) issues.push(`${label} does not keep the shaft inside the receiving wood.`);
    if (penetration < 6 * diameter - epsilon) issues.push(`${label} reaches ${dim(penetration)} into receiving wood versus ${dim(6 * diameter)} at 6D.`);
    if (path.blockedBy) issues.push(`${label} runs into ${partLabel(project, path.blockedBy)}.`);
    if (path.approachBlockedBy) issues.push(`${label} has a blocked straight approach at ${partLabel(project, path.approachBlockedBy)}.`);
  }
  const fit: Fit = { marks, issues, headId: head.id, receiverId: receiver.id };
  if (marks.length === count && Number.isFinite(leastEdge)) {
    const pitch = count > 1 ? Math.min(...marks.slice(1).map(({ entrance }, i) => entrance[1] - marks[i].entrance[1])) : undefined;
    const minimumEdge = 2.5 * diameter;
    const minimumPitch = (pilot ? 5 : 10) * diameter;
    fit.placement = { edge: leastEdge, minimumEdge, pitch, minimumPitch, below: leastEdge < minimumEdge - epsilon ||
      pitch !== undefined && pitch < minimumPitch - epsilon };
  }
  return fit;
}

export function savedBackingNailPaths(project: Project, memberIds: ReadonlySet<string>,
  exclude?: { blockId: string; joistId: string }, probe?: ReturnType<typeof fastenerLineProbe>) {
  const rows = project.sections.flatMap(({ partitionFloorBacking }) => (partitionFloorBacking ?? []).flatMap((record) =>
    (record.endNails ?? []).filter(({ joistId }) => record.joistIds.includes(joistId) &&
      (memberIds.has(record.blockId) || memberIds.has(joistId)) &&
      !(exclude?.blockId === record.blockId && exclude.joistId === joistId)).map((end) => ({ record, end }))));
  if (!rows.length) return [];
  const worldProbe = probe ?? fastenerLineProbe(project);
  // Reconstruct physical paths without recursively checking the other saved rows.
  return rows.map(({ record, end: { joistId, input } }) => ({ blockId: record.blockId, joistId,
    marks: layoutNails(project, record, joistId, input, worldProbe).marks }));
}

export function fitBackingNails(project: Project, blockId: string, joistId: string, draft: BackingNailLayout): Fit {
  const input = backingNailLayoutSchema.strip().safeParse(draft);
  if (!input.success) return { marks: [], issues: ["Enter the nail layout and any pilot-hole dimensions and specific gravities."] };
  const row = backingRecord(project, blockId, joistId);
  if (!row) return { marks: [], issues: ["Choose a fitted floor backing block and one of its recorded joists."] };
  const probe = fastenerLineProbe(project);
  const fit = layoutNails(project, row, joistId, input.data, probe);
  if (!fit.issues.length) {
    const members = new Set([blockId, joistId]);
    for (const other of savedBackingNailPaths(project, members, { blockId, joistId }, probe)) {
      if (fit.marks.some((mark) => other.marks.some((candidate) => fastenerSegmentsOverlap(mark, candidate)))) {
        const pair = `${partLabel(project, other.blockId)} to ${partLabel(project, other.joistId)}`;
        fit.issues.push(`A nail shaft conflicts with the saved backing row ${pair}.`);
      }
    }
    const plateHit = savedPartitionFloorNailPaths(project, members).find(({ path }) =>
      fit.marks.some((mark) => fastenerSegmentsOverlap(mark, path)));
    if (plateHit) fit.issues.push(`A nail shaft conflicts with the saved ${partLabel(project, plateHit.plateId)} bottom plate nail at ${dim(plateHit.station)} from the plate start.`);
    if (project.fastenerPlans.some(({ head, receiver }) => members.has(head.pieceId) || members.has(receiver.pieceId))) {
      const occupied = fastenerReviews(project).filter(({ plan }) => members.has(plan.head.pieceId) || members.has(plan.receiver.pieceId))
        .flatMap(({ locations }) => locations.flatMap(({ state, entranceWorld, tipWorld, pathDimensions }) => state === "path-reviewed" && entranceWorld && tipWorld
          ? [{ entrance: entranceWorld, tip: tipWorld, radius: (pathDimensions?.pilotDiameter ?? 0) / 2 }] : []));
      if (fit.marks.some((mark) => occupied.some((candidate) => fastenerSegmentsOverlap(mark, candidate))))
        fit.issues.push("A nail shaft conflicts with a current saved screw path.");
    }
  }
  return fit;
}

export function compareBackingNailDemand(input: BackingNailPlan, fit?: Fit) {
  if (input.action === "withdrawal" && input.method === "end") return { state: "hold" as const,
    detail: "The receiving nail points are in block end grain. The NDS assigns no nail withdrawal value for that geometry." };
  const placement = fit?.placement;
  if (placement?.below && !input.placementBasis) return { state: "hold" as const,
    detail: "Revise the nail row or document a project-specific placement detail for the short edge clearance or spacing." };
  const yieldCheck = input.lateralYield && fit && backingNailYield(input, fit, input.lateralYield);
  if (input.lateralYield && !yieldCheck) return { state: "hold" as const,
    detail: "Resolve the nail paths before comparing modeled lateral yield values." };
  const allowableLbf = Math.min(input.allowableLbf, yieldCheck?.sumLbf ?? Infinity);
  const ratio = input.demandLbf / allowableLbf;
  const evidence = input.lateralYield;
  const yieldDetail = yieldCheck && evidence
    ? ` Entered whole-joint allowable ${input.allowableLbf} lbf. ${backingNailYieldLine(yieldCheck)} Block G ${evidence.blockGravity} · joist G ${evidence.joistGravity} · nail bending yield ${evidence.dowelYieldPsi} psi · remaining factors ${evidence.otherFactors}.` : "";
  return { state: ratio > 1 + epsilon ? "exceeded" as const : "within" as const,
    allowableLbf,
    detail: `${Number(input.demandLbf.toFixed(4))} lbf ${input.action} demand versus ${yieldCheck ? Number(allowableLbf.toFixed(4)) : allowableLbf} lbf adjusted allowable for the end connection · ${Number((ratio * 100).toFixed(2))}% used.${yieldDetail}` +
      (placement?.below && input.placementBasis ? ` Project-specific placement detail · ${input.placementBasis}.` : "") };
}

function signature(project: Project, blockId: string, joistId: string, input: BackingNailPlan, fit: Fit) {
  const pieces = [blockId, joistId].map((id) => project.pieces.find((piece) => piece.id === id)).map((piece) =>
    piece && [piece.id, piece.material, piece.size, piece.position, piece.rotation, piece.stockLengthAxis]);
  const context = project.projectCode;
  // Prior plans were bound to the physical mark coordinates and receiving penetration.
  const marks = input.lateralYield ? fit.marks : fit.marks.map(({ entrance, tip, radius, penetration }) => ({ entrance, tip, radius, penetration }));
  return bindingHash(["backing-nails-v1", pieces, input, marks, context?.region, context?.siteReference,
    context?.buildingAuthority, context?.authorityBasis, context?.projectDate, context?.codePath]);
}

export function savedBackingNails(project: Project, row: Backing, joistId: string) {
  const saved = row.endNails?.find((item) => item.joistId === joistId);
  if (!saved) return;
  const fit = fitBackingNails(project, row.blockId, joistId, saved.input);
  const link = saved.input.blockReaction;
  const reaction = link && linkedBackingReaction(project, row, joistId, link);
  if (link && !reaction) fit.issues.push("Reconfirm the linked block load case and the reaction direction at this end.");
  const checked = reaction ? { ...saved.input, demandLbf: reaction.demandLbf } : saved.input;
  const load = compareBackingNailDemand(checked, fit);
  const current = !fit.issues.length && signature(project, row.blockId, joistId, saved.input, fit) === saved.signature;
  return { fit, input: checked, load, current, reaction };
}

export function saveBackingNails(project: Project, blockId: string, joistId: string, draft: BackingNailPlan | null): Project {
  const record = backingRecord(project, blockId, joistId);
  if (!record) throw Error("The fitted backing end changed. Reopen the end connection.");
  let input = draft && backingNailPlanSchema.parse(draft);
  if (input?.blockReaction) {
    const reaction = linkedBackingReaction(project, record, joistId, input.blockReaction);
    if (!reaction || reaction.demandLbf <= epsilon) throw Error("Use a current, nonzero reaction from the saved block load case.");
    input = { ...input, demandLbf: reaction.demandLbf };
  }
  const fit = input && fitBackingNails(project, blockId, joistId, input);
  if (input && fit) {
    const comparison = compareBackingNailDemand(input, fit);
    if (fit.issues.length || comparison.state === "hold")
      throw Error(`Resolve the nail layout or load direction before saving this end. ${fit.issues[0] ?? comparison.detail}`);
  }
  const end = input && fit ? [{ joistId, input, signature: signature(project, blockId, joistId, input, fit) }] : [];
  return { ...project, sections: project.sections.map((section) => section.partitionFloorBacking?.some((row) => row.blockId === blockId)
    ? { ...section, partitionFloorBacking: section.partitionFloorBacking.map((row) => row.blockId === blockId
      ? { ...row, endNails: [...(row.endNails ?? []).filter((item) => item.joistId !== joistId), ...end] } : row) } : section) };
}

export function backingNailLines(project: Project, fit: Fit, input: BackingNailLayout) {
  if (fit.issues.length) return fit.issues;
  const { headId, receiverId, placement, marks } = fit;
  if (!headId || !receiverId || !marks.length) return [];
  return [`${backingNailNames[input.method]} · ${marks.length} × ${partitionNails[input.nail].name} · ${partLabel(project, headId)} into ${partLabel(project, receiverId)}. ` +
    `${dim(Math.min(...marks.map(({ penetration }) => penetration)))} modeled receiving penetration.`,
  ...(placement ? [`NDS Commentary placement · ${dim(placement.edge)} closest modeled face edge versus ${dim(placement.minimumEdge)} recommended` +
    (placement.pitch === undefined ? "" : ` · ${dim(placement.pitch)} across-grain pitch versus ${dim(placement.minimumPitch)} recommended`) +
    (input.pilot ? ` · ${dim(input.pilot.diameterIn)} pilot in ${partLabel(project, headId)}` : " · driven without recorded pilot") +
    (placement.below ? ". Below the placement recommendation." : ". Meets these placement recommendations.")] : []),
  ...(input.rowRiseIn ? [`Row center ${dim(Math.abs(input.rowRiseIn))} ${input.rowRiseIn > 0 ? "above" : "below"} the block center.`] : []),
  ...(input.method === "end" ? [] : ["Drive toward the joist at 30° to the block side face from each marked entry."]),
  ...marks.map(({ entrance }, index) => `Nail ${index + 1} entry · X ${dim(entrance[0])}, Y ${dim(entrance[1])}, Z ${dim(entrance[2])}.`)];
}
