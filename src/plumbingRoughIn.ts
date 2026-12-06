import { Euler, Quaternion, Vector3 } from "three";
import { projectSchema, uid, type Piece, type Project, type V3 } from "./model";
import { connectedWaterRuns, reviewWaterPressure } from "./waterPressure";
import { fittingLabel, reviewWaterFitting, waterPortKey } from "./waterFittings";
import { reviewWaterRun } from "./wallWater";
import { reviewWaterStop } from "./waterStops";
import { reviewSinkDrain } from "./sinkDrain";
import { prepareCollisionBox, prepareCollisionSolid, solidOverlap, solidSegmentRanges } from "./solidCollision";
import { rotate } from "./spatial";
import { plumbingFixtureInput, type DrainWaypoint, type FixtureSupply, type GravityDrain, type PlumbingFixture } from "./plumbingRoughInSchema";
import type { WaterRunEnd } from "./waterFittingSchema";
import { fixtureMountingCheckLine, fixtureMountingSummary, inspectFixtureMounting } from "./plumbingFixtureCatalog";

export type PlumbingFinding = {
  id: string;
  severity: "warning" | "info";
  title: string;
  detail: string;
  pieceIds?: string[];
};

export const plumbingServices = ["hot", "cold"] as const;
export const plumbingServiceLabel = { hot: "Hot", cold: "Cold" };
const tolerance = 1e-6;
const ups = new Vector3(0, 1, 0);
const ends = ["start", "end"] as const;
const inchText = (value: number) => `${Number(value.toFixed(3))} in`;
const pointText = (point: V3) => point.map((value) => Number(value.toFixed(3))).join(", ");

export function pipeCenterline({ size, position, rotation }: Pick<Piece, "size" | "position" | "rotation">): [V3, V3] {
  const offset = rotate([0, size[1] / 2, 0], rotation);
  return [position.map((value, axis) => value - offset[axis]) as V3, position.map((value, axis) => value + offset[axis]) as V3];
}

function tracePath(network: ReturnType<typeof connectedWaterRuns>, start: string, source?: string) {
  if (!source) return [];
  const queue = [start];
  const previous = new Map<string, string | null>([[start, null]]);
  for (const id of queue) {
    if (id === source) {
      const path: string[] = [];
      for (let step: string | null = id; step !== null; step = previous.get(step)!) path.unshift(step);
      return path.flatMap((runId) => network.group.filter((run) => run.id === runId).map((run) => run.name));
    }
    for (const { ports } of network.fittings.filter(({ ports }) => ports.some(({ runId }) => runId === id))) {
      for (const { runId } of ports) if (!previous.has(runId)) {
        previous.set(runId, id);
        queue.push(runId);
      }
    }
  }
  return [];
}

