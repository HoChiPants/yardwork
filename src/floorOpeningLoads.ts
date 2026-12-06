import { woodBearingSurfaces } from "./connectionContacts";
import { bearingContactSignature } from "./bearingDecisions";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { receiverPointLoadEffects as beamEffects, type FloorBeamPointLoad } from "./floorBeamAnalysis";
import { floorBearingSeats, floorBearingTolerance as epsilon, type FloorBearingSeat, type levelFloorMember } from "./floorBearingSeats";
import type { FloorHangerCapacityReview } from "./floorHangerPlans";
import { isSawnFramingStock } from "./floorJoistCuts";
import { floorJoistReference } from "./floorJoistReference";
import { bindingHash } from "./ideaBindingState";
import { formatPreciseInches as dim } from "./measurement";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { floorOpeningAllowanceSchema, floorOpeningLoadPlansSchema, subfloorJoistLoadSchema,
  type FloorOpeningAllowance, type FloorOpeningLoadPlan, type SubfloorJoistLoad } from "./subfloorSchema";

export const floorOpeningLoadScope =
  "Service-load transfer from interrupted joists on modeled simple spans. Built-up header load can reach each trimmer between the header ply centerlines. Trimmer bearing reactions cover separate maximums where load sharing is uncertain. Include direct floor loads, member self-weight, other openings, concentrated loads and eccentricity before checking capacity.";

type Axis = 0 | 1;
type Interval = [number, number];
export type OpeningLoadMember = {
  piece: Piece; axis: Axis; limits: [Interval, Interval]; intact: boolean; forward: boolean;
  frame: NonNullable<ReturnType<typeof levelFloorMember>>;
};
export type OpeningLoadJoint = { from: string; to: string; contact: boolean; hanger?: FloorHangerCapacityReview };
type LoadFrame = {
  axis: Axis; span: Interval; headers: OpeningLoadMember[][]; trimmers: OpeningLoadMember[][];
  stubs: OpeningLoadMember[][]; joints: OpeningLoadJoint[]; blocked: boolean;
};
type Target = Pick<FloorOpeningLoadPlan, "panelId" | "openingIndex" | "cutKey">;
type Effects = ReturnType<typeof beamEffects>;
export type FloorOpeningTransfer = {
  label: string; fromIds: string[]; toIds: string[]; force: number;
  minimumForce?: number;
  pairKey?: string; jointKey?: string; allowance?: number; exceeded?: boolean; capacityBasis?: string;
  recorded?: NonNullable<FloorOpeningLoadPlan["allowances"]>[number];
};
type Transfer = FloorOpeningTransfer;
type MemberEffects = { label: string; memberIds: string[]; effects: Effects; transfers: Transfer[] };
type BearingReaction = {
  kind: "opening-joist" | "opening-trimmer"; label: string; fromIds: string[]; supportId: string; force: number; points: V3[];
  minimumForce?: number;
};
export type FloorOpeningLoadReview = Target & {
  saved?: FloorOpeningLoadPlan; membersKey?: string; minimumWidth?: number; issue?: string;
  solution?: { stubs: Transfer[]; headers: MemberEffects[]; trimmers: MemberEffects[]; bearings: BearingReaction[] };
};

const center = ([low, high]: Interval) => (low + high) / 2;
const same = (a: number, b: number) => Math.abs(a - b) <= epsilon;
const pairKey = (from: string, to: string) => `${from}/${to}`;
const amount = (n: number) => n > 0 && n < 0.01 ? "<0.01" : Number(n.toFixed(2));
const markKeys = (panel: Piece) => (panel.rectangularOpenings ?? []).map((cut) => bindingHash(cut));

