import { Vector3 } from "three";
import { woodBearingSurfaces } from "./connectionContacts";
import { floorBearingSeats, floorBearingTolerance as epsilon, levelFloorMember, type FloorBearingSeat, type WoodBearingSurface } from "./floorBearingSeats";
import { floorFootingReviewLines, floorFootingScope, reviewFloorFooting } from "./floorFootingChecks";
import { bearingLoadsForJoist, floorBearingPartitionReviews } from "./floorBearingPartitions";
import { isSawnFramingStock } from "./floorJoistCuts";
import { floorJoistDesignLines, floorJoistDesignScope, reviewFloorJoistDesigns } from "./floorJoistDesign";
import { floorPostReviewLines, floorPostReviewTitle, floorPostScope } from "./floorPostChecks";
import { floorUpliftAnalysis } from "./floorPostUplift";
import { floorJoistSeatConflicts, floorJoistSeatReviewLines, reviewFloorJoistSeats } from "./floorJoistSeatChecks";
import { floorJoistUpliftLines, floorJoistUpliftReviews, type FloorJoistUpliftReview } from "./floorJoistUplift";
import { floorSeatCheckScope, floorSeatReviewLines, reviewFloorSeats } from "./floorSeatChecks";
import { floorBeamCheckScope, floorBeamReviewLines, reviewFloorBeam } from "./floorBeamChecks";
import { floorReceiverLoadLines, floorReceiverLoadReviews, floorReceiverLoadScope, floorServiceCaseKey } from "./floorReceiverLoads";
import { floorHangerPlanReviews, type FloorHangerCapacityReview } from "./floorHangerPlans";
import { floorHangerDownloadReference, floorHangers } from "./floorHangerReference";
import { floorJoistBearingScope, floorJoistReference as ref, floorJoistSpanInches, floorJoistSpanScope, floorJoistSpecies } from "./floorJoistReference";
import { continuousJoistDemand, floorJoistDemand, floorJoistLoadScope, type FloorJoistDemand, type JoistPointLoad, type JoistSupport, type JoistWallLineLoad } from "./floorJoistLoads";
import { addPartitionReactions } from "./floorJoistElastic";
import { formatStockLength as dim } from "./measurement";
import type { Piece, Project, V3 } from "./model";
import { backingTransferReviews } from "./partitionBackingTransfer";
import { partLabel } from "./partLabels";
import { subfloorReviews, type SubfloorReview } from "./subfloor";
import { subfloorJoistLoadSchema, subfloorJoistPlansSchema, type SubfloorJoistLoad, type SubfloorJoistSpanInput } from "./subfloorSchema";
import { pieceThroughOpenings } from "./throughOpenings";
import { isPressureTreated } from "./treatedWood";
import { reviewWoodSupport, woodSupportPath, type WoodSupportReview } from "./woodSupport";

type BearingMark = { points: [V3, V3]; problem: boolean };
type EndReport = { label: string; inches: number; supportId?: string; hangerModel?: string; issue?: string };
export type JoistClearSpan = { start: number; end: number };
type Row = {
  id: string; ends: EndReport[]; clear: number[]; spans?: JoistClearSpan[]; limit: number | null; supportIds: string[]; issue?: string; marks: BearingMark[];
  demand?: ReturnType<typeof locatedJoistDemand>; loadIssue?: string; reactionHold?: string; backingHold?: true;
  uplift?: FloorJoistUpliftReview[];
};
type HangerEnd = { rim: Piece; sectionId: string; model: string; capacity: FloorHangerCapacityReview };
function locatedJoistDemand(demand: FloorJoistDemand, origin: Vector3, direction: Vector3) {
  return { ...demand, ends: demand.ends.map((end) => ({
    ...end, point: origin.clone().addScaledVector(direction, end.station).toArray(),
  })) };
}

function continuousSeats(length: number, width: number, strips: FloorBearingSeat[]) {
  const [start, middle, end] = strips;
  if (strips.length !== 3 || new Set(strips.map(({ pieceId }) => pieceId)).size !== 3 ||
    strips.some(({ fullWidth, inches }) => !fullWidth || inches <= epsilon) ||
    Math.min(start.inches, end.inches) < ref.woodSeat - epsilon ||
    start.start > epsilon || end.end < length - epsilon || start.end >= middle.start - epsilon || middle.end >= end.start - epsilon)
    return;
  const seat = ({ pieceId, inches, start, end }: FloorBearingSeat) => ({ kind: "wood-seat" as const,
    supportId: pieceId, station: (start + end) / 2, area: inches * width });
  return [seat(start), seat(middle), seat(end)] as const;
}

