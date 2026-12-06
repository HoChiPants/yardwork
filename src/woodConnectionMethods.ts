import { compareFastenerEntries } from "./compareFastenerEntries";
import { touchingWoodPatches, type ConnectionContactReview } from "./connectionContacts";
import { connectionCoverage } from "./connectionCoverage";
import { floorBaseConnections, floorBaseJointFit } from "./floorBaseConnections";
import { levelFloorMember } from "./floorBearingSeats";
import { floorHangerCapacityText, floorHangerEndKey, floorHangerFit, floorHangerReportIssue, reviewFloorHangerPlan } from "./floorHangerPlans";
import { floorHangerProductIds, floorHangerReport, floorHangers } from "./floorHangerReference";
import { floorJoistReference } from "./floorJoistReference";
import { floorJoistSeatConflicts, floorJoistSeatReviewLines, reviewFloorJoistSeats } from "./floorJoistSeatChecks";
import { formatPreciseInches } from "./measurement";
import type { Piece, Project } from "./model";
import { partLabel } from "./partLabels";
import { subfloorHangerLoadChecks, subfloorJoistReviews } from "./subfloorJoists";
import { woodJointDecisionStatus, woodJointMethods, woodPairKey } from "./woodJointDecisions";

type Method = { id: string; title: string; lines: string[] };
export type WoodConnectionMethods = {
  rows: Method[];
  sources: { label: string; url: string }[];
  floorBaseId?: string;
};

const amount = (value: number) => Number(value.toPrecision(5));
const pairMatches = (a: string, b: string, first: Piece, second: Piece) =>
  (a === first.id && b === second.id) || (a === second.id && b === first.id);