export function saveFloorOpeningLoad(project: Project, review: FloorOpeningLoadReview, input: SubfloorJoistLoad | null): Project {
  const panel = project.pieces.find(({ id }) => id === review.panelId);
  if (!panel || markKeys(panel)[review.openingIndex] !== review.cutKey) throw Error("The opening changed. Reopen its framing review.");
  const plans = (project.floorOpeningLoadPlans ?? []).filter((plan) => plan.panelId !== panel.id ||
    (plan.cutKey !== review.cutKey && plan.cutKey !== review.saved?.cutKey));
  if (input) {
    if (!review.membersKey) throw Error("Model the interrupted joists before recording their load.");
    plans.push({
      panelId: panel.id, openingIndex: review.openingIndex, cutKey: review.cutKey, membersKey: review.membersKey,
      load: subfloorJoistLoadSchema.parse(input),
      ...(review.saved?.allowances?.length && { allowances: review.saved.allowances }),
    });
  }
  return { ...project, floorOpeningLoadPlans: floorOpeningLoadPlansSchema.parse(plans), guideFingerprint: null };
}

export function saveFloorOpeningAllowance(project: Project, review: FloorOpeningLoadReview,
  pair: string, joint: string, input: FloorOpeningAllowance | null): Project {
  const saved = review.saved;
  const transfer = floorOpeningJointTransfers(review).find(({ pairKey }) => pairKey === pair);
  if (!saved || !transfer || transfer.jointKey !== joint) throw Error("The opening joint changed. Review its current details.");
  const allowances = saved.allowances?.filter(({ pairKey }) => pairKey !== pair) ?? [];
  if (input) allowances.push({ pairKey: pair, jointKey: joint, detail: floorOpeningAllowanceSchema.parse(input) });
  const plans = (project.floorOpeningLoadPlans ?? []).map((plan) => plan.panelId === saved.panelId && plan.cutKey === saved.cutKey
    ? { ...plan, allowances: allowances.length ? allowances : undefined } : plan);
  return { ...project, floorOpeningLoadPlans: floorOpeningLoadPlansSchema.parse(plans), guideFingerprint: null };
}

export function reviewFloorOpeningLoad(project: Project, panel: Piece, openingIndex: number, frame?: LoadFrame): FloorOpeningLoadReview {
  const cuts = markKeys(panel);
  const cutKey = cuts[openingIndex];
  const plans = project.floorOpeningLoadPlans?.filter(({ panelId }) => panelId === panel.id) ?? [];
  const saved = plans.find((plan) => plan.cutKey === cutKey) ??
    plans.find((plan) => plan.openingIndex === openingIndex && !cuts.includes(plan.cutKey));
  const out: FloorOpeningLoadReview = { panelId: panel.id, openingIndex, cutKey, saved };
  if (frame?.stubs.some((group) => group.length)) {
    out.membersKey = bindingHash(frame.stubs.map((group) => group
      .map(({ piece, limits, intact }) => [piece.id, piece.material, intact, limits])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])))));
    out.minimumWidth = modeledTributaryWidth(frame);
  }
  if (!saved) return out;
  const fail = (issue: string) => ({ ...out, issue });
  if (saved.cutKey !== cutKey || saved.membersKey !== out.membersKey)
    return fail("The opening or its interrupted joists changed. Confirm the load case and tributary width again.");
  if (!frame || frame.blocked) return fail("Resolve framing that crosses the opening before calculating its load transfer.");
  if (out.minimumWidth !== undefined && saved.load.widthIn < out.minimumWidth - epsilon)
    return fail(`Entered width is below the modeled ${dim(out.minimumWidth)} tributary width. Review the actual loaded strips before recalculating.`);
  return solveOpeningLoad(project, frame, saved.load, out);
}

function modeledTributaryWidth({ axis, trimmers, stubs }: LoadFrame) {
  const across = axis === 0 ? 1 : 0;
  const [near, far] = trimmers.map(([inner]) => inner && center(inner.limits[across]));
  if (near === undefined || far === undefined) return undefined;
  return Math.max(0, ...stubs.flatMap((group) => {
    const centers = [near, ...group.map((stub) => center(stub.limits[across])).sort((a, b) => a - b), far];
    return group.map((_, i) => (centers[i + 2] - centers[i]) / 2);
  }));
}

