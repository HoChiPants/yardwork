import { Vector3 } from "three";
import { subfloorPanel } from "./bottomPlateSealReference";
import { woodBearingSurfaces } from "./connectionContacts";
import { inspectCutStock, pieceCutKerf } from "./cutStock";
import { levelFloorMember } from "./floorBearingSeats";
import { formatPreciseInches as dim } from "./measurement";
import { material, type Piece, type Project, type V3 } from "./model";
import { partLabel } from "./partLabels";
import { pieceThroughOpenings } from "./throughOpenings";
import { prepareCollisionSolid, solidOverlap } from "./solidCollision";
import { rotate } from "./spatial";
import { orientedStockSize, stockAxes } from "./stockAxes";
import { subfloorJointReference, subfloorNailing, subfloorReference as ref, subfloorScope } from "./subfloorReference";
import { subfloorChecksSchema } from "./subfloorSchema";

const tolerance = 0.00001;
const span = (from: number, to: number) => to - from;
type Surface = ReturnType<typeof woodBearingSurfaces>[number];
type Interval = [number, number];
type Edge = { name: string; points: [V3, V3]; problem: boolean };
export type SubfloorBlockingBay = {
  id: string;
  edge: string;
  length: number;
  first: Piece;
  second: Piece;
  points: [V3, V3];
  inward: V3;
};
type Contact = { piece: Piece; length: Interval; width: Interval; across: boolean; center: number };

function stockDirection(piece: Piece, axis: number) {
  const basis: V3 = [0, 0, 0];
  basis[axis] = 1;
  return new Vector3(...rotate(basis, piece.rotation));
}

export function isSubfloorPanel(piece: Piece) {
  return !pieceThroughOpenings(piece).length && isSubfloorBlank(piece);
}

export function isSubfloorBlank(piece: Piece) {
  if (piece.offcut || piece.material !== subfloorPanel.id || piece.cutPlanes.length) return false;
  const { thickness, length, width } = stockAxes(piece);
  return Math.abs(piece.size[thickness] - subfloorPanel.size[1]) < tolerance &&
    piece.size[length] <= subfloorPanel.size[2] + tolerance && piece.size[width] <= subfloorPanel.size[0] + tolerance &&
    Math.abs(stockDirection(piece, thickness).y) > 1 - tolerance;
}

/** Locate a cut joist from its stock envelope if the cut interrupted its actual sheet contact. */
export function joistBlankAtSubfloor(joist: Piece, panel: Piece) {
  if (joist.offcut || !material(joist.material).wood || material(joist.material).stockKind !== "linear") return false;
  const frame = levelFloorMember(joist);
  if (!frame) return false;
  const { thickness, length, width } = stockAxes(panel);
  if (Math.abs(joist.position[1] + joist.size[frame.depthAxis] / 2 -
    (panel.position[1] - panel.size[thickness] / 2)) > tolerance) return false;
  const alongPanel = stockDirection(panel, length);
  const acrossPanel = stockDirection(panel, width);
  if (Math.abs(frame.direction.dot(acrossPanel)) < 1 - tolerance) return false;
  const offset = new Vector3(...joist.position).sub(new Vector3(...panel.position));
  const offsetAcross = Math.abs(offset.dot(acrossPanel));
  if (offsetAcross + panel.size[width] / 2 > frame.long / 2 + tolerance) return false;
  const offsetAlong = offset.dot(alongPanel);
  const overlap = Math.min(panel.size[length] / 2, offsetAlong + frame.wide / 2) -
    Math.max(-panel.size[length] / 2, offsetAlong - frame.wide / 2);
  return overlap >= ref.minimumBearing - tolerance;
}

const panelEdges = [
  { name: "Start end", short: true, high: false }, { name: "Far end", short: true, high: true },
  { name: "Long side A", short: false, high: false }, { name: "Long side B", short: false, high: true },
] as const;

