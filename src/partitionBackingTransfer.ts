import { Vector3 } from "three";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { elasticPointLoadEffects, pointReactions } from "./floorJoistElastic";
import type { JoistPointLoad } from "./floorJoistLoads";
import { floorServiceCaseKey } from "./floorReceiverLoads";
import { bindingHash } from "./ideaBindingState";
import { formatPreciseInches as dim } from "./measurement";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { savedBackingBlockLoad, type PartitionBackingRecord } from "./partitionBackingLoads";
import { backingJoistTransferInputSchema, sharedBackingRestraintInputSchema, sharedBackingRestraintsSchema,
  type BackingBlockLoad, type BackingJoistTransferInput, type SharedBackingRestraintInput } from "./partitionBackingLoadsSchema";
import { savedBackingNails } from "./partitionBackingNails";
import { subfloorReviews } from "./subfloor";

export const backingTransferId = (id: string) => `partition-backing-transfer-${id}`;
export const backingTransferScope = "Link additional block loads to a floor service case and document the local torsional restraint. The vertical joist and shared restraint checks allow each block’s recorded live load to vary independently while retaining its dead load.";
const round = (value: number) => Number(value.toFixed(4));

export type SharedBackingRestraint = {
  id: string; signature: string; blockIds: string[]; joistId: string; station: number;
  dead: number; concurrent: number; clockwise: number; counterclockwise: number;
  state: "inputs" | "stale" | "exceeded" | "within";
  evidence?: SharedBackingRestraintInput;
};

type TransferEnd = { joistId: string; point: Extract<JoistPointLoad, { backingBlockId: string }>; offsetIn: number; torqueLbfIn: number; geometrySignature: string;
  issues: string[]; exceeded: boolean; shared?: SharedBackingRestraint; restraint?: BackingJoistTransferInput["restraint"][number] };
export type BackingTransferReview = { blockId: string; joistIds: string[]; caseKey?: string; ends: TransferEnd[];
  status: "inputs" | "review" | "exceeded" | "ready"; detail: string; basis?: string };

export function backingFloorCases(project: Project) {
  const loads = new Map((project.subfloorJoistPlans ?? []).flatMap(({ panelId, load }) => load ? [[panelId, load] as const] : []));
  const cases = new Map<string, { label: string; joists: Set<string> }>();
  for (const { panelId, layout } of subfloorReviews(project, [...loads.keys()])) {
    if (!layout) continue;
    const load = loads.get(panelId)!;
    const key = floorServiceCaseKey(load);
    const info = cases.get(key) ?? { label: `${load.basis} · ${load.deadPsf} psf dead + ${load.livePsf} psf live`, joists: new Set<string>() };
    for (const joist of layout.joistIds) info.joists.add(joist);
    cases.set(key, info);
  }
  return cases;
}

function loadSignature(input: BackingBlockLoad, geometrySignature: string) {
  return bindingHash([geometrySignature, input.name, input.basis, input.uniformLbf > 0,
    input.points.map(({ direction, from, stationIn }) => [direction, from, stationIn])]);
}