function solveOpeningLoad(project: Project, frame: LoadFrame, load: SubfloorJoistLoad, out: FloorOpeningLoadReview) {
  const { axis, span, headers, trimmers, stubs, joints } = frame;
  const across = axis === 0 ? 1 : 0;
  const all = [...headers.flat(), ...trimmers.flat(), ...stubs.flat()];
  const fail = (issue: string): FloorOpeningLoadReview => ({ ...out, issue });
  if (headers.some((group) => !group.length) || trimmers.some((group) => !group.length))
    return fail("Model both headers and both trimmers before transferring loads.");
  if (all.some((member) => !member.intact || !isSawnFramingStock(member.piece.material)))
    return fail("This calculation needs fixed, intact sawn members. Verify the load model for altered or engineered framing.");
  if (new Set(all.map(({ piece }) => piece.id)).size !== all.length)
    return fail("A part is assigned more than one framing role. Resolve the modeled opening layout.");

  const jointByPair = new Map(joints.map((joint) => [pairKey(joint.from, joint.to), joint]));
  const hasEnd = (from: OpeningLoadMember, to: OpeningLoadMember) => jointByPair.get(pairKey(from.piece.id, to.piece.id))?.contact;
  if (headers.some((group, end) => group.some((ply) => trimmers.some(([inner]) => !hasEnd(ply, inner!))) ||
    stubs[end].some((stub) => !hasEnd(stub, group.at(-1)!))))
    return fail("Align each interrupted joist with its header and each header ply with both trimmers before calculating.");

  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const byId = new Map(all.map((member) => [member.piece.id, member]));
  const bearings = woodBearingSurfaces(project, new Set(byId.keys()));
  const seats = new Map(bearings.map((surface) => {
    const member = byId.get(surface.piece.id)!;
    return [member.piece.id, floorBearingSeats(surface, member.frame, moving)
      .map((seat) => localSeat(member, seat)).sort((a, b) => a.start - b.start)] as const;
  }));
  const hasValidSeat = (seat: FloorBearingSeat) => seat.fullWidth && seat.inches >= floorJoistReference.woodSeat - epsilon && !byId.has(seat.pieceId);
  if (headers.flat().some(({ piece }) => seats.get(piece.id)?.length))
    return fail("A header has a modeled support underneath it. Review that additional load path before using the two-trimmer calculation.");

  const stubTransfers: Transfer[] = [], headerEffects: MemberEffects[] = [], downstream: BearingReaction[] = [];
  const pointLoads: FloorBeamPointLoad[][] = [[], []];
  for (const [end, group] of headers.entries()) {
    const loads: { station: number; force: number }[] = [];
    for (const stub of stubs[end]) {
      const [lo, hi] = stub.limits[axis];
      const [seat, ...extra] = seats.get(stub.piece.id) ?? [];
      if (!seat || extra.length || !hasValidSeat(seat) || (end === 0 ? !same(seat.start, lo) : !same(seat.end, hi)))
        return fail(`${partLabel(project, stub.piece.id)} needs one full-width wood seat at its end away from the opening. Review intermediate supports or hangers separately.`);
      const bearing = (seat.start + seat.end) / 2;
      const atHeader = end === 0 ? hi : lo;
      const station = center(stub.limits[across]);
      if (station < span[0] + epsilon || station > span[1] - epsilon || loads.some((load) => same(load.station, station)))
        return fail("Check coincident or out-of-span interrupted joists before distributing the header load.");
      const total = (load.livePsf + load.deadPsf) * load.widthIn * (hi - lo) / 144;
      const reaction = total * Math.abs((lo + hi) / 2 - bearing) / Math.abs(atHeader - bearing);
      if (!Number.isFinite(reaction) || reaction <= 0 || reaction >= total)
        return fail(`${partLabel(project, stub.piece.id)} has incompatible end supports for a simple-span reaction.`);
      downstream.push({ kind: "opening-joist",
        label: `Interrupted joist ${partLabel(project, stub.piece.id)} to outer bearing ${partLabel(project, seat.pieceId)}`,
        fromIds: [stub.piece.id], supportId: seat.pieceId,
        force: total - reaction, points: [worldBearingPoint(stub, bearing)] });
      loads.push({ station, force: reaction });
      stubTransfers.push(transfer(`Interrupted joist ${partLabel(project, stub.piece.id)} to header ${end + 1}`,
        [stub], group, reaction));
    }
    const effects = beamEffects(span[0], span[1], loads);
    const forces = [effects.nearForce, effects.farForce];
    const stations = group.map((ply) => center(ply.limits[axis]));
    const interval: Interval = [Math.min(...stations), Math.max(...stations)];
    const position = { station: center(interval), ...(interval[1] > interval[0] + epsilon && { stationRange: interval }) };
    const transfers = trimmers.map((trimmer, side) => {
      pointLoads[side].push({ ...position, force: forces[side] });
      return transfer(`Header ${end + 1} to trimmer ${side + 1}`, group, trimmer, forces[side]);
    });
    headerEffects.push({ label: `Header ${end + 1}`, memberIds: group.map(({ piece }) => piece.id), effects, transfers });
  }
  const trimmerEffects: MemberEffects[] = [];
  for (const [side, group] of trimmers.entries()) {
    const where = group.map((member) => {
      const [start, end, ...extra] = seats.get(member.piece.id) ?? [];
      const [lo, hi] = member.limits[axis];
      if (!start || !end || extra.length || !hasValidSeat(start) || !hasValidSeat(end) ||
        start.pieceId === end.pieceId || !same(start.start, lo) || !same(end.end, hi) || start.end >= end.start - epsilon)
        return;
      return [start, end].map((seat) => ({ id: seat.pieceId, station: (seat.start + seat.end) / 2 }));
    });
    const layout = where[0];
    if (!layout || where.some((row) => !row || row.some((seat, i) => seat.id !== layout[i].id || !same(seat.station, layout[i].station))))
      return fail(`Trimmer ${side + 1} needs two full-width end bearings. Built-up plies need aligned bearings on the same members for a group reaction.`);
    const [start, end] = layout;
    if (pointLoads[side].some(({ station, stationRange = [station, station] }) =>
      stationRange[0] < start.station - epsilon || stationRange[1] > end.station + epsilon))
      return fail(`Trimmer ${side + 1} receives a load outside its support centers. Review any overhang separately.`);
    const effects = beamEffects(start.station, end.station, pointLoads[side]);
    const memberIds = group.map(({ piece }) => piece.id);
    const transfers = layout.map(({ id }, i) => ({
      label: `Trimmer ${side + 1} to bearing ${partLabel(project, id)}`,
      fromIds: memberIds, toIds: [id], force: i === 0 ? effects.nearForce : effects.farForce,
      minimumForce: effects.bounds && (i === 0 ? effects.bounds.nearMin : effects.bounds.farMin),
    }));
    transfers.forEach(({ force, minimumForce, label }, i) => downstream.push({
      kind: "opening-trimmer", label, fromIds: memberIds, supportId: layout[i].id, force, minimumForce,
      points: group.map((member, ply) => worldBearingPoint(member, where[ply]![i].station)),
    }));
    trimmerEffects.push({ label: `Trimmer ${side + 1}`, memberIds, effects, transfers });
  }
  return { ...out, solution: { stubs: stubTransfers, headers: headerEffects, trimmers: trimmerEffects, bearings: downstream } };

  function transfer(label: string, from: OpeningLoadMember[], to: OpeningLoadMember[], force: number): Transfer {
    const fromIds = from.map(({ piece }) => piece.id), toIds = to.map(({ piece }) => piece.id);
    const hanger = fromIds.length === 1 && toIds.length === 1 && jointByPair.get(pairKey(fromIds[0], toIds[0]))?.hanger;
    const target = bindingHash([fromIds, toIds]);
    const participants = [...from, ...to].map(({ piece }) => piece);
    const ids = new Set(participants.map(({ id }) => id));
    const base = to[0].piece;
    const joint = bindingHash([
      participants.map((piece) => [piece.id, piece.cutStock?.id, bearingContactSignature(piece, base)]),
      project.fastenerPlans.filter(({ head, receiver }) => ids.has(head.pieceId) && ids.has(receiver.pieceId)).map(fastenerPhysicalIntent),
      hanger || null,
    ]);
    const recorded = out.saved?.allowances?.find(({ pairKey }) => pairKey === target);
    const detail = recorded?.jointKey === joint ? recorded.detail : undefined;
    const capacity = [detail, hanger && "allowableLbf" in hanger ? hanger : undefined]
      .reduce<{ allowableLbf: number; basis: string } | undefined>((lowest, current) =>
        current && (!lowest || current.allowableLbf < lowest.allowableLbf) ? current : lowest, undefined);
    const allowance = load.normalDuration && load.livePsf > 0 ? capacity?.allowableLbf : undefined;
    return { label, fromIds, toIds, force, pairKey: target, jointKey: joint, recorded, allowance, capacityBasis: capacity?.basis,
      exceeded: allowance !== undefined && force > allowance + epsilon };
  }
}

