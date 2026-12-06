import type { Vector3 } from "three";
import { reviewConnectionContact } from "./connectionContacts";
import { landingConcreteScope, reviewLandingConcretePad } from "./deckLandingConcreteChecks";
import { type LandingLoadZone, type LandingReactionGrid, landingPostReactions, landingTransferReactions } from "./deckStairLandingReactions";
import type { DeckStairLandingInput } from "./deckStairLandingSchema";
import { landingGravityDemand } from "./deckStairLandingLayout";
import { stairLandingSupportMembers } from "./deckStairLandingSupports";
import { reviewLandingUplift, type LandingUpliftPreview } from "./deckStairLandingUplift";
import { stairDimension } from "./deckStairLayout";
import type { StairSurvey } from "./deckStairSurvey";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { floorFootingBearing } from "./floorFootingChecks";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";

type Capacity = NonNullable<DeckStairLandingInput["capacity"]>;
type Footings = NonNullable<Capacity["footings"]>;
const down: V3 = [0, -1, 0];
const projection = (vector: V3, axis: Vector3) => vector[0] * axis.x + vector[1] * axis.y + vector[2] * axis.z;

function reach(piece: Piece, axis: Vector3) {
  return piece.size.reduce((span, dimension, index) => {
    const local: V3 = [0, 0, 0];
    local[index] = dimension;
    return span + Math.abs(projection(rotate(local, piece.rotation), axis));
  }, 0);
}

export function landingTransferJoists(project: Project, low: StairSurvey, capacity: Capacity) {
  const rowIds = [...new Set(capacity.routes.flatMap(({ beamId }) => beamId ? [beamId] : []))];
  if (rowIds.length !== 2) return [];
  const beams = rowIds.map((id) => project.pieces.find((piece) => piece.id === id));
  if (beams.some((piece) => !piece)) return [];
  return stairLandingSupportMembers(project).level.filter((piece) => piece.id !== low.upper.id &&
    Math.abs(levelFloorMember(piece)!.direction.dot(low.along)) > 1 - epsilon &&
    reviewConnectionContact(low.upper, piece, 0, down).state === "face-contact" &&
    beams.every((beam) => reviewConnectionContact(piece, beam!, 0, down).state === "face-contact"))
    .map(({ id, position }) => ({ id, acrossIn: projection(position, low.across) })).sort((a, b) => a.acrossIn - b.acrossIn);
}

export function stairLandingBearingGrid(project: Project, low: StairSurvey, capacity: Capacity) {
  const groups = new Map<string, Capacity["routes"]>();
  for (const route of capacity.routes) {
    const rowId = route.beamId ?? route.joistId;
    groups.set(rowId, [...groups.get(rowId) ?? [], route]);
  }
  if (groups.size !== 2 || [...groups.values()].some((group) => group.length !== 2))
    return { reason: "Model two transverse bearing rows with two posts under each to calculate footing reactions." };
  const beams = [...groups.keys()].map((id) => project.pieces.find((piece) => piece.id === id)!);
  const viaBeam = Boolean(capacity.routes[0].beamId);
  if (capacity.routes.some(({ beamId }) => Boolean(beamId) !== viaBeam))
    return { reason: "Use consistent transverse supports, with the deck bearing directly on both rows or through joists spanning both." };
  if (viaBeam) {
    const joists = [...new Set(capacity.routes.map(({ joistId }) => joistId))].map((id) => project.pieces.find((piece) => piece.id === id)!);
    if (joists.some((joist) => Math.abs(levelFloorMember(joist)!.direction.dot(low.along)) < 1 - epsilon ||
      beams.some((beam) => reviewConnectionContact(joist, beam, 0, down).state !== "face-contact")))
      return { reason: "The selected joists need to run between and bear on both transverse support beams." };
  }
  const platformCenter = projection(low.upper.position, low.across);
  const platformWidth = reach(low.upper, low.across);
  const platformLeft = platformCenter - platformWidth / 2, platformRight = platformCenter + platformWidth / 2;
  const platformStart = low.finish, platformEnd = low.finish + low.upperDepthIn;
  const rows: (LandingReactionGrid[number] & { id: string })[] = [];
  for (const beam of beams) {
    if (Math.abs(levelFloorMember(beam)!.direction.dot(low.across)) < 1 - epsilon)
      return { reason: "Both support rows need to run perpendicular to stair travel for this footing comparison." };
    const beamMiddle = projection(beam.position, low.across), beamLength = reach(beam, low.across);
    if (beamMiddle - beamLength / 2 > platformLeft + epsilon || beamMiddle + beamLength / 2 < platformRight - epsilon)
      return { reason: `The load-transfer row at ${partLabel(project, beam.id)} needs to reach across the modeled landing width.` };
    const stationIn = projection(beam.position, low.along);
    if (stationIn < platformStart - epsilon || stationIn > platformEnd + epsilon)
      return { reason: "Both load-transfer rows need to lie beneath the platform footprint." };
    const posts = groups.get(beam.id)!.map(({ postId }) => project.pieces.find(({ id }) => id === postId)!);
    if (posts.some((post) => {
      const direction: V3 = [0, 0, 0];
      direction[stockAxes(post).length] = 1;
      const [x, , z] = rotate(direction, post.rotation);
      return Math.hypot(x, z) > epsilon || Math.abs(projection(post.position, low.along) - stationIn) > epsilon;
    })) return { reason: `Center the modeled posts beneath ${partLabel(project, beam.id)} and keep them plumb for the gravity footing comparison.` };
    const stations = posts.map(({ id, position }) => ({ id, acrossIn: projection(position, low.across) })).sort((a, b) => a.acrossIn - b.acrossIn);
    if (stations[1].acrossIn - stations[0].acrossIn <= epsilon)
      return { reason: "The two post centers on each support row need distinct stations." };
    rows.push({ id: beam.id, stationIn, posts: [stations[0], stations[1]] });
  }
  rows.sort((a, b) => a.stationIn - b.stationIn);
  if (rows[1].stationIn - rows[0].stationIn <= epsilon) return { reason: "Separate the two modeled bearing rows in the direction of stair travel." };
  const grid: LandingReactionGrid = [rows[0], rows[1]];
  return { grid, bearingRows: [rows[0], rows[1]] as [typeof rows[number], typeof rows[number]], viaBeam,
    platform: { travel: { low: platformStart, high: platformEnd }, across: { low: platformLeft, high: platformRight },
    areaSqIn: platformWidth * low.upperDepthIn } };
}