function evaluateBlockTransfer(project: Project, record: PartitionBackingRecord,
  cases: ReturnType<typeof backingFloorCases>): BackingTransferReview | undefined {
  const load = savedBackingBlockLoad(project, record);
  if (!load && !record.transfer) return;
  const saved = record.transfer;
  const base = { blockId: record.blockId, joistIds: record.joistIds };
  const owners = project.sections.flatMap(({ partitionFloorBacking }) => partitionFloorBacking ?? []).filter(({ blockId }) => blockId === record.blockId);
  if (owners.length > 1) return { ...base, joistIds: [...new Set(owners.flatMap(({ joistIds }) => joistIds))], ends: [],
    status: "review", detail: "Resolve duplicate records for this backing block before transferring its reactions." };
  if (!saved) return { ...base, ends: [], status: "inputs", detail: "Match the backing load case to the receiving floor case and classify the additional loads." };
  const route = saved.input;
  const floor = cases.get(route.caseKey);
  if (!floor || !record.joistIds.every((id) => floor.joists.has(id))) return {
    ...base, ends: [], status: "review", detail: "Select a current floor service case covering both receiving joists.",
  };
  const matched = { ...base, caseKey: route.caseKey };
  const open = (detail: string): BackingTransferReview => ({ ...matched, ends: [], status: "review", detail });
  if (!load?.current || !load.result.block || !load.result.points || !load.result.signature) return open("Reconfirm the current block load case before transferring its reactions.");
  if (saved.loadSignature !== loadSignature(load.input, load.result.signature) || route.pointKinds.length !== load.input.points.length)
    return open("Reconfirm load classification and restraint for the changed block load case.");
  const block = load.result.block;
  const deadUniform = route.uniformKind === "dead" ? load.input.uniformLbf / block.span : 0;
  const deadEffects = elasticPointLoadEffects(block.span, [0, block.span],
    load.result.points.filter((_, i) => route.pointKinds[i] === "dead"), deadUniform);
  const bendingPsi = 6 * Math.max(deadEffects.positive, deadEffects.negative) / (block.width * block.depth ** 2);
  const shearPsi = 1.5 * deadEffects.shear / (block.width * block.depth);
  const section = load.input.section;
  const blockExceeded = !!load.result.exceeded || !!section && (bendingPsi > section.bendingPsi + epsilon || shearPsi > section.shearPsi + epsilon);
  const reactions = { dead: [0, 0], live: [0, 0] };
  for (const [index, point] of load.result.points.entries()) {
    const bucket = reactions[route.pointKinds[index]];
    pointReactions([0, block.span], point).forEach((force, site) => { bucket[site] += force; });
  }
  reactions[route.uniformKind][0] += load.input.uniformLbf / 2;
  reactions[route.uniformKind][1] += load.input.uniformLbf / 2;
  const ends: TransferEnd[] = [];
  for (const [index, joistId] of record.joistIds.entries()) {
    const member = project.pieces.find(({ id }) => id === joistId);
    const joist = member && levelFloorMember(member);
    if (!joist) return open("Restore both modeled receiving joists before transferring the block loads.");
    const arm = new Vector3(...block.contactPoints[index]).sub(joist.origin);
    const station = arm.dot(joist.direction);
    if (station < -epsilon || station > joist.long + epsilon) return open("A fitted block contact falls outside its receiving joist length.");
    const offsetIn = arm.dot(joist.across);
    const dead = reactions.dead[index], live = reactions.live[index];
    const maximum = Math.max(Math.abs(dead), Math.abs(dead + live));
    const torqueLbfIn = Math.abs(offsetIn) * maximum;
    const point = { backingBlockId: record.blockId, station: Math.max(0, Math.min(station, joist.long)), deadLbf: dead, liveLbf: live };
    const issues: string[] = [];
    let exceeded = false;
    if (maximum > epsilon) {
      const nails = savedBackingNails(project, record, joistId);
      const sign = nails?.input.blockReaction?.direction === "down" ? -1 : 1;
      if (!nails?.current || !nails.reaction)
        issues.push(nails?.fit.issues[0] ?? "Link a current end connection comparison to this block reaction.");
      else if (nails.load.state === "hold") issues.push(nails.load.detail);
      else if ([dead, dead + live].some((force) => force * sign < -epsilon))
        issues.push("A dead-only or combined pattern requires the opposite connection direction. Review the end attachment for both directions.");
      else if (maximum > nails.load.allowableLbf + epsilon) {
        issues.push(`${round(maximum)} lbf end demand exceeds the ${round(nails.load.allowableLbf)} lbf adjusted nail allowance.`);
        exceeded = true;
      }
    }
    ends.push({ joistId, point, offsetIn, torqueLbfIn, geometrySignature: load.result.signature, issues, exceeded,
      restraint: route.restraint.find((value) => value.joistId === joistId) });
  }
  return { ...matched, ends, basis: route.basis, status: blockExceeded ? "exceeded" : section ? "ready" : "review",
    detail: blockExceeded ? "The backing block exceeds a recorded section limit under dead-only or combined loading."
      : section ? "" : "Record adjusted bending and shear allowables for the backing block." };
}