function hangersAtEnd(hangers: HangerEnd[], origin: Vector3, direction: Vector3, length: number, far: boolean) {
  return hangers.filter(({ rim }) => {
    const station = new Vector3(...rim.position).sub(origin).dot(direction);
    return far ? station > length - epsilon : station < epsilon;
  });
}

function simpleSpanSupports(length: number, width: number, strips: FloorBearingSeat[], hangers: HangerEnd[],
  origin: Vector3, direction: Vector3): [JoistSupport, JoistSupport] | undefined {
  const atEnd = (seat: FloorBearingSeat, far: boolean) => Math.abs(far ? length - seat.end : seat.start) <= epsilon;
  if (strips.some((seat) => atEnd(seat, false) === atEnd(seat, true)) ||
    strips.some((seat, i) => strips[i + 1] && seat.end > strips[i + 1].start + epsilon))
    return undefined;
  const start = getEnd(false);
  const end = getEnd(true);
  return start && end && end.station - start.station > epsilon ? [start, end] : undefined;

  function getEnd(far: boolean): JoistSupport | undefined {
    const seats = strips.filter((seat) => atEnd(seat, far));
    const clips = hangersAtEnd(hangers, origin, direction, length, far);
    if (seats.length + clips.length !== 1) return undefined;
    const seat = seats[0];
    if (seat?.fullWidth && seat.inches > epsilon)
      return { kind: "wood-seat", supportId: seat.pieceId, station: (seat.start + seat.end) / 2, area: seat.inches * width };
    const clip = clips[0];
    if (clip) return { kind: "hanger", supportId: clip.rim.id, station: far ? length : 0,
      sectionId: clip.sectionId, model: clip.model, capacity: clip.capacity };
  }
}