function checkPads(project: Project, low: StairSurvey, footings: Footings, reactions: ReturnType<typeof landingPostReactions>) {
  const issues: string[] = [], lines: string[] = [];
  const restrictedPadPosts = new Set<string>();
  lines.push(`Documented gross soil allowance ${footings.grossAllowablePsf} psf · ${footings.soilSource}.`,
    `Recorded frost protection basis · ${footings.frost.source}.`);
  if (footings.concrete) {
    lines.push(landingConcreteScope, `Reinforced pad detail · ${footings.concrete.source}.`);
    if (footings.concrete.development.method === "documented")
      lines.push(`Documented bar development detail · ${footings.concrete.development.source}.`);
  }
  for (const row of reactions) {
    const pad = footings.pads.find(({ postId }) => postId === row.postId)!;
    const post = project.pieces.find(({ id }) => id === pad.postId)!;
    const label = partLabel(project, pad.postId);
    const geometry = { ...pad, concretePcf: footings.concretePcf, grossAllowablePsf: footings.grossAllowablePsf };
    const result = floorFootingBearing(geometry, Math.max(0, row.maxLbf));
    const maxPresentLbf = Math.max(0, row.maxLbf) + pad.extraPermanentLbf;
    lines.push(`${label} footing · ${stairDimension(result.pressurePsf)} psf gross including ${stairDimension(result.padWeightLbf)} lbf pad weight and ${pad.extraPermanentLbf} lbf other permanent load${result.minimumAreaFt2 === null ? "" : ` · ${stairDimension(result.minimumAreaFt2)} ft² needed by pressure alone`}.`);
    if (maxPresentLbf > pad.postAllowableLbf + epsilon)
      issues.push(`${label} gravity demand exceeds the recorded post and connector allowable.`);
    if (result.pressurePsf > footings.grossAllowablePsf + epsilon)
      issues.push(`${label} footing gross pressure exceeds the documented soil allowance.`);
    const footprint = { widthIn: reach(post, low.along), lengthIn: reach(post, low.across) };
    if (pad.widthIn < footprint.widthIn - epsilon || pad.lengthIn < footprint.lengthIn - epsilon) {
      issues.push(`${label} footing dimensions do not contain the modeled post footprint.`);
      restrictedPadPosts.add(pad.postId);
    }
    if (pad.belowUndisturbedIn < 12 - epsilon) {
      issues.push(`${label} footing bottom is less than 12 in below undisturbed ground, the 2021 IRC R507.3.2 deck reference.`);
      restrictedPadPosts.add(pad.postId);
    }
    if (footings.frost.method === "below-frost" && pad.belowFinishedIn! < footings.frost.localFrostIn - epsilon) {
      issues.push(`${label} footing bottom is shallower than the entered local frost depth.`);
      restrictedPadPosts.add(pad.postId);
    }
    if (footings.concrete) {
      const concrete = reviewLandingConcretePad(pad, footings.concrete, row, footprint);
      lines.push(...concrete.lines.map((line) => `${label} pad concrete · ${line}`));
      issues.push(...concrete.issues.map((issue) => `${label} pad concrete · ${issue}`));
    }
  }
  for (const [index, a] of footings.pads.entries()) {
    const pa = project.pieces.find(({ id }) => id === a.postId)!;
    for (const b of footings.pads.slice(index + 1)) {
      const pb = project.pieces.find(({ id }) => id === b.postId)!;
      if (Math.abs(projection(pa.position, low.along) - projection(pb.position, low.along)) < (a.widthIn + b.widthIn) / 2 - epsilon &&
        Math.abs(projection(pa.position, low.across) - projection(pb.position, low.across)) < (a.lengthIn + b.lengthIn) / 2 - epsilon) {
        issues.push(`${partLabel(project, a.postId)} and ${partLabel(project, b.postId)} pads overlap in plan. Review a combined foundation.`);
        restrictedPadPosts.add(a.postId);
        restrictedPadPosts.add(b.postId);
      }
    }
  }
  return { issues, lines, restrictedPadPosts };
}

