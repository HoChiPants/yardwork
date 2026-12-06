import { aduGapProgress, aduGapTitle, type AduGapProgress, type AduWorkflow } from "./aduWorkflowSchema";
import { uid, type Project } from "./model";

export const aduGapStatusLabels: Record<AduGapProgress["status"], string> = {
  open: "Open", "in-progress": "In progress", recorded: "Recorded", "not-applicable": "Not applicable",
};

const groups = [
  { title: "Site and design inputs", items: [
    ["parcel", "Parcel and field survey", "Parcel boundaries, dimensions, grades, existing buildings, easements and access."],
    ["jurisdiction", "Jurisdiction and zoning determination", "Applicable date, adopted codes and amendments, ADU eligibility, setbacks, separation, area, height and overlays."],
    ["site-loads", "Soil, climate and hazard criteria", "Bearing basis, geotechnical scope, slope and drainage, frost, snow, wind, seismic and parcel-specific hazards."],
    ["utilities", "Utility service and tie-in survey", "Water and wastewater capacity, sewer invert, power capacity, meter arrangement, service routes and utility approvals."],
    ["program", "Footprint, layout and occupancy needs", "Target area, rooms, fixtures, equipment, access and a dimensioned floor plan with doors, windows and egress."],
    ["drawings", "Coordinated drawing set and revision", "Site, floor plans, elevations and sections, structural details and mechanical, electrical and plumbing sheets."],
    ["life-safety", "Fire, life safety and energy design", "Separation, ratings and openings, smoke and CO alarms, applicable sprinklers, envelope schedule, energy path and required tests."],
  ] },
  { title: "Structure and enclosure materials", items: [
    ["structure", "Structural calculations and load paths", "Gravity, lateral and uplift load paths, spans, bearing, bracing and connections. Record the accepted design and required professional review."],
    ["foundation-stock", "Foundation and below-grade schedule", "Excavation, subbase, forms, concrete, reinforcement, anchors, vapor and moisture control, drainage and any required insulation."],
    ["framing-stock", "Framing and connectors schedule", "Specified lumber and engineered members, trusses, sheathing, blocking, fasteners, hangers, straps, hold-downs and delivery lengths."],
    ["envelope-stock", "Roof, walls and openings schedule", "Roof assembly, cladding, weather barrier, flashings, windows, doors, sealants, insulation and rated assemblies."],
    ["finishes", "Interior finishes and wet-area materials", "Drywall assembly, wet-area waterproofing, flooring, cabinets, trim and finishes."],
  ] },
  { title: "Trade setups and materials", items: [
    ["plumbing-design", "Water, drainage and vent design", "Fixture schedule, hot and cold lines, heater, drain and vent sizing, grades, cleanouts, shutoffs and test requirements."],
    ["plumbing-stock", "Plumbing equipment and takeoff", "Specified fixtures, pipe by system and diameter, fittings, valves, traps, supports, protection, insulation and test equipment."],
    ["hvac-design", "HVAC sizing and ventilation design", "Load calculations, equipment selection, distribution, outdoor air and exhaust, condensate, access and clearances."],
    ["hvac-stock", "HVAC equipment and takeoff", "Equipment, duct or line sets, terminals, exhaust fans, supports, insulation, seals, controls and condensate parts."],
    ["electrical-design", "Electrical service and circuit design", "Load calculation, service or feeder, grounding and bonding, panel and branch circuits, alarms, protection and working clearances."],
    ["electrical-stock", "Electrical equipment and takeoff", "Specified panel and breakers, cable or conduit, boxes, devices, protection plates, supports, disconnects, grounding and alarms."],
    ["interfaces", "Penetrations, clearances and trade coordination", "Paths in walls, floors and roof, approved framing penetrations, firestop systems, trade conflicts and service access."],
  ] },
  { title: "Construction setup and closeout", items: [
    ["roles", "Responsible people and site setup", "Design and trade contacts, licensing as applicable, utility locates, access, staging, temporary utilities, tools and site protection."],
    ["buying", "Reviewed quantities, suppliers and costs", "Supplier quotes, lead times, ordering and delivery, rental needs, quantities and approved substitutions tied to the plan set."],
    ["permits", "Permits and inspection schedule", "Issued permits, approved sheets, conditions of approval, the required inspection order and contact details."],
    ["rough-tests", "Rough-in and enclosure test setup", "Required testing methods, equipment and responsible trade, pre-cover inspections and correction records."],
    ["closeout", "Final inspections and occupancy records", "Finals, commissioning reports, energy tests, corrections, authorization to occupy and equipment handoff."],
  ] },
] as const;

const emptyProgress: AduGapProgress = { status: "open", note: "" };

export function reviewAduGaps(workflow: AduWorkflow) {
  return [
    ...groups.map(({ title, items }) => ({ title, items: items.map(([id, label, detail]) => ({ id, label, detail })) })),
    { title: "Project-specific items", items: (workflow.customGaps ?? []).map(({ id, title }) => ({ id, label: title, detail: "" })) },
  ].map(({ title, items }) => ({ title, items: items.map((item) => ({ ...item, progress: workflow.gaps?.[item.id] ?? emptyProgress })) }));
}

export function saveAduGap(project: Project, id: string, progress: AduGapProgress): Project {
  const workflow = project.aduWorkflow;
  if (!workflow || !reviewAduGaps(workflow).some(({ items }) => items.some((item) => item.id === id)))
    throw Error("This tracking item is unavailable in the current project.");
  return { ...project, aduWorkflow: { ...workflow, gaps: { ...workflow.gaps, [id]: aduGapProgress.parse(progress) } } };
}

export function addAduGap(project: Project, title: string): Project {
  const workflow = project.aduWorkflow;
  if (!workflow) throw Error("Set up the ADU workflow first.");
  if ((workflow.customGaps?.length ?? 0) >= 100) throw Error("The project-specific tracking list already has 100 items.");
  return { ...project, aduWorkflow: { ...workflow, customGaps: [...workflow.customGaps ?? [], { id: uid(), title: aduGapTitle.parse(title) }] } };
}
