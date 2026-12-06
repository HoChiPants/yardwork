import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { receiverSeatName, receiverSeatReaction } from "./floorBeamAnalysis";
import type { reviewFloorBeam } from "./floorBeamChecks";
import { floorSeatEvidenceListSchema, type FloorSeatEvidence, type FloorSeatEvidenceInput } from "./floorBeamSchema";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { compareWoodSeatBearing, directWoodSeatGeometry, type WoodSeatGrain } from "./woodSeatBearing";

export const floorSeatDesignSource = "https://awc.org/resources/2024-nds";
export const floorSeatCheckScope =
  "Checks average compression on the net wood contact area for the recorded gravity case. Use adjusted allowables for the actual direct wood contact and grain directions. Verify other loads, the supporting member, lateral restraint, and any required plate or connector.";

type SeatReview = {
  supportId: string;
  name: string;
  evidence?: FloorSeatEvidence;
  grain?: WoodSeatGrain;
  canRecord: boolean;
  state: "unavailable" | "missing" | "stale" | "partial" | "exceeded" | "within";
  detail: string;
  demand?: { force: number; area: number; pressure: number; includesBeamWeight: boolean };
  comparison?: { requiredLength: number; beamExceeded: boolean; supportExceeded: boolean };
};

function seatGeometry(project: Project, { pieceId, solution }: FloorReceiverLoadReview, supportId: string) {
  const seat = solution?.supports.find(({ supportId: id }) => supportId === id);
  if (!solution || !seat) return;
  return directWoodSeatGeometry(project, pieceId, supportId, seat.point, seat.inches, solution.section.width);
}

export function saveFloorSeatEvidence(project: Project, review: FloorReceiverLoadReview,
  supportId: string, input: FloorSeatEvidenceInput | null) {
  const { pieceId: beamId, caseKey } = review;
  const plans = (project.floorSeatEvidence ?? []).filter((plan) =>
    plan.beamId !== beamId || plan.supportId !== supportId || plan.caseKey !== caseKey);
  if (input) {
    const geometry = seatGeometry(project, review, supportId);
    if (!geometry) throw Error("Select a modeled direct wood seat with identifiable grain orientation.");
    plans.push({ ...input, beamId, supportId, caseKey, signature: geometry.signature });
  }
  return { ...project, floorSeatEvidence: floorSeatEvidenceListSchema.parse(plans), guideFingerprint: null };
}

export function reviewFloorSeats(project: Project, review: FloorReceiverLoadReview,
  beam: ReturnType<typeof reviewFloorBeam>, upliftRestrained = false): SeatReview[] {
  return (review.solution?.supports ?? []).map((seat, index, seats) => {
    const { supportId } = seat;
    const name = `${receiverSeatName(index, seats.length)} wood seat · ${partLabel(project, supportId)}`;
    const evidence = project.floorSeatEvidence?.find((plan) => plan.beamId === review.pieceId &&
      plan.supportId === supportId && plan.caseKey === review.caseKey);
    const geometry = seatGeometry(project, review, supportId);
    if (!geometry) return { name, supportId, evidence, canRecord: false, state: "unavailable",
      detail: "This comparison needs two solid wood faces with the support grain parallel or perpendicular to the load." };
    const { grain, signature, area, width } = geometry;
    const common = { name, supportId, evidence, grain, canRecord: true };
    const { force, minimumForce } = beam.effects ? receiverSeatReaction(beam.effects, index) : seat;
    if ((minimumForce ?? force) < -epsilon && !upliftRestrained) return { ...common, state: "unavailable",
      detail: "The modeled reaction can require uplift resistance. Verify the connection and support before using direct bearing." };
    if (force <= epsilon && (minimumForce ?? force) < -epsilon) return { ...common, state: "unavailable", canRecord: false,
      detail: "This load case places no compression demand on the seat." };
    const demand = { force: Math.max(0, force), area, pressure: Math.max(0, force) / area, includesBeamWeight: !!beam.effects };
    if (!evidence) return { ...common, demand, state: "missing",
      detail: "Enter documented direct-bearing limits for the beam and support." };
    if (signature !== evidence.signature) return { ...common, demand, state: "stale",
      detail: "The contact footprint, stock or modeled grain changed. Reconfirm the bearing limits." };
    const { loadedExceeded, ...limits } = compareWoodSeatBearing(demand.force, area, width, {
      loadedPsi: evidence.beamPsi, supportPsi: evidence.supportPsi, source: evidence.source,
    });
    const comparison = { ...limits, beamExceeded: loadedExceeded };
    if (comparison.beamExceeded || comparison.supportExceeded) return { ...common, demand, comparison, state: "exceeded",
      detail: demand.includesBeamWeight ? "The bearing demand exceeds a recorded limit."
        : "The saved joist loads alone exceed a recorded bearing limit." };
    if (!demand.includesBeamWeight) return { ...common, demand, comparison, state: "partial",
      detail: "A current beam self-weight is needed to finish the comparison." };
    if (review.otherOpeningCases || review.otherWallCases || review.otherFloorCases) return { ...common, demand, comparison, state: "partial",
      detail: "Verify which saved cases act together before using this bearing comparison." };
    return { ...common, demand, comparison, state: "within", detail: "The calculated pressure is within the entered bearing limits for this load case." };
  });
}

const amount = (value: number) => Number(value.toPrecision(5));

export function floorSeatReviewLines({ name, detail, evidence, grain, comparison, demand }: SeatReview) {
  return [name, detail, ...(demand ? [
    `${amount(demand.force)} lbf ${demand.includesBeamWeight ? "including beam self-weight" : "from recorded joists"} · ${amount(demand.area)} in² contact · ${amount(demand.pressure)} psi average bearing demand.`,
  ] : []), ...(evidence ? [`Direct-bearing basis · ${evidence.source}.`] : []), ...(comparison && evidence ? [
    `Beam perpendicular to grain · ${evidence.beamPsi} psi allowable${comparison.beamExceeded ? " · Exceeds limit" : ""}.`,
    `Support ${grain} to grain · ${evidence.supportPsi} psi allowable${comparison.supportExceeded ? " · Exceeds limit" : ""}.`,
    `${amount(comparison.requiredLength)} in minimum full-width seat at the current reaction and entered limits (includes the 1½ in reference). Recalculate for changes to seat geometry or loads.`,
  ] : [])];
}