function panelJointEdges(piece: Piece) {
  const { length, width, thickness } = stockAxes(piece);
  const along = stockDirection(piece, length), across = stockDirection(piece, width);
  if (Math.abs(along.y) > tolerance || Math.abs(across.y) > tolerance) return [];
  const center = new Vector3(...piece.position).setY(piece.position[1] + piece.size[thickness] / 2);
  return panelEdges.map(({ name, short, high }) => {
    const normal = (short ? along : across).clone().multiplyScalar(high ? 1 : -1);
    const tangent = short ? across : along;
    const midpoint = center.clone().addScaledVector(normal, piece.size[short ? length : width] / 2);
    return { name, short, midpoint, normal, tangent, halfLength: piece.size[short ? width : length] / 2 };
  });
}

export type SubfloorJoint = {
  key: string;
  panelId: string;
  otherId: string;
  edge: string;
  otherEdge: string;
  gap: number;
  length: number;
  seam: [V3, V3];
  endpoints: [V3, V3];
  status: "tight" | "spaced" | "wide" | "overlap" | "profile";
  retainedLength?: number;
};

function subfloorJoints(panel: Piece, neighbors: readonly Piece[]): SubfloorJoint[] {
  const edges = panelJointEdges(panel);
  const panelLength = panel.size[stockAxes(panel).length];
  return neighbors.flatMap((neighbor) => {
    if (neighbor.id === panel.id ||
        Math.abs(panel.position[1] - neighbor.position[1]) > tolerance) return [];
    const otherEdges = panelJointEdges(neighbor);
    return edges.flatMap((edge) => otherEdges.flatMap((other): SubfloorJoint[] => {
      if (edge.normal.clone().add(other.normal).lengthSq() > tolerance * tolerance) return [];
      const delta = other.midpoint.clone().sub(edge.midpoint);
      const signed = delta.dot(edge.normal);
      if (Math.abs(signed) > subfloorJointReference.maxModelGap) return [];
      const offset = delta.dot(edge.tangent);
      const start = Math.max(-edge.halfLength, offset - other.halfLength);
      const end = Math.min(edge.halfLength, offset + other.halfLength);
      if (end - start <= tolerance) return [];
      const gap = Math.abs(signed) < tolerance ? 0 : signed;
      const target = subfloorJointReference.endGap;
      const status = !edge.short || !other.short ? "profile" : gap < 0 ? "overlap"
        : gap < target - tolerance ? "tight" : gap > target + tolerance ? "wide" : "spaced";
      const sample = edge.midpoint.clone().addScaledVector(edge.tangent, (start + end) / 2);
      const middle = edge.midpoint.clone().addScaledVector(edge.normal, gap / 2);
      return [{
        key: [`${panel.id}/${edge.name}`, `${neighbor.id}/${other.name}`].sort().join("|"),
        panelId: panel.id, otherId: neighbor.id, edge: edge.name, otherEdge: other.name,
        gap, length: end - start, status,
        seam: [middle.clone().addScaledVector(edge.tangent, start).toArray(), middle.addScaledVector(edge.tangent, end).toArray()],
        endpoints: [sample.toArray(), sample.addScaledVector(edge.normal, gap).toArray()],
        ...(status === "tight" && panelLength > target - gap ? { retainedLength: panelLength - (target - gap) } : {}),
      }];
    }));
  });
}

export function subfloorJointLine(project: Project, joint: SubfloorJoint): string {
  const lead = `${partLabel(project, joint.panelId)} ${joint.edge.toLowerCase()} to ${partLabel(project, joint.otherId)} ${joint.otherEdge.toLowerCase()}`;
  const measured = joint.gap < 0 ? `${dim(-joint.gap)} modeled overlap` : `${dim(joint.gap)} modeled gap`;
  const detail = {
    tight: "Below the ⅛ in APA installation spacing reference for square ends.",
    spaced: "Matches the ⅛ in APA installation spacing reference for square ends.",
    wide: "Wider than the ⅛ in APA installation spacing reference. Review the delivered panel instructions and bearing.",
    overlap: "Review the panel fit before fastening.",
    profile: "Check the retained tongue-and-groove profile and the delivered panel's joint detail.",
  }[joint.status];
  return `${lead} · ${measured} along ${dim(joint.length)}. ${detail}`;
}