function reviewJoist(project: Project, surface: WoodBearingSurface, reference: SubfloorJoistSpanInput | null, moving: Set<string>,
  hangers: HangerEnd[], load: SubfloorJoistLoad | null, wallLoads: { points: JoistPointLoad[]; lines: JoistWallLineLoad[] }, hold?: string): Row {
  const { piece } = surface;
  const frame = levelFloorMember(piece);
  const id = piece.id;
  const empty = { id, ends: [], clear: [], limit: null, supportIds: [], marks: [], reactionHold: hold };
  if (!frame || moving.has(id))
    return { ...empty, issue: "Review this joist’s orientation or movement before measuring fixed bearing." };

  const { long, wide, depthAxis, direction, origin } = frame;
  const mark = (start: number, end: number, problem: boolean): BearingMark => ({
    points: [start, end].map((value) => origin.clone().addScaledVector(direction, value)
      .setY(piece.position[1] + piece.size[depthAxis] / 2 + 0.04).toArray()) as [V3, V3], problem,
  });
  const strips = floorBearingSeats(surface, frame, moving);
  const intact = !piece.cutPlanes.length && !pieceThroughOpenings(piece).length;
  const supports = load && intact ? simpleSpanSupports(long, wide, strips, hangers, origin, direction) : undefined;
  const threeSeats = load && !supports && intact && !hangers.length && isSawnFramingStock(piece.material)
    ? continuousSeats(long, wide, strips) : undefined;
  const baseDemand = load && (supports ? floorJoistDemand(long, ...supports, load)
    : threeSeats ? continuousJoistDemand(long, [...threeSeats], load) : undefined);
  const hasWallLoad = wallLoads.points.length > 0 || wallLoads.lines.length > 0;
  const demand = baseDemand && load && hasWallLoad && !hold
    ? addPartitionReactions(long, baseDemand, load, wallLoads.points, wallLoads.lines) : baseDemand;
  const backingLoaded = wallLoads.points.some((point) => "backingBlockId" in point);
  const located = demand && locatedJoistDemand(demand, origin, direction);
  const uplift = located && load && !hold ? floorJoistUpliftReviews(project, load, id, located) : [];
  const openTie = uplift.find(({ state }) => state !== "within");
  const reactionHold = hold ?? (openTie ? (demand?.wallUplift
    ? `A ${backingLoaded ? "backing" : "bearing-wall"} load pattern needs uplift restraint. ${openTie.detail}`
    : `An uneven live-load pattern needs uplift restraint at a wood seat. ${openTie.detail}`) : undefined);
  const loading = located ? { demand: located, reactionHold, ...(uplift.length && { uplift }),
    ...(openTie && demand?.continuous?.uplift && { loadIssue: reactionHold }) }
    : load ? { loadIssue: intact
      ? "Load estimate needs clear end support for a single span, or an intact sawn joist on three separate full-width wood seats with adequate end bearing."
      : "Load estimate needs an intact joist. Review holes and cut profiles separately." } : {};

  const ends: EndReport[] = [];
  const marks: BearingMark[] = [];
  for (const far of [false, true]) {
    const label = far ? "Far end" : "Start end";
    const edge = far ? long : 0;
    const tail = (strip: typeof strips[number]) => Math.abs((far ? strip.end : strip.start) - edge);
    const near = strips.filter((strip) => tail(strip) <= epsilon);
    const usable = near.find(({ fullWidth }) => fullWidth);
    const nearest = strips.reduce((best, strip) => Math.min(best, tail(strip)), Infinity);
    const seat = usable ?? near[0];
    const inches = seat?.inches ?? 0;
    const clips = hangersAtEnd(hangers, origin, direction, long, far);
    if (!seat && clips.length === 1) {
      ends.push({ label, inches, supportId: clips[0].rim.id, hangerModel: clips[0].model });
      continue;
    }
    const issue = clips.length ? "More than one supporting detail is modeled here. Resolve the bearing or hanger layout."
      : usable
      ? inches < ref.woodSeat - epsilon ? `Needs ${dim(ref.woodSeat - inches)} more wood seat along the joist to meet the ${dim(ref.woodSeat)} reference.` : undefined
      : seat ? "Contact covers only part of the width, has an irregular face or moves with an assembly."
        : Number.isFinite(nearest) ? `Nearest seat is ${dim(nearest)} inboard. Review the overhang and receiving support.`
            : "No direct wood seat found. Check what will carry this end.";
    ends.push({ label, inches, supportId: seat?.pieceId, issue });
    if (issue) marks.push(mark(far ? Math.max(0, long - 1.5) : 0, far ? long : Math.min(long, 1.5), true));
  }
  if (ends.some(({ issue }) => issue)) return { ...empty, ...loading, ends, marks };

  const bearing = threeSeats ? [...strips] : strips.filter(({ fullWidth, inches }) => fullWidth && inches >= ref.woodSeat - epsilon);
  if (ends[0].hangerModel) bearing.unshift({ pieceId: ends[0].supportId!, start: 0, end: 0, fullWidth: true, inches: 0 });
  if (ends[1].hangerModel) bearing.push({ pieceId: ends[1].supportId!, start: long, end: long, fullWidth: true, inches: 0 });
  if (bearing.some(({ end }, i) => bearing[i + 1] && end - bearing[i + 1].start > epsilon))
    return { ...empty, ...loading, ends, issue: "The bearing footprints overlap. Review duplicated support or joist geometry.", marks: [mark(0, long, true)] };
  const spans = bearing.slice(1).flatMap(({ start }, i) => {
    const end = bearing[i].end;
    return start - end > epsilon ? [{ start: end, end: start, inches: start - end }] : [];
  });
  const clear = spans.map(({ inches }) => inches);
  const depth = ref.depths.findIndex((value) => Math.abs(value - piece.size[depthAxis]) <= epsilon);
  const shapeFits = Math.abs(wide - 1.5) <= epsilon && depth !== -1 && intact && !isPressureTreated(piece.material);
  const limit = reference && shapeFits && !hasWallLoad && !reactionHold
    ? floorJoistSpanInches[reference.species][ref.spacing.indexOf(reference.spacing)][depth] : null;
  const longest = Math.max(0, ...clear);
  const issue = reference && !shapeFits ? "Review the size, cut profile, holes or wood treatment before using this span table."
    : limit !== null && longest > limit + epsilon
      ? `Longest clear span exceeds the reference by ${dim(longest - limit)}. Review closer joist spacing, deeper stock or an additional designed support.`
      : undefined;
  return { id, ...loading, ends, clear, spans, limit, issue, supportIds: [...new Set(bearing.map(({ pieceId }) => pieceId))],
    marks: spans.map(({ start, end, inches }) => mark(start, end, limit !== null && inches > limit + epsilon)) };
}

