import { bearingContactSignature } from "./bearingDecisions";
import { seatBlockingStation, seatRestraintContext } from "./bearingSeatRestraint";
import type { BlockBackingAction } from "./bearingBlockAttachment";
import { connectorPhysicalIntent } from "./connectorIntent";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { receiverEffectsNeedUplift } from "./floorBeamAnalysis";
import { reviewFloorBeam } from "./floorBeamChecks";
import { floorBeamRollEvidenceListSchema, floorBeamRollInputSchema, type FloorBeamRollInput } from "./floorBeamSchema";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import { bindingHash } from "./ideaBindingState";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import type { SeatRestraintInput } from "./seatRestraintSchema";
import { pieceThroughOpenings } from "./throughOpenings";

export const floorBeamRollSource = "https://engineeringmechanicsoer.github.io/StrengthBook/Chapter%206.html";
export const floorBeamRollScope = "A vertical force at the side of a beam applies torque equal to force times offset. Clockwise and counterclockwise describe beam rotation viewed from stock start toward the far end. This comparison assumes constant torsional rigidity, one or more point restraints that prevent rotation, and free rotation at the other seats. Check combined stresses, twist, connection zones and the full bracing load path for the actual design.";
export const floorBeamRollDirections = ["clockwise", "counterclockwise"] as const;

type Range = [number, number];
type RollLoad = { station: Range; torque: Range };
type RollPoint = NonNullable<FloorReceiverLoadReview["solution"]>["points"][number];
const sum = ([low, high]: Range, [a, b]: Range): Range => [low + a, high + b];
const peak = ([low, high]: Range) => Math.max(Math.abs(low), Math.abs(high));
export type FloorRollDirection = typeof floorBeamRollDirections[number];
export type FloorRollBackingCase = { seatId: string; direction: FloorRollDirection; actions: (BlockBackingAction & { blockId: string })[] };

function rollBlocks(restraints: FloorBeamRollInput["restraints"]) {
  return restraints.flatMap((seat) => "blocking" in seat ? floorBeamRollDirections.flatMap((direction) => {
    const pair = seat.blocking[direction];
    return pair ? [pair.upper, pair.lower] : [];
  }) : []);
}

function product([a, b]: Range, [c, d]: Range): Range {
  const corners = [a * c, b * c, a * d, b * d];
  return [Math.min(...corners), Math.max(...corners)];
}

export function floorBeamRollLoad(point: RollPoint, liveFraction: number): RollLoad {
  const { force, minimumForce = force, deadForce = force * (1 - liveFraction), station, stationRange,
    transverse, transverseRange } = point;
  return { station: stationRange ?? [station, station],
    torque: product([Math.min(minimumForce, deadForce), Math.max(force, deadForce)], transverseRange ?? [transverse, transverse]) };
}

// The sum of the restraint fractions to the left of the cut. For a constant
// GJ span, zero twist at both ends gives the linear split within the span.
function fractionToLeft(station: number, left?: number, right?: number) {
  if (left === undefined) return 0;
  if (right === undefined) return 1;
  return Math.min(1, Math.max(0, (right - station) / (right - left)));
}

export function floorBeamRollEffects(length: number, loads: readonly RollLoad[], stations: readonly number[]) {
  const restraints = stations.map((center, i) => loads.reduce((total, { station: [first, last], torque }) => {
    const fraction = (at: number) => fractionToLeft(at, center, stations[i + 1]) - fractionToLeft(at, stations[i - 1], center);
    const ends = [fraction(first), fraction(last)];
    return sum(total, product(torque, [Math.min(...ends), first <= center && center <= last ? 1 : Math.max(...ends)]));
  }, [0, 0] as Range));

  let member = { lbfIn: 0, at: [0, length] as Range };
  const limits = [0, ...stations, length];
  for (const [i, start] of limits.slice(0, -1).entries()) {
    const end = limits[i + 1];
    if (end <= start) continue;
    const events = new Map<number, Range>([[start, [0, 0]], [end, [0, 0]]]);
    const change = (at: number, from: Range, to: Range) => {
      events.set(at, sum(events.get(at) ?? [0, 0], [to[0] - from[0], to[1] - from[1]]));
    };
    let section: Range = [0, 0];
    for (const { station: [first, last], torque } of loads) {
      const greatest = fractionToLeft(first, stations[i - 1], stations[i]);
      const least = fractionToLeft(last, stations[i - 1], stations[i]);
      const right = product(torque, [-greatest, -least]);
      const left = product(torque, [1 - greatest, 1 - least]);
      // If the footprint straddles the cut, either side is possible. The
      // range permits each location and force to vary independently.
      const crossing: Range = [Math.min(right[0], left[0]), Math.max(right[1], left[1])];
      section = sum(section, right);
      change(first, right, crossing);
      change(last, crossing, left);
    }
    const cuts = [...events.keys()].sort((a, b) => a - b);
    for (const [j, at] of cuts.slice(0, -1).entries()) {
      section = sum(section, events.get(at)!);
      if (at < start || at >= end) continue;
      const lbfIn = peak(section);
      if (lbfIn > member.lbfIn) member = { lbfIn, at: [at, cuts[j + 1]] };
    }
  }
  return { restraints, member };
}