function localSeat(member: OpeningLoadMember, seat: FloorBearingSeat): FloorBearingSeat {
  const [start, end] = member.limits[member.axis];
  return { ...seat, start: member.forward ? start + seat.start : end - seat.end,
    end: member.forward ? start + seat.end : end - seat.start };
}

function worldBearingPoint(member: OpeningLoadMember, station: number): V3 {
  const [start, end] = member.limits[member.axis];
  const { origin, direction, depthAxis } = member.frame;
  return origin.clone().addScaledVector(direction, member.forward ? station - start : end - station)
    .setY(origin.y - member.piece.size[depthAxis] / 2).toArray();
}

export function floorOpeningTransferLine({ label, force, minimumForce, allowance, exceeded, jointKey, recorded, capacityBasis }: Transfer) {
  const comparison = allowance === undefined ? "" : exceeded
    ? ` · exceeds the recorded ${amount(allowance)} lbf allowance`
    : ` · compare the full joint demand with the recorded ${amount(allowance)} lbf allowance`;
  const source = allowance !== undefined && capacityBasis ? ` Source · ${capacityBasis}.` : "";
  const stale = recorded && recorded.jointKey !== jointKey ? " Joint geometry or attachment changed. Reconfirm the recorded allowance." : "";
  const range = minimumForce !== undefined && force - minimumForce > epsilon ? `${amount(minimumForce)}–` : "";
  return `${label} · ${range}${amount(force)} lbf${comparison}.${source}${stale}`;
}