function reviewPanels(project: Project, panels: SubfloorReview[], preview?: SubfloorJoistSpanInput | null,
  loadPreview?: SubfloorJoistLoad | null, cachedWood?: WoodSupportReview) {
  const active = new Set(panels.flatMap(({ layout }) => layout?.joistIds ?? []));
  const surfaces = new Map(woodBearingSurfaces(project, active).map((surface) => [surface.piece.id, surface]));
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const wallsByJoist = new Map<string, ReturnType<typeof floorBearingPartitionReviews>>();
  for (const wall of floorBearingPartitionReviews(project)) for (const id of wall.joistIds) {
    const walls = wallsByJoist.get(id) ?? [];
    walls.push(wall);
    wallsByJoist.set(id, walls);
  }
  const transfers = backingTransferReviews(project);
  const hangers = new Map<string, HangerEnd[]>();
  for (const { rows, plan, section } of floorHangerPlanReviews(project)) {
    for (const { end, issue, joint, capacity } of rows) {
      if (issue || !joint?.rim || moving.has(end.rimId)) continue;
      const clips = hangers.get(end.joistId) ?? [];
      clips.push({ rim: joint.rim, sectionId: section.id, model: floorHangers[plan.productId].model, capacity });
      hangers.set(end.joistId, clips);
    }
  }
  let wood: WoodSupportReview | undefined;
  return panels.map(({ panelId, layout, problem }) => {
    const saved = project.subfloorJoistPlans?.find((plan) => plan.panelId === panelId);
    const members = (layout?.joistIds ?? []).map((id) => `${id}/${surfaces.get(id)?.piece.material ?? ""}`).sort().join("|");
    const reference = preview === undefined ? saved?.reference ?? null : preview;
    const load = loadPreview === undefined ? saved?.load ?? null : loadPreview;
    const loadProblem = load && layout && layout.widest > load.widthIn + epsilon
      ? `Entered tributary width is less than the modeled ${dim(layout.widest)} joist spacing. Confirm the loaded strip and review edge or uneven bays separately.`
      : undefined;
    const referenceLoadIssue = reference && load && (load.livePsf > 40 || load.deadPsf > 20)
      ? "The entered service loads exceed the 40 psf live or 20 psf dead span-table case. Review joist sizing for those loads."
      : reference && load && load.widthIn > reference.spacing + epsilon
        ? "The entered tributary width exceeds the selected span-table spacing. Review joist sizing for that load width."
        : undefined;
    const referenceProblem = preview === undefined && saved?.reference && saved.reference.members !== members
      ? "Joist stock changed. Confirm the species and grade stamps again."
      : reference && layout && layout.joistIds.length < 3
        ? "Model at least three continuous joist lines to compare repetitive floor framing."
      : reference && layout && layout.widest > reference.spacing + epsilon
        ? `The model has ${dim(layout.widest)} between joists. Use the actual maximum spacing for the reference.`
        : undefined;
    const rows = (layout?.joistIds ?? []).map((id): Row => {
      const surface = surfaces.get(id);
      const walls = wallsByJoist.get(id) ?? [];
      const caseKey = load && floorServiceCaseKey(load);
      const applicable = transfers.filter(({ joistIds, caseKey: assigned }) => joistIds.includes(id) && (!assigned || !caseKey || assigned === caseKey));
      const backingHold = applicable.find(({ status }) => status !== "ready");
      const hold = walls.find((wall) => wall.status !== "ready" || !load || wall.caseKey !== caseKey);
      const assignments = walls.map((wall) => bearingLoadsForJoist(wall, id));
      const wallLoads = { points: [...assignments.flatMap(({ points }) => points),
        ...applicable.flatMap(({ status, ends }) => status === "ready" ? ends.filter(({ joistId }) => joistId === id).map(({ point }) => point) : [])],
        lines: assignments.flatMap(({ lines }) => lines) };
      if (!surface || moving.has(panelId)) return { id, ends: [], clear: [], limit: null, supportIds: [], marks: [], issue: "Review the member before comparing its floor bearing." };
      const row = reviewJoist(project, surface, referenceProblem || referenceLoadIssue ? null : reference, moving,
          hangers.get(id) ?? [], loadProblem ? null : load, wallLoads,
          backingHold ? `Backing block ${partLabel(project, backingHold.blockId)}. ${backingHold.detail}`
            : hold && `Resolve the bearing-wall load from ${hold.title} for this floor case before transferring reactions.`);
      return backingHold || row.reactionHold && row.demand?.wallPoints?.some((point) => "backingBlockId" in point)
        ? { ...row, backingHold: true } : row;
    });
    const receiverLoads = new Map<string, { force: number; ends: number; held?: true; patterned?: true }>();
    for (const { demand, reactionHold } of rows) for (const { supportId, force } of demand?.ends ?? []) {
      const receiver = receiverLoads.get(supportId) ?? { force: 0, ends: 0 };
      if (reactionHold) receiver.held = true;
      else {
        receiver.force += force;
        receiver.ends++;
      }
      if (demand?.continuous || demand?.wallPoints || demand?.wallLines) receiver.patterned = true;
      receiverLoads.set(supportId, receiver);
    }
    if (receiverLoads.size && !wood) wood = moving.size
      ? reviewWoodSupport({ ...project, pieces: project.pieces.filter(({ id }) => !moving.has(id)) })
      : cachedWood ?? reviewWoodSupport(project);
    const receivingPaths = new Map([...receiverLoads.keys()].map((id) => {
      const grounded = wood?.get(id);
      const path = grounded?.onFloor || grounded?.next ? [id, ...woodSupportPath(wood!, id).map(({ id }) => id)] : null;
      return [id, path];
    }));
    return { panelId, members, saved, reference, referenceProblem, referenceLoadIssue, load, loadProblem, rows, receivingPaths, receiverLoads, center: layout?.center,
      problem: problem ?? (!rows.length ? "Add continuous wood joists beneath the sheet before checking their bearing." : undefined) };
  });
}

