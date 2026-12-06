import type { Piece, Project } from "./model";
import { pipeCenterline, plumbingServiceLabel, plumbingServices, reviewPlumbingFixture, type PlumbingFinding } from "./plumbingRoughIn";
import { measureWaterRun, ownsWaterBore, reviewWaterRun, waterRunMembers } from "./wallWater";
import { reviewSinkDrain } from "./sinkDrain";
import { fittingLabel, reviewWaterFitting } from "./waterFittings";
import { waterFittingPorts } from "./waterFittingSchema";
import { reviewWaterStop } from "./waterStops";
import { formatPreciseInches } from "./measurement";

const trade = "plumbing" as const;
const unique = (ids: string[]) => [...new Set(ids)];
const box = (piece: Piece) => ({ kind: "box" as const, center: piece.position, size: piece.size, rotation: piece.rotation });
const centerline = (piece: Piece) => ({ kind: "centerline" as const, points: pipeCenterline(piece), diameter: piece.size[0] });
function finding({ id, severity, title, detail, pieceIds }: PlumbingFinding) {
  return {
    id, title, detail, partIds: pieceIds,
    severity: severity === "info" ? "info" as const
      : /^(reverse|slope|obstruction|zone)-/.test(id) || id === "supplies-crossed" ? "conflict" as const
        : "unresolved" as const,
  };
}

/** Derived world-inch records for the shared rough-in view. Saved plumbing plans remain authoritative. */
export function plumbingRoughInRecords(project: Project) {
  const fixture = project.plumbingFixture;
  const scope = fixture && reviewPlumbingFixture(project, fixture);
  const parts = new Map(project.pieces.filter(({ offcut }) => !offcut).map((piece) => [piece.id, piece]));
  const run = (id: string) => project.waterRuns?.find((row) => row.id === id);

  const supplyFindingsOnPipes = new Set<string>();
  const pipes = (project.waterRuns ?? []).map((waterRun) => {
    const piece = parts.get(waterRun.pipeId);
    const services = scope ? plumbingServices.filter((service) => scope[service].group.some(({ id }) => id === waterRun.id)) : [];
    const review = reviewWaterRun(project, waterRun);
    const findings: PlumbingFinding[] = review.problem
      ? [{ id: "layout", severity: "warning", title: "PEX layout needs review", detail: review.problem, pieceIds: [waterRun.pipeId] }]
      : [];
    if (review.problem) try {
      const proposed = measureWaterRun(project, waterRun, waterRun);
      for (const { piece, opening, yMark, backMark } of proposed.studs) {
        if (piece.roundOpenings?.some((saved) => ownsWaterBore(saved, waterRun.id) && saved.axis === opening.axis &&
          Math.abs(saved.diameter - opening.diameter) < 1e-6 && saved.center.every((value, axis) => Math.abs(value - opening.center[axis]) < 1e-6))) continue;
        findings.push({
          id: `bore-${piece.id}`, severity: "warning", title: "Proposed PEX penetration", pieceIds: [piece.id],
          detail: `${piece.name} · Ø ${formatPreciseInches(opening.diameter)}. Mark ${formatPreciseInches(yMark)} above the lower end and ${formatPreciseInches(backMark)} from the back face. Review and apply in the wall water line tool.`,
        });
      }
    } catch {
      // The existing run review carries the reason layout and opening marks could not be resolved.
    }
    for (const service of services) {
      for (const issue of scope![service].findings) {
        if (issue.pieceIds?.length === 1 && issue.pieceIds[0] === waterRun.pipeId && issue.id !== `${service}-${waterRun.id}`) {
          findings.push(issue);
          supplyFindingsOnPipes.add(issue.id);
        }
      }
    }
    return {
      id: `pex/${waterRun.id}`, trade,
      label: `${services.map((service) => plumbingServiceLabel[service]).join(" / ")}${services.length ? " · " : ""}${waterRun.name}`,
      geometry: piece ? [centerline(piece)] : [],
      partIds: unique([...waterRunMembers(waterRun), ...waterRun.studs]), sectionIds: [waterRun.sectionId],
      findings: findings.map(finding),
    };
  });

  const fittings = (project.waterFittings ?? []).map((entry) => {
    const { problem } = reviewWaterFitting(project, entry);
    const piece = parts.get(entry.pieceId);
    const related = waterFittingPorts(entry).flatMap(({ runId }) => run(runId) ?? []);
    return {
      id: `pex-fitting/${entry.id}`, trade, label: fittingLabel(entry.materialId),
      geometry: piece ? [box(piece)] : [],
      partIds: [entry.pieceId, ...related.map(({ pipeId }) => pipeId)], sectionIds: unique(related.map(({ sectionId }) => sectionId)),
      findings: problem ? [finding({ id: "fit", severity: "warning", title: "PEX fitting needs review", detail: problem, pieceIds: [entry.pieceId] })] : [],
    };
  });

  const stops = (project.waterStops ?? []).map((stop) => {
    const piece = parts.get(stop.pieceId);
    const related = run(stop.port.runId);
    const { problem } = reviewWaterStop(project, stop);
    return {
      id: `shutoff/${stop.id}`, trade, label: stop.name, geometry: piece ? [box(piece)] : [],
      partIds: related ? [stop.pieceId, related.pipeId] : [stop.pieceId], sectionIds: related ? [related.sectionId] : [],
      findings: problem ? [finding({ id: "fit", severity: "warning", title: "Shutoff needs review", detail: problem, pieceIds: [stop.pieceId] })] : [],
    };
  });

  const sinks = (project.sinkDrains ?? []).map((sink) => {
    const { problem } = reviewSinkDrain(project, sink);
    const body = parts.get(sink.bodyId), tube = parts.get(sink.tubeId);
    const partIds = [sink.bodyId, sink.tubeId];
    return {
      id: `sink-drain/${sink.id}`, trade, label: sink.name,
      geometry: [...body ? [box(body)] : [], ...tube ? [centerline(tube)] : []],
      partIds, sectionIds: [],
      findings: problem ? [finding({ id: "fit", severity: "warning", title: "Sink drain needs review", detail: problem, pieceIds: partIds })] : [],
    };
  });

  const gravity = fixture?.gravity;
  const anchorIds = gravity?.waypoints.flatMap(({ anchor }) => anchor ? [anchor.pieceId] : []) ?? [];
  const fixtureRecord = fixture && scope ? [{
    id: `fixture/${fixture.id}`, trade, label: fixture.name,
    geometry: gravity ? [{ kind: "centerline" as const, points: gravity.waypoints.map(({ point }) => point), diameter: gravity.outsideDiameter }] : [],
    partIds: unique([...anchorIds, ...scope.hot.pieceIds, ...scope.cold.pieceIds, ...scope.sink ? [scope.sink.bodyId, scope.sink.tubeId] : []]),
    sectionIds: unique([
      ...scope.hot.group.map(({ sectionId }) => sectionId), ...scope.cold.group.map(({ sectionId }) => sectionId),
      ...project.sections.filter(({ pieceIds }) => pieceIds.some((id) => anchorIds.includes(id))).map(({ id }) => id),
    ]),
    findings: scope.findings.filter(({ id }) => !supplyFindingsOnPipes.has(id)).map(finding),
  }] : [];
  return [...pipes, ...fittings, ...stops, ...sinks, ...fixtureRecord];
}