function rollSignature(project: Project, receiver: FloorReceiverLoadReview, input: FloorBeamRollInput) {
  const { solution, pieceId } = receiver;
  const beam = project.pieces.find(({ id }) => id === pieceId);
  if (!beam || !solution) return;
  const members = new Map(project.pieces.map((piece) => [piece.id, piece]));
  const seats = solution.supports.map(({ supportId, inches, grounded }) => {
    const support = members.get(supportId)!;
    return [supportId, inches, grounded, support.cutStock?.id, bearingContactSignature(beam, support), pieceThroughOpenings(support)];
  });
  const blocks = rollBlocks(input.restraints);
  const backingIds = blocks.flatMap(({ backingId, screws }) => [backingId, screws?.momentReceiverId].filter((id) => id !== undefined));
  const related = new Set([pieceId, ...input.restraints.map(({ supportId }) => supportId), ...blocks.map(({ pieceId }) => pieceId), ...backingIds]);
  const attached = (a: string, b: string) => related.has(a) || related.has(b);
  const fasteners = project.fastenerPlans.filter(({ head, receiver: other }) => attached(head.pieceId, other.pieceId));
  const connectors = project.connectorPlans.filter(({ base, post }) => attached(base.pieceId, post.pieceId));
  const connectedIds = [...new Set([...fasteners.flatMap(({ head, receiver: other }) => [head.pieceId, other.pieceId]),
    ...connectors.flatMap(({ base, post }) => [base.pieceId, post.pieceId])])].sort();
  const attachments = connectedIds.map((id) => {
    const member = members.get(id);
    return member && [id, member.cutStock?.id, bearingContactSignature(beam, member), pieceThroughOpenings(member)];
  });
  const round = (value: number) => Number(value.toFixed(6));
  const loads = solution.points.map(({ joistId, kind, fromIds, openingKey, station, stationRange, transverse, transverseRange,
    force, minimumForce, deadForce }) => [joistId, kind, fromIds, openingKey, round(station), stationRange?.map(round),
    round(transverse), transverseRange?.map(round), round(force), minimumForce === undefined ? null : round(minimumForce),
    deadForce === undefined ? null : round(deadForce)]).map((row) => JSON.stringify(row)).sort();
  const blockingFacts = [...new Set([...blocks.map(({ pieceId }) => pieceId), ...backingIds])].sort().map((id) => {
    const block = members.get(id);
    return block && [id, block.stockLengthAxis, block.cutStock?.id, bearingContactSignature(beam, block), pieceThroughOpenings(block)];
  });
  const screwFacts = blocks.flatMap(({ screws }) => screws ? [
    [screws.planId, project.fastenerPlans.find(({ id }) => id === screws.planId)?.sdwsStrength],
  ] : []);
  return bindingHash([beam.size, beam.rotation, beam.material, beam.cutStock?.id, seats, loads, receiver.load.normalDuration,
    input.restraints.map(({ supportId }) => supportId).sort(), project.projectCode,
    attachments, fasteners.map(fastenerPhysicalIntent), connectors.map(connectorPhysicalIntent),
    ...(blocks.length ? [blockingFacts, screwFacts] : [])]);
}

export function floorBeamRollBlockingContext(project: Project, { pieceId, solution }: FloorReceiverLoadReview) {
  const beam = project.pieces.find(({ id }) => id === pieceId);
  if (!beam || !solution) return;
  const { start, middle, end } = solution.section;
  const stations = middle === undefined ? [start, end] : [start, middle, end];
  return seatRestraintContext(project, beam, solution.supports.map(({ supportId, inches }, i) => ({
    supportId, label: partLabel(project, supportId), start: stations[i] - inches / 2, end: stations[i] + inches / 2,
  })));
}