export type SubfloorJoistReview = ReturnType<typeof reviewPanels>[number];

export function reviewSubfloorJoists(project: Project, panel: SubfloorReview, reference?: SubfloorJoistSpanInput | null,
  load?: SubfloorJoistLoad | null) {
  return reviewPanels(project, [panel], reference, load)[0];
}

export function subfloorJoistReviews(project: Project, wood?: WoodSupportReview,
  panels = subfloorReviews(project, project.subfloorJoistPlans?.map(({ panelId }) => panelId) ?? [])) {
  return panels.length ? reviewPanels(project, panels, undefined, undefined, wood) : [];
}

export type SubfloorJoistSelection = { reference?: SubfloorJoistSpanInput | null; load?: SubfloorJoistLoad | null };
export function saveSubfloorJoists(project: Project, panelId: string, selection: SubfloorJoistSelection | null): Project {
  const plans = (project.subfloorJoistPlans ?? []).filter((plan) => plan.panelId !== panelId);
  if (selection) {
    const load = selection.load ? subfloorJoistLoadSchema.parse(selection.load) : selection.load;
    const review = reviewSubfloorJoists(project, subfloorReviews(project, [panelId])[0], selection.reference, load);
    if ((selection.reference !== undefined || load) && review.problem) throw Error(review.problem);
    if (selection.reference && review.referenceProblem) throw Error(review.referenceProblem);
    if (load && review.loadProblem) throw Error(review.loadProblem);
    const reference = selection.reference === undefined ? review.saved?.reference ?? null
      : selection.reference && { ...selection.reference, members: review.members };
    plans.push({ panelId, reference, ...(review.load && { load: review.load }) });
  }
  return { ...project, subfloorJoistPlans: subfloorJoistPlansSchema.parse(plans), guideFingerprint: null };
}

