import { aduDrawingRevision, aduEvidenceReference, type AduMilestoneId } from "./aduWorkflowSchema";
import { aduGapStatusLabels, reviewAduGaps } from "./aduGaps";
import { blank, type Project } from "./model";
import { blankProjectCode } from "./projectCodeSchema";
import { reviewRoughIn, roughInTrades } from "./roughIn";
import { projectRoughInRecords } from "./roughInRecords";
import { aduUtilityScope, blankAduUtilities, reviewAduUtilities } from "./aduUtilities";

type Milestone = { id: AduMilestoneId; title: string; task: string; evidence: string };
const milestones: readonly Milestone[] = [
  { id: "site", title: "Confirm the parcel and ADU rules",
    task: "Confirm eligibility with planning. Review setbacks, building separation, height, lot coverage, easements, access, drainage and applicable overlays on a dimensioned site plan.",
    evidence: "Parcel or survey reference and planning determination for the detached ADU." },
  { id: "utilities", title: "Confirm utility capacity and routes",
    task: "Verify water, sewer or approved wastewater, and power availability. Confirm tie-in locations, sewer elevation, meter or service arrangements, easements and who approves each connection.",
    evidence: "Utility capacity and connection decisions, with a site utility plan reference." },
  { id: "building", title: "Document building, fire and energy requirements",
    task: "Coordinate the floor plan, elevations and sections. Check habitable space, egress and escape openings, alarms, fire separation and opening limits, ventilation, and envelope and energy compliance using the adopted requirements.",
    evidence: "Architectural sheets, code and energy documentation, and fire review when required." },
  { id: "structure", title: "Review the complete structural load path",
    task: "Establish site-specific soil, frost, snow, wind and seismic criteria. Review foundation and anchorage, roof-to-foundation gravity and lateral load paths, spans, bracing, uplift, connections and permitted service penetrations.",
    evidence: "Foundation and framing sheets, design criteria and calculations or accepted prescriptive details. Include the design professional’s review or seal where required." },
  { id: "plumbing", title: "Review plumbing design",
    task: "Coordinate water supply and hot water, drainage, waste and vents, fixture and cleanout access, backflow protection, utility tie-ins and the applicable test requirements.",
    evidence: "Plumbing plan or riser, sizing and slope basis, and plumbing designer or trade review." },
  { id: "hvac", title: "Review HVAC and ventilation design",
    task: "Confirm room loads, equipment selection, distribution or ductless coverage, outdoor air, bath and kitchen exhaust, condensate, and equipment and termination clearances.",
    evidence: "Mechanical sheets, applicable load and equipment selection reports, and ventilation or duct design." },
  { id: "electrical", title: "Review electrical design",
    task: "Confirm capacity of the service and any feeder. Review panel and circuits, grounding and bonding, protection, device locations, alarms, equipment disconnects and required working clearances.",
    evidence: "Electrical sheets, service or feeder load calculation, panel schedule and trade review." },
  { id: "coordination", title: "Coordinate structure and all three trades",
    task: "Use Rough-in to resolve modeled clashes. Coordinate routes, approved openings, framing protection, rated penetrations and service access against the same drawing revision. Check externally drawn routes and clearances on the coordinated sheets.",
    evidence: "Coordinated drawing or clash review reference covering structural, plumbing, HVAC and electrical interfaces." },
  { id: "permit", title: "Record issued building and trade permits",
    task: "Obtain the approved plan set and required permits before starting regulated work. Confirm the authority’s inspection sequence and the people authorized to perform the work.",
    evidence: "Issued permit numbers, approved plan revision and the inspection schedule." },
  { id: "foundation", title: "Release foundation and underground work",
    task: "Follow the issued inspection sequence for excavation, utilities and foundation. Obtain the required inspections and test results before each pour, backfill or cover. Verify anchorage and embedded items against the approved drawings.",
    evidence: "Required footing, foundation, underslab or underground inspection results and test references." },
  { id: "rough-in", title: "Release framing and rough-in before concealment",
    task: "Inspect framing, bracing, penetrations and fireblocking with the approved plans on hand. Complete required plumbing tests and building, plumbing, mechanical and electrical rough inspections while the work is accessible.",
    evidence: "Passed framing and trade rough-in inspections, applicable test records and clearance to proceed." },
  { id: "enclosure", title: "Release enclosure and rated assemblies",
    task: "Schedule applicable weather barrier, flashing, insulation, air sealing and fire-resistance inspections at their required stages. Obtain clearance before covering, taping or finishing work that requires inspection.",
    evidence: "Applicable enclosure, energy and rated-assembly inspection results or authority direction on scope." },
  { id: "finals", title: "Complete testing and final inspections",
    task: "Finish trade commissioning and applicable energy tests. Verify life-safety devices and complete required building, trade and utility finals. Resolve corrections on the approved permit record.",
    evidence: "Passed final inspection records and required commissioning or testing reports." },
  { id: "occupancy", title: "Record authorization to occupy",
    task: "Obtain the applicable occupancy authorization from the building authority and retain the approved plans, inspection records and equipment documents.",
    evidence: "Certificate of occupancy or applicable written authorization and closeout reference." },
];