export function compareWoodConnectionMethods(project: Project, first: Piece, second: Piece, contact: ConnectionContactReview,
  hasScrewPlans: boolean): WoodConnectionMethods {
  const labels = new Map([first, second].map(({ id }) => [id, partLabel(project, id)]));
  const rows: Method[] = [];
  const sources: WoodConnectionMethods["sources"] = [];
  const floorBases = project.sections.filter((section) => section.generator?.type === "foundation" &&
    section.pieceIds.includes(first.id) && section.pieceIds.includes(second.id));
  const baseOptions = floorBases.length ? floorBaseConnections({ ...project, sections: floorBases }, connectionCoverage(project).intents) : [];
  const floorEnd = baseOptions.flatMap((base) => base.rows.flatMap((joint) =>
    joint.rim && pairMatches(joint.joist.id, joint.rim.id, first, second) ? [{ base, joint, rim: joint.rim }] : [])).at(0);
  const patches = contact.state === "face-contact" ? touchingWoodPatches(first, second) : [];
  const bearing = patches.filter(({ normal }) => Math.abs(Math.abs(normal[1]) - 1) < 1e-7);
  const floorLoads = (bearing.length || floorEnd) && project.subfloorJoistPlans?.some(({ load }) => load)
    ? subfloorJoistReviews(project) : [];
  const seatConflicts = floorJoistSeatConflicts(floorLoads);
  const seats = floorLoads.flatMap((review) => reviewFloorJoistSeats(project, review, seatConflicts)
    .filter(({ joistId, supportId }) => pairMatches(joistId, supportId, first, second))
    .map((seat) => [`Floor case “${review.load!.basis}”.`, ...floorJoistSeatReviewLines(seat)]));
  const seatLines = ([1, -1] as const).flatMap((direction) => {
    const area = bearing.filter(({ normal }) => Math.sign(normal[1]) === direction).reduce((sum, patch) => sum + patch.area, 0);
    if (!area) return [];
    const [top, support] = direction === 1 ? [second, first] : [first, second];
    return [`${labels.get(top.id)} has a modeled horizontal seat on ${labels.get(support.id)} with ${amount(area)} in² of contact.`];
  });
  rows.push({ id: "bearing", title: "Direct bearing", lines: seatLines.length
    ? [...seatLines, ...(seats.length ? seats.flat() : ["Confirm the downward reaction, effective seat area, and adjusted bearing limits for both members."]), "Check uplift, sliding and rotation restraint separately."]
    : ["There is no modeled horizontal seat between these parts. A side contact alone does not transfer vertical load by direct bearing."] });
  if (seats.length || floorEnd) sources.push({ label: "2021 Seattle Residential Code · floor bearing reference", url: floorJoistReference.code });

  if (floorEnd) {
    const { base, joint, rim } = floorEnd;
    const end = { joistId: joint.joist.id, rimId: rim.id };
    const key = floorHangerEndKey(end);
    const plan = floorBases.find(({ id }) => id === base.id)?.floorHangerPlan;
    const saved = plan && reviewFloorHangerPlan(base, plan).find((row) => floorHangerEndKey(row.end) === key);
    const loads = floorLoads.flatMap((review) => subfloorHangerLoadChecks(review)
      .filter((load) => load.sectionId === base.id && floorHangerEndKey(load) === key)
      .map((load) => `Floor case “${review.load!.basis}” · ${amount(load.force)} lbf downward. ${load.detail}`));
    const candidates = floorHangerProductIds.filter((id) =>
      floorHangers[id].depths.some((depth) => Math.abs(depth - joint.joist.size[1]) <= 1e-6));
    const hardware = saved && plan
      ? [`Saved ${floorHangers[plan.productId].model}. ${floorHangerCapacityText(saved.capacity)}`, ...loads]
      : candidates.length ? candidates.map((id) => {
        const issue = floorHangerFit(base, joint, id, undefined);
        const model = floorHangers[id].model;
        if (issue || joint.room === null) return `${model} · ${issue ?? "Check flange backing in the field."}`;
        const capacity = floorHangerReportIssue(joint) ?? "Confirm the exact fastener schedule and downward reaction before recording capacity.";
        return `${model} · ${formatPreciseInches(joint.room)} of modeled rim-end room. Measure the flange and check adjacent clearance before saving. ${capacity}`;
      }) : ["The joist depth does not match the LUS26Z or LUS28Z checks. Use an approved connector detail sized for these members."];
    rows.push({ id: "hanger", title: "Face-mount joist hanger", lines: [floorBaseJointFit(joint), ...hardware] });
    const joistFrame = levelFloorMember(joint.joist), rimFrame = levelFloorMember(rim);
    const backingBelowIn = joistFrame && rimFrame ? joint.joist.position[1] - joint.joist.size[joistFrame.depthAxis] / 2 -
      (rim.position[1] - rim.size[rimFrame.depthAxis] / 2) : undefined;
    rows.push({ id: "ledger", title: "Ledger support", lines: [
      "Where the adopted code permits ledger support, a separate ledger under the joist would create a bearing seat. Check the ledger, its attachment into the receiving member, and joist restraint for the recorded reaction.",
      ...(backingBelowIn !== undefined && backingBelowIn + 0.00001 < floorJoistReference.woodSeat
        ? ["The modeled rim does not extend far enough below the joist to back a nominal 2×2 strip. This option needs a deeper backing detail."]
        : joint.fullFace ? [`Ask Workshop to “Preview a 2×2 ledger under ${partLabel(project, joint.joist.id)} on ${partLabel(project, rim.id)}” to check this seat.`] : []),
      "After modeling the seat and saving the floor loads, ask Workshop to check the interior ledger.",
    ] });
    sources.push({ label: "ICC-ES ESR-3096 hanger and screw schedules", url: floorHangerReport });
  }

  const entries = hasScrewPlans ? ["Open the saved screw plan to review its entry, exact hardware and load comparison."]
    : contact.state === "face-contact" ? compareFastenerEntries(project, first.id, second.id, {}).map((entry) => {
      const direction = `${labels.get(entry.headId)} → ${labels.get(entry.receiverId)}`;
      return entry.proposal
        ? `${direction} · receiving wood starts at ${formatPreciseInches(entry.enter)} and the far face is at ${formatPreciseInches(entry.exit)} from entry.`
        : `${direction} · ${entry.issue}`;
    }) : ["A centered screw path needs two retained wood faces in direct contact. Review the fit before planning holes."];
  rows.push({ id: "screws", title: floorEnd ? "Screws for assembly or engineered transfer" : "Wood screws",
    lines: [...entries, floorEnd
      ? "For a joist framed into the side of a rim, use an approved framing anchor or a designed support detail for gravity load."
      : "The centerline measures available wood. Verify fastener engagement, edge distances, driver clearance and capacity under the actual load."] });

  if (!floorEnd && contact.state === "face-contact") rows.push({ id: "joinery", title: "Glue or fitted joinery", lines: [
    "For nonstructural work, a glue joint needs suitable mating faces, adhesive and clamping access. Fitted joinery needs a defined joint profile, retained wood section and room to assemble it.",
  ] });
  const key = woodPairKey(first.id, second.id);
  const saved = project.woodJointDecisions?.find(({ firstId, secondId }) => woodPairKey(firstId, secondId) === key);
  if (saved) {
    const [a, b] = saved.firstId === first.id ? [first, second] : [second, first];
    const current = woodJointDecisionStatus(saved, a, b) === "current";
    rows.push({ id: "saved", title: "Recorded joint detail", lines: [
      `${woodJointMethods[saved.method]} · ${current ? "Current fit" : "Fit changed. Review again"}.`, saved.note,
    ] });
  }
  return { rows, sources, floorBaseId: floorEnd?.base.id };
}
