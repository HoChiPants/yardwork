import { aduUtilitiesSchema, type AduUtilities, type AduUtilityId } from "./aduUtilitiesSchema";
import type { Project } from "./model";
import type { RoughInRecord, RoughInTrade } from "./roughIn";

export const aduUtilityIds = ["power", "water", "sewer"] as const;
export const aduUtilityLabels: Record<AduUtilityId, string> = {
  power: "Electrical entry", water: "Potable water entry", sewer: "Sanitary sewer outlet",
};
export const aduUtilityBasisLabels = {
  unknown: "Availability unconfirmed", assumed: "Assumed available", drawing: "From drawings", field: "Field recorded",
} as const;
export const aduUtilityScope = "Locate the connections at the building. Use the same datum for all elevations. Confirm service arrangements, capacity and approved tie-ins with the utility and design team.";

export function blankAduUtilities(basis: "unknown" | "assumed" = "unknown"): AduUtilities {
  return { power: { basis, reference: "" }, water: { basis, reference: "" }, sewer: { basis, reference: "" } };
}

export function saveAduUtilities(project: Project, data: unknown): Project {
  if (!project.aduWorkflow) throw Error("Set up the ADU workflow first.");
  const result = aduUtilitiesSchema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const id = issue?.path[0] as AduUtilityId;
    throw Error(`${aduUtilityLabels[id] ?? "Utility connections"} · ${issue?.message ?? "Review the entered values."}`);
  }
  return { ...project, aduWorkflow: { ...project.aduWorkflow, utilities: result.data } };
}

const number = (value: number) => Number(value.toFixed(3));

export function reviewAduUtilities(saved?: AduUtilities) {
  const utilities = saved ?? blankAduUtilities();
  const { power, water, sewer } = utilities;
  const checks = [
    power.availableAmps !== undefined && power.designAmps !== undefined
      ? { id: "power" as const, available: power.availableAmps, required: power.designAmps, unit: "A", name: "Electrical capacity" } : undefined,
    water.designFlowGpm !== undefined && water.residualPsi !== undefined && water.minimumPsi !== undefined
      ? { id: "water" as const, available: water.residualPsi, required: water.minimumPsi, unit: "psi", name: `Water pressure at ${number(water.designFlowGpm)} gpm` } : undefined,
    sewer.point && sewer.startInvert !== undefined && sewer.horizontalFeet !== undefined && sewer.designSlope !== undefined
      ? { id: "sewer" as const, available: sewer.startInvert - sewer.point[1], required: sewer.horizontalFeet * sewer.designSlope, unit: "in", name: "Gravity sewer fall" } : undefined,
  ].flatMap((check) => {
    if (!check) return [];
    const shortfall = check.available + 1e-8 < check.required;
    return [{ id: check.id, shortfall,
      detail: `${check.name} · ${number(check.available)} ${check.unit} available · ${number(check.required)} ${check.unit} required by the entered design. ${shortfall ? "Shortfall to resolve." : "Meets the entered value."}` }];
  });
  const rows = aduUtilityIds.map((id) => {
    const item = utilities[id];
    const label = aduUtilityLabels[id];
    const description = `${label} · ${aduUtilityBasisLabels[item.basis]}`;
    const location = item.point ? `${id === "sewer" ? "Outlet invert" : "Connection point"} XYZ (in) · ${item.point.map(number).join(", ")}` : "Location pending";
    const values = id === "power" ? [power.availableAmps !== undefined && `Available ${power.availableAmps} A`, power.designAmps !== undefined && `Design ${power.designAmps} A`]
      : id === "water" ? [water.pipeSize !== undefined && `Nominal pipe ${water.pipeSize} in`, water.designFlowGpm !== undefined && `Design flow ${water.designFlowGpm} gpm`, water.residualPsi !== undefined && `Residual ${water.residualPsi} psi`, water.minimumPsi !== undefined && `Design minimum ${water.minimumPsi} psi`]
        : [sewer.pipeSize !== undefined && `Nominal pipe ${sewer.pipeSize} in`, sewer.startInvert !== undefined && `Upstream invert ${sewer.startInvert} in`, sewer.horizontalFeet !== undefined && `Developed horizontal run ${sewer.horizontalFeet} ft`, sewer.designSlope !== undefined && `Design minimum slope ${sewer.designSlope} in/ft`];
    return { id, description, location, values: values.filter(Boolean).join(" · "), reference: item.reference,
      check: checks.find((check) => check.id === id) };
  });
  const gaps = aduUtilityIds.flatMap((id) => {
    const item = utilities[id];
    const label = aduUtilityLabels[id];
    return [
      ...(item.basis === "unknown" || item.basis === "assumed" ? [`${label} needs a drawing or field reference.`] : []),
      ...(!item.point ? [`Locate the ${label.toLowerCase()} on the building.`] : []),
    ];
  });
  if (!checks.some(({ id }) => id === "power")) gaps.push("Record available electrical capacity and the calculated design load on the same service or feeder basis.");
  if (!checks.some(({ id }) => id === "water") || water.pipeSize === undefined) gaps.push("Record water service size, design flow, residual pressure at that flow and the required pressure at the same point.");
  if (!checks.some(({ id }) => id === "sewer") || sewer.pipeSize === undefined) gaps.push("Record sewer size, both invert elevations, developed horizontal length and the required slope for a gravity connection.");
  return { rows, gaps, shortfalls: checks.filter(({ shortfall }) => shortfall) };
}

export const aduUtilityRecordId = (id: AduUtilityId) => `adu-utility-${id}`;
export const aduUtilityTrade = (id: AduUtilityId): RoughInTrade => id === "power" ? "electrical" : "plumbing";

export function aduUtilityMarkers(project: Project): RoughInRecord[] {
  const utilities = project.aduWorkflow?.utilities;
  if (!utilities) return [];
  return aduUtilityIds.flatMap((id) => {
    const { point, basis } = utilities[id];
    return point ? [{ id: aduUtilityRecordId(id), trade: aduUtilityTrade(id), reference: true,
      label: `${aduUtilityLabels[id]}${id === "sewer" ? " invert" : ""} · ${aduUtilityBasisLabels[basis]}`,
      geometry: [{ kind: "point", position: point }], findings: [], partIds: [], sectionIds: [] }] : [];
  });
}
