import { attachmentGeometryFingerprint } from "./attachments";
import { straightDuctEnvelope } from "./ductGeometry";
import { floorRegisterReviews } from "./floorRegister";
import { hvacLayoutSchema, type HvacFitting, type HvacLayout } from "./hvacLayoutSchema";
import { hvacConnectionId, hvacFittingGeometry, reviewHvacConnections } from "./hvacPorts";
import { formatStockLength } from "./measurement";
import { projectSchema, type Piece, type Project } from "./model";
import { partLabel } from "./partLabels";
import { roundDuctTakeoff } from "./roundDuct";
import { roundDuctElbowReviews } from "./roundDuctElbow";
import { ductTipKey } from "./roundDuctElbowSchema";
import { hasReviewedRoundDuctStock, roundDuctDiameter } from "./roundDuctSchema";
import { prepareCollisionBox, prepareCollisionSolid, solidOverlap } from "./solidCollision";

export const hvacLayoutScope = "Lay out measured supply and return ductwork. Use the recorded diameter, fitting faces, and working clearance. Field-check supports, insulation, sealing and access before concealment.";

export type HvacFinding = {
  id: string;
  detail: string;
  status: "overlap" | "unresolved";
  recordIds: string[];
  partIds: string[];
};
export type DuctTipState = "connected" | "open" | "invalid";
type RoundDuctReview = ReturnType<typeof roundDuctTakeoff>;

export const hvacFittingLabel = ({ kind, airflow }: HvacFitting) =>
  kind === "collar" ? "Equipment collar" : kind === "tee" ? "Round tee" :
    airflow === "supply" ? "Supply boot / register" : "Return terminal";

export const hvacAnchorPose = (part: Piece) => ({
  partId: part.id, position: part.position, rotation: part.rotation, size: part.size, shape: attachmentGeometryFingerprint(part),
});

const distanceTo = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((value, index) => value - b[index]));
const clearanceTolerance = 1e-7;

