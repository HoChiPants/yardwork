import { reviewElectricalLayout } from "./electricalRoughIn";
import { aduUtilityMarkers } from "./aduUtilities";
import { hvacRoughInRecords } from "./hvacRoughInAdapter";
import { plumbingRoughInRecords } from "./plumbingRoughInAdapter";
import type { Project } from "./model";
import { reviewRoughIn, type RoughInRecord } from "./roughIn";

/** Add each trade's derived adapter here. Saved trade schemas stay with their owners. */
export function projectRoughInRecords(project: Project): readonly RoughInRecord[] {
  return [
    ...reviewElectricalLayout(project).records,
    ...plumbingRoughInRecords(project),
    ...hvacRoughInRecords(project),
    ...aduUtilityMarkers(project),
  ];
}

export function roughInOverlapGuideLines(project: Project) {
  return reviewRoughIn(projectRoughInRecords(project))
    .filter(({ routeKeys }) => routeKeys.length > 1)
    .map(({ title, detail }) => `${title} · ${detail}`);
}