function uncovered(length: number, intervals: Interval[]) {
  const breaks: Interval[] = [];
  let covered = 0;
  for (const [start, end] of intervals.sort(([a], [b]) => a - b)) {
    if (start > covered + tolerance) breaks.push([covered, start]);
    covered = Math.max(covered, end);
  }
  if (length > covered + tolerance) breaks.push([covered, length]);
  return breaks;
}

function nailPositions(length: number, spacing: number, required: number[] = []) {
  const anchors = [ref.edgeInset, ...required, length - ref.edgeInset];
  return [anchors[0], ...anchors.slice(1).flatMap((end, i) => {
    const start = anchors[i];
    const sections = Math.ceil((end - start) / spacing);
    return Array.from({ length: sections }, (_, n) => start + (end - start) * (n + 1) / sections);
  })];
}

function reviewSurface(surface: Surface, pieces: Map<string, Piece>, panels: readonly Piece[]) {
  const { piece } = surface;
  const axes = stockAxes(piece);
  const width = piece.size[axes.width], length = piece.size[axes.length];
  const u = stockDirection(piece, axes.length), v = stockDirection(piece, axes.width);
  const start = new Vector3(...piece.position).addScaledVector(u, -length / 2).addScaledVector(v, -width / 2);
  const toWorld = (x: number, z: number): V3 => start.clone().addScaledVector(u, x).addScaledVector(v, z)
    .setY(piece.position[1] + piece.size[axes.thickness] / 2 + 0.015).toArray();
  const contacts = surface.contacts.flatMap(({ pieceId, area, outline }): Contact[] => {
    const support = pieces.get(pieceId)!;
    if (material(support.material).stockKind !== "linear") return [];
    const direction = stockDirection(support, stockAxes(support).length);
    const across = Math.abs(direction.dot(v)) > 1 - tolerance;
    if (!across && Math.abs(direction.dot(u)) <= 1 - tolerance) return [];
    const offsets = outline.map((point) => new Vector3(...point).sub(start));
    const x = offsets.map((offset) => offset.dot(u)), z = offsets.map((offset) => offset.dot(v));
    const along: Interval = [Math.max(0, Math.min(...x)), Math.min(length, Math.max(...x))];
    const cross: Interval = [Math.max(0, Math.min(...z)), Math.min(width, Math.max(...z))];
    if (Math.abs(area - span(...along) * span(...cross)) > tolerance) return [];
    return [{ piece: support, length: along, width: cross, across,
      center: new Vector3(...support.position).sub(start).dot(u) }];
  });
  const joists = contacts.filter(({ across, length, width: [from, to] }) =>
    across && span(...length) >= ref.minimumBearing - tolerance && from <= tolerance && to >= width - tolerance)
    .sort((a, b) => a.center - b.center);
  const gaps: { left: Contact; right: Contact; spacing: number }[] = [];
  for (const [index, right] of joists.entries()) {
    const left = joists[index - 1];
    if (left) gaps.push({ left, right, spacing: right.center - left.center });
  }
  const widest = gaps.reduce((largest, gap) => Math.max(largest, gap.spacing), 0);
  const issues: string[] = [];
  const panelSolid = prepareCollisionSolid(piece);
  if (panelSolid) {
    const hits = [...pieces.values()].some((other) => {
      if (other.id === piece.id || other.offcut || !material(other.material).wood) return false;
      const otherSolid = prepareCollisionSolid(other);
      return otherSolid && solidOverlap(panelSolid, otherSolid);
    });
    if (hits) issues.push("A wood part overlaps the panel. Clear the interference before reviewing fastener locations.");
  }
  if (joists.length < 3) issues.push("Need three continuous joist lines across the panel width to check two spans. Set the panel strength axis across the joists.");
  if (widest > ref.maxSpacing + tolerance)
    issues.push(`Widest spacing is ${dim(widest)} on center. The panel reference limit is ${dim(ref.maxSpacing)}.`);
  const edges: Edge[] = [], blocking: SubfloorBlockingBay[] = [];
  const details = panelEdges.map(({ name, short, high }) => {
    const full = short ? width : length, other = short ? length : width;
    const edge = high ? other : 0;
    const at = (value: number) => short ? toWorld(edge, value) : toWorld(value, edge);
    const coverage = contacts.flatMap((contact) => {
      const [from, to] = short ? contact.length : contact.width;
      if (high ? to < edge - tolerance || from > edge - ref.minimumBearing + tolerance
        : from > tolerance || to < ref.minimumBearing - tolerance) return [];
      return [short ? contact.width : contact.length];
    });
    const missing = uncovered(full, coverage);
    edges.push({ name, points: [at(0), at(full)], problem: false });
    for (const [from, to] of missing) {
      edges.push({ name, points: [at(from), at(to)], problem: true });
      if (short) continue;
      for (const { left, right } of gaps) {
        const a = left.length[1], b = right.length[0];
        if (b > a + tolerance && a >= from - tolerance && b <= to + tolerance)
          blocking.push({ id: `${name}/${left.piece.id}/${right.piece.id}`, edge: name, length: b - a,
            first: left.piece, second: right.piece, points: [at(a), at(b)], inward: v.clone().multiplyScalar(high ? -1 : 1).toArray() });
      }
    }
    if (missing.length) issues.push(`${name} lacks ½ in bearing along ${dim(missing.reduce((total, gap) => total + span(...gap), 0))}.`);
    return { name, missing };
  });
  if (width < ref.minimumPanelWidth - tolerance || length < 2 * ref.minimumBearing)
    issues.push("The floor span table covers panels at least 24 in wide. Review this narrow blank separately.");
  const spans = gaps.map(({ left, right, spacing }) => ({
    points: [toWorld(Math.max(0, left.center), width / 2), toWorld(Math.min(length, right.center), width / 2)] as [V3, V3],
    problem: spacing > ref.maxSpacing + tolerance,
  }));
  const points = new Map<string, V3>();
  if (!issues.length) {
    const add = (x: number, z: number) => points.set(`${x.toFixed(5)}/${z.toFixed(5)}`, toWorld(x, z));
    const centerlines = joists.flatMap(({ center, length: [from, to] }) =>
      center > ref.edgeInset + tolerance && center < length - ref.edgeInset - tolerance &&
      center > from + tolerance && center < to - tolerance ? [center] : []);
    for (const x of nailPositions(length, ref.edgeSpacing, centerlines)) {
      add(x, ref.edgeInset);
      add(x, width - ref.edgeInset);
    }
    for (const z of nailPositions(width, ref.edgeSpacing)) {
      add(ref.edgeInset, z);
      add(length - ref.edgeInset, z);
    }
    for (const center of centerlines)
      for (const z of nailPositions(width, ref.fieldSpacing).slice(1, -1)) add(center, z);
  }
  const bearingStrips = contacts.map(({ piece: support, length, width, across }) => {
    const at = (x: number, z: number): V3 => {
      const point = toWorld(x, z);
      point[1] -= piece.size[axes.thickness] + 0.015;
      return point;
    };
    return {
      support,
      length, width, across,
      corners: [at(length[0], width[0]), at(length[1], width[1])] as [V3, V3],
      path: (along: number, sideways: number) => across ? at(sideways, along) : at(along, sideways),
    };
  });
  return { piece, supportIds: [...new Set(contacts.map(({ piece }) => piece.id))], bearingStrips,
    joistIds: [...new Set(joists.map(({ piece }) => piece.id))], joistCount: joists.length, widest, issues, edges, spans, details, blocking, nails: [...points.values()],
    center: toWorld(length / 2, width / 2), joints: subfloorJoints(piece, panels) };
}

