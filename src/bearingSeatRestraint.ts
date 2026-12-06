import { reviewConnectionContact } from "./connectionContacts";
import {
  bearingBlockScrewOptions,
  canReceiveBlockAction,
  reviewBearingBlockAttachment,
  type BlockBackingAction,
} from "./bearingBlockAttachment";
import { fastenerReviews } from "./fastenings";
import {
  floorBearingTolerance as epsilon,
  levelFloorMember,
} from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import type {
  SeatAttachmentScrews,
  SeatRestraintInput,
} from "./gravityBearingSchema";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { rotate } from "./spatial";
import type { TwoSeatBearingGeometry } from "./twoSeatBearing";
import type { SeatBlockingInput } from "./seatRestraintSchema";
import { bearingGrain } from "./woodBearingPressure";

export const seatRestraintSource =
  "https://engineeringstatics.org/Chapter_05-2d-rigid-body-equilibrium.html";
export const seatRestraintScope =
  "Checks documented concurrent seat actions using two full-contact wood blocking faces at one cross section. It assumes rigid faces with equal linear stiffness per area. Record the net force and roll moment about member mid-depth after other reactions, plus adjusted wood bearing and attachment-path limits. Verify the actual blocking, stiffness and support connections for the reported load lines.";

type Block = {
  pieceId: string;
  label: string;
  side: 1 | -1;
  station: number;
  height: number;
  centerY: number;
  area: number;
  grain: string;
  grainAxis: number | null;
  center: V3;
  screwOptions: ReturnType<typeof bearingBlockScrewOptions>;
};

type SeatInterval = { supportId: string; label: string; start: number; end: number };
type SeatGeometry = TwoSeatBearingGeometry | readonly SeatInterval[];

export function seatRestraintOptions(
  project: Project,
  beam: Piece,
  bearing: SeatGeometry,
) {
  const frame = levelFloorMember(beam);
  if (!frame) return [];
  const { direction, across, origin } = frame;
  const stationOf = (x: number, z: number) =>
    (x - origin.x) * direction.x + (z - origin.z) * direction.z;
  const intervals = "seats" in bearing ? bearing.seats.map(({ supportId, label, outline }) => {
    const stations = outline.map(([x, z]) =>
      stationOf(x + beam.position[0], z + beam.position[2]),
    );
    return { supportId, label, start: Math.min(...stations), end: Math.max(...stations) };
  }) : bearing;
  const seats = intervals.map((interval) => ({ ...interval,
    transverse: [across.x, across.z] as const, upper: [] as Block[], lower: [] as Block[],
  }));
  const bearingIds = new Set(seats.map(({ supportId }) => supportId));
  const moving = new Set([
    ...(project.motionPlans?.flatMap(({ memberIds }) => memberIds) ?? []),
    ...project.lidHingePlans
      .filter(({ selectedForMotion }) => selectedForMotion)
      .map(({ moving }) => moving.pieceId),
  ]);
  const radius = Math.hypot(...beam.size) / 2;
  for (const part of project.pieces) {
    if (
      part.id === beam.id ||
      part.offcut ||
      bearingIds.has(part.id) ||
      moving.has(part.id) ||
      !isSawnFramingStock(part.material) ||
      Math.hypot(...part.position.map((axis, i) => axis - beam.position[i])) >
        radius + Math.hypot(...part.size) / 2 + epsilon
    )
      continue;
    for (const side of [1, -1] as const) {
      const normal: V3 = [side * across.x, 0, side * across.z];
      const { state, center, area, outline } = reviewConnectionContact(
        beam,
        part,
        0,
        normal,
      );
      if (state !== "face-contact" || !center || !area || outline?.length !== 4)
        continue;
      const along = outline.map(([x, , z]) => stationOf(x, z));
      const high = Math.max(...outline.map(([, y]) => y - beam.position[1]));
      const low = Math.min(...outline.map(([, y]) => y - beam.position[1]));
      const height = high - low;
      const breadth = Math.max(...along) - Math.min(...along);
      if (
        height <= epsilon ||
        breadth <= epsilon ||
        Math.abs(height * breadth - area) > epsilon * area
      )
        continue;
      const station = stationOf(center[0], center[2]);
      const edge =
        low >= -epsilon ? "upper" : high <= epsilon ? "lower" : undefined;
      if (!edge) continue;
      const grainAxis = bearingGrain(part).axis;
      const local: V3 = [0, 0, 0];
      if (grainAxis !== null) local[grainAxis] = 1;
      const grainWorld = rotate(local, part.rotation);
      const angle =
        (Math.acos(
          Math.min(
            1,
            Math.abs(
              grainWorld.reduce((sum, axis, i) => sum + axis * normal[i], 0),
            ),
          ),
        ) *
          180) /
        Math.PI;
      const grain =
        grainAxis === null
          ? "confirm block grain"
          : `block load ${Number(angle.toFixed(1))}° to grain`;
      const block = {
        pieceId: part.id,
        label: partLabel(project, part.id),
        side,
        station,
        height,
        centerY: center[1] - beam.position[1],
        area,
        grain,
        grainAxis,
        center,
        screwOptions: bearingBlockScrewOptions(project, part.id, beam.id),
      };
      for (const seat of seats) {
        if (station >= seat.start - epsilon && station <= seat.end + epsilon)
          seat[edge].push(block);
      }
    }
  }
  return seats;
}