export function reviewHvacLayout(project: Project, stock?: RoundDuctReview) {
  const layout = project.hvacLayout;
  const runs = project.roundDuctRuns ?? [];
  const fittings = (layout?.fittings ?? []).map((fitting) => ({ fitting, ...hvacFittingGeometry(fitting) }));
  const connections = reviewHvacConnections(project);
  const activeRuns = new Set([
    ...runs.filter(({ input }) => input.airflow).map(({ id }) => id),
    ...connections.map(({ connection }) => connection.run.runId),
  ]);
  const findings: HvacFinding[] = [];
  const add = (id: string, detail: string, recordIds: string[], partIds: string[] = [], status: HvacFinding["status"] = "unresolved") =>
    findings.push({ id: `hvac-${id}`, detail, recordIds, partIds, status });
  const tipStates = new Map<string, DuctTipState>();
  const reachable = new Set<string>();
  if (!fittings.length && !activeRuns.size) return { fittings, connections, findings, activeRuns, tipStates, reachable };

  const names = new Map([...runs.map(({ id, input }) => [id, input.name] as const),
    ...fittings.map(({ fitting }) => [fitting.id, fitting.name] as const)]);
  const connectedFaces = new Set<string>();
  const connectedTips = new Set<string>();
  const neighbours = new Map<string, string[]>();
  const connect = (from: string, to: string) => neighbours.set(from, [...neighbours.get(from) ?? [], to]);
  for (const { connection, issues, fitting, run } of connections) {
    const { fittingId, port } = connection;
    connectedFaces.add(`${fittingId}/${port}`);
    const tip = ductTipKey(connection.run);
    connectedTips.add(tip);
    tipStates.set(tip, issues.length ? "invalid" : "connected");
    if (issues.length) add(`mate-${hvacConnectionId(connection)}`,
      `${run?.input.name ?? "Missing duct run"} / ${fitting?.name ?? "Missing fitting"} (${port}) · ${issues.join(" ")}`,
      [connection.run.runId, fittingId], fitting?.anchor ? [fitting.anchor.partId] : []);
    else {
      connect(connection.run.runId, fittingId);
      connect(fittingId, connection.run.runId);
    }
  }

  const elbows = (project.roundDuctElbows?.length ? roundDuctElbowReviews(project, stock) : []);
  for (const { input, issues } of elbows) {
    for (const endpoint of [input.first, input.second]) {
      const tip = ductTipKey(endpoint);
      tipStates.set(tip, issues.length ? "invalid" : "connected");
      if (!issues.length) connectedTips.add(tip);
    }
    if (issues.length) continue;
    connect(input.first.runId, input.second.runId);
    connect(input.second.runId, input.first.runId);
  }

  const openFittings = fittings.filter(({ fitting }) => fitting.kind === "collar").map(({ fitting }) => fitting.id);
  for (const id of openFittings) reachable.add(id);
  for (const id of openFittings) {
    for (const neighbour of neighbours.get(id) ?? []) {
      if (reachable.has(neighbour)) continue;
      reachable.add(neighbour);
      openFittings.push(neighbour);
    }
  }

  for (const { id, input } of runs) {
    if (!activeRuns.has(id) && !reachable.has(id)) continue;
    activeRuns.add(id);
    for (const tip of ["start", "end"] as const) {
      if (!connectedTips.has(ductTipKey({ runId: id, tip })))
        add(`open-${id}-${tip}`, `${input.name} has an open ${tip} tip.`, [id]);
    }
  }

  const obstacles = project.pieces.filter(({ offcut }) => !offcut).map((piece) => {
    try {
      return { piece, shape: prepareCollisionSolid(piece) ?? prepareCollisionBox(piece.size, piece.position, piece.rotation) };
    } catch {
      return { piece, shape: null };
    }
  });
  const ducts = runs.flatMap(({ id, input }) => {
    const { length, center, size, rotation } = straightDuctEnvelope(input, input.envelopeWidth);
    return length > clearanceTolerance ? [{ id, box: prepareCollisionBox(size, center, rotation), partIds: [] as string[] }] : [];
  });
  const existingFittings = [
    ...elbows.flatMap(({ id, geometry }) => geometry ? [{
      id, box: prepareCollisionBox(geometry.size, geometry.center, geometry.rotation), partIds: [] as string[],
    }] : []),
    ...floorRegisterReviews(project).flatMap(({ plan, layout }) => layout ? [{
      id: plan.id, box: prepareCollisionBox(layout.envelope.size, layout.envelope.position, layout.envelope.rotation),
      partIds: [plan.input.panelId],
    }] : []),
  ];
  const fittingBoxes = fittings.map(({ fitting, envelope }) => ({
    id: fitting.id, box: prepareCollisionBox(envelope.size, envelope.center, envelope.rotation),
    partIds: fitting.anchor ? [fitting.anchor.partId] : [],
  }));
  for (const [index, { fitting, ports }] of fittings.entries()) {
    const { id, name, anchor } = fitting;
    for (const { name: face } of ports) {
      if (!connectedFaces.has(`${id}/${face}`)) add(`open-${id}-${face}`, `${name} has an open ${face} port.`, [id]);
    }
    if (!reachable.has(id)) add(`unserved-${id}`, `${name} has no continuous path to an equipment collar.`, [id]);
    if (anchor) {
      const part = obstacles.find(({ piece }) => piece.id === anchor.partId)?.piece;
      if (!part || distanceTo(part.position, anchor.position) > clearanceTolerance ||
          distanceTo(part.rotation, anchor.rotation) > clearanceTolerance || attachmentGeometryFingerprint(part) !== anchor.shape)
        add(`anchor-${id}`, `${name} has a missing or changed mounting reference. Recheck the measured placement.`, [id], [anchor.partId]);
    }
    const { box } = fittingBoxes[index];
    for (const { piece, shape } of obstacles) {
      const label = `${partLabel(project, piece.id)} · ${piece.name}`;
      if (!shape) add(`unreviewed-${id}-${piece.id}`, `${name} could not be checked against ${label}.`, [id], [piece.id]);
      else if (solidOverlap(box, shape, clearanceTolerance)) add(`clearance-${id}-${piece.id}`,
        `${name} clearance envelope overlaps ${shape.kind === "solid" ? "modeled solid" : "planning envelope"} ${label}.`, [id], [piece.id], "overlap");
    }
    for (const other of [...ducts, ...fittingBoxes.slice(0, index), ...existingFittings]) {
      if (solidOverlap(box, other.box, clearanceTolerance)) add(`clearance-${id}-${other.id}`,
        `${name} clearance envelope overlaps ${names.get(other.id) ?? "a saved elbow or floor register"}.`, [id, other.id], other.partIds, "overlap");
    }
  }
  for (const id of activeRuns) {
    if (names.has(id) && !reachable.has(id)) add(`unserved-${id}`, `${names.get(id)} has no continuous path to an equipment collar.`, [id]);
  }
  return { fittings, connections, findings, activeRuns, tipStates, reachable };
}

