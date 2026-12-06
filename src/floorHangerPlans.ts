import { bearingContactSignature } from "./bearingDecisions";
import { connectionCoverage, type ConnectionIntent } from "./connectionCoverage";
import { floorBaseConnections, type FloorBaseJoint } from "./floorBaseConnections";
import { floorHangerDownloadReference, floorHangerHeaderFasteners, floorHangerSchedule, floorHangers,
  type FloorHangerHeaderFastener, type floorHangerProductIds } from "./floorHangerReference";
import { floorHangerCapacityInputSchema, floorHangerPlanSchema, type FloorHangerCapacityInput, type FloorHangerPlan } from "./floorHangerSchema";
import { material, type Piece, type Project, type V3 } from "./model";
import { formatStockLength } from "./measurement";
import { partLabel } from "./partLabels";
import { inverseRotation, rotate } from "./spatial";
import { isPressureTreated } from "./treatedWood";

export type FloorHangerId = (typeof floorHangerProductIds)[number];
type BaseReview = ReturnType<typeof floorBaseConnections>[number];
const tolerance = 1e-6;
type PlanEnd = FloorHangerPlan["ends"][number];

export function floorHangerEndKey({ rimId, joistId }: FloorHangerPlan["ends"][number]) {
  return `${rimId}/${joistId}`;
}

function coordinateAlongRim(piece: Piece, rim: Piece) {
  const offset = piece.position.map((value, axis) => value - rim.position[axis]) as V3;
  return rotate(offset, inverseRotation(rim.rotation))[0];
}

export function floorHangerFit(base: BaseReview, joint: FloorBaseJoint, productId: FloorHangerId, reach: number | undefined,
  headerFastener?: FloorHangerHeaderFastener) {
  const { joist, rim, fullFace, room, plans } = joint;
  const specification = floorHangers[productId];
  if (!rim || !fullFace) return "Align the full joist end with its rim.";
  if (plans.some(({ state }) => state !== "stale" && state !== "conflict"))
    return "Review the fastening plan already on this pair.";
  if (Math.abs(joist.size[0] - 1.5) > tolerance ||
      rim.size[2] < 1.5 - tolerance ||
      !specification.depths.some((depth) => Math.abs(joist.size[1] - depth) <= tolerance))
    return `Check the member dimensions for ${specification.model}.`;
  if (room === null) return "Check cut profiles and flange backing in the field.";
  if (reach !== undefined && room + tolerance < reach) return "Measured flange reach exceeds the rim-end room.";
  if (headerFastener === "SD9212" && rim.size[2] < floorHangerDownloadReference.solidBackingIn - tolerance)
    return "Straight SD9212 header screws need at least 2½ in of modeled solid header backing.";
  if (reach === undefined) return room <= tolerance ? "The modeled joist is flush at the rim end and leaves no positive flange room." : null;
  const position = coordinateAlongRim(joist, rim);
  for (const neighbor of base.rows) {
    if (neighbor.rim?.id !== rim.id || neighbor.joist.id === joist.id) continue;
    const distance = Math.abs(coordinateAlongRim(neighbor.joist, rim) - position);
    const rimAxis = rotate([1, 0, 0], rim.rotation);
    const across = rotate(rimAxis, inverseRotation(neighbor.joist.rotation));
    const projectedHalf = neighbor.joist.size.reduce((extent, size, axis) => extent + size * Math.abs(across[axis]) / 2, 0);
    if (distance + tolerance < joist.size[0] / 2 + projectedHalf + reach * 2)
      return "Check clearance between adjacent joists and hangers.";
  }
  return null;
}

export function floorHangerReportIssue({ joist, rim }: FloorBaseJoint) {
  if (!rim || rim.size[2] < floorHangerDownloadReference.solidBackingIn - tolerance)
    return "The Table 20 check needs at least 2½ in of modeled solid header thickness for the screw reaching the header.";
  if ([joist, rim].some(({ material: id }) => !material(id).wood || material(id).stockKind !== "linear" || isPressureTreated(id)))
    return "The Table 20 check covers confirmed dry, untreated sawn lumber. Use an applicable project detail for other stock.";
}

