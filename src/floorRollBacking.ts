import { bearingContactSignature } from "./bearingDecisions";
import type { BlockBackingAction } from "./bearingBlockAttachment";
import { connectorPhysicalIntent } from "./connectorIntent";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import type { FloorBeamRollReview, FloorRollDirection } from "./floorBeamRoll";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import { floorRollBackingEvidenceListSchema, floorRollBackingInputSchema, type FloorRollBackingInput } from "./floorRollBackingSchema";
import { bindingHash } from "./ideaBindingState";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { pieceThroughOpenings } from "./throughOpenings";

export const floorRollBackingSource = "https://engineeringstatics.org/statically-equivalent-systems.html";
export const floorRollBackingScope = "Adds the linked block forces and couples about the backing member’s modeled center in world X, Y and Z. Opposite roll directions at a seat are alternative cases. Different seats can vary independently. Check the original application points for internal stresses and confirm the complete onward attachment and concurrent loads.";
export const floorRollBackingAxes = [
  ["Force along X", "lbf"], ["Force along Y", "lbf"], ["Force along Z", "lbf"],
  ["Moment about X", "lbf·in"], ["Moment about Y", "lbf·in"], ["Moment about Z", "lbf·in"],
] as const;
type Action = [number, number, number, number, number, number];
type Alternatives = { clockwise?: Action; counterclockwise?: Action };
type Limit = FloorRollBackingInput["allowables"][number];
const zero: Action = [0, 0, 0, 0, 0, 0];
const total = (a: Action, b: Action) => a.map((value, i) => value + b[i]) as Action;
const clean = (value: number) => Math.abs(value) <= epsilon ? 0 : value;

export function floorRollActionAbout({ force: [fx, fy, fz], moment, point }: BlockBackingAction, center: V3): Action {
  const [x, y, z] = point.map((value, i) => value - center[i]);
  return [fx, fy, fz, moment[0] + y * fz - z * fy, moment[1] + z * fx - x * fz, moment[2] + x * fy - y * fx];
}

export function floorRollBackingEnvelope(groups: readonly Alternatives[], allowables?: readonly Limit[]) {
  const alternatives = groups.map(({ clockwise, counterclockwise }) => [zero, ...(clockwise ? [clockwise] : []),
    ...(counterclockwise ? [counterclockwise] : [])]);
  const bounds = floorRollBackingAxes.map((_, i) => {
    const axis = alternatives.map((cases) => cases.map((action) => action[i]));
    return [clean(axis.reduce((sum, values) => sum + Math.min(...values), 0)),
      clean(axis.reduce((sum, values) => sum + Math.max(...values), 0))] as const;
  });
  const active = bounds.flatMap(([low, high], i) => low || high ? [i] : []);
  const loadDirections = active.map((i) => {
    const [low, high] = bounds[i];
    const limit = allowables?.[i] ?? null;
    return { i, low, high, limit, exceeded: limit !== null && Math.max(-low, high) > limit * (1 + 1e-10) };
  });
  if (loadDirections.some(({ limit }) => limit === null)) return { bounds, loadDirections, utilization: undefined };
  // Linear interaction is the maximum signed, weighted sum over all signs.
  // For each sign, each seat contributes at most one of its alternative cases.
  let utilization = 0;
  for (let mask = 0; mask < 2 ** active.length; mask++) {
    const weights = active.map((i, bit) => (mask & (1 << bit) ? 1 : -1) / allowables![i]!);
    const ratio = alternatives.reduce((sum, cases) => sum + Math.max(...cases.map((action) =>
      active.reduce((part, i, bit) => part + action[i] * weights[bit], 0))), 0);
    utilization = Math.max(utilization, ratio);
  }
  return { bounds, loadDirections, utilization: active.length ? utilization : 0 };
}

type Route = BlockBackingAction & { beamId: string; seatId: string; blockId: string; direction: FloorRollDirection; trial: boolean };
const caseId = (backingId: string, caseKey: string) => bindingHash([backingId, caseKey]);