export function stairLandingFoundationReview(project: Project, input: DeckStairLandingInput, low: StairSurvey, high: StairSurvey,
  supportIssues: readonly string[], aligned: boolean): { issues: string[]; lines: string[]; reactions: ReturnType<typeof landingPostReactions>;
    uplift?: LandingUpliftPreview } {
  const capacity = input.capacity!;
  const issues: string[] = [], lines: string[] = [];
  if (supportIssues.length || !aligned) {
    if (capacity.footings || capacity.uplift) issues.push("Resolve the modeled bearing routes and aligned flight paths before comparing individual footing or uplift actions.");
    return { issues, lines, reactions: [] };
  }
  const support = stairLandingBearingGrid(project, low, capacity);
  if (!support.grid || !support.platform) {
    if (capacity.footings || capacity.uplift) issues.push(support.reason ?? "The modeled supports cannot be evaluated with this footing layout.");
    return { issues, lines, reactions: [] };
  }
  const { grid, platform } = support;
  const total = landingGravityDemand(low.runIn, high.runIn, input.widthIn, platform.areaSqIn, input.loads);
  const dead = landingGravityDemand(low.runIn, high.runIn, input.widthIn, platform.areaSqIn, { ...input.loads, livePsf: 0 });
  const flightCenter = (low.left + low.right) / 2;
  const lane = { low: flightCenter - input.widthIn / 2, high: flightCenter + input.widthIn / 2 };
  const zones: LandingLoadZone[] = [
    { travel: { low: platform.travel.low, high: platform.travel.low }, across: lane, deadLbf: dead.lowerLbf, liveLbf: total.lowerLbf - dead.lowerLbf },
    { travel: { low: platform.travel.high, high: platform.travel.high }, across: lane, deadLbf: dead.upperLbf, liveLbf: total.upperLbf - dead.upperLbf },
    { travel: platform.travel, across: platform.across, deadLbf: dead.landingLbf, liveLbf: total.landingLbf - dead.landingLbf },
  ];
  const reactions = landingPostReactions(grid, zones);
  lines.push("Individual post gravity reactions assume simple bearing at two modeled transverse rows and two posts per row. Peak values screen adverse portions of the uniform live load, excluding other load cases.");
  for (const row of reactions) {
    const label = partLabel(project, row.postId);
    lines.push(`${label} post · ${stairDimension(row.uniformLbf)} lbf with full uniform load · ${stairDimension(row.maxLbf)} lbf peak downward reaction.`);
  }
  let restrictedPadPosts = new Set<string>();
  if (capacity.footings) {
    const pads = checkPads(project, low, capacity.footings, reactions);
    issues.push(...pads.issues);
    lines.push(...pads.lines);
    restrictedPadPosts = pads.restrictedPadPosts;
  } else lines.push("Enter individual centered pad and site data to compare gross soil pressure.");
  const joists = support.viaBeam ? landingTransferJoists(project, low, capacity) : undefined;
  const transfers = landingTransferReactions(support.bearingRows, zones, joists);
  if (support.viaBeam && !transfers.length)
    issues.push("Model at least two distinct joist lines bearing on both transverse beams to compare framing transfer uplift.");
  const uplift = reviewLandingUplift(project, capacity, reactions, transfers, restrictedPadPosts);
  issues.push(...uplift.issues);
  lines.push(...uplift.lines);
  return { issues, lines, reactions, uplift: uplift.preview };
}
