import { floorBeamLiveDeflection, floorReceiverEffects, receiverEffectsNeedUplift, receiverSeatName } from "./floorBeamAnalysis";
import { beamLivePoints, continuousBeamEffects, continuousBeamStrengthPoints } from "./floorContinuousBeam";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { floorBeamEvidenceListSchema, type FloorBeamEvidence, type FloorBeamEvidenceInput } from "./floorBeamSchema";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import { material, type Project } from "./model";

export const floorBeamDesignSource = "https://awc.org/resources/2024-nds-supplement";
export const floorBeamDeflectionSource = "https://codes.iccsafe.org/content/IRC2021P1/chapter-3-building-planning";
export const floorBeamCheckScope =
  "The comparison uses recorded floor reactions and beam self-weight. Varying reactions use conservative bounds. Live deflection is checked in each span between seat centers. Continuity requires one intact member and nonsettling seats. Confirm other loads, shear deformation, long-term sag, bearing strength, bracing, connections and the applicable code.";

function beamIdentity(project: Project, { pieceId, solution }: FloorReceiverLoadReview) {
  const piece = project.pieces.find(({ id }) => id === pieceId);
  if (!piece || !solution || material(piece.material).stockKind !== "linear") return;
  const rounded = (n: number) => Number(n.toFixed(6));
  const { length, width, depth, start, middle, end } = solution.section;
  const points = solution.points.map(({ joistId, kind, station, transverse, force, stationRange, minimumForce, deadForce, fromIds, openingKey }) =>
    [joistId, kind, rounded(station), rounded(transverse), rounded(force),
      ...(openingKey ? [openingKey, fromIds, stationRange?.map(rounded), minimumForce === undefined ? null : rounded(minimumForce)] : []),
      ...(deadForce === undefined ? [] : ["patterned", rounded(deadForce), minimumForce === undefined ? null : rounded(minimumForce)]),
      ...(middle === undefined ? [] : ["continuous", stationRange?.map(rounded), minimumForce === undefined ? null : rounded(minimumForce)])])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[5] ?? "").localeCompare(String(b[5] ?? "")));
  return JSON.stringify([piece.material, piece.cutStock?.id ?? null, [length, width, depth, start, ...(middle === undefined ? [] : [middle]), end].map(rounded),
    solution.supports.map(({ supportId }) => supportId), points]);
}

export function saveFloorBeamEvidence(project: Project, review: FloorReceiverLoadReview, input: FloorBeamEvidenceInput | null) {
  const { pieceId, caseKey } = review;
  const plans = (project.floorBeamEvidence ?? []).filter((plan) => plan.pieceId !== pieceId || plan.caseKey !== caseKey);
  if (input) {
    const signature = beamIdentity(project, review);
    if (!signature) throw Error("Model a single rectangular wood member on two or three direct wood seats before saving design values.");
    plans.push({ ...input, pieceId, caseKey, signature });
  }
  return { ...project, floorBeamEvidence: floorBeamEvidenceListSchema.parse(plans), guideFingerprint: null };
}

type BeamCheck = { label: string; demand: number; limit: number; unit: string; exceeded: boolean };
type FloorBeamReview = {
  state: "unavailable" | "missing" | "stale" | "exceeded" | "partial" | "within";
  evidence?: FloorBeamEvidence;
  checks?: BeamCheck[];
  canRecord?: true;
  effects?: ReturnType<typeof floorReceiverEffects>;
  detail: string;
};