function applySharedRestraints(project: Project, reviews: BackingTransferReview[]) {
  const byJoistCase = new Map<string, TransferEnd[]>();
  for (const { caseKey, ends } of reviews) if (caseKey) {
    for (const end of ends) if (end.torqueLbfIn > epsilon) {
      const key = JSON.stringify([end.joistId, caseKey]);
      const atJoist = byJoistCase.get(key) ?? [];
      atJoist.push(end);
      byJoistCase.set(key, atJoist);
    }
  }
  const saved = new Map(project.sharedBackingRestraints?.map((row) => [row.groupId, row]));
  for (const [key, ends] of byJoistCase) {
    const stations: TransferEnd[][] = [];
    for (const end of ends.sort((a, b) => a.point.station - b.point.station)) {
      const previous = stations.at(-1);
      if (previous && end.point.station - previous[0].point.station <= epsilon) previous.push(end);
      else stations.push([end]);
    }
    for (const station of stations) {
      if (station.length < 2) continue;
      const byBlock = [...station].sort((a, b) => a.point.backingBlockId.localeCompare(b.point.backingBlockId));
      const blockIds = byBlock.map(({ point }) => point.backingBlockId);
      const id = bindingHash([key, blockIds]);
      const signature = bindingHash(byBlock.map(({ geometrySignature, point, offsetIn }) => [geometrySignature, point.station, offsetIn]));
      const entry = saved.get(id);
      const evidence = entry?.signature === signature ? entry.input : undefined;
      // A positive moment vector points along the joist axis, clockwise when viewed from its start.
      const dead = station.reduce((sum, { point, offsetIn }) => sum + point.deadLbf * offsetIn, 0);
      const live = station.map(({ point, offsetIn }) => point.liveLbf * offsetIn);
      const concurrent = dead + live.reduce((sum, moment) => sum + moment, 0);
      // Each block's recorded live loads act together. Sum the contributions of either sign for its governing direction.
      const clockwise = Math.max(0, dead + live.reduce((sum, moment) => sum + Math.max(0, moment), 0));
      const counterclockwise = Math.max(0, -dead - live.reduce((sum, moment) => sum + Math.min(0, moment), 0));
      const state = !evidence ? entry ? "stale" : "inputs"
        : clockwise > evidence.clockwiseLbfIn + epsilon || counterclockwise > evidence.counterclockwiseLbfIn + epsilon ? "exceeded" : "within";
      const shared: SharedBackingRestraint = { id, signature, blockIds, joistId: station[0].joistId, station: station[0].point.station,
        dead, concurrent, clockwise, counterclockwise, state, evidence };
      for (const end of station) end.shared = shared;
    }
  }
}

function finishBackingTransfer(review: BackingTransferReview): BackingTransferReview {
  if (!review.ends.length) return review;
  for (const end of review.ends) {
    const { shared, restraint, torqueLbfIn } = end;
    if (shared) {
      if (shared.state === "exceeded") end.exceeded = true;
    } else if (torqueLbfIn > epsilon && !restraint) {
      end.issues.push("Record the adjusted allowable for the torsional restraint at this joist.");
    } else if (restraint && torqueLbfIn > restraint.allowableLbfIn + epsilon) {
      end.issues.push(`${round(torqueLbfIn)} lbf·in exceeds the entered ${restraint.allowableLbfIn} lbf·in restraint allowable.`);
      end.exceeded = true;
    }
  }
  const exceeded = review.status === "exceeded" || review.ends.some((end) => end.exceeded);
  const issues = [review.detail,
    review.ends.some(({ shared }) => shared?.state === "exceeded") ? "The shared joist restraint exceeds a directional allowable."
      : review.ends.some(({ shared }) => shared && shared.state !== "within") ? "Resolve the shared torsional restraint before transferring the backing loads." : "",
    review.ends.some((end) => end.exceeded && end.issues.length) ? "A backing attachment or torsional limit is exceeded."
      : review.ends.some((end) => end.issues.length) ? "Resolve the end attachment and torsional restraint for the linked floor case." : "",
  ].filter(Boolean);
  return { ...review, status: exceeded ? "exceeded" : issues.length ? "review" : "ready",
    detail: issues.join(" ") || "The signed vertical reactions enter the linked floor case at the actual joist stations." };
}

export function backingTransferReviews(project: Project, savedCases?: ReturnType<typeof backingFloorCases>) {
  const records = project.sections.flatMap(({ partitionFloorBacking }) => partitionFloorBacking?.filter(({ load, transfer }) => load || transfer) ?? []);
  if (!records.length) return [];
  const cases = savedCases ?? backingFloorCases(project);
  const reviews = [...new Map(records.map((record) => [record.blockId, record])).values()].flatMap((record) => {
    const result = evaluateBlockTransfer(project, record, cases);
    return result ? [result] : [];
  });
  applySharedRestraints(project, reviews);
  return reviews.map(finishBackingTransfer);
}

