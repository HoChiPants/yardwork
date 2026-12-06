import { Vector3 } from "three";
import { woodBearingSurfaces } from "./connectionContacts";
import { floorBearingSeats, floorBearingTolerance as epsilon, levelFloorMember, type WoodBearingSurface } from "./floorBearingSeats";
import { floorReceiverEffects, receiverSeatName, receiverSeatReaction, type FloorBeamPointLoad, type FloorBeamSectionStations } from "./floorBeamAnalysis";
import { continuousBeamStrengthPoints } from "./floorContinuousBeam";
import { floorJoistReference } from "./floorJoistReference";
import { floorOpeningReviews, type FloorOpeningReview } from "./floorOpeningFraming";
import { formatStockLength } from "./measurement";
import type { Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import type { SubfloorJoistReview } from "./subfloorJoists";
import type { SubfloorJoistLoad } from "./subfloorSchema";
import { pieceThroughOpenings } from "./throughOpenings";
import { reviewWoodSupport, type WoodSupportReview } from "./woodSupport";

export const floorReceiverBearingSource = "https://codes.iccsafe.org/content/SCRC2021P1/chapter-5-floors";

export const floorReceiverLoadScope =
  "Vertical service-load effects from saved joist and floor-opening reactions on two wood end seats or a continuous member with one additional seat. Matching service cases are combined. Varying reactions use independent conservative bounds. Continuous calculations assume one intact member and fixed, nonsettling seats. Include direct loads and beam self-weight, and verify torsion, connections and the foundation.";

type Incoming = Pick<FloorBeamPointLoad, "force" | "minimumForce" | "deadForce"> & {
  joistId: string; points: V3[]; kind: "wood-seat" | "hanger" | "opening-joist" | "opening-trimmer";
  fromIds?: string[]; openingId?: string; openingKey?: string;
  bearingWall?: true;
  backing?: true;
  simpleJoist?: true;
  seatArea?: number;
};
type LoadCase = {
  load: SubfloorJoistLoad;
  incoming: Map<string, Incoming>;
  conflicts: Set<string>;
  held: Set<string>;
  wallHeld: Set<string>;
  backingHeld: Set<string>;
};

export { receiverPointLoadEffects } from "./floorBeamAnalysis";

export function floorServiceCaseKey(load: SubfloorJoistLoad) {
  return JSON.stringify([load.livePsf, load.deadPsf, load.basis.trim()]);
}

function collectCases(reviews: SubfloorJoistReview[], openings: FloorOpeningReview[]) {
  const receivers = new Map<string, Map<string, LoadCase>>();
  function entryFor(supportId: string, load: SubfloorJoistLoad) {
    const key = floorServiceCaseKey(load);
    let cases = receivers.get(supportId);
    if (!cases) receivers.set(supportId, cases = new Map());
    let entry = cases.get(key);
    if (!entry) cases.set(key, entry = { load, incoming: new Map(), conflicts: new Set(), held: new Set(), wallHeld: new Set(), backingHeld: new Set() });
    return entry;
  }
  function add(entry: LoadCase, sourceKey: string, incoming: Incoming) {
    const previous = entry.incoming.get(sourceKey);
    if (!previous) {
      entry.incoming.set(sourceKey, incoming);
      return;
    }
    const woodSeat = (kind: Incoming["kind"]) => kind === "opening-joist" ? "wood-seat" : kind;
    const sameReaction = woodSeat(previous.kind) === woodSeat(incoming.kind) &&
      Math.abs(previous.force - incoming.force) <= epsilon &&
      (previous.seatArea === undefined || incoming.seatArea === undefined || Math.abs(previous.seatArea - incoming.seatArea) <= epsilon) &&
      Math.abs((previous.minimumForce ?? previous.force) - (incoming.minimumForce ?? incoming.force)) <= epsilon &&
      (previous.deadForce === incoming.deadForce || previous.deadForce !== undefined && incoming.deadForce !== undefined &&
        Math.abs(previous.deadForce - incoming.deadForce) <= epsilon) &&
      previous.points.length === incoming.points.length && previous.points.every(([x, , z], i) =>
        Math.abs(x - incoming.points[i][0]) <= epsilon && Math.abs(z - incoming.points[i][2]) <= epsilon);
    if (!sameReaction) entry.conflicts.add(incoming.joistId);
    else if (incoming.openingId) entry.incoming.set(sourceKey, incoming);
  }
  for (const { load, rows } of reviews) {
    if (!load) continue;
    for (const { id, demand, reactionHold, backingHold } of rows) for (const end of demand?.ends ?? []) {
      const { supportId, force, point, kind, minimumForce, deadForce } = end;
      const entry = entryFor(supportId, load);
      if (reactionHold) (backingHold ? entry.backingHeld : demand?.continuous?.uplift ? entry.held : entry.wallHeld).add(id);
      else add(entry, id, { joistId: id, force, points: [point], kind,
        ...(demand?.ends.length === 2 && { simpleJoist: true as const }),
        ...(end.kind === "wood-seat" && end.position !== "interior" && { seatArea: end.area }),
        ...((demand?.wallPoints?.some((item) => "wallId" in item) || demand?.wallLines?.length) && { bearingWall: true as const }),
        ...(demand?.wallPoints?.some((item) => "backingBlockId" in item) && { backing: true as const }),
        ...(deadForce !== undefined && { deadForce }),
        ...(minimumForce !== undefined && force - minimumForce > epsilon && { minimumForce }) });
    }
  }
  // An interrupted joist belongs to a single framed opening for a service case.
  // Combining two copies of the same opening would also duplicate its trimmer reactions.
  const owners = new Map<string, Set<string>>();
  for (const { id, load: { saved, solution } } of openings) if (saved && solution) {
    for (const { fromIds } of solution.stubs) {
      const key = JSON.stringify([floorServiceCaseKey(saved.load), fromIds[0]]);
      const using = owners.get(key) ?? new Set<string>();
      using.add(id);
      owners.set(key, using);
    }
  }
  for (const { id, load: { saved, solution } } of openings) if (saved && solution) {
    const duplicates = solution.stubs.flatMap(({ fromIds: [joist] }) =>
      (owners.get(JSON.stringify([floorServiceCaseKey(saved.load), joist]))?.size ?? 0) > 1 ? [joist] : []);
    for (const { supportId, fromIds, kind, points, force, minimumForce } of solution.bearings) {
      if (force <= epsilon) continue;
      const entry = entryFor(supportId, saved.load);
      for (const joist of duplicates) entry.conflicts.add(joist);
      // The outer end of a stub can already be present in an adjoining sheet.
      // Trimmer transfer is additional to direct floor load on that same member.
      const key = kind === "opening-joist" ? fromIds[0] : JSON.stringify([id, fromIds]);
      add(entry, key, { joistId: fromIds[0], kind, points, force,
        ...(minimumForce !== undefined && force - minimumForce > epsilon && { minimumForce }),
        fromIds, openingId: id, openingKey: `${saved.panelId}/${saved.cutKey}` });
    }
  }
  return receivers;
}

function receiverFrame(surface: WoodBearingSurface | undefined, moving: Set<string>, wood: WoodSupportReview) {
  const piece = surface?.piece;
  const frame = piece && levelFloorMember(piece);
  if (!surface || !piece || !frame || moving.has(piece.id) || piece.cutPlanes.length || pieceThroughOpenings(piece).length)
    return { problem: "The receiving member needs an intact, level, stationary span to estimate these effects." };
  const review = wood.get(piece.id);
  if (review?.onFloor) return { problem: "This member bears on the modeled floor. Verify the actual continuous support and substrate." };
  const seats = floorBearingSeats(surface, frame, moving);
  if ((seats.length !== 2 && seats.length !== 3) || new Set(seats.map(({ pieceId }) => pieceId)).size !== seats.length ||
    seats.some(({ fullWidth, inches, start }, i) => !fullWidth || inches <= epsilon || i > 0 && seats[i - 1].end >= start - epsilon) ||
    seats[0].start > epsilon || frame.long - seats[seats.length - 1].end > epsilon ||
    review?.supports.some(({ pieceId }) => !seats.some((seat) => seat.pieceId === pieceId)))
    return { problem: "Model two separate, fixed, full-width wood seats at the ends and, for a continuous beam, one separate full-width seat between them." };
  return { frame, seats };
}

export type FloorReceiverLoadReview = {
  id: string;
  pieceId: string;
  caseKey: string;
  load: SubfloorJoistLoad;
  count: number;
  conflicts: string[];
  openingIds?: string[];
  heldJoistIds?: string[];
  otherOpeningCases?: boolean;
  otherWallCases?: boolean;
  otherBackingCases?: boolean;
  otherFloorCases?: boolean;
  problem?: string;
  deckLedgerLoad?: { totalLbf: number; spanIn: number; joistIds: string[]; problem?: string };
  ledgerJoistIds?: string[];
  interiorLedgerLoad?: {
    seats: { joistId: string; point: V3; area: number; force: number; minimumForce: number }[];
    problem?: string;
  };
  solution?: {
    points: (FloorBeamPointLoad & Pick<Incoming, "joistId" | "kind" | "fromIds" | "openingId" | "openingKey"> & {
      transverse: number; transverseRange?: [number, number];
    })[];
    effects: ReturnType<typeof floorReceiverEffects>;
    supports: { supportId: string; point: V3; inches: number; force: number; minimumForce?: number;
      pressure: number | null; short: boolean; grounded: boolean }[];
    span: number;
    section: FloorBeamSectionStations & { width: number; depth: number };
  };
};

export function floorReceiverLoadReviews(project: Project, reviews: SubfloorJoistReview[],
  cachedWood?: WoodSupportReview, openings = project.floorOpeningLoadPlans?.length ? floorOpeningReviews(project) : []): FloorReceiverLoadReview[] {
  const receivers = collectCases(reviews, openings);
  if (!receivers.size) return [];
  const surfaces = new Map(woodBearingSurfaces(project, new Set(receivers.keys())).map((surface) => [surface.piece.id, surface]));
  const members = new Map(project.pieces.map((piece) => [piece.id, piece]));
  const ledgers = new Set(project.deckLedgerEvidence?.map(({ ledgerId }) => ledgerId));
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const wood = cachedWood ?? reviewWoodSupport(project);
  const fixedWood = moving.size
    ? reviewWoodSupport({ ...project, pieces: project.pieces.filter(({ id }) => !moving.has(id)) })
    : wood;
  return [...receivers].flatMap(([pieceId, cases]) => {
    const geometry = receiverFrame(surfaces.get(pieceId), moving, wood);
    const openingCases = [...cases].filter(([, { incoming }]) => [...incoming.values()].some(({ openingId }) => openingId))
      .map(([key]) => key);
    const wallCases = [...cases].filter(([, { incoming, wallHeld }]) => wallHeld.size || [...incoming.values()].some(({ bearingWall }) => bearingWall))
      .map(([key]) => key);
    const backingCases = [...cases].filter(([, { incoming, backingHeld }]) => backingHeld.size || [...incoming.values()].some(({ backing }) => backing))
      .map(([key]) => key);
    const ledgerJoistIds = [...new Set([...cases.values()].flatMap(({ incoming }) =>
      [...incoming.values()].filter(({ simpleJoist }) => simpleJoist).map(({ joistId }) => joistId)))];
    return [...cases].map(([caseKey, { load, incoming, conflicts, held, wallHeld, backingHeld }], index) => {
      const openingIds = [...new Set([...incoming.values()].flatMap(({ openingId }) => openingId ? [openingId] : []))];
      const otherOpeningCases = openingCases.some((key) => key !== caseKey) || (openingIds.length > 0 && cases.size > 1);
      const otherWallCases = wallCases.some((key) => key !== caseKey) || (wallCases.includes(caseKey) && cases.size > 1);
      const otherBackingCases = backingCases.some((key) => key !== caseKey) || (backingCases.includes(caseKey) && cases.size > 1);
      const incomingRows = [...incoming.values()];
      const ledgerSeats = incomingRows.flatMap(({ joistId, points, force, minimumForce, seatArea }) =>
        seatArea !== undefined && points.length === 1 ? [{ joistId, point: points[0], area: seatArea, force, minimumForce: minimumForce ?? force }] : []);
      const surface = surfaces.get(pieceId);
      const interiorLedgerLoad = surface && !surface.contacts.length && !wood.get(pieceId)?.onFloor && ledgerSeats.length ? {
        seats: ledgerSeats,
        ...(held.size || wallHeld.size || backingHeld.size || conflicts.size || incomingRows.length !== ledgerSeats.length ||
          incomingRows.some(({ simpleJoist, force, minimumForce }) => !simpleJoist || force <= epsilon || (minimumForce ?? force) < -epsilon)
          ? { problem: "Resolve held or conflicting loads. This comparison covers downward reactions from two-seat joists on the ledger." } : {}),
      } : undefined;
      const joistLengths = incomingRows.map(({ joistId }) => {
        const joist = members.get(joistId);
        return joist && levelFloorMember(joist)?.long;
      });
      const deckLedgerLoad = incomingRows.length ? {
        totalLbf: incomingRows.reduce((total, { force }) => total + force, 0),
        spanIn: Math.max(...joistLengths.map((length) => length ?? 0)),
        joistIds: incomingRows.map(({ joistId }) => joistId),
        problem: held.size || wallHeld.size || backingHeld.size || conflicts.size || cases.size > 1
          ? "Resolve held reactions and use one matching deck gravity case across the ledger."
          : incomingRows.some(({ simpleJoist, bearingWall, backing, openingId, force, minimumForce, points }) =>
            !simpleJoist || bearingWall || backing || openingId || force <= epsilon || (minimumForce ?? force) < -epsilon || points.length !== 1)
            || joistLengths.some((length) => length === undefined)
            ? "This reference covers regular joists in one span. Review concentrated loads, openings, multi-span members and uplift separately."
            : load.deadPsf > 10 || load.livePsf > 40 ? "The saved deck loads exceed the 10 psf dead or 40 psf live reference." : undefined,
      } : undefined;
      const result = { id: `${pieceId}-${index}`, pieceId, caseKey, load, count: new Set([...incoming.keys(), ...held, ...wallHeld, ...backingHeld]).size, conflicts: [...conflicts],
        ...(interiorLedgerLoad && { interiorLedgerLoad }),
        ...(deckLedgerLoad && { deckLedgerLoad }), ...(ledgerJoistIds.length && { ledgerJoistIds }),
        ...(openingIds.length && { openingIds }), ...(otherOpeningCases && { otherOpeningCases }), ...(otherWallCases && { otherWallCases }),
        ...(otherBackingCases && { otherBackingCases }) };
      if (backingHeld.size) return { ...result, heldJoistIds: [...backingHeld],
        problem: `Resolve the backing load transfer or uplift restraint for ${[...backingHeld].map((id) => partLabel(project, id)).join(", ")} before combining loads on this receiver.` };
      if (wallHeld.size) return { ...result, heldJoistIds: [...wallHeld],
        problem: `Resolve the bearing-wall reactions for ${[...wallHeld].map((id) => partLabel(project, id)).join(", ")} before combining loads on this receiver.` };
      if (held.size) return { ...result, heldJoistIds: [...held],
        problem: `Verify uplift restraint at ${[...held].map((id) => partLabel(project, id)).join(", ")} before combining reactions for this receiver.` };
      if (ledgers.has(pieceId)) return { ...result, problem: "Follow the saved ledger attachment into the house band." };
      if (!geometry.frame || conflicts.size) return { ...result, problem: geometry.problem };
      const { origin, direction, across, long, wide, depthAxis } = geometry.frame;
      const offsets = [...incoming.values()].flatMap(({ points }) => points.map((point) => new Vector3(...point).sub(origin)));
      if (offsets.some((point) => point.dot(direction) < -epsilon || point.dot(direction) > long + epsilon ||
        Math.abs(point.dot(across)) > wide / 2 + epsilon))
        return { ...result, problem: "An incoming floor reaction falls outside the receiving member’s footprint. Check its bearing or hanger location." };
      const points = [...incoming.values()].map(({ points, ...reaction }) => {
        const seats = points.map((point) => new Vector3(...point).sub(origin));
        const stations = seats.map((offset) => Math.max(0, Math.min(long, offset.dot(direction))));
        const from = Math.min(...stations), to = Math.max(...stations);
        const lateral = seats.map((offset) => offset.dot(across));
        const transverse = lateral.reduce((sum, offset) => sum + offset, 0) / lateral.length;
        const low = Math.min(...lateral), high = Math.max(...lateral);
        return { ...reaction, station: (from + to) / 2, transverse,
          ...(high - low > epsilon && { transverseRange: [low, high] as [number, number] }),
          ...(to - from > epsilon && { stationRange: [from, to] as [number, number] }) };
      });
      const stations = geometry.seats.map((seat) => (seat.start + seat.end) / 2);
      const start = stations[0], end = stations[stations.length - 1];
      const middle = stations.length === 3 ? stations[1] : undefined;
      const otherFloorCases = middle !== undefined && cases.size > 1;
      if (middle === undefined && points.some(({ station, stationRange, minimumForce }) => {
        const [from, to] = stationRange ?? [station, station];
        return (stationRange || minimumForce !== undefined) && (from < start - epsilon || to > end + epsilon);
      }))
        return { ...result, problem: "A varying floor reaction can act past a receiving beam seat center. Review this overhang and load distribution separately." };
      const depth = surfaces.get(pieceId)!.piece.size[depthAxis];
      const section = { length: long, width: wide, depth, start, end, ...(middle !== undefined && { middle }) };
      const liveFraction = load.livePsf / (load.livePsf + load.deadPsf);
      const effects = floorReceiverEffects(section, middle === undefined ? points : continuousBeamStrengthPoints(points, liveFraction));
      const supports = geometry.seats.map(({ pieceId: supportId, inches }, i) => {
        const { force, minimumForce } = receiverSeatReaction(effects, i);
        const support = fixedWood.get(supportId);
        const point = origin.clone().addScaledVector(direction, stations[i])
          .setY(origin.y - depth / 2).toArray();
        return { supportId, point, inches, force, minimumForce,
          pressure: (minimumForce ?? force) >= -epsilon ? Math.max(0, force) / (inches * wide) : null,
          short: inches < floorJoistReference.woodSeat - epsilon, grounded: !!(support?.onFloor || support?.next) };
      });
      return { ...result, ...(otherFloorCases && { otherFloorCases }), solution: { points, effects, supports, span: end - start, section } };
    });
  });
}

const amount = (value: number) => Number(value.toFixed(2));

export function floorReceiverLoadTitle(project: Project, { pieceId, load }: FloorReceiverLoadReview) {
  return `${partLabel(project, pieceId)} · ${load.livePsf} psf live + ${load.deadPsf} psf dead · ${load.basis}`;
}

export function floorReceiverLoadSummary(project: Project, review: FloorReceiverLoadReview) {
  const { solution, conflicts, problem, count } = review;
  if (conflicts.length) return `Saved sheets disagree about the reactions from ${conflicts.map((id) => partLabel(project, id)).join(", ")} or count the same interrupted joist in more than one opening. Reconcile the saved loads before combining them.`;
  const sources = review.openingIds?.length ? "floor reactions, including opening loads" : `joist reaction${count === 1 ? "" : "s"}`;
  if (!solution) return `${count} recorded ${sources}. ${problem ?? ""}`;
  const { span, effects } = solution;
  const contributors = review.openingIds?.length ? sources : `joist${count === 1 ? "" : "s"}`;
  const caseNote = review.otherOpeningCases || review.otherWallCases || review.otherBackingCases || review.otherFloorCases
    ? " Other saved loads at this receiver use a different case. Match the live and dead loads and source text for loads that act together." : "";
  const bounded = effects.bounds || effects.continuous?.bounded;
  const { start, middle, end } = solution.section;
  const spans = middle === undefined ? `over ${formatStockLength(span)} between seat centers`
    : `on a continuous beam with ${formatStockLength(middle - start)} and ${formatStockLength(end - middle)} spans between seat centers`;
  return `${bounded ? "Up to " : ""}${amount(effects.total)} lbf from ${count} ${contributors} ${spans}. ${bounded ? "Conservative demand bounds · " : ""}Peak vertical shear ${amount(effects.peakShear)} lbf. Peak bending moment ${amount(effects.peakMoment)} lbf·ft.${caseNote}`;
}

export function floorReceiverSupportLines(project: Project, { solution }: FloorReceiverLoadReview, upliftRestrained = false) {
  return (solution?.supports ?? []).map(({ supportId, force, minimumForce, pressure, inches, short, grounded }, i, seats) =>
    `${receiverSeatName(i, seats.length)} seat · ${partLabel(project, supportId)} · ${formatStockLength(inches)} bearing · ` +
    (pressure === null ? `${force > epsilon ? `Up to ${amount(force)} lbf downward. ` : ""}Up to ${amount(-(minimumForce ?? force))} lbf uplift ${upliftRestrained ? "from recorded floor reactions, before beam self-weight." : "requires a separate restraint check."}`
      : `${minimumForce !== undefined && minimumForce < force - epsilon ? "Up to " : ""}${amount(Math.max(0, force))} lbf downward · ${amount(pressure)} psi average bearing demand.`) +
    (short ? " Below the 1½ in wood bearing reference." : "") +
    (grounded ? "" : " Trace this support to the foundation."));
}

export function floorReceiverLoadLines(project: Project, review: FloorReceiverLoadReview, upliftRestrained = false) {
  return [floorReceiverLoadTitle(project, review), floorReceiverLoadSummary(project, review),
    ...floorReceiverSupportLines(project, review, upliftRestrained),
    ...(review.solution?.points ?? []).map(({ joistId, kind, station, stationRange, force, minimumForce, fromIds }) => {
      const label = (fromIds ?? [joistId]).map((id) => partLabel(project, id)).join(" + ");
      const lifts = (minimumForce ?? force) < -epsilon;
      const source = kind === "opening-trimmer" ? "opening trimmer transfer" : kind === "opening-joist" ? "interrupted joist outer bearing"
        : kind === "hanger" ? lifts ? "hanger with documented directional allowables" : "hanger"
          : lifts ? "wood seat and documented uplift tie" : "wood bearing";
      const forceLabel = minimumForce === undefined ? amount(force) : `${amount(minimumForce)}–${amount(force)}`;
      const position = stationRange ? stationRange.map(formatStockLength).join("–") : formatStockLength(station);
      return `${label} · ${forceLabel} lbf by ${source} · ${position} from member start.`;
    })];
}
