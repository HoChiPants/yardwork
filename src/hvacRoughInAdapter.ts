import type { DuctEnvelope } from "./ductGeometry";
import { floorRegisterReviews } from "./floorRegister";
import { reviewHvacLayout, type DuctTipState } from "./hvacLayout";
import { hvacConnectionId } from "./hvacPorts";
import type { Project, V3 } from "./model";
import type { RoughInFinding, RoughInGeometry, RoughInRecord } from "./roughIn";
import { roundDuctTakeoff } from "./roundDuct";
import { roundDuctElbowReviews } from "./roundDuctElbow";
import { ductTipKey } from "./roundDuctElbowSchema";

type HvacViewFinding = RoughInFinding & { recordIds: readonly string[]; partIds: readonly string[] };
export type HvacDuctConnections = {
  start: DuctTipState;
  end: DuctTipState;
  equipmentReachable: boolean;
};
export type HvacRoughInRecord = Omit<RoughInRecord, "findings"> & {
  findings: readonly HvacViewFinding[];
  ductConnections?: HvacDuctConnections;
};

export function hvacRoughInRecords(project: Project): HvacRoughInRecord[] {
  if (!project.hvacLayout?.fittings.length && !project.hvacLayout?.connections.length &&
      !project.roundDuctRuns?.length && !project.roundDuctElbows?.length && !project.floorRegisterPlans?.length) return [];
  const stock = roundDuctTakeoff(project);
  const layout = reviewHvacLayout(project, stock);
  function record({ id, label, path, envelope, partIds = [], issues = [] }: {
    id: string;
    label: string;
    path?: V3[];
    envelope?: DuctEnvelope;
    partIds?: string[];
    issues?: HvacViewFinding[];
  }): HvacRoughInRecord {
    const ownIssues: HvacViewFinding[] = layout.findings.filter(({ recordIds }) => recordIds.includes(id))
      .map(({ status, ...finding }) => ({
        ...finding, title: label, severity: status === "overlap" ? "unresolved" : status,
      }));
    const findings = [...issues, ...ownIssues];
    const relevantParts = [...new Set([...partIds, ...findings.flatMap((finding) => finding.partIds)])];
    const sectionIds = project.sections.filter(({ pieceIds }) => pieceIds.some((partId) => relevantParts.includes(partId)))
      .map(({ id: sectionId }) => sectionId);
    const geometry: RoughInGeometry[] = [];
    if (path) geometry.push({ kind: "centerline", points: path });
    if (envelope) geometry.push({ kind: "box", role: "clearance", ...envelope });
    const ductConnections = layout.activeRuns.has(id) ? {
      start: layout.tipStates.get(ductTipKey({ runId: id, tip: "start" })) ?? "open" as const,
      end: layout.tipStates.get(ductTipKey({ runId: id, tip: "end" })) ?? "open" as const,
      equipmentReachable: layout.reachable.has(id),
    } : undefined;
    return { id, label, trade: "hvac", geometry, partIds: relevantParts, sectionIds, findings, ductConnections };
  }
  const issue = (recordId: string, key: string, title: string, detail: string, partIds: string[] = []): HvacViewFinding => ({
    id: `hvac-${recordId}/${key}`, title, detail, severity: "unresolved", recordIds: [recordId], partIds,
  });
  return [
    ...stock.reviews.map(({ id, input, geometry, issues }) => {
      const partIds = geometry?.hits.map(({ id: partId }) => partId) ?? [];
      const cutIssue = stock.endSchedules.get(id)?.issue;
      return record({
        id, label: input.name, path: [input.start, input.end], partIds,
        envelope: geometry && { center: geometry.center, size: geometry.size, rotation: geometry.rotation },
        issues: [
          ...issues.map((detail, index) => issue(id, `run-${index}`, input.name, detail)),
          ...(cutIssue ? [issue(id, "mating", input.name, cutIssue)] : []),
        ],
      });
    }),
    ...layout.fittings.map(({ fitting, envelope }) => record({
      id: fitting.id, label: fitting.name, envelope,
      partIds: fitting.anchor ? [fitting.anchor.partId] : [],
    })),
    ...roundDuctElbowReviews(project, stock).map(({ id, geometry, issues }) => {
      const label = "Measured round duct elbow";
      return record({
        id, label, path: geometry?.points,
        envelope: geometry && { center: geometry.center, size: geometry.size, rotation: geometry.rotation },
        issues: issues.map((detail, index) => issue(id, `elbow-${index}`, label, detail)),
      });
    }),
    ...floorRegisterReviews(project).map(({ plan, issue: detail, layout: boot }) => {
      const label = "Floor register boot";
      return record({
        id: plan.id, label, partIds: [plan.input.panelId],
        envelope: boot && { center: boot.envelope.position, size: boot.envelope.size, rotation: boot.envelope.rotation },
        issues: detail ? [issue(plan.id, "boot", label, detail, boot?.blockers.map(({ id }) => id))] : [],
      });
    }),
    ...layout.connections.flatMap(({ connection, issues, fitting, run }) => {
      if (fitting || run || !issues.length) return [];
      const id = hvacConnectionId(connection);
      const label = "Missing HVAC connection endpoints";
      return [record({ id, label, issues: [issue(id, "orphan", label, issues.join(" "))] })];
    }),
  ];
}