export function reviewFloorBeamRoll(project: Project, receiver: FloorReceiverLoadReview, upliftRestrained = false) {
  const { solution, pieceId, caseKey, load } = receiver;
  const evidence = project.floorBeamRollEvidence?.find((row) => row.pieceId === pieceId && row.caseKey === caseKey);
  const liveFraction = load.livePsf / (load.livePsf + load.deadPsf);
  const loads = solution?.points.flatMap((point) => {
    const action = floorBeamRollLoad(point, liveFraction);
    return peak(action.torque) > epsilon ? [{ ...action, point }] : [];
  }) ?? [];
  if (!loads.length && !evidence) return;
  const net = loads.reduce((total, { torque }) => sum(total, torque), [0, 0] as Range);
  const blockIds = [...new Set(rollBlocks(evidence?.restraints ?? []).map(({ pieceId }) => pieceId))];
  const row = { evidence, net, loads, blockIds, canRecord: !!solution && loads.length > 0 };
  if (!solution || !loads.length) return { ...row, status: "unavailable" as const,
    detail: "Restore the modeled beam and its off-center reactions to compare the saved restraint." };
  if (!evidence) return { ...row, status: "missing" as const,
    detail: "Document the member’s torsion allowance and the seats that prevent beam rotation." };
  const { start, middle, end, length } = solution.section;
  const stations = middle === undefined ? [start, end] : [start, middle, end];
  const anchors = solution.supports.flatMap(({ supportId }, i) => {
    const result = evidence.restraints.find((restraint) => restraint.supportId === supportId);
    return result ? [{ ...result, station: stations[i] }] : [];
  });
  if (anchors.length !== evidence.restraints.length || rollSignature(project, receiver, evidence) !== evidence.signature)
    return { ...row, status: "stale" as const, detail: "The beam, loads, restraints, supporting geometry or code basis changed. Reconfirm the comparison." };
  const context = anchors.some((seat) => "blocking" in seat) ? floorBeamRollBlockingContext(project, receiver) : undefined;
  const options = context?.options() ?? [];
  for (const anchor of anchors) if ("blocking" in anchor) {
    const option = options.find(({ supportId }) => supportId === anchor.supportId);
    const pairs = floorBeamRollDirections.flatMap((direction) => {
      const pair = anchor.blocking[direction];
      return pair ? [pair] : [];
    });
    const locations = pairs.map((pair) => seatBlockingStation(option, pair));
    const [station] = locations;
    if (station === undefined || locations.some((at) => at === undefined || Math.abs(at - station) > epsilon))
      return { ...row, status: "partial" as const,
        detail: `Align the selected upper and lower blocking faces at one station over ${partLabel(project, anchor.supportId)}. Both directions must use the same rotation station.` };
    anchor.station = station;
  }
  const effects = floorBeamRollEffects(length, loads, anchors.map(({ station }) => station));
  const blockingCases: SeatRestraintInput[] = [];
  const openDirections: string[] = [];
  const seats = anchors.map((seat, i) => {
    const [low, high] = effects.restraints[i];
    const clockwise = Math.max(0, high);
    const counterclockwise = Math.max(0, -low);
    const demand = { clockwise, counterclockwise };
    if ("blocking" in seat) {
      for (const direction of floorBeamRollDirections) {
        if (demand[direction] <= epsilon) continue;
        const pair = seat.blocking[direction];
        if (pair) blockingCases.push({ ...pair, seatId: seat.supportId, transverseLbf: 0,
          rollLbfIn: direction === "clockwise" ? demand[direction] : -demand[direction] });
        else openDirections.push(`${partLabel(project, seat.supportId)} · Record blocking for ${direction} roll.`);
      }
      return { ...seat, ...demand, exceeded: false };
    }
    return { ...seat, ...demand, exceeded: clockwise > seat.clockwiseLbfIn + epsilon || counterclockwise > seat.counterclockwiseLbfIn + epsilon };
  });
  const blocking = blockingCases.length ? context?.review(blockingCases, true) : undefined;
  const traces: FloorRollBackingCase[] = blocking && "rows" in blocking ? blocking.rows?.flatMap((row) =>
    "routed" in row && row.routed.length ? [{ seatId: row.seatId, direction: row.rollLbfIn > 0 ? "clockwise" : "counterclockwise",
      actions: row.routed }] : []) ?? [] : [];
  const backingUnresolved = blocking && "rows" in blocking ? blocking.rows?.flatMap((row) => "unresolved" in row ? row.unresolved : []) ?? [] : [];
  const memberExceeded = effects.member.lbfIn > evidence.memberLbfIn + epsilon;
  const checked = { ...row, member: effects.member, seats, traces, backingUnresolved,
    blockingLines: [...openDirections, ...blocking?.lines ?? []] };
  if (memberExceeded || seats.some(({ exceeded }) => exceeded) || blocking?.state === "restraint-exceeded") return { ...checked, status: "exceeded" as const,
    detail: memberExceeded ? "The internal beam torque exceeds the documented member allowance."
      : blocking?.state === "restraint-exceeded" ? "The calculated block reactions exceed a bearing or attachment limit."
        : "At least one rotation restraint exceeds its documented directional allowance." };
  if (openDirections.length || blocking?.state === "restraint-review")
    return { ...checked, status: "partial" as const, detail: "Resolve the blocking bearing and attachment checks in each loaded direction." };
  if (!upliftRestrained && receiverEffectsNeedUplift(reviewFloorBeam(project, receiver).effects ?? solution.effects))
    return { ...checked, status: "partial" as const,
      detail: "The trial torque is within the recorded limits. Complete the vertical uplift path before relying on this support model." };
  if (receiver.otherOpeningCases || receiver.otherWallCases || receiver.otherBackingCases || receiver.otherFloorCases)
    return { ...checked, status: "partial" as const, detail: "The recorded comparisons cover this case. Resolve which other saved loads act concurrently." };
  return { ...checked, status: "within" as const, detail: "The modeled member torque and restraint reactions are within the documented allowances for this case." };
}