function reviewGeometry(project: Project) {
  const { hvacLayout } = project;
  const inputs = {
    fittings: hvacLayout?.fittings.map(({ name: _name, ...shape }) => shape),
    connections: hvacLayout?.connections,
    runs: project.roundDuctRuns?.map(({ id, input }) =>
      ({ id, start: input.start, end: input.end, diameter: roundDuctDiameter(input),
        envelopeWidth: input.envelopeWidth, airflow: input.airflow,
        engagements: [input.startEngagement, input.endEngagement], overlap: input.jointOverlap })).sort((a, b) => a.id.localeCompare(b.id)),
    elbows: project.roundDuctElbows,
    boots: project.floorRegisterPlans,
    parts: project.pieces.filter(({ offcut }) => !offcut).map(hvacAnchorPose),
  };
  const serialized = JSON.stringify(inputs, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
  let hash = 2166136261;
  for (let i = 0; i < serialized.length; i++) hash = Math.imul(hash ^ serialized.charCodeAt(i), 16777619);
  return `hvac-v1-${(hash >>> 0).toString(16)}`;
}

export function hvacFieldReviews(project: Project) {
  const history = project.hvacLayout?.fieldReviews ?? [];
  if (!history.length) return [];
  const geometry = reviewGeometry(project);
  return history.map((review) => ({ ...review, current: review.geometry === geometry }));
}

export function applyHvacLayout(project: Project, draft: HvacLayout, fieldNote = "") {
  const layout = hvacLayoutSchema.parse({ fittings: draft.fittings, connections: draft.connections });
  const next = { ...project, hvacLayout: layout, guideFingerprint: null };
  const fieldReviews = [...project.hvacLayout?.fieldReviews ?? []];
  const note = fieldNote.trim();
  if (note) {
    if (fieldReviews.length >= 20) throw Error("This project already has 20 HVAC field observations.");
    fieldReviews.push({ note, geometry: reviewGeometry(next) });
  }
  return projectSchema.parse({ ...next, hvacLayout: { ...layout, ...(fieldReviews.length ? { fieldReviews } : {}) } });
}

export function hvacMaterialRows(project: Project) {
  const quantities = new Map<string, { label: string; quantity: number; unit: "linear ft" | "each" }>();
  function count(label: string, quantity: number, unit: "linear ft" | "each") {
    quantities.set(label, { label, quantity: (quantities.get(label)?.quantity ?? 0) + quantity, unit });
  }
  for (const { input } of project.roundDuctRuns ?? []) {
    if (hasReviewedRoundDuctStock(input)) continue;
    const { length } = straightDuctEnvelope(input, input.envelopeWidth);
    if (length > clearanceTolerance) count(`${roundDuctDiameter(input)} in round duct${input.airflow ? ` · ${input.airflow}` : ""}`, length / 12, "linear ft");
  }
  for (const fitting of project.hvacLayout?.fittings ?? []) {
    count(`${fitting.diameter} in ${hvacFittingLabel(fitting).toLowerCase()}${fitting.kind === "terminal" ? "" : ` · ${fitting.airflow}`}`, 1, "each");
  }
  return [...quantities.values()];
}

export const formatHvacQuantity = ({ quantity, unit }: ReturnType<typeof hvacMaterialRows>[number]) =>
  unit === "each" ? `${quantity} each` : `${formatStockLength(quantity * 12)} measured`;

export function hvacGuideLines(project: Project) {
  const { fittings, connections, findings, activeRuns } = reviewHvacLayout(project);
  const rows = hvacMaterialRows(project);
  const history = hvacFieldReviews(project);
  if (!rows.length && !activeRuns.size && !fittings.length && !history.length) return [];
  const clean = (label: string) => label.replace(/[\r\n]+/g, " ");
  const confirmed = connections.filter(({ issues }) => !issues.length);
  return [
    ...rows.map((row) => `${row.label} · ${formatHvacQuantity(row)}.`),
    ...(project.roundDuctRuns ?? []).filter(({ id, input }) => activeRuns.has(id) || !hasReviewedRoundDuctStock(input))
      .map(({ input }) => `${clean(input.name)} · ${roundDuctDiameter(input)} in diameter · ${formatStockLength(straightDuctEnvelope(input, input.envelopeWidth).length)} between tips.`),
    ...fittings.map(({ fitting, ports }) => `${clean(fitting.name)} · ${fitting.diameter} in ${hvacFittingLabel(fitting).toLowerCase()} · ${fitting.airflow} · ${ports.length} duct ${ports.length === 1 ? "port" : "ports"}.`),
    ...confirmed.map(({ run, fitting, connection, requiredEnd }) =>
      `Mate · ${clean(run!.input.name)} (${connection.run.tip}) to ${clean(fitting!.name)} (${connection.port}). Verify the ${requiredEnd} pipe end in the field.`),
    ...findings.map(({ detail }) => `Review · ${clean(detail)}`),
    ...history.map(({ note, current }) => `${current ? "Field observation" : "Earlier field observation · revisit after geometry change"} · ${clean(note)}`),
    "Before concealment, verify actual collar engagement, fitting space, insulation, support, sealing, and register or grille access. Record field conditions and resolve open, blocked or unreviewed routes.",
  ];
}