type Layout = ReturnType<typeof reviewSurface>;
export type SubfloorReview = { panelId: string; layout?: Layout; problem?: string };

export function subfloorReviews(project: Project, ids = project.subfloorChecks ?? []): SubfloorReview[] {
  if (!ids.length) return [];
  const wanted = new Set(ids);
  const pieces = new Map(project.pieces.map((piece) => [piece.id, piece]));
  const panels = project.pieces.filter(isSubfloorPanel);
  const eligible = new Set(panels.filter(({ id }) => wanted.has(id)).map(({ id }) => id));
  const surfaces = new Map(woodBearingSurfaces(project, eligible).map((surface) => [surface.piece.id, surface]));
  return ids.map((panelId) => {
    const surface = surfaces.get(panelId);
    if (surface) return { panelId, layout: reviewSurface(surface, pieces, panels) };
    return { panelId, problem: pieces.has(panelId)
      ? "Choose a horizontal, rectangular 23/32 in T&G OSB panel with its thickness intact. Through openings and profile cuts need a separate review."
      : "The tracked subfloor panel is missing. Remove this check or restore the panel." };
  });
}

export function uniqueSubfloorJoints(rows: readonly SubfloorReview[]) {
  const joints = new Map<string, SubfloorJoint>();
  for (const { layout } of rows)
    for (const joint of layout?.joints ?? [])
      if (!joints.has(joint.key)) joints.set(joint.key, joint);
  return [...joints.values()];
}