function backingSignature(project: Project, member: Piece, routes: Route[]) {
  const attached = (first: string, second: string) => first === member.id || second === member.id;
  const fasteners = project.fastenerPlans.filter(({ head, receiver }) => attached(head.pieceId, receiver.pieceId));
  const connectors = project.connectorPlans.filter(({ base, post }) => attached(base.pieceId, post.pieceId));
  const neighbors = [...new Set([...fasteners.flatMap(({ head, receiver }) => [head.pieceId, receiver.pieceId]),
    ...connectors.flatMap(({ base, post }) => [base.pieceId, post.pieceId])])].sort();
  const pieces = new Map(project.pieces.map((piece) => [piece.id, piece]));
  const relative = neighbors.map((id) => {
    const piece = pieces.get(id);
    return piece && [id, piece.cutStock?.id, bearingContactSignature(member, piece), pieceThroughOpenings(piece)];
  });
  const actions = routes.map(({ beamId, seatId, blockId, direction, point, force, moment }) => {
    const round = (value: number) => Number(value.toFixed(6));
    return JSON.stringify([beamId, seatId, blockId, direction, point.map((value, i) => round(value - member.position[i])),
      force.map(round), moment.map(round)]);
  }).sort();
  return bindingHash([member.size, member.rotation, member.material, member.stockLengthAxis, member.cutStock?.id,
    pieceThroughOpenings(member), project.projectCode, actions, relative, fasteners.map(fastenerPhysicalIntent),
    connectors.map(connectorPhysicalIntent)]);
}

export function floorRollBackingReviews(project: Project, receivers: FloorReceiverLoadReview[],
  rolls: ReadonlyMap<string, FloorBeamRollReview | undefined>) {
  const groups = new Map<string, { backingId: string; caseKey: string; routes: Route[] }>();
  const feeds = new Map<string, Set<string>>();
  const blockSources = new Map<string, Set<string>>();
  for (const { id, pieceId, caseKey } of receivers) {
    const roll = rolls.get(id);
    if (!roll || !("traces" in roll)) continue;
    for (const { seatId, direction, actions } of roll.traces ?? []) for (const action of actions) {
      const key = caseId(action.backingId, caseKey);
      const source = caseId(pieceId, caseKey);
      const destinations = feeds.get(source) ?? new Set<string>();
      destinations.add(key);
      feeds.set(source, destinations);
      const block = caseId(action.blockId, caseKey);
      const upstream = blockSources.get(block) ?? new Set<string>();
      upstream.add(JSON.stringify([pieceId, seatId]));
      blockSources.set(block, upstream);
      const group = groups.get(key) ?? { backingId: action.backingId, caseKey, routes: [] };
      group.routes.push({ ...action, beamId: pieceId, seatId, direction,
        trial: roll.status !== "within" || !!roll.backingUnresolved?.length });
      groups.set(key, group);
    }
  }
  for (const { backingId, caseKey } of project.floorRollBackingEvidence ?? []) {
    const key = caseId(backingId, caseKey);
    if (!groups.has(key)) groups.set(key, { backingId, caseKey, routes: [] });
  }
  return [...groups].map(([id, { backingId, caseKey, routes }]) => {
    const piece = project.pieces.find((member) => member.id === backingId && !member.offcut);
    const evidence = project.floorRollBackingEvidence?.find((item) => item.backingId === backingId && item.caseKey === caseKey);
    const sourceIds = [...new Set(routes.flatMap(({ beamId, blockId }) => [beamId, blockId]))];
    const common = { id, backingId, caseKey, routes, evidence, sourceIds, datum: piece?.position, title: `Roll backing ${partLabel(project, backingId)}` };
    if (!piece || !routes.length) return { ...common, status: "unavailable" as const,
      detail: "Restore the fixed backing member and its linked blocking reactions." };
    const grouped = new Map<string, Alternatives>();
    for (const route of routes) {
      const key = JSON.stringify([route.beamId, route.seatId]);
      const group = grouped.get(key) ?? {};
      group[route.direction] = total(group[route.direction] ?? zero, floorRollActionAbout(route, piece.position));
      grouped.set(key, group);
    }
    const signature = backingSignature(project, piece, routes);
    const current = evidence?.signature === signature;
    const demand = floorRollBackingEnvelope([...grouped.values()], current ? evidence?.allowables : undefined);
    const active = { ...common, signature, demand };
    if (!evidence) return { ...active, status: "missing" as const,
      detail: "Record the backing member’s design limits and the connection that carries these actions onward." };
    if (!current) return { ...active, status: "stale" as const,
      detail: "The incoming actions, backing member, onward connections or code basis changed. Reconfirm the comparison." };
    if (demand.loadDirections.some(({ exceeded }) => exceeded) || evidence.interaction === "linear" && (demand.utilization ?? 0) > 1 + 1e-10)
      return { ...active, status: "exceeded" as const, detail: "A directional limit or the documented concurrent-action limit is exceeded." };
    if (demand.utilization === undefined || demand.loadDirections.length > 1 && evidence.interaction !== "linear")
      return { ...active, status: "partial" as const, detail: "Document every loaded direction and the interaction for concurrent force and moment." };
    if (routes.some(({ trial }) => trial)) return { ...active, status: "partial" as const,
      detail: "Resolve the upstream roll checks and assign all blocking forces and independent moments before using this comparison." };
    if (routes.some(({ blockId }) => (blockSources.get(caseId(blockId, caseKey))?.size ?? 0) > 1))
      return { ...active, status: "partial" as const, detail: "A block receives roll from several sources. Resolve the combined load at that block and its attachments." };
    const visited = new Set<string>();
    const next = [...feeds.get(id) ?? []];
    while (next.length) {
      const key = next.pop()!;
      if (key === id) return { ...active, status: "partial" as const,
        detail: "The modeled route returns the load to a previous member. Resolve the shared bracing path to a fixed support." };
      if (visited.has(key)) continue;
      visited.add(key);
      next.push(...feeds.get(key) ?? []);
    }
    return { ...active, status: "within" as const, detail: "The combined linked actions are within the documented backing comparison for this case." };
  });
}