export function reviewFloorBeam(project: Project, review: FloorReceiverLoadReview, upliftRestrained = false): FloorBeamReview {
  const { load, solution, caseKey, pieceId } = review;
  const evidence = project.floorBeamEvidence?.find((plan) => plan.pieceId === pieceId && plan.caseKey === caseKey);
  const signature = beamIdentity(project, review);
  if (!solution || !signature) return { state: "unavailable", evidence,
    detail: "A solid rectangular wood member on two or three wood seats is required for the design-value comparison." };
  if (!evidence) return { state: "missing", canRecord: true, detail: "Enter adjusted design values and beam self-weight from a source for this member and load case." };
  if (signature !== evidence.signature) return { state: "stale", evidence, canRecord: true,
    detail: "The member, seats or incoming loads changed. Confirm the design inputs for the current model." };

  const { length, width, depth, start, middle, end } = solution.section;
  const liveFraction = load.livePsf / (load.livePsf + load.deadPsf);
  const effects = floorReceiverEffects(solution.section,
    middle === undefined ? solution.points : continuousBeamStrengthPoints(solution.points, liveFraction), evidence.weightPlf);
  const { continuous } = effects;
  const sectionModulus = width * depth ** 2 / 6;
  const inertia = width * depth ** 3 / 12;
  const livePoints = solution.points.map(({ station, force, stationRange, minimumForce, deadForce }) => deadForce === undefined ? {
    station, force: force * liveFraction, stationRange, minimumForce: minimumForce === undefined ? undefined : minimumForce * liveFraction,
  } : {
    // Uneven live loading can relieve an end reaction. Bound either sign by
    // the largest live-only magnitude before adding the individual deflections.
    station, force: Math.max(Math.abs(force - deadForce), Math.abs((minimumForce ?? force) - deadForce)), minimumForce: 0,
  });
  const rigidity = evidence.modulusPsi * inertia;
  const live = middle === undefined ? undefined : continuousBeamEffects(length, [start, middle, end], beamLivePoints(solution.points, liveFraction));
  const checks = [
    ...(continuous ? [
      { label: "Sagging bending stress", demand: continuous.positive / sectionModulus, limit: evidence.bendingPsi, unit: "psi" },
      { label: "Hogging bending stress", demand: continuous.negative / sectionModulus, limit: evidence.bendingPsi, unit: "psi" },
    ] : [{ label: "Bending stress", demand: effects.peakMoment * 12 / sectionModulus, limit: evidence.bendingPsi, unit: "psi" }]),
    { label: "Shear stress parallel to grain", demand: 1.5 * effects.peakShear / (width * depth), limit: evidence.shearPsi, unit: "psi" },
    ...(live && middle !== undefined ? live.deflections.map((value, index) => ({
      label: `Live-load flexural deflection · ${index ? "far" : "start"} span`, demand: value / rigidity,
      limit: (index ? end - middle : middle - start) / 360, unit: "in",
    })) : livePoints.some(({ force, minimumForce = force }) => force !== 0 || minimumForce !== 0) ? [{
      label: "Live-load flexural deflection", demand: floorBeamLiveDeflection(start, end, livePoints, rigidity),
      limit: (end - start) / 360, unit: "in",
    }] : []),
  ].map((check) => ({ ...check, exceeded: check.demand > check.limit }));
  if (receiverEffectsNeedUplift(effects) && !upliftRestrained)
    return { state: "unavailable", evidence, checks, effects, canRecord: true,
      detail: "A seat can need uplift restraint. These trial effects assume that the connection holds the beam at each modeled seat." };
  const exceeded = checks.some((check) => check.exceeded);
  const separateCases = review.otherOpeningCases || review.otherWallCases || review.otherBackingCases || review.otherFloorCases;
  const failure = continuous?.bounded ? "A conservative demand bound exceeds a limit. Review concurrent reactions and the beam design."
    : "The calculated demand exceeds at least one limit in this comparison.";
  return { state: exceeded ? "exceeded" : separateCases ? "partial" : "within", evidence, checks, effects, canRecord: true,
    detail: exceeded ? failure
      : separateCases ? "This case is within the entered limits. Check which other saved loads act at the same time before sizing the beam."
      : "The calculated demand is within the limits shown for this load case." };
}

export function floorBeamCheckLine({ label, demand, limit, unit, exceeded }: BeamCheck) {
  const format = (value: number) => Number(value.toPrecision(5));
  const limitLabel = unit === "in" ? "2021 IRC floor L/360 reference" : "adjusted allowable";
  return `${label} · ${format(demand)} ${unit} demand · ${format(limit)} ${unit} ${limitLabel} · ${exceeded ? "Exceeds limit" : "Within limit"}.`;
}

export function floorBeamReviewLines(result: FloorBeamReview) {
  const { evidence, effects, detail, checks } = result;
  const reactions = effects?.continuous ? [
    `With beam self-weight · ${effects.continuous.reactions.map(({ force, minimumForce }, i, seats) => {
      const load = minimumForce < force - epsilon ? `${Number(minimumForce.toFixed(2))} to ${Number(force.toFixed(2))}` : Number(force.toFixed(2));
      return `${load} lbf at the ${receiverSeatName(i, seats.length).toLowerCase()} seat`;
    }).join(", ")}. Negative reactions indicate uplift.`,
  ] : effects ? [
    `With beam self-weight${effects.bounds ? ", separate maximums" : ""} · ${Number(effects.nearForce.toFixed(2))} lbf at the start seat and ${Number(effects.farForce.toFixed(2))} lbf at the far seat.`,
  ] : [];
  return [detail, ...(evidence ? [`Beam design basis · ${evidence.stock} · ${evidence.source} · ${evidence.weightPlf} lbf/ft self-weight · E ${evidence.modulusPsi} psi.`] : []),
    ...reactions, ...(checks ?? []).map(floorBeamCheckLine)];
}