type SeatOption = ReturnType<typeof seatRestraintOptions>[number];

export function seatBlockingStation(seat: SeatOption | undefined, input: SeatBlockingInput) {
  const upper = seat?.upper.find(({ pieceId }) => pieceId === input.upper.pieceId);
  const lower = seat?.lower.find(({ pieceId }) => pieceId === input.lower.pieceId);
  if (upper && lower && Math.abs(upper.station - lower.station) <= epsilon) return upper.station;
}
type CheckAttachment = (
  blockId: string,
  location: V3,
  force: V3,
  input: SeatAttachmentScrews,
) => ReturnType<typeof reviewBearingBlockAttachment>;

function reviewedSeat(
  seat: SeatOption | undefined,
  input: SeatRestraintInput,
  checkAttachment?: CheckAttachment,
  checkBacking?: (id: string) => boolean,
) {
  const review = (reason: string) => ({
    state: "restraint-review" as const,
    lines: [reason],
  });
  const upper = seat?.upper.find(
    ({ pieceId }) => pieceId === input.upper.pieceId,
  );
  const lower = seat?.lower.find(
    ({ pieceId }) => pieceId === input.lower.pieceId,
  );
  if (!seat || !upper || !lower)
    return review(
      "Select two rectangular side contacts, one above and one below mid-depth, with their centers over the selected seat.",
    );
  if (Math.abs(upper.station - lower.station) > epsilon)
    return review(
      `Bearing on ${seat.label} · Both blocking contact centers must align at the same station along the member.`,
    );

  const blocks = [upper, lower] as const;
  const area = upper.area + lower.area;
  const mean = (upper.area * upper.centerY + lower.area * lower.centerY) / area;
  const inertia = blocks.reduce(
    (sum, block) =>
      sum + block.area * ((block.centerY - mean) ** 2 + block.height ** 2 / 12),
    0,
  );
  const average = input.transverseLbf / area;
  // Signed pressure is affine in height. Its first two area moments balance the seat actions.
  const gradient = (input.rollLbfIn - input.transverseLbf * mean) / inertia;
  const show = (value: number) => Number(value.toPrecision(5));
  const actions = blocks.map((block) => {
    const atCenter = average + gradient * (block.centerY - mean);
    const signed = atCenter * block.side;
    const spread = Math.abs((gradient * block.height) / 2);
    return {
      block,
      signed,
      minimum: signed - spread,
      peak: signed + spread,
      force: atCenter * block.area,
      lineY: block.centerY + (gradient * block.height ** 2) / (12 * atCenter),
    };
  });
  const basis = `Transverse restraint at ${seat.label} · station ${show(upper.station)} in from the member’s length origin · ${show(input.transverseLbf)} lbf transverse force and ${show(input.rollLbfIn)} lbf·in roll moment about mid-depth · ${input.source}.`;
  if (
    !Number.isFinite(gradient) ||
    actions.some(
      ({ minimum, signed }) => signed <= 0 || minimum < -signed * 1e-10,
    )
  )
    return {
      state: "restraint-review" as const,
      lines: [
        basis,
        "One or both blocking faces would unload, require tension or make partial contact. Review the restraint layout and stiffness before using this case.",
      ],
    };

  let exceeded = false;
  let attachmentReview = false;
  const routed: (BlockBackingAction & { blockId: string })[] = [];
  const unresolved: { blockId: string; reason: string }[] = [];
  const lines = actions.flatMap(({ block, peak, force, lineY }, index) => {
    const limits = index === 0 ? input.upper : input.lower;
    const bearingExceeded =
      peak > Math.min(limits.beamPsi, limits.blockPsi) * (1 + 1e-10);
    const attachmentExceeded =
      Math.abs(force) > limits.attachmentLbf * (1 + 1e-10);
    exceeded ||= bearingExceeded || attachmentExceeded;
    const point: V3 = [block.center[0], block.center[1] - block.centerY + lineY, block.center[2]];
    const applied: V3 = [force * seat.transverse[0], 0, force * seat.transverse[1]];
    const linked = limits.screws && checkAttachment?.(block.pieceId, point, applied, limits.screws);
    const invalidBacking = !!limits.backingId && !checkBacking?.(limits.backingId);
    exceeded ||= linked?.state === "restraint-exceeded";
    attachmentReview ||= invalidBacking || !!limits.screws && (!linked || linked.state === "restraint-review");
    if (bearingExceeded || attachmentExceeded || invalidBacking || (limits.screws && linked?.state !== "inside"))
      unresolved.push({ blockId: block.pieceId, reason: "Resolve the local bearing or attachment check." });
    else if (linked && "transmitted" in linked && linked.transmitted) {
      routed.push(...linked.transmitted.map((action) => ({ ...action, blockId: block.pieceId })));
      if (linked.unroutedMoment) unresolved.push({ blockId: block.pieceId, reason: "Link the independent out-of-plane moment to its receiving member." });
    } else if (limits.backingId)
      routed.push({ blockId: block.pieceId, backingId: limits.backingId, point, force: applied, moment: [0, 0, 0] });
    else unresolved.push({ blockId: block.pieceId, reason: "Record where the documented attachment delivers this force." });
    return [
      `${index === 0 ? "Upper" : "Lower"} block ${block.label} receives ${show(force)} lbf transverse at Y ${show(lineY)} in from mid-depth. Peak bearing pressure ${show(peak)} psi vs ${limits.beamPsi} psi beam and ${limits.blockPsi} psi block allowables (${block.grain}). Attachment path limit ${limits.attachmentLbf} lbf.`,
      ...(bearingExceeded
        ? [`${block.label} exceeds an entered wood bearing limit.`]
        : []),
      ...(attachmentExceeded
        ? [`${block.label} exceeds its entered attachment path limit.`]
        : []),
      ...(invalidBacking ? ["Choose a fixed backing member separate from the loaded beam and its blocks."] : []),
      ...(linked?.lines ?? []),
    ];
  });
  return {
    state: exceeded
      ? ("restraint-exceeded" as const)
      : attachmentReview
        ? ("restraint-review" as const)
        : ("inside" as const),
    lines: [basis, ...lines],
    routed, unresolved,
  };
}