export function subfloorJoistLines(project: Project, review: SubfloorJoistReview) {
  const { rows, reference, problem, referenceProblem } = review;
  return [
    ...(problem ? [problem] : []), ...(referenceProblem ? [referenceProblem] : []),
    ...(reference ? [`${floorJoistSpecies[reference.species]} No. 2 · up to ${dim(reference.spacing)} on center · 40 psf live / 20 psf dead.`] : []),
    ...(review.referenceLoadIssue ? [review.referenceLoadIssue] : []),
    ...rows.flatMap(({ id, ends, clear, limit, issue, demand }) => [
      `${partLabel(project, id)} · ${ends.map(({ label, inches, supportId, issue, hangerModel }) =>
        `${label} ${hangerModel ? `${hangerModel} hanger` : dim(inches)}${supportId ? ` on ${partLabel(project, supportId)}` : ""}${issue ? `. ${issue}` : ""}`).join(" · ")}`,
      ...(clear.length ? [`Clear span${clear.length > 1 ? "s" : ""} ${clear.map(dim).join(", ")}${limit === null ? ""
        : ` · ${demand?.continuous ? "table reference for geometry only " : "reference limit "}${dim(limit)}`}.`] : []),
      ...(issue ? [issue] : []),
    ]),
  ];
}

const amount = (value: number) => value > 0 && value < 0.01 ? "<0.01" : Number(value.toFixed(2));

type HangerReaction = Extract<NonNullable<Row["demand"]>["ends"][number], { kind: "hanger" }>;

function checkHangerLoad(end: HangerReaction, load: SubfloorJoistLoad, uplift?: FloorJoistUpliftReview[]) {
  const reversal = uplift?.find(({ supportId, hanger }) => supportId === end.supportId && hanger);
  if ((end.minimumForce ?? end.force) < -epsilon) return reversal?.state === "within"
    ? { state: "within", detail: "The recorded directional hanger allowables cover this load case." } as const
    : { state: "pending", detail: reversal?.detail ?? "Review the upward and downward reactions at this hanger." } as const;
  if ("issue" in end.capacity) return { state: "pending", detail: end.capacity.issue } as const;
  if (!load.normalDuration || load.livePsf <= 0) return { state: "pending",
    detail: "Confirm a normal-duration dead plus occupancy live load case to compare the recorded allowance." } as const;
  const ratio = end.force / end.capacity.allowableLbf;
  const exceeded = end.force > end.capacity.allowableLbf + epsilon;
  const percent = ratio > 1 && Math.round(100 * ratio) === 100 ? ">100" : amount(100 * ratio);
  return {
    state: exceeded ? "exceeded" : "within",
    detail: `${exceeded ? "Exceeds" : "Within"} ${end.capacity.allowableLbf} lbf allowance (${percent}% used). ${
      end.capacity.source === "esr-3096-table-20" ? floorHangerDownloadReference.version : "Recorded project detail"} · ${end.capacity.basis}.`,
  } as const;
}

export function subfloorHangerLoadChecks({ load, rows }: SubfloorJoistReview) {
  if (!load) return [];
  return rows.flatMap(({ id, demand, reactionHold, uplift }) => reactionHold ? [] : demand?.ends.flatMap((end) => end.kind === "hanger" && end.force > epsilon
    ? [{ joistId: id, rimId: end.supportId, sectionId: end.sectionId, force: end.force, model: end.model,
      tableComparable: !!load.normalDuration && load.livePsf > 0 && (end.minimumForce ?? end.force) >= -epsilon,
      ...checkHangerLoad(end, load, uplift) }]
    : []) ?? []);
}