export function evaluateBackingTransfer(project: Project, record: PartitionBackingRecord,
  cases?: ReturnType<typeof backingFloorCases>) {
  return backingTransferReviews(project, cases).find(({ blockId }) => blockId === record.blockId);
}

export function saveSharedBackingRestraint(project: Project, groupId: string, draft: SharedBackingRestraintInput | null): Project {
  const rows = (project.sharedBackingRestraints ?? []).filter((row) => row.groupId !== groupId);
  if (draft) {
    const input = sharedBackingRestraintInputSchema.parse(draft);
    const group = backingTransferReviews(project).flatMap(({ ends }) => ends).find(({ shared }) => shared?.id === groupId)?.shared;
    if (!group) throw Error("Link the block loads to this floor case before recording the shared restraint.");
    rows.push({ groupId, signature: group.signature, input });
  }
  return { ...project, sharedBackingRestraints: rows.length ? sharedBackingRestraintsSchema.parse(rows) : undefined };
}

export function saveBackingTransfer(project: Project, blockId: string, draft: BackingJoistTransferInput | null): Project {
  const record = project.sections.flatMap(({ partitionFloorBacking }) => partitionFloorBacking ?? []).find((row) => row.blockId === blockId);
  if (!record) throw Error("Choose a recorded backing block before linking its reactions.");
  let transfer: PartitionBackingRecord["transfer"];
  if (draft) {
    const input = backingJoistTransferInputSchema.parse(draft);
    const load = savedBackingBlockLoad(project, record);
    const floor = backingFloorCases(project).get(input.caseKey);
    if (!load?.current || !load.result.signature || input.pointKinds.length !== load.input.points.length ||
      !floor || !record.joistIds.every((id) => floor.joists.has(id)) || input.restraint.some(({ joistId }) => !record.joistIds.includes(joistId)))
      throw Error("Confirm the current block loads and select a saved floor case covering both receiving joists.");
    transfer = { input, loadSignature: loadSignature(load.input, load.result.signature) };
  }
  return { ...project, sections: project.sections.map((section) => section.partitionFloorBacking?.some((row) => row.blockId === blockId)
    ? { ...section, partitionFloorBacking: section.partitionFloorBacking.map((row) => row.blockId === blockId ? { ...row, transfer } : row) } : section) };
}

export function backingTransferLines(project: Project, review: BackingTransferReview) {
  return [review.detail, ...(review.basis ? [`Additional load basis · ${review.basis}`] : []),
    ...review.ends.flatMap(({ joistId, point, offsetIn, torqueLbfIn, issues, restraint, shared }) => [
    `${partLabel(project, joistId)} · ${dim(point.station)} from joist start · ${round(point.deadLbf)} lbf dead and ${round(point.liveLbf)} lbf live (downward positive) · ` +
    `${dim(Math.abs(offsetIn))} offset · ${round(torqueLbfIn)} lbf·in peak local torsional demand from this block.` +
    (!shared && restraint ? ` ${restraint.allowableLbfIn} lbf·in adjusted allowable · ${restraint.basis}.` : "") +
    (issues.length ? ` ${issues.join(" ")}` : ""),
    ...(shared ? [`Shared restraint on ${partLabel(project, shared.joistId)} for ${shared.blockIds.map((id) => partLabel(project, id)).join(", ")} at ${dim(shared.station)} from joist start.`,
      `Shared twist · ${round(shared.dead)} lbf·in dead only · ${round(shared.concurrent)} lbf·in with all live load (clockwise positive) · ` +
        `${round(shared.clockwise)} lbf·in clockwise and ${round(shared.counterclockwise)} lbf·in counterclockwise governing.`,
      shared.evidence ? `Shared adjusted allowables · ${shared.evidence.clockwiseLbfIn} lbf·in clockwise and ${shared.evidence.counterclockwiseLbfIn} lbf·in counterclockwise · ${shared.evidence.basis}.`
        : shared.state === "stale" ? "Reconfirm the shared restraint for the changed station or connections."
          : "Record one shared restraint detail with an adjusted allowable for each direction."] : []),
  ])];
}