function hangerCapacityKey(plan: FloorHangerPlan, joist: Piece, rim: Piece, source: FloorHangerCapacityInput["source"]) {
  // Relative contact survives moving the entire assembly. Stock identity changes
  // require new field evidence even when the replacement has the same dimensions.
  const { header, joist: screw, rimScrews, joistScrews } = floorHangerSchedule(plan.productId, plan.headerFastener);
  return JSON.stringify([
    plan.productId, plan.flangeReach,
    rimScrews, header.model,
    joistScrews, screw.model,
    source === "esr-3096-table-20" ? floorHangerDownloadReference.version : null,
    joist.cutStock?.id ?? null, rim.cutStock?.id ?? null,
    bearingContactSignature(joist, rim),
  ]);
}

export const floorHangerUpliftIdentity = (plan: FloorHangerPlan, joist: Piece, rim: Piece) =>
  hangerCapacityKey(plan, joist, rim, "project-detail");

export type FloorHangerCapacityReview =
  { issue: string } | { allowableLbf: number; source: FloorHangerCapacityInput["source"]; basis: string };

function hangerCapacityReview(plan: FloorHangerPlan, end: PlanEnd, joint: FloorBaseJoint | undefined,
  fitIssue: string | null): FloorHangerCapacityReview {
  if (fitIssue || !joint?.rim) return { issue: fitIssue ?? "Review the modeled hanger fit." };
  const detail = end.capacity?.detail;
  if (!detail) return { issue: floorHangerReportIssue(joint) ?? "Record the applicable downward capacity for this end." };
  if (end.capacity!.jointKey !== hangerCapacityKey(plan, joint.joist, joint.rim, detail.source))
    return { issue: "The hanger, planned screws, backing or member geometry changed. Review the capacity evidence again." };
  if (detail.source === "project-detail") return detail;
  const issue = floorHangerReportIssue(joint);
  return issue ? { issue } : { source: detail.source, basis: detail.basis,
    allowableLbf: floorHangerSchedule(plan.productId, plan.headerFastener).allowableLbf };
}

export function floorHangerCapacityText(capacity: FloorHangerCapacityReview) {
  if ("issue" in capacity) return capacity.issue;
  const reference = capacity.source === "esr-3096-table-20" ? floorHangerDownloadReference.version : "Recorded project detail";
  return `${capacity.allowableLbf} lbf allowable downward load for the recorded detail · ${reference} · ${capacity.basis}.`;
}

export function reviewFloorHangerPlan(base: BaseReview | undefined, plan: FloorHangerPlan) {
  return plan.ends.map((end) => {
    const joint = base?.rows.find(({ rim, joist }) => rim?.id === end.rimId && joist.id === end.joistId);
    const issue = joint && base ? floorHangerFit(base, joint, plan.productId, plan.flangeReach, plan.headerFastener) : "The saved joist or rim changed.";
    return { end, joint, issue, capacity: hangerCapacityReview(plan, end, joint, issue) };
  });
}

export function floorHangerScheduleOptions(base: BaseReview, joint: FloorBaseJoint, plan: FloorHangerPlan) {
  return floorHangerHeaderFasteners.map((headerFastener) => ({
    headerFastener,
    ...floorHangerSchedule(plan.productId, headerFastener),
    issue: floorHangerFit(base, joint, plan.productId, plan.flangeReach, headerFastener) ?? floorHangerReportIssue(joint),
  }));
}

export function floorHangerOptionLine(option: ReturnType<typeof floorHangerScheduleOptions>[number], demand?: number) {
  const { header, joist, rimScrews, joistScrews, allowableLbf, issue } = option;
  const screws = `${rimScrews} ${header.model} at the header and ${joistScrews} ${joist.model} through the joist`;
  if (issue) return `${screws}. ${issue}`;
  const comparison = demand === undefined ? "" : demand > allowableLbf + tolerance
    ? " The recorded reaction exceeds this value." : " The recorded reaction is within this value if the listed conditions apply.";
  return `${screws}. Table 20 lists ${allowableLbf} lbf downward at normal duration.${comparison}`;
}

export function saveFloorHangerPlan(project: Project, sectionId: string, input: FloorHangerPlan | null) {
  if (project.retailer !== "home-depot") throw Error("Choose Home Depot for this hanger plan.");
  const section = project.sections.find(({ id }) => id === sectionId);
  if (section?.generator?.type !== "foundation") throw Error("Choose a generated floor base.");
  const plan = input && floorHangerPlanSchema.parse(input);
  if (plan) {
    const base = floorBaseConnections(project, connectionCoverage(project).intents).find(({ id }) => id === sectionId);
    const failed = reviewFloorHangerPlan(base, plan).find(({ issue }) => issue);
    if (failed?.issue) throw Error(failed.issue);
    const prior = new Map(section.floorHangerPlan?.ends.map((end) => [floorHangerEndKey(end), end.capacity]));
    plan.ends = plan.ends.map(({ joistId, rimId }) => {
      const capacity = prior.get(floorHangerEndKey({ joistId, rimId }));
      return { joistId, rimId, ...(capacity && { capacity }) };
    });
  }
  return {
    ...project,
    sections: project.sections.map((current) => {
      if (current.id !== sectionId) return current;
      if (plan) return { ...current, floorHangerPlan: plan };
      const { floorHangerPlan: _removed, ...remaining } = current;
      return remaining;
    }),
  };
}