export function subfloorLoadSummary(project: Project, { load, problem, loadProblem, rows, receivingPaths }: SubfloorJoistReview) {
  if (!load) return "Enter the design loads and tributary width in Joist bearing and span.";
  const continuous = rows.filter(({ demand }) => demand?.continuous);
  const held = rows.filter(({ uplift, reactionHold }) => reactionHold && uplift?.length).length;
  const strongest = rows.flatMap(({ demand, id, reactionHold }) => reactionHold ? [] : demand?.ends.map((end) => ({ ...end, id })) ?? [])
    .reduce<({ id: string; supportId: string; force: number }) | undefined>((highest, end) =>
      !highest || end.force > highest.force ? end : highest, undefined);
  if (!strongest) return problem ?? loadProblem ?? rows.find(({ reactionHold }) => reactionHold)?.reactionHold
    ?? rows.find(({ loadIssue }) => loadIssue)?.loadIssue ?? "Resolve the modeled joist supports for this load case.";
  const counted = rows.filter(({ demand, reactionHold }) => demand && !reactionHold).length;
  const missing = [...receivingPaths.values()].filter((path) => !path).length;
  const hangers = rows.flatMap(({ demand, uplift }) => demand?.ends.flatMap((end) =>
    end.kind === "hanger" ? [checkHangerLoad(end, load, uplift).state] : []) ?? []);
  const count = (state: (typeof hangers)[number]) => hangers.filter((entry) => entry === state).length;
  return `${counted} of ${rows.length} joists with estimated loads. Largest ${continuous.length ? "support" : "end"} reaction ${amount(strongest.force)} lbf from ${partLabel(project, strongest.id)} to ${partLabel(project, strongest.supportId)}.${
    continuous.length ? ` ${continuous.length} continuous joist${continuous.length === 1 ? "" : "s"} checked with patterned live loads.` : ""}${
    held ? ` ${held} need confirmed uplift restraint before transferring reactions.` : ""}${
    hangers.length ? ` Hanger allowance checks · ${count("within")} within, ${count("exceeded")} exceeded, ${count("pending")} pending.` : ""}${
    missing ? ` ${missing} receiving member${missing === 1 ? "" : "s"} without a modeled wood-contact route to the floor.` : ""}`;
}

export function subfloorLoadLines(project: Project, { load, loadProblem, rows, receivingPaths, receiverLoads }: SubfloorJoistReview) {
  if (!load) return [];
  return [
    `${load.livePsf} psf live + ${load.deadPsf} psf dead over ${dim(load.widthIn)} tributary width. Load basis · ${load.basis}.`,
    ...(loadProblem ? [loadProblem] : []),
    ...rows.flatMap(({ id, demand, loadIssue, issue, reactionHold, uplift }) => {
      const label = partLabel(project, id);
      if (reactionHold) return [`${label} · ${reactionHold}`,
        ...(uplift?.length ? (demand?.ends.flatMap(({ minimumForce, supportId }) => minimumForce !== undefined && minimumForce < -epsilon
          ? [`${partLabel(project, supportId)} · Up to ${amount(-minimumForce)} lbf uplift from this joist.`] : []) ?? []) : []),
        ...(uplift?.filter(({ hanger }) => hanger).map((seat) => `${seat.title} · ${floorJoistUpliftLines(seat).join(" ")}`) ?? [])];
      if (!demand) return loadProblem ? [] : [`${label} · ${loadIssue ?? issue ?? "Load geometry needs review."}`];
      return [
        `${label} · ${amount(demand.lineLoad)} lbf/ft floor load, ${amount(demand.total)} lbf total${demand.continuous || demand.wallPoints || demand.wallLines ? " with full loading" : ""}, peak moment ${amount(demand.peakMoment)} lbf·ft.`,
        ...(demand.wallPoints?.map((point) => {
          const source = "backingBlockId" in point ? `Backing block ${partLabel(project, point.backingBlockId)}`
            : project.sections.find(({ id }) => id === point.wallId)?.name ?? "Bearing wall";
          return `${source} · ${amount(point.deadLbf)} lbf dead and ${amount(point.liveLbf)} lbf live at ${dim(point.station)} from joist start.`;
        }) ?? []),
        ...(new Set(demand.wallPoints?.flatMap((point) => "backingBlockId" in point && point.liveLbf !== 0 ? [point.backingBlockId] : [])).size > 1
          ? ["Reaction ranges and peak moment include partial live loading across the backing blocks."] : []),
        ...(demand.wallLines?.map(({ wallId, start, end, deadPlf, livePlf }) => `${project.sections.find(({ id }) => id === wallId)?.name ?? "Bearing wall"} · ${amount(deadPlf)} lbf/ft dead and ${amount(livePlf)} lbf/ft live from ${dim(start)} to ${dim(end)} along the joist.`) ?? []),
        ...(uplift?.map((seat) => `${seat.title} · ${floorJoistUpliftLines(seat).join(" ")}`) ?? []),
        ...(demand.continuous && !demand.wallPoints && !demand.wallLines ? ["Continuous over three wood seats. Each reaction range includes separate live-load patterns.",
          ...demand.continuous.patterns.map(({ label, reactions, middleMoment }) =>
            `${label} · ${reactions.map(amount).join(" / ")} lbf at the start, interior and far seats · ${amount(middleMoment)} lbf·ft interior moment.`),
          ...(loadIssue ? [loadIssue] : [])] : []),
        ...demand.ends.map((end) => {
          const method = end.kind === "wood-seat"
            ? `Wood seat · ${amount(end.area)} in² · ${amount(end.pressure!)} psi average bearing demand`
            : `${end.model} hanger · ${checkHangerLoad(end, load, uplift).detail}`;
          const position = end.position === "interior" ? "Interior seat" : end.position === "start" ? "Start end" : "Far end";
          const range = end.minimumForce !== undefined && end.force - end.minimumForce > epsilon
            ? `${amount(end.minimumForce)} to ${amount(end.force)}` : amount(end.force);
          return `${position} · ${range} lbf to ${partLabel(project, end.supportId)} · ${method}${method.endsWith(".") ? "" : "."}`;
        }),
      ];
    }),
    ...(receivingPaths.size ? ["Receiving members · Totals cover the joist ends in this review. Adjacent sheets can share joists."] : []),
    ...[...receiverLoads].map(([id, { force, ends, held, patterned }]) => {
      if (held) return `${partLabel(project, id)} · Resolve the held joist reactions before combining receiver loads.`;
      const path = receivingPaths.get(id);
      const route = path ? `${path.map((partId) => partLabel(project, partId)).join(" → ")} → modeled floor.`
        : "No continuous wood-contact route to the modeled floor. Verify the receiving member’s supports.";
      return `${partLabel(project, id)} · ${patterned ? "Up to " : ""}${amount(force)} lbf from ${ends} joist ${patterned ? "support" : "end"}${ends === 1 ? "" : "s"} in this review. ${route}`;
    }),
  ];
}