export function trackSubfloorPanel(project: Project, panelId: string, enabled: boolean): Project {
  const checks = (project.subfloorChecks ?? []).filter((id) => id !== panelId);
  if (enabled) {
    if (!project.pieces.some((piece) => piece.id === panelId && isSubfloorPanel(piece)))
      throw Error("Choose a supported subfloor panel to keep the check with the project.");
    checks.push(panelId);
  }
  return { ...project, subfloorChecks: subfloorChecksSchema.parse(checks), guideFingerprint: null };
}

export function subfloorBlockingLines(project: Project, rows: NonNullable<SubfloorReview["layout"]>["blocking"]) {
  if (!rows.length) return [];
  const valid = inspectCutStock(project).valid;
  const scraps = project.pieces.filter((piece) => piece.offcut && !piece.cutPlanes.length &&
    !pieceThroughOpenings(piece).length && (!piece.cutStock || valid.has(piece.cutStock.id)));
  const suggested = new Set<string>();
  return rows.map(({ edge, length, first, second }) => {
    const [thickness, width] = orientedStockSize(first);
    const scrap = scraps.find((piece) => {
      if (suggested.has(piece.id) || piece.material !== first.material) return false;
      const [t, w, l] = orientedStockSize(piece);
      return Math.abs(t - thickness) <= tolerance && Math.abs(w - width) <= tolerance &&
        (Math.abs(l - length) <= tolerance || l >= length + pieceCutKerf(piece) - tolerance);
    });
    if (scrap) suggested.add(scrap.id);
    return `${edge} · measure between ${partLabel(project, first.id)} and ${partLabel(project, second.id)} · estimated blocking cut ${dim(length)}.${scrap ? ` Check matching Cut pool piece ${partLabel(project, scrap.id)} (${scrap.name}).` : ""} Verify stock, fit and how it attaches before cutting.`;
  });
}

export function subfloorReport(project: Project, rows = subfloorReviews(project)) {
  if (!rows.length) return [];
  const joints = uniqueSubfloorJoints(rows);
  return [subfloorScope, ...rows.flatMap(({ panelId, problem, layout }) => {
    const label = layout?.piece.name ?? project.pieces.find(({ id }) => id === panelId)?.name ?? "Missing subfloor panel";
    return [`${partLabel(project, panelId)} · ${label}`, ...(problem ? [problem] : []), ...(layout ? [
      `${layout.joistCount} continuous joist lines${layout.widest ? ` · widest spacing ${dim(layout.widest)} on center` : ""}.`,
      ...layout.issues, ...subfloorBlockingLines(project, layout.blocking),
      ...(layout.nails.length ? [`${layout.nails.length} estimated panel nailing locations. ${subfloorNailing}`] : []),
    ] : [])];
  }), ...joints.map((joint) => subfloorJointLine(project, joint))];
}