export function traceFixtureSupply(project: Project, service: typeof plumbingServices[number], supply: FixtureSupply) {
  const label = plumbingServiceLabel[service];
  const findings: PlumbingFinding[] = [];
  const add = (id: string, title: string, detail: string, pieceIds?: string[]) =>
    findings.push({ id: `${service}-${id}`, severity: "warning", title: `${label} · ${title}`, detail, pieceIds });
  const { fixtureEnd, source } = supply;
  const stopId = fixtureEnd?.kind === "stop" ? fixtureEnd.stopId : undefined;
  const stop = project.waterStops?.find(({ id }) => id === stopId);
  const port = fixtureEnd?.kind === "stub" ? fixtureEnd.port : stop?.port;
  const network = connectedWaterRuns(project, port?.runId ?? source?.runId ?? "");
  const { group, connected, fittings, stops } = network;
  const pieceIds = [...group.map(({ pipeId }) => pipeId), ...fittings.map(({ fitting }) => fitting.pieceId), ...stops.map(({ pieceId }) => pieceId)];
  const fittingPorts = new Set(fittings.flatMap(({ ports }) => ports.map(waterPortKey)));
  const stoppedPorts = new Set(stops.map(({ port }) => waterPortKey(port)));
  const runName = ({ runId, end }: WaterRunEnd) => `${project.waterRuns?.find(({ id }) => id === runId)?.name ?? "Missing pipe"} · ${end}`;
  const unclaimed = group.flatMap(({ id }) => ends.map((end) => ({ runId: id, end })))
    .filter((port) => !fittingPorts.has(waterPortKey(port)) && !stoppedPorts.has(waterPortKey(port)));
  const root = group.find(({ id }) => id === port?.runId);
  const sourceKey = source && waterPortKey(source);
  if (!fixtureEnd) add("fixture", "Fixture inlet missing", `Choose the ${service} shutoff or a pipe stub at the fixture.`);
  else if (!root) add("fixture", "Fixture end disconnected", stopId && !stop ? "The referenced shutoff is missing." : "The referenced pipe run is missing.");
  else if (fixtureEnd.kind === "stub")
    add("fixture", "Fixture stub open", stoppedPorts.has(waterPortKey(fixtureEnd.port)) || fittingPorts.has(waterPortKey(fixtureEnd.port))
      ? "This stub now belongs to a fitting or stop. Update the fixture connection." : "The pipe stub has no modeled fixture shutoff.", [root.pipeId]);
  if (!source) add("source", "Source boundary missing", "Mark the open inlet where the modeled route meets the field supply.");
  else if (!unclaimed.some((end) => waterPortKey(end) === sourceKey))
    add("source", "Source boundary disconnected", `${runName(source)} is missing, occupied, or on a different network.`, pieceIds);
  if (port && sourceKey === waterPortKey(port))
    add("same-end", "Source and fixture use the same end", "Choose separate pipe ends for the fixture and field supply.", pieceIds);
  const openEnds = unclaimed.filter((end) => waterPortKey(end) !== sourceKey);
  for (const end of openEnds) add(waterPortKey(end), "Open pipe end", runName(end), [group.find(({ id }) => id === end.runId)!.pipeId]);
  if (fittings.length && group.length !== connected.size) add("missing-run", "Fitting disconnected", "A fitting refers to a missing pipe run.", pieceIds);
  for (const run of group) {
    const { problem } = reviewWaterRun(project, run);
    if (problem) add(run.id, "PEX run needs review", `${run.name} · ${problem}`, [run.pipeId]);
  }
  for (const { fitting } of fittings) {
    const { problem } = reviewWaterFitting(project, fitting);
    if (problem) add(fitting.id, "Fitting needs review", `${fittingLabel(fitting.materialId)} · ${problem}`, [fitting.pieceId]);
  }
  for (const valve of stops) {
    const { problem } = reviewWaterStop(project, valve);
    if (problem) add(valve.id, "Shutoff needs review", `${valve.name} · ${problem}`, [valve.pieceId]);
  }
  const pressure = (project.waterPressureTests ?? [])
    .filter((test) => test.scope.runs.some(({ id }) => connected.has(id)))
    .map((test) => ({ test, review: reviewWaterPressure(project, test) }));
  for (const { test, review } of pressure) if (review.stale)
    add(test.id, "Pressure-test review outdated", `${test.name}. ${review.rows[0]?.detail}`, pieceIds);
  const path = root ? tracePath(network, root.id, source?.runId) : [];
  return { group, path, pieceIds, openEnds, fittings, stops, pressure, findings,
    fixtureLabel: stop?.name ?? (port && runName(port)), sourceLabel: source && runName(source) };
}

export function plumbingAnchor(piece: Piece): DrainWaypoint["anchor"] {
  return { pieceId: piece.id, basis: JSON.stringify([
    piece.material, piece.position, piece.rotation, piece.size, piece.cutPlanes, piece.roundOpenings, piece.rectangularOpenings,
  ]) };
}

export function fittedDrainOutlet(project: Project, sinkDrainId?: string, start: GravityDrain["start"] = "wall-stub") {
  const record = project.sinkDrains?.find(({ id }) => id === sinkDrainId);
  const layout = record && reviewSinkDrain(project, record).layout;
  if (!layout) return undefined;
  return start === "trap-outlet" ? layout.start : pipeCenterline(layout.tube)[1];
}