export type FloorRollBackingReview = ReturnType<typeof floorRollBackingReviews>[number];

export function saveFloorRollBacking(project: Project, row: FloorRollBackingReview, input: FloorRollBackingInput | null) {
  const { backingId, caseKey } = row;
  const plans = (project.floorRollBackingEvidence ?? []).filter((item) => item.backingId !== backingId || item.caseKey !== caseKey);
  if (input) {
    if (!("signature" in row) || !row.signature) throw Error("Restore the current blocking and backing load path before saving limits.");
    plans.push({ ...floorRollBackingInputSchema.parse(input), backingId, caseKey, signature: row.signature });
  }
  return { ...project, floorRollBackingEvidence: floorRollBackingEvidenceListSchema.parse(plans), guideFingerprint: null };
}

export function floorRollBackingLines(project: Project, row: FloorRollBackingReview) {
  const amount = (value: number) => Number(value.toPrecision(5));
  const demand = "demand" in row ? row.demand : undefined;
  return [row.detail, ...(demand ? [
    `${row.routes.length} linked force or moment contributions from ${[...new Set(row.routes.map(({ beamId }) => partLabel(project, beamId)))].join(", ")}.`,
    ...demand.loadDirections.map(({ i, low, high, limit }) => {
      const [label, unit] = floorRollBackingAxes[i];
      return `${label} · ${amount(low)} to ${amount(high)} ${unit}${limit === null ? "" : ` · ${amount(limit)} ${unit} allowable magnitude`}.`;
    }),
    ...(!demand.loadDirections.length ? ["The linked actions balance at this datum. Verify internal stresses at the individual load locations."] : []),
    ...(row.evidence?.interaction === "linear" && demand.utilization !== undefined ? [
      `Peak concurrent linear utilization ${amount(demand.utilization * 100)}%.`,
    ] : []),
  ] : []), ...(row.evidence ? [`Backing member and onward attachment basis · ${row.evidence.source}.`] : [])];
}
