import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import type { WoodSeatBearingInput } from "./floorBeamSchema";
import { floorJoistSeatEvidenceListSchema, floorJoistSeatKey, type FloorJoistSeatEvidence, type FloorJoistSeatKey } from "./floorJoistSeatSchema";
import { floorJoistReference } from "./floorJoistReference";
import { floorServiceCaseKey } from "./floorReceiverLoads";
import type { Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import type { SubfloorJoistReview } from "./subfloorJoists";
import { compareWoodSeatBearing, directWoodSeatGeometry, type WoodSeatGrain } from "./woodSeatBearing";

export const floorJoistSeatSource = "https://awc.org/resources/calculator-help/";
export const floorJoistSeatScope =
  "Compares the modeled net contact area and gravity reaction with adjusted bearing limits for both pieces of wood. Verify the actual lumber, load case, restraint and connection details separately.";

type SeatStatus = "missing" | "stale" | "unavailable" | "conflict" | "exceeded" | "within";
type JoistSeatReview = FloorJoistSeatKey & {
  key: string;
  title: string;
  evidence?: FloorJoistSeatEvidence;
  signature?: string;
  grain?: WoodSeatGrain;
  state: SeatStatus;
  detail: string;
  demand?: { force: number; area: number; pressure: number; inches: number };
  comparison?: ReturnType<typeof compareWoodSeatBearing>;
  short?: boolean;
};

export const floorJoistCaseMemberKey = (caseKey: string, joistId: string) => `${caseKey}/${joistId}`;

export function floorJoistSeatConflicts(reviews: readonly SubfloorJoistReview[]) {
  const widths = new Map<string, number>();
  const conflicts = new Set<string>();
  for (const { load, rows } of reviews) {
    if (!load) continue;
    const caseKey = floorServiceCaseKey(load);
    for (const { id, demand } of rows) {
      if (!demand) continue;
      const key = floorJoistCaseMemberKey(caseKey, id);
      const previous = widths.get(key);
      if (previous !== undefined && Math.abs(previous - load.widthIn) > epsilon) conflicts.add(key);
      widths.set(key, load.widthIn);
    }
  }
  return conflicts;
}

function seatTitle(project: Project, { joistId, supportId, end }: FloorJoistSeatKey) {
  return `${partLabel(project, joistId)} ${end === "interior" ? "interior seat" : `${end} end`} on ${partLabel(project, supportId)}`;
}

export function reviewFloorJoistSeats(project: Project, { load, rows }: SubfloorJoistReview,
  conflicts?: ReadonlySet<string>): JoistSeatReview[] {
  if (!load) return [];
  const caseKey = floorServiceCaseKey(load);
  const joists = new Set(rows.map(({ id }) => id));
  const saved = new Map(project.floorJoistSeatEvidence?.filter((record) =>
    record.caseKey === caseKey && joists.has(record.joistId)).map((record) => [floorJoistSeatKey(record), record]));
  const results = rows.flatMap(({ id: joistId, demand, reactionHold }) => {
    const joist = project.pieces.find(({ id }) => id === joistId);
    const frame = joist && levelFloorMember(joist);
    if (!frame || !joist) return [];
    return demand?.ends.flatMap((reaction): JoistSeatReview[] => {
      if (reaction.kind !== "wood-seat") return [];
      const seat = { joistId, supportId: reaction.supportId, end: reaction.position };
      const key = floorJoistSeatKey(seat);
      const evidence = saved.get(key);
      saved.delete(key);
      const row = { ...seat, key, evidence, title: seatTitle(project, seat) };
      if (conflicts?.has(floorJoistCaseMemberKey(caseKey, joistId))) return [{ ...row, state: "conflict",
        detail: "Saved sheets assign different tributary widths to this joist in the same case. Reconcile their loads before comparing either seat." }];
      if (reactionHold) return [{ ...row, state: "unavailable", detail: reactionHold }];
      const inches = reaction.area / frame.wide;
      const point: V3 = [reaction.point[0], reaction.point[1] - joist.size[frame.depthAxis] / 2, reaction.point[2]];
      const geometry = directWoodSeatGeometry(project, joistId, reaction.supportId, point, inches, frame.wide);
      if (!geometry || reaction.force < -epsilon) return [{ ...row, state: "unavailable",
        detail: "This comparison needs a compression reaction on a solid wood seat with parallel or perpendicular support grain." }];
      const { grain, area, width } = geometry;
      const signature = JSON.stringify([geometry.signature, joist.size, frame.depthAxis]);
      const force = Math.max(0, reaction.force);
      const endMinimum = reaction.position === "interior" ? 0 : floorJoistReference.woodSeat;
      const short = inches < endMinimum - epsilon;
      const active = { ...row, signature, grain, short, demand: { force, area, pressure: force / area, inches } };
      if (!evidence) return [{ ...active, state: "missing",
        detail: "Enter the adjusted direct-bearing limits for both pieces." }];
      if (evidence.signature !== signature) return [{ ...active, state: "stale",
        detail: "The footprint, stock or modeled grain changed. Reconfirm the bearing limits for this contact." }];
      const comparison = compareWoodSeatBearing(force, area, width, evidence, endMinimum);
      return comparison.loadedExceeded || comparison.supportExceeded
        ? [{ ...active, comparison, state: "exceeded", detail: "Average bearing pressure exceeds a recorded limit." }]
        : [{ ...active, comparison, state: "within", detail: "Average bearing pressure is within the recorded limits for this load case." }];
    }) ?? [];
  });
  return [...results, ...[...saved].map(([key, evidence]): JoistSeatReview => ({
    joistId: evidence.joistId, supportId: evidence.supportId, end: evidence.end, key, evidence,
    title: seatTitle(project, evidence), state: "unavailable",
    detail: "The saved seat no longer has a modeled wood-bearing reaction for this case.",
  }))];
}

export function saveFloorJoistSeatEvidence(project: Project, review: SubfloorJoistReview, key: string,
  input: WoodSeatBearingInput | null, conflicts?: ReadonlySet<string>) {
  const { load } = review;
  if (!load) throw Error("Save a floor joist load case before recording bearing limits.");
  const caseKey = floorServiceCaseKey(load);
  const plans = (project.floorJoistSeatEvidence ?? []).filter((record) =>
    record.caseKey !== caseKey || floorJoistSeatKey(record) !== key);
  if (input) {
    const seat = reviewFloorJoistSeats(project, review, conflicts).find((row) => row.key === key);
    if (!seat?.signature) throw Error("Restore a current modeled wood seat and reaction before recording bearing limits.");
    const { joistId, supportId, end, signature } = seat;
    plans.push({ ...input, joistId, supportId, end, signature, caseKey });
  }
  return { ...project, floorJoistSeatEvidence: floorJoistSeatEvidenceListSchema.parse(plans), guideFingerprint: null };
}

const amount = (value: number) => Number(value.toPrecision(5));

export function floorJoistSeatReviewLines({ title, detail, demand, evidence, comparison, grain, short, end }: JoistSeatReview) {
  return [title, detail, ...(demand ? [
    `${amount(demand.force)} lbf from recorded joist loads · ${amount(demand.area)} in² net area · ${amount(demand.pressure)} psi average bearing demand.`,
    `${amount(demand.inches)} in bearing length${short ? " · Below the 1½ in wood bearing reference" : ""}.`,
  ] : []), ...(evidence ? [`Direct-bearing basis · ${evidence.source}.`] : []), ...(comparison && evidence ? [
    `Joist perpendicular to grain · ${evidence.loadedPsi} psi allowable${comparison.loadedExceeded ? " · Exceeds limit" : ""}.`,
    `Support ${grain} to grain · ${evidence.supportPsi} psi allowable${comparison.supportExceeded ? " · Exceeds limit" : ""}.`,
    `${amount(comparison.requiredLength)} in minimum full-width seat at the current reaction and entered limits${end === "interior" ? "" : ", including the 1½ in end-bearing reference"}. Recalculate if the geometry or loads change.`,
  ] : [])];
}