function measurementBasis(gravity: GravityDrain) {
  return JSON.stringify([gravity.start, gravity.waypoints.map(({ id, point, anchor, vent }) => [id, point, anchor, !!vent])]);
}

function currentDrainMeasurements(fixture: PlumbingFixture, gravity: GravityDrain, staleAnchors: Set<string>, sinkChanged: boolean) {
  const basis = measurementBasis(gravity);
  const current = new Set<string>();
  if (!sinkChanged) for (const observation of fixture.observations ?? []) {
    if (observation.sinkDrainId !== fixture.sinkDrainId || measurementBasis(observation.basis) !== basis) continue;
    for (const id of observation.measuredIds) if (!staleAnchors.has(id)) current.add(id);
  }
  return current;
}

export function reviewGravityDrain(project: Project, fixture: PlumbingFixture) {
  const gravity = fixture.gravity;
  if (!gravity) return undefined;
  const { waypoints, outsideDiameter, designSlope } = gravity;
  const findings: PlumbingFinding[] = [];
  const add = (id: string, title: string, detail: string, pieceIds?: string[]) =>
    findings.push({ id, severity: "warning", title, detail, pieceIds });
  const staleAnchors = new Set<string>();
  for (const [index, waypoint] of waypoints.entries()) {
    if (!waypoint.anchor) continue;
    const piece = project.pieces.find(({ id, offcut }) => !offcut && id === waypoint.anchor?.pieceId);
    if (piece && plumbingAnchor(piece)?.basis === waypoint.anchor.basis) continue;
    staleAnchors.add(waypoint.id);
    add(`anchor-${waypoint.id}`, "Drain datum needs review",
      `Point ${index + 1} still records ${pointText(waypoint.point)}. Its referenced part moved, changed or was removed.`, [waypoint.anchor.pieceId]);
  }
  const sinkOutlet = fittedDrainOutlet(project, fixture.sinkDrainId, gravity.start);
  const sink = project.sinkDrains?.find(({ id }) => id === fixture.sinkDrainId);
  const fittedTube = sink && project.pieces.find(({ id }) => id === sink.tubeId);
  const sinkChanged = !!fixture.sinkDrainId && (!sinkOutlet ||
    new Vector3(...sinkOutlet).distanceTo(new Vector3(...waypoints[0].point)) > 1 / 64);
  if (sinkChanged) add("sink-mate", "Fitted sink connection needs review",
    `Check the saved sink fit and start at the ${gravity.start === "wall-stub" ? "downstream end of its fitted wall tube" : "trap outlet"}.`);
  const currentMeasurements = currentDrainMeasurements(fixture, gravity, staleAnchors, sinkChanged);
  const missing = waypoints.flatMap(({ id }, i) => currentMeasurements.has(id) ? [] : [i + 1]);
  if (missing.length) add("field", "Field measurements missing or outdated",
    `Confirm current field coordinates at point${missing.length === 1 ? "" : "s"} ${missing.join(", ")}.`);
  if (!waypoints.some(({ vent }) => vent)) add("vent", "Vent takeoff unmarked",
    "Identify the vent connection point and use the existing vent review for the fixture-to-vent comparison.");
  if (waypoints.some(({ fitting }) => fitting)) add("fitting-geometry", "Fitting envelopes need field review",
    "Verify fitting dimensions, joint engagement and the chosen stack connection against the measured route.");
  const framing = new Set(project.sections.filter(({ generator }) => generator?.type === "wall").flatMap(({ pieceIds }) => pieceIds));
  const obstacles = project.pieces.filter(({ offcut }) => !offcut).map((piece) => ({
    piece, radius: Math.hypot(...piece.size) / 2,
  }));
  const boxes = new Map<string, ReturnType<typeof prepareCollisionBox>>();
  const prepared = new Map<string, ReturnType<typeof prepareCollisionSolid>>();
  const segments = waypoints.slice(1).map((waypoint, i) => {
    const start = waypoints[i].point, finish = waypoint.point;
    const delta = new Vector3(...finish).sub(new Vector3(...start));
    const length = delta.length(), horizontal = Math.hypot(delta.x, delta.z), fall = -delta.y;
    const slope = horizontal > tolerance ? fall * 12 / horizontal : null;
    const id = `${waypoints[i].id}/${waypoint.id}`;
    const title = `Drain segment ${i + 1}`;
    if (fall < -tolerance) add(`reverse-${id}`, `${title} rises downstream`, `Reverse fall of ${inchText(-fall)}.`);
    else if (slope !== null && fall + 0.00001 < designSlope * horizontal / 12)
      add(`slope-${id}`, `${title} falls below the design target`, `${inchText(slope)}/ft measured against ${inchText(designSlope)}/ft entered.`);
    const middle = new Vector3(...start).addScaledVector(delta, 0.5);
    const angle = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(ups, delta.normalize()));
    const buildEnvelope = prepareCollisionBox([outsideDiameter, length, outsideDiameter], middle.toArray(), [angle.x, angle.y, angle.z]);
    const zone = project.workZone;
    if (zone && [[-zone.width / 2, zone.width / 2], [0, zone.height], [-zone.depth / 2, zone.depth / 2]]
      .some(([min, max], axis) => buildEnvelope.bounds.min[axis] < min - tolerance || buildEnvelope.bounds.max[axis] > max + tolerance))
      add(`zone-${id}`, `${title} leaves the work zone`, "Check the surveyed route and work-zone boundaries.");
    // A flush, co-directed mate can share the approximated envelope's end plane.
    // Any backing into the tube, larger misalignment or later crossing still needs review.
    const flushMate = i === 0 && gravity.start === "wall-stub" && fittedTube && sinkOutlet && !sinkChanged &&
      new Vector3(...start).distanceTo(new Vector3(...sinkOutlet)) <= 0.00001 &&
      delta.dot(new Vector3(...rotate([0, 1, 0], fittedTube.rotation))) >= 1 - 1e-10;
    for (const { piece, radius } of obstacles) {
      if (flushMate && piece.id === fittedTube?.id) continue;
      const { bounds } = buildEnvelope;
      if (piece.position.some((value, axis) => value + radius <= bounds.min[axis] || value - radius >= bounds.max[axis])) continue;
      let box = boxes.get(piece.id);
      if (!box) {
        box = prepareCollisionBox(piece.size, piece.position, piece.rotation);
        boxes.set(piece.id, box);
      }
      if (!solidOverlap(buildEnvelope, box, 0.001)) continue;
      if (!prepared.has(piece.id)) prepared.set(piece.id, prepareCollisionSolid(piece));
      const solid = prepared.get(piece.id);
      if (solid && !solidOverlap(buildEnvelope, solid, 0.001)) continue;
      const range = solid && solidSegmentRanges(solid, start, finish)[0];
      if (range && solid?.kind === "solid" && framing.has(piece.id)) {
        const mark = start.map((value, axis) => value + (finish[axis] - value) * (range[0] + range[1]) / 2) as V3;
        add(`penetration-${id}-${piece.id}`, `${title} · proposed penetration`,
          `${piece.name} at world inches (${pointText(mark)}). Review the framing and field location before laying out a cut.`, [piece.id]);
      } else add(`obstruction-${id}-${piece.id}`, `${title} · ${solid?.kind === "solid" ? "obstruction" : "clearance unresolved"}`,
        `${piece.name} overlaps the planned pipe envelope.${solid ? "" : " The nearby part has no supported solid profile."}`, [piece.id]);
    }
    return { id, start, finish, length, horizontal, fall, slope, bounds: buildEnvelope.bounds };
  });
  return { segments, findings, currentMeasurements };
}