export function reviewSeatRestraints(
  options: SeatOption[],
  cases: SeatRestraintInput[],
  current: boolean,
  checkAttachment?: CheckAttachment,
  checkBacking?: (id: string) => boolean,
) {
  if (!current)
    return {
      state: "restraint-review" as const,
      lines: [
        "Reconfirm the transverse seat restraint after changes to the blocking, attachments or bearing geometry.",
      ],
    };
  const rows = cases.map((input) => ({
    ...reviewedSeat(
      options.find(({ supportId }) => supportId === input.seatId),
      input,
      checkAttachment,
      checkBacking,
    ),
    seatId: input.seatId, rollLbfIn: input.rollLbfIn,
  }));
  const state =
    rows.find(({ state }) => state === "restraint-exceeded")?.state ??
    rows.find(({ state }) => state === "restraint-review")?.state ??
    "inside";
  return { state, rows, lines: rows.flatMap(({ lines }) => lines) };
}

export function seatRestraintContext(
  project: Project,
  beam: Piece,
  bearing: SeatGeometry,
) {
  let options: SeatOption[] | undefined;
  const seats = () =>
    (options ??= seatRestraintOptions(project, beam, bearing));
  const links = (cases: readonly SeatRestraintInput[]) =>
    cases
      .flatMap(({ upper, lower }) => [upper.screws, lower.screws])
      .filter((input) => input !== undefined);
  return {
    options: seats,
    screwSignatures: (cases: readonly SeatRestraintInput[]) =>
      links(cases).map(({ planId }) => [
        planId,
        project.fastenerPlans.find((plan) => plan.id === planId)?.sdwsStrength
          ?.signature,
      ]),
    review(cases: SeatRestraintInput[], current: boolean) {
      if (!current) return reviewSeatRestraints([], cases, false);
      const selectedLinks = links(cases);
      const excluded = new Set([
        beam.id,
        ...cases.flatMap(({ upper, lower }) => [upper.pieceId, lower.pieceId]),
      ]);
      const reviews = selectedLinks.length ? fastenerReviews(project) : [];
      return reviewSeatRestraints(
        seats(),
        cases,
        current,
        (blockId, location, force, input) =>
          reviewBearingBlockAttachment(
            project,
            reviews,
            blockId,
            excluded,
            location,
            force,
            input,
          ),
        (id) => canReceiveBlockAction(project, id, excluded),
      );
    },
  };
}
