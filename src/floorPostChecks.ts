import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { floorReceiverEffects, receiverEffectsNeedUplift, receiverSeatReaction } from "./floorBeamAnalysis";
import { reviewFloorBeam } from "./floorBeamChecks";
import { floorPostEvidenceListSchema, type FloorPostEvidence, type FloorPostEvidenceInput } from "./floorBeamSchema";
import { beamDeadPoints } from "./floorContinuousBeam";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import { isSawnFramingStock } from "./floorJoistCuts";
import { eccentricPostInteraction, hasPostBendingEvidence, postBendingRequirements, postEndDemand,
  type PostBendingRequirements, type PostEndDemand } from "./floorPostEccentric";
import { bindingHash } from "./ideaBindingState";
import { material, type Piece, type Project, type V3 } from "./model";
import { partLabel } from "./partLabels";
import { inverseRotation, rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { pieceThroughOpenings } from "./throughOpenings";
import { reviewWoodSupport, type WoodSupportReview } from "./woodSupport";

export const floorPostSource = "https://awc.org/wp-content/uploads/2021/10/AWC_NDS2018-withCommentary_20210113_AWCWebsite_Appendix.pdf";
export const floorPostScope =
  "Checks one intact rectangular sawn wood post under recorded floor beams. The eccentric check covers vertical compression applied at the post end. Verify actual end restraint, bracing, load patterns, horizontal loads, connections and the foundation for the project.";

type BearingLoad = { beamId: string; force: number; liveForce: number; point: V3; hasBeamWeight: boolean;
  minimumForce?: number; minimumLiveForce?: number; separateCases?: boolean; patterned?: true;
  incomingBeamUplift?: true; restrainedBeamUplift?: true };
type PostCase = { load: FloorReceiverLoadReview["load"]; bearings: BearingLoad[] };
type Status = "missing" | "partial" | "stale" | "unavailable" | "exceeded" | "within";

export type FloorPostReview = {
  id: string;
  postId: string;
  caseKey: string;
  load: PostCase["load"];
  bearings: BearingLoad[];
  evidence?: FloorPostEvidence;
  signature?: string;
  status: Status;
  detail: string;
  supportedBy?: string;
  baseId?: string;
  baseLoad?: { force: number; complete: boolean; eccentric?: true; patterned?: true };
  totals: { force: number; eccentricity: number };
  bending?: {
    required: PostBendingRequirements;
    cases: { label: string; demand: PostEndDemand }[];
    results?: ReturnType<typeof eccentricPostInteraction>[];
  };
  section?: { width: number; depth: number; height: number };
  check?: { slenderness: number; governing: "width" | "depth"; axialPsi: number; allowedPsi: number; resistance: number };
};

function postGrain(piece: Piece) {
  const axes = stockAxes(piece);
  const axis: V3 = [0, 0, 0];
  axis[axes.length] = 1;
  return Math.abs(Math.abs(rotate(axis, piece.rotation)[1]) - 1) <= epsilon ? axes : undefined;
}

function collectPostCases(project: Project, reviews: FloorReceiverLoadReview[], pieces: Map<string, Piece>, restrainedBeams?: ReadonlySet<string>) {
  const candidates = new Map<string, Map<string, PostCase>>();
  const recorded = new Set(project.floorPostEvidence?.map(({ postId }) => postId));
  for (const review of reviews) {
    if (!review.solution) continue;
    const { load, caseKey, pieceId, solution } = review;
    const beam = reviewFloorBeam(project, review);
    const liveFraction = load.livePsf / (load.livePsf + load.deadPsf);
    // A continuous joist's live-load envelope is not a fixed fraction of its
    // combined reaction. Recover the actual dead-load reaction before splitting it.
    const continuous = solution.section.middle !== undefined;
    const activeEffects = beam.effects ?? solution.effects;
    const beamHasUplift = receiverEffectsNeedUplift(activeEffects);
    const restrained = restrainedBeams?.has(review.id);
    const dead = continuous || solution.points.some(({ deadForce }) => deadForce !== undefined) ? floorReceiverEffects(solution.section,
      beamDeadPoints(continuous ? solution.points : solution.points.map((point) =>
        point.deadForce === undefined ? point : { station: point.station, force: point.force, deadForce: point.deadForce }), liveFraction),
      beam.effects ? beam.evidence?.weightPlf : 0) : undefined;
    for (const [index, seat] of solution.supports.entries()) {
      const post = pieces.get(seat.supportId);
      if (!post || (!recorded.has(post.id) && !postGrain(post))) continue;
      const cases = candidates.get(post.id) ?? new Map<string, PostCase>();
      const group = cases.get(caseKey) ?? { load, bearings: [] };
      const current = beam.effects && receiverSeatReaction(beam.effects, index);
      const force = current?.force ?? seat.force;
      const minimumForce = current?.minimumForce ?? seat.minimumForce;
      const deadReaction = dead && receiverSeatReaction(dead, index);
      const maximumDead = deadReaction?.force;
      const minimumDead = deadReaction?.minimumForce ?? maximumDead;
      const liveForce = maximumDead === undefined ? seat.force * liveFraction : force - maximumDead;
      const minimumLiveForce = minimumDead === undefined
        ? seat.minimumForce === undefined ? undefined : seat.minimumForce * liveFraction
        : (minimumForce ?? force) - minimumDead;
      group.bearings.push({ beamId: pieceId, force, liveForce, point: seat.point, hasBeamWeight: !!beam.effects, minimumForce,
        minimumLiveForce, separateCases: review.otherOpeningCases || review.otherWallCases || review.otherBackingCases || review.otherFloorCases,
        ...(beamHasUplift && (restrained ? { restrainedBeamUplift: true as const } : { incomingBeamUplift: true as const })),
        ...(dead && (Math.abs(liveForce) > epsilon || Math.abs(minimumLiveForce ?? 0) > epsilon) && { patterned: true as const }) });
      cases.set(caseKey, group);
      candidates.set(post.id, cases);
    }
  }
  return candidates;
}

function postOffsets(post: Piece, bearings: BearingLoad[], axes?: ReturnType<typeof postGrain>) {
  const inverse = inverseRotation(post.rotation);
  return bearings.map(({ point }) => {
    const local = rotate([point[0] - post.position[0], 0, point[2] - post.position[2]], inverse);
    return { width: local[axes?.width ?? 0], depth: local[axes?.thickness ?? 2] };
  });
}

export function floorMemberRestraintFacts(project: Project, member: Piece) {
  const memberRadius = Math.hypot(...member.size) / 2;
  const neighborhood = project.pieces.filter((piece) => !piece.offcut &&
    Math.hypot(...piece.position.map((value, axis) => value - member.position[axis])) <= memberRadius + Math.hypot(...piece.size) / 2 + epsilon)
    .sort((a, b) => a.id.localeCompare(b.id));
  const neighborhoodIds = new Set(neighborhood.map(({ id }) => id));
  return [
    neighborhood.map((piece) => [piece.id, piece.material, piece.stockLengthAxis, piece.cutStock?.id, piece.size,
      piece.position.map((value, axis) => value - member.position[axis]), piece.rotation, piece.cutPlanes, pieceThroughOpenings(piece)]),
    project.fastenerPlans.filter(({ head, receiver }) => neighborhoodIds.has(head.pieceId) || neighborhoodIds.has(receiver.pieceId))
      .map(fastenerPhysicalIntent),
    project.connectorPlans.filter(({ base, post }) => neighborhoodIds.has(base.pieceId) || neighborhoodIds.has(post.pieceId)),
  ];
}

function postSignature(project: Project, post: Piece, bearings: BearingLoad[], eccentric = false) {
  const inputs = [...floorMemberRestraintFacts(project, post), bearings.map(({ beamId, force, liveForce, minimumForce }) =>
    [beamId, force, liveForce, ...(minimumForce === undefined ? [] : [minimumForce])]).sort(([a], [b]) => String(a).localeCompare(String(b)))];
  return bindingHash(eccentric ? [...inputs, bearings.map(({ beamId, point, minimumLiveForce }) =>
    [beamId, point, minimumLiveForce]).sort(([a], [b]) => String(a).localeCompare(String(b)))] : inputs);
}

/** 2018 NDS 3.7.1 and Appendix H, solid rectangular sawn lumber. */
export function sawnPostCompression(slenderness: number, compressionPsi: number, stabilityPsi: number) {
  const ratio = (0.822 * stabilityPsi / slenderness ** 2) / compressionPsi;
  // Rationalized form of the smaller C_P root. Avoid subtracting two
  // nearly equal numbers for stocky columns.
  const stabilityFactor = ratio / ((1 + ratio) / 2 + Math.hypot((1 - ratio) / 2, Math.sqrt(0.2 * ratio)));
  return compressionPsi * stabilityFactor;
}

export function floorPostReviews(project: Project, receivers: FloorReceiverLoadReview[], cachedWood?: WoodSupportReview,
  restrainedBeams?: ReadonlySet<string>): FloorPostReview[] {
  if (!receivers.some(({ solution }) => solution)) return [];
  const pieces = new Map(project.pieces.filter(({ offcut }) => !offcut).map((part) => [part.id, part]));
  const candidates = collectPostCases(project, receivers, pieces, restrainedBeams);
  if (!candidates.size) return [];
  const wood = cachedWood ?? reviewWoodSupport(project);
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const contacts = new Map<string, Set<string>>();
  for (const [id, { supports }] of wood) {
    for (const { pieceId } of supports) {
      if (!candidates.has(pieceId)) continue;
      const list = contacts.get(pieceId) ?? new Set();
      list.add(id);
      contacts.set(pieceId, list);
    }
  }
  return [...candidates].flatMap(([postId, cases]) => [...cases].map(([caseKey, { load, bearings }], index): FloorPostReview => {
    const post = pieces.get(postId)!;
    const axes = postGrain(post);
    const evidence = project.floorPostEvidence?.find((plan) => plan.postId === postId && plan.caseKey === caseKey);
    const offsets = postOffsets(post, bearings, axes);
    const { force, eccentricity } = postEndDemand(bearings.map((bearing, i) => ({
      force: bearing.force, minimum: bearing.minimumForce ?? bearing.force, offset: offsets[i],
    })));
    const totals = { force, eccentricity };
    const row = { id: `${postId}-${index}`, postId, caseKey, load, bearings, evidence, totals };
    if (!axes || material(post.material).stockKind !== "linear" || post.cutPlanes.length ||
      pieceThroughOpenings(post).length || moving.has(post.id)) return { ...row, status: "unavailable",
      detail: "Model a single intact, fixed rectangular sawn wood post with its grain vertical." };
    const section = { width: post.size[axes.width], depth: post.size[axes.thickness], height: post.size[axes.length] };
    const area = section.width * section.depth;
    const support = wood.get(postId);
    const base = support?.supports[0];
    const supportedBy = support?.onFloor && !base ? "modeled floor" :
      !support?.onFloor && support?.supports.length === 1 && base && !moving.has(base.pieceId) &&
      Math.abs(base.area - area) <= epsilon ? partLabel(project, base.pieceId) : undefined;
    if (!supportedBy) return { ...row, section, status: "unavailable",
      detail: "The post needs a full-width modeled base contact. Confirm how it delivers load to the foundation." };
    const endLoads = bearings.map((bearing, i) => ({
      max: bearing.force, min: bearing.minimumForce ?? bearing.force, liveMax: bearing.liveForce,
      liveMin: bearing.minimumLiveForce ?? bearing.liveForce, offset: offsets[i],
    }));
    if (endLoads.some(({ min, liveMin }) => min < -epsilon || min - liveMin < -epsilon))
      return { ...row, section, supportedBy, baseId: base?.pieceId, status: "unavailable",
        detail: bearings.some(({ restrainedBeamUplift }) => restrainedBeamUplift) && bearings.every(({ incomingBeamUplift }) => !incomingBeamUplift)
          ? "Check the centered uplift path under Post tension. This compression model requires incoming seats that remain in bearing throughout the load case."
          : "An incoming beam reaction requires uplift restraint. Evaluate the connection and post load path separately." };
    if (bearings.some(({ incomingBeamUplift }) => incomingBeamUplift))
      return { ...row, section, supportedBy, baseId: base?.pieceId, status: "unavailable",
        detail: "An incoming beam can lift at another seat. Confirm the restraint there before using this post reaction." };
    if (endLoads.some(({ max, offset }) => max > epsilon &&
      (Math.abs(offset.width) > section.width / 2 + epsilon || Math.abs(offset.depth) > section.depth / 2 + epsilon)))
      return { ...row, section, supportedBy, baseId: base?.pieceId, status: "unavailable",
        detail: "A beam reaction falls outside the modeled post end. Verify the actual bearing footprint and transfer detail." };
    const cases = [
      { label: "Dead plus live", demand: postEndDemand(endLoads.map(({ max, min, offset }) => ({
        force: Math.max(0, max), minimum: Math.max(0, min), offset,
      }))) },
      { label: "Dead only", demand: postEndDemand(endLoads.map(({ max, min, liveMax, liveMin, offset }) => ({
        force: Math.max(0, max - liveMax), minimum: Math.max(0, min - liveMin), offset,
      }))) },
    ];
    const required = postBendingRequirements(cases.map(({ demand }) => demand));
    const eccentric = required.width || required.depth;
    const bending = eccentric ? { required, cases } : undefined;
    if (eccentric && !isSawnFramingStock(post.material))
      return { ...row, section, supportedBy, bending, baseId: base?.pieceId, status: "unavailable",
        detail: "Confirm solid sawn framing stock before applying the eccentric end-load equations." };
    const signature = postSignature(project, post, bearings, eccentric);
    const included = new Set(bearings.map(({ beamId }) => beamId));
    const postWeightCurrent = evidence?.signature === signature;
    const baseLoad = {
      force: totals.force + (postWeightCurrent ? evidence.selfWeightLbf : 0),
      complete: postWeightCurrent && bearings.every(({ hasBeamWeight, separateCases }) => hasBeamWeight && !separateCases) &&
        [...contacts.get(postId) ?? []].every((id) => included.has(id)),
      ...(eccentric && { eccentric: true as const }),
      ...(bearings.some(({ patterned }) => patterned) && { patterned: true as const }),
    };
    const current = { ...row, signature, section, supportedBy, baseId: base?.pieceId, baseLoad, bending };
    if (bending && !hasPostBendingEvidence(bending.required, evidence?.bending))
      return { ...current, status: "missing",
        detail: "The reactions land off center. Record adjusted bending values and the applicable end-restraint detail for the loaded directions." };
    if (!evidence) return { ...current, status: "missing",
      detail: "Enter documented compression values, post weight and effective lengths for both buckling directions." };
    if (evidence.signature !== signature) return { ...current, status: "stale",
      detail: "Nearby geometry, fastenings or incoming loads changed. Reconfirm the post design and restraint conditions." };

    const widthRatio = evidence.effectiveWidthIn / section.width;
    const depthRatio = evidence.effectiveDepthIn / section.depth;
    const slenderness = Math.max(widthRatio, depthRatio);
    const governing = widthRatio >= depthRatio ? "width" : "depth";
    if (slenderness > 50) return { ...current, status: "exceeded",
      detail: `Effective slenderness along the ${governing} is ${format(slenderness)}, above the NDS limit of 50 for this solid sawn column.` };
    const allowedPsi = sawnPostCompression(slenderness, evidence.compressionPsi, evidence.stabilityPsi);
    const axialPsi = baseLoad.force / area;
    if (!Number.isFinite(allowedPsi) || allowedPsi <= 0) return { ...current, status: "unavailable",
      detail: "A finite positive compression limit could not be calculated. Verify the design values and effective lengths." };
    const check: NonNullable<FloorPostReview["check"]> = { slenderness, governing, axialPsi, allowedPsi, resistance: allowedPsi * area };
    if (axialPsi > allowedPsi) return { ...current, check, status: "exceeded",
      detail: "The recorded axial demand exceeds the calculated column limit." };
    if (bending) {
      const results = bending.cases.map(({ demand }) => eccentricPostInteraction(demand, section, allowedPsi, evidence));
      const failure = results.find(({ issue, ratio }) => issue || (ratio ?? 0) > 1 + 1e-9);
      const checked = { ...current, bending: { ...bending, results }, check };
      if (failure) return { ...checked, status: "exceeded",
        detail: failure.issue ?? "The combined compression and bending demand exceeds the NDS interaction limit." };
      return { ...checked, status: baseLoad.complete ? "within" : "partial",
        detail: baseLoad.complete ? "The recorded eccentric gravity case is within the compression and bending limits shown."
          : "The recorded compression and bending effects are within the entered limits. Confirm the remaining upstream loads and whether saved cases act together." };
    }
    if (!baseLoad.complete)
      return { ...current, check, status: "partial",
      detail: "Confirm beam self-weight, loads from other modeled contacts and which saved cases act together." };
    return { ...current, check, status: "within", detail: "The centered load in this case is within the calculated column limit." };
  }));
}

export function saveFloorPostEvidence(project: Project, { postId, caseKey, signature, bending }: FloorPostReview, input: FloorPostEvidenceInput | null) {
  const records = (project.floorPostEvidence ?? []).filter((plan) => plan.postId !== postId || plan.caseKey !== caseKey);
  if (input) {
    if (!signature) throw Error("Model the post end bearing and full base support before recording a post design check.");
    if (bending && !hasPostBendingEvidence(bending.required, input.bending))
      throw Error("Record bending design and restraint values for the applicable principal directions.");
    records.push({ ...input, postId, caseKey, signature });
  }
  return { ...project, floorPostEvidence: floorPostEvidenceListSchema.parse(records), guideFingerprint: null };
}

const format = (value: number) => Number(value.toPrecision(5));

export function floorPostReviewTitle(project: Project, { postId, load }: FloorPostReview) {
  return `${partLabel(project, postId)} · ${load.livePsf} psf live + ${load.deadPsf} psf dead · ${load.basis}`;
}

export function floorPostReviewLines(project: Project, { detail, check, totals, evidence, bearings, supportedBy, section, bending }: FloorPostReview) {
  const bounded = bearings.some(({ force, minimumForce }) => minimumForce !== undefined && force - minimumForce > epsilon);
  return [detail,
    `${bounded ? "Up to " : ""}${format(totals.force)} lbf from ${bearings.length} receiving member${bearings.length === 1 ? "" : "s"} · ${format(totals.eccentricity)} in ${bounded ? "upper bound on the" : "combined"} load offset from the post center.`,
    ...(section ? [`Post section · ${format(section.width)} × ${format(section.depth)} in · ${format(section.height)} in tall.`] : []),
    ...(supportedBy ? [`Modeled base · ${supportedBy}.`] : []),
    ...bearings.map(({ beamId, force, hasBeamWeight }) =>
      `${partLabel(project, beamId)} · ${format(force)} lbf${hasBeamWeight ? " including beam self-weight" : " from recorded joists"}.`),
    ...(evidence ? [`Post design basis · ${evidence.stock} · ${evidence.source} · ${evidence.selfWeightLbf} lbf post self-weight.`] : []),
    ...(bending ? bending.cases.map(({ label, demand }, i) => {
      const result = bending.results?.[i];
      const transfer = `${label} · ${demand.bounded ? "bounded" : "first-order"} end moments ${format(demand.moments.width)} lbf·in from width offset and ${format(demand.moments.depth)} lbf·in from depth offset.`;
      if (!result) return transfer;
      const interaction = result.issue ?? `NDS compression–bending interaction ${format((result.ratio ?? 0) * 100)}% of the 100% limit.`;
      const stability = result.stability === undefined ? "" : ` Biaxial stability ${format(result.stability * 100)}%.`;
      return `${transfer} ${interaction}${stability}`;
    }) : []),
    ...(check ? [
      `Effective slenderness ${format(check.slenderness)} along the ${check.governing}. Axial stress ${format(check.axialPsi)} psi including post self-weight.`,
      `Buckling-adjusted allowable ${format(check.allowedPsi)} psi · ${format(check.resistance)} lbf axial capacity.`,
    ] : [])];
}
