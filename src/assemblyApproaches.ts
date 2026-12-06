import { cabinetGridDrawerRole } from "./cabinetGridRoles";
import type { Piece, Project, V3 } from "./model";
import { prepareCollisionBox, prepareCollisionSolid, slideOverlapInterval, translateCollisionSolid } from "./solidCollision";
import { orientedStockSize } from "./stockAxes";

export function assemblyApproaches(project: Project, ordered?: readonly Piece[]) {
  const labels = new Map(project.partLabels.map(({ partId, label }) => [partId, label]));
  const steps = new Map(project.steps.map(({ id }, index) => [id, index]));
  const parts = ordered ?? project.pieces.filter(({ offcut }) => !offcut).sort((a, b) =>
    (steps.get(a.stepId) ?? steps.size) - (steps.get(b.stepId) ?? steps.size));
  const activeById = new Map(parts.map((piece) => [piece.id, piece]));
  const benchByPartId = new Map<string, readonly string[]>();
  for (const plan of project.motionPlans ?? []) {
    if (plan.mechanism.kind !== "slide" || !plan.mechanism.drawerSlide) continue;
    // The cabinet builder stores the five drawer-box panels before the finished face and pull.
    const box = plan.memberIds.slice(0, 5);
    if (box.length === 5 && box.every((id) => activeById.get(id)?.designRole === cabinetGridDrawerRole))
      for (const id of box) benchByPartId.set(id, box);
  }
  const solids = new Map(parts.map((piece) => [piece.id, placementSolid(piece)]));
  const shelfParts = new Set(project.sections.filter(({ recipe }) => recipe?.shelfRails).flatMap(({ pieceIds }) => pieceIds));
  const placed: Piece[] = [];
  return parts.map((piece) => {
    const benchPartIds = benchByPartId.get(piece.id);
    const surrounding = benchPartIds ? placed.filter(({ id }) => benchPartIds.includes(id)) : placed;
    const path = placementPath(piece, surrounding, labels, shelfParts.has(piece.id), solids);
    placed.push(piece);
    return { piece, path, benchPartIds, label: labels.get(piece.id) ?? piece.name };
  });
}

function placementSolid(piece: Piece) {
  try {
    return prepareCollisionSolid(piece) ?? prepareCollisionBox(piece.size, piece.position, piece.rotation);
  } catch {
    return null;
  }
}

export function placementPath(piece: Piece, installed: readonly Piece[], labels: ReadonlyMap<string, string>, lower = false,
  solids?: ReadonlyMap<string, ReturnType<typeof placementSolid>>) {
  const preview = placementStart(piece);
  const solidFor = (part: Piece) => solids ? solids.get(part.id) : placementSolid(part);
  const moving = solidFor(piece);
  if (!moving) return { start: preview, unchecked: true, obstruction: undefined };
  const candidates = installed.flatMap((part) => {
    const solid = solidFor(part);
    return solid ? [{ part, solid }] : [];
  });
  const unchecked = candidates.length < installed.length;
  const distance = preview[1] - piece.position[1];
  const aligned = [
    [1, 2],
    [0, 2],
    [0, 1],
  ];
  const axisStart = (axis: 0 | 1 | 2, sign: 1 | -1) => {
    const reach = candidates.reduce((clearance, { solid }) => aligned[axis].every((other) =>
      solid.bounds.min[other] < moving.bounds.max[other] - 0.01 && solid.bounds.max[other] > moving.bounds.min[other] + 0.01)
      ? Math.max(clearance, 1 + (sign > 0 ? solid.bounds.max[axis] - moving.bounds.min[axis]
        : moving.bounds.max[axis] - solid.bounds.min[axis])) : clearance, distance);
    const start: V3 = [...piece.position];
    start[axis] += sign * reach;
    return start;
  };

  const check = (start: V3) => {
    const offset = start.map((coordinate, axis) => coordinate - piece.position[axis]) as V3;
    const travel = Math.hypot(...offset);
    const direction = offset.map((coordinate) => -coordinate / travel) as V3;
    const initial = translateCollisionSolid(moving, offset);
    let first: { partId: string; label: string; enter: number } | undefined;
    for (const { part, solid } of candidates) {
      const hit = slideOverlapInterval(initial, solid, direction, travel);
      if (hit && (!first || hit.enter < first.enter))
        first = { partId: part.id, label: `${labels.get(part.id) ?? ""} ${part.name}`.trim(), enter: hit.enter };
    }
    return { start, unchecked, obstruction: first && {
      partId: first.partId, label: first.label, progress: Math.max(0, first.enter / travel - 0.005),
    } };
  };

  // Rail-supported shelf stages explicitly call for lowering onto the rails.
  if (lower) return check(axisStart(1, 1));
  const defaultPath = check(preview);
  if (!defaultPath.obstruction) return defaultPath;
  const starts = [axisStart(1, 1), axisStart(0, 1), axisStart(0, -1), axisStart(2, 1), axisStart(2, -1)];
  for (const start of starts) {
    const path = check(start);
    if (!path.obstruction) return path;
  }
  return defaultPath;
}

export function placementReviewMessage(path: ReturnType<typeof placementPath>) {
  if (path.obstruction)
    return `The shown approach crosses ${path.obstruction.label}. Review a different approach or change the assembly order.`;
  if (path.unchecked)
    return "Some placement geometry could not be checked. Dry-fit this approach with the preceding parts installed.";
}

export function assemblyPlacementReviews(project: Project) {
  return assemblyApproaches(project).flatMap((row) => {
    const detail = placementReviewMessage(row.path);
    return detail ? [{ ...row, detail }] : [];
  });
}

export function placementStart(piece: Piece): V3 {
  const [, width, length] = orientedStockSize(piece);
  const distance = Math.max(6, Math.min(18, Math.max(width, length / 5)));
  return [piece.position[0] + distance / 2, piece.position[1] + distance, piece.position[2] + distance / 2];
}