export function reviewPlumbingFixture(project: Project, fixture: PlumbingFixture) {
  const hot = traceFixtureSupply(project, "hot", fixture.hot);
  const cold = traceFixtureSupply(project, "cold", fixture.cold);
  const gravity = reviewGravityDrain(project, fixture);
  const findings = [...hot.findings, ...cold.findings, ...(gravity?.findings ?? [])];
  const catalog = inspectFixtureMounting(project.homeDepotReferences, fixture.catalog);
  if (fixture.catalog && !catalog.reference) findings.push({
    id: "catalog-fixture-missing", severity: "warning", title: "Linked fixture listing needs review",
    detail: `Select the saved Home Depot listing for Internet #${fixture.catalog.internetNumber}${fixture.catalog.model ? `, model ${fixture.catalog.model}` : ""}.`,
  });
  const failedMounting = catalog.checks.filter(({ pass }) => !pass);
  if (failedMounting.length) findings.push({
    id: "catalog-mounting", severity: "warning", title: "Fixture mounting measurements exceed drawing limits",
    detail: failedMounting.map(fixtureMountingCheckLine).join(". "),
  });
  const shared = hot.group.filter(({ id }) => cold.group.some((run) => run.id === id));
  if (shared.length) findings.push({
    id: "supplies-crossed", severity: "warning", title: "Hot and cold share a connected network",
    detail: "Check the selected fixture ends, source boundaries and fitting connections for both services.",
    pieceIds: shared.map(({ pipeId }) => pipeId),
  });
  const sink = project.sinkDrains?.find(({ id }) => id === fixture.sinkDrainId);
  const sinkIssue = fixture.sinkDrainId && (sink ? reviewSinkDrain(project, sink).problem : "The linked sink drain is missing.");
  if (sinkIssue) findings.push({
    id: "sink-fit", severity: "warning", title: "Linked sink drain needs review", detail: sinkIssue,
    pieceIds: sink && [sink.bodyId, sink.tubeId],
  });
  if (!gravity) findings.push({
    id: "gravity-unplanned", severity: "info", title: "Downstream gravity drain unplanned", detail: "Add the measured layout from the trap or wall stub to the drain or stack.",
  });
  return { hot, cold, gravity, sink, catalog, findings };
}

