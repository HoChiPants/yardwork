import { connectorPhysicalIntent } from "./connectorIntent";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { floorHangerEndKey, floorHangerUpliftIdentity } from "./floorHangerPlans";
import { floorHangerSchedule } from "./floorHangerReference";
import type { FloorJoistDemand } from "./floorJoistLoads";
import { floorJoistSeatKey, floorJoistUpliftEvidenceListSchema, floorJoistUpliftInputSchema,
  type FloorJoistSeatKey, type FloorJoistUpliftEvidence, type FloorJoistUpliftInput } from "./floorJoistSeatSchema";
import { floorServiceCaseKey } from "./floorReceiverLoads";
import { bindingHash } from "./ideaBindingState";
import type { Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import type { SubfloorJoistReview } from "./subfloorJoists";
import type { SubfloorJoistLoad } from "./subfloorSchema";
import { pieceThroughOpenings } from "./throughOpenings";
import { directWoodSeatGeometry } from "./woodSeatBearing";

export const floorJoistUpliftScope = "Compare the governing upward reaction at a modeled direct wood seat with the adjusted allowable for the complete installed tie. The tie must engage at the modeled seat with negligible movement. Verify the actual fasteners, wood, applicable duration and any concurrent actions. The receiving member and its own supports need a separate check.";
export const floorJoistHangerUpliftScope = "Compare the upward and downward peaks separately against documented allowables for the installed hanger and receiving wood. Use the actual load duration and verify fastener penetration, cross-grain tension, and any concurrent actions. The hanger must restrain uplift at the end with negligible movement. Check header torsion, member strength and the supports separately.";

export type FloorJoistUpliftReview = FloorJoistSeatKey & {
  key: string; title: string; demandLbf: number; signature?: string; evidence?: FloorJoistUpliftEvidence;
  hanger?: { model: string; downwardDemandLbf: number; screws: string };
  state: "missing" | "stale" | "unavailable" | "exceeded" | "within"; detail: string;
};

export function floorJoistUpliftReviews(project: Project, load: SubfloorJoistLoad, joistId: string,
  { ends, wallPoints, wallLines }: Omit<FloorJoistDemand, "ends"> & { ends: (FloorJoistDemand["ends"][number] & { point: V3 })[] }): FloorJoistUpliftReview[] {
  const lifting = ends.filter(({ minimumForce, force }) => (minimumForce ?? force) < -epsilon);
  if (!lifting.length) return [];
  const joist = project.pieces.find(({ id }) => id === joistId);
  const frame = joist && levelFloorMember(joist);
  const caseKey = floorServiceCaseKey(load);
  return lifting.map((reaction) => {
    const { supportId, position: end } = reaction;
    const seat = { joistId, supportId, end };
    const key = floorJoistSeatKey(seat);
    const demandLbf = -(reaction.minimumForce ?? reaction.force);
    const title = `${partLabel(project, joistId)} ${end === "interior" ? "interior seat" : `${end} end`} on ${partLabel(project, supportId)}`;
    const evidence = project.floorJoistUpliftEvidence?.find((item) => item.caseKey === caseKey && floorJoistSeatKey(item) === key);
    const row = { ...seat, title, key, demandLbf, evidence };
    const support = project.pieces.find(({ id }) => id === supportId);
    if (!frame || !joist || !support) return { ...row, state: "unavailable",
      detail: "Confirm the modeled joist, support and load direction." };
    const pair = (a: string, b: string) => a === joistId && b === supportId || a === supportId && b === joistId;
    const code = project.projectCode;
    const binding = [
      project.fastenerPlans.filter(({ head, receiver }) => pair(head.pieceId, receiver.pieceId)).map(fastenerPhysicalIntent),
      project.connectorPlans.filter(({ base, post }) => pair(base.pieceId, post.pieceId)).map(connectorPhysicalIntent),
      code?.region, code?.siteReference, code?.buildingAuthority, code?.authorityBasis, code?.projectDate, code?.codePath];
    if (reaction.kind === "hanger") {
      const plan = project.sections.find(({ id }) => id === reaction.sectionId)?.floorHangerPlan;
      const pairKey = floorHangerEndKey({ joistId, rimId: supportId });
      if (!plan?.ends.some((item) => floorHangerEndKey(item) === pairKey)) return { ...row, state: "unavailable",
        detail: "Restore the exact modeled hanger and receiving face before comparing its signed reactions." };
      const { header, rimScrews, joistScrews, joist: screw } = floorHangerSchedule(plan.productId, plan.headerFastener);
      const hanger = { model: reaction.model, downwardDemandLbf: Math.max(0, reaction.force),
        screws: `${rimScrews} ${header.model} header screws and ${joistScrews} ${screw.model} angled joist screws` };
      const signature = bindingHash(["hanger", reaction.sectionId, floorHangerUpliftIdentity(plan, joist, support),
        !!load.normalDuration, wallPoints?.map((point) => ["backingBlockId" in point ? point.backingBlockId : point.wallId,
          Math.sign(point.deadLbf), Math.sign(point.liveLbf)]).sort(), wallLines?.map(({ wallId }) => wallId).sort(), ...binding]);
      const check = { ...row, title: `${title} · ${hanger.model} hanger`, signature, hanger };
      if (!evidence) return { ...check, state: "missing", detail: "Record the case-specific allowable in each loaded direction for this hanger." };
      if (evidence.signature !== signature) return { ...check, state: "stale",
        detail: "The hanger, fasteners, wood, code or load basis changed. Reconfirm the direction-specific allowables." };
      const down = hanger.downwardDemandLbf;
      if (demandLbf > evidence.allowableLbf + epsilon || evidence.hangerDownwardLbf !== undefined && down > evidence.hangerDownwardLbf + epsilon)
        return { ...check, state: "exceeded", detail: `The ${demandLbf > evidence.allowableLbf + epsilon ? "upward" : "downward"} reaction exceeds the recorded hanger allowable.` };
      if (down > epsilon && evidence.hangerDownwardLbf === undefined) return { ...check, state: "missing",
        detail: "Record the downward allowable for the reversing hanger before transferring its signed reactions." };
      return { ...check, state: "within", detail: "The modeled reactions are within the recorded directional hanger allowables." };
    }
    const point: V3 = [reaction.point[0], reaction.point[1] - joist.size[frame.depthAxis] / 2, reaction.point[2]];
    const geometry = directWoodSeatGeometry(project, joistId, supportId, point, reaction.area / frame.wide, frame.wide);
    if (!geometry) return { ...row, state: "unavailable",
      detail: "Restore the modeled direct wood bearing footprint before comparing a tie at this seat." };
    const signature = bindingHash([geometry.signature, joist.size, reaction.station, support.cutPlanes, pieceThroughOpenings(support), ...binding]);
    const check = { ...row, signature };
    if (!evidence) return { ...check, state: "missing", detail: "Record the adjusted allowable for the tie at this seat." };
    if (evidence.signature !== signature) return { ...check, state: "stale", detail: "Reconfirm the tie after changes to the seat, connection or code basis." };
    return demandLbf > evidence.allowableLbf + epsilon
      ? { ...check, state: "exceeded", detail: "The upward reaction exceeds the recorded tie allowable." }
      : { ...check, state: "within", detail: "The upward reaction is within the recorded tie comparison." };
  });
}

export function saveFloorJoistUplift(project: Project, review: SubfloorJoistReview, key: string,
  draft: FloorJoistUpliftInput | null) {
  if (!review.load) throw Error("Save a floor load case before recording a joist uplift tie.");
  const caseKey = floorServiceCaseKey(review.load);
  const rows = (project.floorJoistUpliftEvidence ?? []).filter((row) => row.caseKey !== caseKey || floorJoistSeatKey(row) !== key);
  if (draft) {
    const seat = review.rows.flatMap(({ uplift }) => uplift ?? []).find((row) => row.key === key);
    if (!seat?.signature) throw Error("Resolve the modeled joist support and its uplift reaction first.");
    if (seat.hanger && seat.hanger.downwardDemandLbf > epsilon && draft.hangerDownwardLbf === undefined)
      throw Error("Enter a documented downward allowable for this reversing hanger.");
    if (!seat.hanger && draft.hangerDownwardLbf !== undefined)
      throw Error("Use the direct wood bearing comparison for downward reactions at this seat.");
    rows.push({ ...floorJoistUpliftInputSchema.parse(draft), caseKey, signature: seat.signature,
      joistId: seat.joistId, supportId: seat.supportId, end: seat.end });
  }
  return { ...project, floorJoistUpliftEvidence: floorJoistUpliftEvidenceListSchema.parse(rows), guideFingerprint: null };
}

export function floorJoistUpliftLines({ demandLbf, detail, evidence, hanger }: FloorJoistUpliftReview) {
  const amount = (value: number) => Number(value.toFixed(2));
  return [`${amount(demandLbf)} lbf governing uplift.`, detail,
    ...(hanger ? [`${hanger.model} · ${hanger.screws}.`, ...(hanger.downwardDemandLbf > epsilon
      ? [`${amount(hanger.downwardDemandLbf)} lbf peak downward reaction${evidence?.hangerDownwardLbf ? ` · ${amount(evidence.hangerDownwardLbf)} lbf documented downward allowable` : ""}.`] : [])] : []),
    ...(evidence ? [`${amount(evidence.allowableLbf)} lbf adjusted upward allowable · ${evidence.source}.`] : [])];
}