export function floorOpeningLoadLines({ saved, issue, solution }: FloorOpeningLoadReview) {
  if (!saved) return [];
  const { livePsf, deadPsf, widthIn, basis } = saved.load;
  return [
    `${livePsf} psf live + ${deadPsf} psf dead over ${dim(widthIn)} per interrupted joist. Load basis · ${basis}.`,
    ...(issue ? [issue] : []),
    ...(solution ? [
      floorOpeningLoadScope,
      ...solution.stubs.map(floorOpeningTransferLine),
      ...solution.bearings.filter(({ kind }) => kind === "opening-joist")
        .map(({ label, force }) => `${label} · ${amount(force)} lbf.`),
      ...[...solution.headers, ...solution.trimmers].flatMap(({ label, effects, transfers }) => [
        `${label} receives ${amount(effects.total)} lbf · peak transferred shear ${amount(effects.peakShear)} lbf · peak transferred moment ${amount(effects.peakMoment)} lbf·ft.`,
        ...transfers.map(floorOpeningTransferLine),
      ]),
    ] : []),
  ];
}

export function floorOpeningExceeded({ solution }: FloorOpeningLoadReview) {
  return solution ? [...solution.stubs, ...solution.headers.flatMap(({ transfers }) => transfers)]
    .filter(({ exceeded }) => exceeded) : [];
}

export function floorOpeningJointTransfers({ solution }: FloorOpeningLoadReview) {
  return solution ? [...solution.stubs, ...solution.headers.flatMap(({ transfers }) => transfers)] : [];
}

export function floorOpeningLoadSummary(review: FloorOpeningLoadReview) {
  if (review.issue) return review.issue;
  if (!review.solution) return "Record an opening load case to calculate the transferred reactions.";
  const { stubs, trimmers } = review.solution;
  const greatest = Math.max(...trimmers.flatMap(({ transfers }) => transfers.map(({ force }) => force)));
  const exceeded = floorOpeningExceeded(review).length;
  return `${stubs.length} interrupted joists included. Largest trimmer bearing transfer ${amount(greatest)} lbf.${
    exceeded ? ` ${exceeded} recorded joint ${exceeded === 1 ? "allowance exceeded" : "allowances exceeded"} by this load case.` : ""}`;
}