export function previewPlumbingFixture(project: Project, data: unknown, field?: { measuredIds: string[]; notes: string }) {
  const input = plumbingFixtureInput.parse(data);
  const existing = project.plumbingFixture;
  const observations = existing?.observations ?? [];
  if (field?.measuredIds.length && !input.gravity) throw Error("Add the drain route before recording field measurements.");
  if (field?.measuredIds.length && observations.length >= 32) throw Error("This fixture already has 32 field observations.");
  const candidate = projectSchema.parse({
    ...project,
    plumbingFixture: {
      ...input, id: existing?.id ?? uid(),
      observations: field?.measuredIds.length ? [...observations, { id: uid(), basis: input.gravity, sinkDrainId: input.sinkDrainId, ...field }] : observations,
    },
    guideFingerprint: null,
  });
  const record = candidate.plumbingFixture!;
  return { project: candidate, record, review: reviewPlumbingFixture(candidate, record) };
}

export function gravityDrainSegmentLine(segment: NonNullable<ReturnType<typeof reviewGravityDrain>>["segments"][number], index: number) {
  return `Segment ${index + 1} · ${inchText(segment.length)} developed · ${inchText(segment.horizontal)} horizontal · ${inchText(segment.fall)} fall${segment.slope === null ? " · vertical" : ` · ${inchText(segment.slope)}/ft`}`;
}