export function subfloorJoistReport(project: Project) {
  const reviews = subfloorJoistReviews(project);
  const receivers = floorReceiverLoadReviews(project, reviews);
  const { posts, restrainedBeams } = floorUpliftAnalysis(project, receivers);
  const footings = posts.map((post) => ({ post, footing: reviewFloorFooting(project, post) }))
    .filter(({ footing }) => footing.evidence);
  const joistConflicts = floorJoistSeatConflicts(reviews);
  const seenJoists = new Set<string>();
  const designs = reviews.flatMap((review) => reviewFloorJoistDesigns(project, review, joistConflicts).filter((row) => {
    if (!row.evidence) return false;
    const key = `${row.joistId}/${row.evidence.caseKey}/${row.status}`;
    if (seenJoists.has(key)) return false;
    seenJoists.add(key);
    return true;
  }));
  return [...(reviews.length ? [floorJoistBearingScope, floorJoistSpanScope, ...reviews.flatMap((review) => [
    `${partLabel(project, review.panelId)} · Joist bearing and span`, ...subfloorJoistLines(project, review),
    ...(review.load ? [floorJoistLoadScope, ...subfloorLoadLines(project, review),
      ...reviewFloorJoistSeats(project, review, joistConflicts).filter(({ evidence }) => evidence).flatMap(floorJoistSeatReviewLines)] : []),
  ])] : []), ...(designs.length ? ["Joist strength and deflection", floorJoistDesignScope,
    ...designs.flatMap((row) => [row.title, ...floorJoistDesignLines(row)])] : []), ...(receivers.length ? ["Loads on receiving members", floorReceiverLoadScope,
    floorBeamCheckScope, floorSeatCheckScope, ...receivers.flatMap((review) => {
      const restrained = restrainedBeams.has(review.id);
      const beam = reviewFloorBeam(project, review, restrained);
      const seats = reviewFloorSeats(project, review, beam, restrained).filter(({ evidence }) => evidence);
      return [...floorReceiverLoadLines(project, review, restrained), ...(beam.evidence ? floorBeamReviewLines(beam) : []),
        ...seats.flatMap(floorSeatReviewLines)];
    })] : []), ...(posts.length ? ["Floor post compression and buckling", floorPostScope,
      ...posts.flatMap((review) => [floorPostReviewTitle(project, review), ...floorPostReviewLines(project, review)])] : []),
    ...(footings.length ? ["Isolated footings and soil bearing", floorFootingScope,
      ...footings.flatMap(({ post, footing }) => [floorPostReviewTitle(project, post), ...floorFootingReviewLines(footing)])] : [])];
}