export function saveFloorHangerCapacity(project: Project, sectionId: string, pair: string, input: FloorHangerCapacityInput | null) {
  const review = floorHangerPlanReviews(project).find(({ section }) => section.id === sectionId);
  const row = review?.rows.find(({ end }) => floorHangerEndKey(end) === pair);
  if (!review || !row) throw Error("Select an end from a saved hanger plan.");
  let capacity: PlanEnd["capacity"];
  if (input) {
    if (row.issue || !row.joint?.rim) throw Error(row.issue ?? "Review the modeled hanger fit.");
    const detail = floorHangerCapacityInputSchema.parse(input);
    const issue = detail.source === "esr-3096-table-20" && floorHangerReportIssue(row.joint);
    if (issue) throw Error(issue);
    capacity = { detail, jointKey: hangerCapacityKey(review.plan, row.joint.joist, row.joint.rim, detail.source) };
  }
  const floorHangerPlan = floorHangerPlanSchema.parse({
    ...review.plan,
    ends: review.plan.ends.map((end) => floorHangerEndKey(end) === pair ? { ...end, capacity } : end),
  });
  return { ...project, sections: project.sections.map((section) =>
    sectionId === section.id ? { ...section, floorHangerPlan } : section), guideFingerprint: null };
}

export function floorHangerPlanReviews(project: Project, intents?: readonly ConnectionIntent[]) {
  const planned = project.sections.filter(({ floorHangerPlan }) => floorHangerPlan);
  if (!planned.length) return [];
  const bases = floorBaseConnections(project, intents ?? connectionCoverage(project).intents);
  return planned.map((section) => {
    const plan = section.floorHangerPlan!;
    const base = bases.find(({ id }) => id === section.id);
    return { section, plan, base, rows: reviewFloorHangerPlan(base, plan) };
  });
}

export function floorHangerPurchases(project: Project) {
  const quantities = new Map<string, { units: number; pack: number }>();
  const include = (productId: string, units: number, pack: number) =>
    quantities.set(productId, { units: (quantities.get(productId)?.units ?? 0) + units, pack });
  for (const { plan, rows } of floorHangerPlanReviews(project)) {
    const count = rows.filter(({ issue }) => !issue).length;
    if (!count) continue;
    const { header, joist, rimScrews, joistScrews } = floorHangerSchedule(plan.productId, plan.headerFastener);
    include(plan.productId, count, 1);
    include(header.id, count * rimScrews, header.pack);
    include(joist.id, count * joistScrews, joist.pack);
  }
  return [...quantities].map(([productId, { units, pack }]) => ({ productId, units, required: Math.ceil(units / pack) }));
}

export function floorHangerGuideLines(project: Project, intents: readonly ConnectionIntent[]) {
  return floorHangerPlanReviews(project, intents).flatMap(({ section, plan, rows }) => {
    const hanger = floorHangers[plan.productId];
    const { header, joist, rimScrews, joistScrews } = floorHangerSchedule(plan.productId, plan.headerFastener);
    const count = rows.filter(({ issue }) => !issue).length;
    return [
      `${section.name} · ${hanger.model} · ${count} of ${rows.length} saved ends match · measured flange reach ${formatStockLength(plan.flangeReach)}.`,
      `${count * rimScrews} ${header.model} rim screws and ${count * joistScrews} ${joist.model} joist screws in the current estimate. Review the driver and ¼ in hex accessory.`,
    ...rows.map(({ end, issue, joint, capacity }) => {
        if (!joint) return "Saved end requires review because a member changed.";
        return `${partLabel(project, end.joistId)} to ${partLabel(project, end.rimId)} · ${issue ?? "Modeled contact and flange clearance match."}${
          end.capacity ? ` ${floorHangerCapacityText(capacity)}` : ""}`;
      }),
    ];
  });
}