export function plumbingQuantities(project: Project) {
  const fixture = project.plumbingFixture;
  if (!fixture?.gravity) return [];
  const { size, outsideDiameter, waypoints } = fixture.gravity;
  const developed = waypoints.slice(1).reduce((total, { point }, i) =>
    total + Math.hypot(...point.map((value, axis) => value - waypoints[i].point[axis])), 0);
  const fittings = new Map<string, { name: string; count: number }>();
  for (const { fitting } of waypoints) if (fitting) {
    const key = fitting.toLowerCase();
    const saved = fittings.get(key);
    fittings.set(key, { name: saved?.name ?? fitting, count: (saved?.count ?? 0) + 1 });
  }
  return [
    { name: `${size} downstream drain pipe · ${inchText(outsideDiameter)} OD`, quantity: developed, unit: "in", note: "Developed length before fitting takeoffs and allowances" },
    ...[...fittings.values()].map(({ name, count }) => ({ name, quantity: count, unit: "each", note: "Specified fitting" })),
  ];
}

export function plumbingMaterialLines(project: Project) {
  return plumbingQuantities(project).map(({ name, quantity, unit, note }) =>
    `${name} · ${unit === "in" ? inchText(quantity) : quantity} · ${note}`);
}

export const plumbingPreConcealment = "Before concealment, verify hot and cold at the fixture, inspect connections, review pressure-test records for the current supply geometry, and check the drain fall, vent takeoff and stack tie-in against field measurements.";

export function plumbingGuideLines(project: Project) {
  const fixture = project.plumbingFixture;
  if (!fixture) return [];
  const review = reviewPlumbingFixture(project, fixture);
  const gravity = fixture.gravity;
  const drain = review.gravity;
  const { reference, mounting, checks } = review.catalog;
  return [
    ...(reference ? [`Selected fixture · ${reference.name} · Internet #${reference.internetNumber}${reference.product?.model ? ` · Model ${reference.product.model}` : ""}`] : []),
    ...(mounting ? [`Manufacturer mounting limits · ${fixtureMountingSummary(mounting)}`,
      ...checks.map(fixtureMountingCheckLine)] : []),
    ...plumbingServices.map((service) => {
      const { fixtureLabel, sourceLabel, path } = review[service];
      return `${plumbingServiceLabel[service]} · ${fixtureLabel ?? "Fixture inlet pending"} → ${path.join(" → ") || "Trace pending"} → ${sourceLabel ?? "Field source pending"}`;
    }),
    ...(review.sink ? [`Fitted drain · ${review.sink.name}`] : []),
    ...(drain && gravity ? [
      `Downstream route · ${gravity.start === "wall-stub" ? "Wall stub" : "Trap outlet"} to drain or stack · ${inchText(gravity.designSlope)}/ft design target`,
      ...plumbingMaterialLines(project),
      ...gravity.waypoints.map(({ id, point, fitting, vent }, i) =>
        `Point ${i + 1} · (${pointText(point)}) in${fitting ? ` · ${fitting}` : ""}${vent ? " · vent takeoff" : ""}${drain.currentMeasurements.has(id) ? " · field measured" : ""}`),
      ...drain.segments.map(gravityDrainSegmentLine),
    ] : []),
    ...(fixture.observations ?? []).map(({ basis, measuredIds, notes }, i) =>
      `Saved field observation ${i + 1} · ${basis.waypoints.filter(({ id }) => measuredIds.includes(id)).map(({ point }) => `(${pointText(point)}) in`).join(" to ")}${notes ? ` · ${notes}` : ""}`),
    ...review.findings.filter(({ id }) => id !== "catalog-mounting").map(({ title, detail }) => `${title}. ${detail}`),
    plumbingPreConcealment,
  ];
}

export function plumbingPreviewPaths(project: Project, fixture: PlumbingFixture) {
  const review = reviewPlumbingFixture(project, fixture);
  const colors = { hot: "#db503b", cold: "#3879d3", drain: "#734fad" };
  return [
    ...plumbingServices.flatMap((service) => review[service].group.flatMap(({ pipeId }) => {
      const piece = project.pieces.find(({ id, offcut }) => !offcut && id === pipeId);
      return piece ? [{ id: `${service}-${pipeId}`, points: pipeCenterline(piece), color: colors[service] }] : [];
    })),
    ...(fixture.gravity ? [{ id: fixture.id, points: fixture.gravity.waypoints.map(({ point }) => point), color: colors.drain }] : []),
  ];
}