export const aduWorkflowTitle = "Detached ADU build sequence";
export const aduWorkflowScope = "Track evidence for a new detached dwelling. Follow the issued inspection schedule for the actual order of work. Recorded references are entered by the project team. Use the approved drawings and the building authority’s releases for construction and occupancy.";

export function addAduWorkflow(project: Project): Project {
  if (project.aduWorkflow) return project;
  const code = project.projectCode ?? { ...blankProjectCode(), work: "new" as const };
  return {
    ...project,
    projectCode: { ...code, trades: [...new Set([...code.trades, "building", "roofing", "plumbing", "hvac", "electrical"] as const)] },
    aduWorkflow: { drawingRevision: "", evidence: {} },
  };
}

export function detachedAduStarter(): Project {
  const project = blank("Small detached ADU");
  project.steps[0] = { ...project.steps[0], title: "Set up the ADU", notes: "Open the ADU sequence and confirm the parcel, jurisdiction and utility service before designing the dwelling." };
  const starter = addAduWorkflow(project);
  return { ...starter, aduWorkflow: { ...starter.aduWorkflow!, utilities: blankAduUtilities("assumed") } };
}

// Detect edits to the review basis. A plan reference and this change detector do not authenticate approvals.
function digest(value: unknown) {
  const text = JSON.stringify(value, (_key, item) => item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return `adu-v1-${(hash >>> 0).toString(16)}`;
}

function modelBasis(project: Project) {
  const {
    planLines, sections, workZone, siteClearances, drawingReference, projectCode,
    electricalRoughIn, plumbingFixture, waterRuns, waterFittings, waterStops, sinkDrains,
    hvacLayout, roundDuctRuns, roundDuctElbows, roundDuctSeal, floorRegisterPlans,
    openingFlashings, roofValleys, roofVentFlashings, gravityBearingCases, floorBeamEvidence,
    floorBearingPartitions, floorJoistDesignEvidence, floorFootingEvidence, floorFoundationUpliftEvidence,
    bearingDecisions, connectorPlans, fastenerPlans, attachmentPlans, restraintPlans,
  } = project;
  const { fieldReviews: _electricalReviews, ...electricalDesign } = electricalRoughIn ?? {};
  const { fieldReviews: _hvacReviews, ...hvacDesign } = hvacLayout ?? {};
  const { observations: _plumbingObservations, ...plumbingDesign } = plumbingFixture ?? {};
  const { visible: _drawingVisible, opacity: _drawingOpacity, ...drawingPlacement } = drawingReference?.calibration ?? {};
  const { permitNotes: _permitNotes, ...designCode } = projectCode ?? {};
  return digest({
    planLines, sections, workZone, siteClearances, designCode,
    drawing: drawingReference && { image: drawingReference.image, placement: drawingPlacement },
    pieces: project.pieces.filter(({ offcut }) => !offcut).map(({ id, material, size, position, rotation, cutPlanes, roundOpenings, rectangularOpenings }) =>
      ({ id, material, size, position, rotation, cutPlanes, roundOpenings, rectangularOpenings })),
    joints: project.joints.map(({ stepId: _stepId, ...joint }) => joint),
    electricalDesign, plumbingDesign, waterRuns, waterFittings, waterStops, sinkDrains,
    hvacDesign, roundDuctRuns, roundDuctElbows, roundDuctSeal, floorRegisterPlans,
    openingFlashings, roofValleys, roofVentFlashings, gravityBearingCases, floorBeamEvidence,
    floorBearingPartitions, floorJoistDesignEvidence, floorFootingEvidence, floorFoundationUpliftEvidence,
    bearingDecisions, connectorPlans, fastenerPlans, attachmentPlans, restraintPlans,
  });
}

export const aduStatusLabel = {
  next: "Evidence needed", recorded: "Evidence recorded", waiting: "Waiting on earlier milestone", recheck: "Recheck saved evidence",
} as const;

export function reviewAduWorkflow(project: Project) {
  const workflow = project.aduWorkflow;
  if (!workflow) return;
  const code = project.projectCode;
  const siteBasis = digest([code?.region, code?.siteReference, code?.buildingAuthority, code?.projectDate, code?.authorityBasis]);
  const designBasis = digest([workflow.drawingRevision, modelBasis(project)]);
  const utilities = reviewAduUtilities(workflow.utilities);
  const records = projectRoughInRecords(project);
  const clashes = reviewRoughIn(records).filter(({ severity, routeKeys }) => severity === "conflict" ||
    (severity === "unresolved" && routeKeys.length > 1));
  const tradeCounts = Object.entries(roughInTrades).map(([trade, label]) => ({
    label, count: records.filter((record) => !record.reference && record.trade === trade && record.geometry.length > 0).length,
  }));
  let previousEvidence: string | undefined;
  let hasHold = false;
  const rows = milestones.map((milestone) => {
    const { id } = milestone;
    const scope = id === "site" ? undefined : id === "utilities" ? workflow.utilities : designBasis;
    const basis = digest([id, siteBasis, scope, previousEvidence]);
    const evidence = workflow.evidence[id];
    const blocker = id === "site" && (!code?.siteReference || !code.buildingAuthority || !code.projectDate || code.region === "unconfirmed")
      ? "Save the parcel reference, building authority, jurisdiction and applicable date in Project code references."
      : id === "utilities" && utilities.shortfalls.length
        ? `Resolve the entered utility shortfalls. ${utilities.shortfalls.map(({ detail }) => detail).join(" ")}`
      : id === "building" && (!workflow.drawingRevision || !code || code.codePath === "unknown")
        ? "Save the current drawing revision and the building code path before recording building design evidence."
        : id === "coordination" && clashes.length
          ? `Resolve ${clashes.length} modeled rough-in ${clashes.length === 1 ? "finding" : "findings"} before recording coordination evidence.`
          : undefined;
    const state: keyof typeof aduStatusLabel = hasHold ? "waiting" : blocker || evidence?.reopened || evidence?.basis !== basis
      ? evidence ? "recheck" : "next" : "recorded";
    hasHold ||= state !== "recorded";
    if (evidence && state === "recorded") previousEvidence = digest([basis, evidence.reference, evidence.recordedAt]);
    return { ...milestone, state, basis, blocker, saved: evidence };
  });
  const gaps = [
    ...(rows[0].blocker ? [rows[0].blocker] : []),
    ...utilities.gaps,
    ...utilities.shortfalls.map(({ detail }) => detail),
    ...(!workflow.drawingRevision ? ["The drawing revision is unrecorded."] : []),
    ...(!project.planLines.length && !project.drawingReference && !project.pieces.some(({ offcut }) => !offcut)
      ? ["The workspace has no modeled parts or drawing reference."] : []),
    ...tradeCounts.filter(({ count }) => !count).map(({ label }) => `${label} has no modeled rough-in routes or markers.`),
    ...(clashes.length ? [`Resolve ${clashes.length} modeled rough-in ${clashes.length === 1 ? "finding" : "findings"}.`] : []),
  ];
  return { rows, next: rows.find(({ state }) => state !== "recorded"), tradeCounts, clashes, gaps, utilities };
}

export function saveAduDrawingRevision(project: Project, revision: string): Project {
  if (!project.aduWorkflow) throw Error("Set up the ADU workflow first.");
  return { ...project, aduWorkflow: { ...project.aduWorkflow, drawingRevision: aduDrawingRevision.parse(revision) } };
}

export function saveAduEvidence(project: Project, id: AduMilestoneId, reference: string, expectedBasis: string, recordedAt = new Date().toISOString()): Project {
  const workflow = project.aduWorkflow;
  const { next } = reviewAduWorkflow(project) ?? {};
  if (!workflow || next?.id !== id) throw Error("Record the earlier ADU milestone first.");
  if (next.basis !== expectedBasis) throw Error("The project changed. Review the current milestone before recording evidence.");
  if (next.blocker) throw Error(next.blocker);
  return { ...project, aduWorkflow: { ...workflow, evidence: {
    ...workflow.evidence, [id]: { reference: aduEvidenceReference.parse(reference), basis: next.basis, recordedAt },
  } } };
}

export function reopenAduEvidence(project: Project, id: AduMilestoneId): Project {
  const workflow = project.aduWorkflow;
  if (!workflow?.evidence[id]) return project;
  return { ...project, aduWorkflow: { ...workflow, evidence: {
    ...workflow.evidence, [id]: { ...workflow.evidence[id], reopened: true },
  } } };
}

export function aduWorkflowMarkdown(project: Project) {
  const review = reviewAduWorkflow(project);
  const workflow = project.aduWorkflow;
  if (!review || !workflow) return "";
  const escape = (value: string) => value.replace(/\s+/g, " ").replace(/[\\`*_{}\[\]<>|!#]/g, "\\$&");
  const utilityLines = review.utilities.rows.map(({ description, location, values, reference, check }) =>
    `- **${description}** · ${location}${values ? ` · ${values}` : ""}${reference ? ` · ${escape(reference)}` : ""}${check ? `\n  - ${check.detail}` : ""}`,
  ).join("\n");
  const gaps = reviewAduGaps(workflow).filter(({ items }) => items.length).map(({ title, items }) =>
    `### ${title}\n\n` + items.map(({ label, detail, progress }) =>
      `- **${escape(label)}** · ${aduGapStatusLabels[progress.status]}.${detail ? ` ${detail}` : ""}${progress.note ? ` ${escape(progress.note)}` : ""}`,
    ).join("\n"),
  ).join("\n\n");
  return `## ${aduWorkflowTitle}\n\n${aduWorkflowScope}\n\n` +
    `Drawing revision · ${escape(workflow.drawingRevision || "Unrecorded")}\n\n` +
    review.rows.map((row, index) => [
      `${index + 1}. **${row.title}** · ${aduStatusLabel[row.state]}. ${row.task}`,
      `   - ${row.evidence}`,
      ...(row.blocker ? [`   - ${row.blocker}`] : []),
      ...(row.saved ? [`   - ${row.state === "recorded" ? "Recorded" : "Earlier record"} ${row.saved.recordedAt.slice(0, 10)} · ${escape(row.saved.reference)}`] : []),
    ].join("\n")).join("\n") + `\n\n## ADU utility connections\n\n${aduUtilityScope}\n\n${utilityLines}\n\n## ADU missing inputs and materials\n\n` +
    (review.gaps.length ? `### Workspace gaps\n\n${review.gaps.map((gap) => `- ${gap}`).join("\n")}\n\n` : "") + `${gaps}\n\n`;
}