export function saveFloorBeamRoll(project: Project, receiver: FloorReceiverLoadReview, input: FloorBeamRollInput | null) {
  const { pieceId, caseKey } = receiver;
  const plans = (project.floorBeamRollEvidence ?? []).filter((row) => row.pieceId !== pieceId || row.caseKey !== caseKey);
  if (input) {
    const data = floorBeamRollInputSchema.parse(input);
    const signature = rollSignature(project, receiver, data);
    const valid = data.restraints.every(({ supportId }) => receiver.solution?.supports.some((seat) => seat.supportId === supportId));
    if (!signature || !valid || !reviewFloorBeamRoll(project, receiver)?.canRecord)
      throw Error("Select the current beam and one or more of its modeled seats for the rotation comparison.");
    plans.push({ ...data, pieceId, caseKey, signature });
  }
  return { ...project, floorBeamRollEvidence: floorBeamRollEvidenceListSchema.parse(plans), guideFingerprint: null };
}

export type FloorBeamRollReview = NonNullable<ReturnType<typeof reviewFloorBeamRoll>>;
const amount = (value: number) => Number(value.toPrecision(5));

export function floorBeamRollLines(project: Project, review: FloorBeamRollReview) {
  const { detail, net, loads, evidence } = review;
  return [detail, ...(loads.length ? [`Applied roll · up to ${amount(Math.max(0, net[1]))} lbf·in clockwise and ${amount(Math.max(0, -net[0]))} lbf·in counterclockwise from ${loads.length} eccentric reactions.`] : []),
    ...("member" in review && review.member && evidence ? [
      `Peak internal torque ${amount(review.member.lbfIn)} lbf·in between ${review.member.at.map(amount).join(" and ")} in from stock start · ${amount(evidence.memberLbfIn)} lbf·in member allowance.`,
      ...review.seats.map((seat) => {
        const demand = `${partLabel(project, seat.supportId)} · ${amount(seat.clockwise)} / ${amount(seat.counterclockwise)} lbf·in clockwise / counterclockwise demand`;
        return "blocking" in seat ? `${demand} at the blocking station ${amount(seat.station)} in.`
          : `${demand} · ${amount(seat.clockwiseLbfIn)} / ${amount(seat.counterclockwiseLbfIn)} lbf·in allowable${seat.exceeded ? " · Exceeds limit" : ""}.`;
      }),
      ...review.blockingLines,
      ...review.backingUnresolved.map(({ blockId, reason }) => `${partLabel(project, blockId)} · ${reason}`),
    ] : []),
    ...(evidence ? [`Rotation restraint and member design basis · ${evidence.source}.`] : [])];
}
