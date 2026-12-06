import { bounds } from "./engine";
import { material, type Piece, type Project, type V3 } from "./model";
import { formatPreciseInches } from "./measurement";
import { partLabel } from "./partLabels";

type Box = ReturnType<typeof bounds>;
type Axis = 0 | 1 | 2;
const axes = [0, 1, 2] as const;
const epsilon = 1e-5;
const overlap = (a: Box, b: Box, axis: Axis) => Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]);
const size = (box: Box, axis: Axis) => box.max[axis] - box.min[axis];
const center = (box: Box, axis: Axis) => (box.min[axis] + box.max[axis]) / 2;
const horizontal = (box: Box) => size(box, 1) * 2 < Math.min(size(box, 0), size(box, 2));

export function shelfNeighbors(project: Project, shelf: Piece, adjacent: boolean) {
  const selected = bounds(shelf);
  const section = project.sections.find(({ pieceIds }) => pieceIds.includes(shelf.id));
  const generated = /^(?:top|shelf-\d+)$/.test(shelf.designRole ?? "") && section?.recipe?.kind === "shelf";
  if (!horizontal(selected) || material(shelf.material).stockKind !== "sheet") return { section, generated };
  const members = section && new Set(section.pieceIds);
  const decks = project.pieces.flatMap((part) => {
    if (part.id === shelf.id || part.offcut || (members ? !members.has(part.id) : part.assembly !== shelf.assembly) ||
        material(part.material).stockKind !== "sheet") return [];
    if (generated && !/^(?:top|shelf-\d+)$/.test(part.designRole ?? "")) return [];
    const box = bounds(part);
    if (!horizontal(box) || ([0, 2] as const).some((axis) =>
      overlap(selected, box, axis) < Math.min(size(selected, axis), size(box, axis)) / 2)) return [];
    return [{ part, box }];
  }).sort((a, b) => center(a.box, 1) - center(b.box, 1));
  const below = decks.filter(({ box }) => box.max[1] <= selected.min[1] + epsilon);
  const above = decks.filter(({ box }) => box.min[1] >= selected.max[1] - epsilon);
  return { section, generated, below: adjacent ? below.at(-1) : below[0], above: adjacent ? above[0] : above.at(-1) };
}

export type ModelDimension = { key: string; label: string; inches: number; a: V3; b: V3; detail?: string };

export function modelMeasurements(project: Project, ids: readonly string[], sectionId?: string | null) {
  const section = sectionId && project.sections.find(({ id }) => id === sectionId);
  const selected = new Set(section ? section.pieceIds : ids);
  const pieces = project.pieces.filter(({ offcut }) => !offcut);
  const focused = pieces.filter(({ id }) => selected.has(id));
  const single = focused.length === 1 ? focused[0] : undefined;
  const scope = focused.length ? "selection" : "overall";
  const title = section && focused.length ? section.name : single ? `${partLabel(project, single.id)} · ${single.name}` :
    focused.length ? `${focused.length} selected parts` : "Overall measurements";
  const boxes = (focused.length ? focused : pieces).map(bounds);
  if (!boxes.length) return { title, scope, dimensions: [] };
  const box = {
    min: axes.map((axis) => Math.min(...boxes.map(({ min }) => min[axis]))) as V3,
    max: axes.map((axis) => Math.max(...boxes.map(({ max }) => max[axis]))) as V3,
  };
  const margin = Math.max(2, Math.min(7, Math.max(...axes.map((axis) => size(box, axis))) * 0.08));
  const bottom = box.min[1] - margin;
  const dimensions: ModelDimension[] = [
    { key: "width", label: "Width (X)", inches: size(box, 0), a: [box.min[0], bottom, box.max[2] + margin],
      b: [box.max[0], bottom, box.max[2] + margin] },
    { key: "height", label: "Height (Y)", inches: size(box, 1), a: [box.max[0] + margin, box.min[1], box.max[2] + margin],
      b: [box.max[0] + margin, box.max[1], box.max[2] + margin] },
    { key: "depth", label: "Depth (Z)", inches: size(box, 2), a: [box.max[0] + margin, bottom, box.min[2]],
      b: [box.max[0] + margin, bottom, box.max[2]] },
  ];
  if (focused.length && box.min[1] > epsilon) {
    dimensions.push({ key: "floor", label: "Bottom above floor", inches: box.min[1],
      a: [box.min[0] - margin, 0, box.max[2] + margin],
      b: [box.min[0] - margin, box.min[1], box.max[2] + margin] });
  }
  if (single) {
    const shelves = shelfNeighbors(project, single, true);
    const shelfMode = shelves.generated || !!(shelves.above && shelves.below);
    const remaining = pieces.filter(({ id }) => !selected.has(id)).map((part) => ({ part, box: bounds(part) }));
    const directions = [
      { axis: 1, side: 1, label: "Clear above" }, { axis: 1, side: -1, label: "Clear below" },
      { axis: 0, side: -1, label: "Clear left" }, { axis: 0, side: 1, label: "Clear right" },
      { axis: 2, side: 1, label: "Clear in front" }, { axis: 2, side: -1, label: "Clear behind" },
    ] as const;
    for (const { axis, side, label } of directions) {
      const gap = (other: Box) => side > 0 ? other.min[axis] - box.max[axis] : box.min[axis] - other.max[axis];
      const cross = axes.filter((candidate) => candidate !== axis);
      const neighbor = axis === 1 && shelfMode ? (side > 0 ? shelves.above : shelves.below) :
        remaining.filter(({ box: other }) => gap(other) > epsilon && cross.every((i) => overlap(box, other, i) > epsilon))
          .sort((a, b) => gap(a.box) - gap(b.box))[0];
      if (!neighbor || gap(neighbor.box) <= epsilon) continue;
      const a = axes.map((i) => i === axis ? (side > 0 ? box.max[i] : box.min[i]) :
        (Math.max(box.min[i], neighbor.box.min[i]) + Math.min(box.max[i], neighbor.box.max[i])) / 2) as V3;
      if (axis === 1 && shelfMode) a[2] = box.max[2] + margin * 2.5;
      const b = [...a] as V3;
      b[axis] = side > 0 ? neighbor.box.min[axis] : neighbor.box.max[axis];
      const name = axis === 1 && shelfMode ? (side > 0 ? "Gap to shelf above" : "Gap to shelf below") : label;
      dimensions.push({ key: `gap-${axis}-${side}`, label: name, inches: gap(neighbor.box), a, b,
        detail: `to ${partLabel(project, neighbor.part.id)}` });
    }
  } else if (!focused.length) {
    const all = new Map(pieces.map((part) => [part.id, { part, box: bounds(part) }]));
    for (const assembly of project.sections.filter(({ recipe }) => recipe?.kind === "shelf")) {
      const levels = assembly.pieceIds.flatMap((id) => {
        const deck = all.get(id);
        return deck && /^(?:top|shelf-\d+)$/.test(deck.part.designRole ?? "") && horizontal(deck.box) ? [deck] : [];
      }).sort((a, b) => center(a.box, 1) - center(b.box, 1));
      for (let index = 1; index < levels.length; index++) {
        const lower = levels[index - 1], upper = levels[index];
        const gap = upper.box.min[1] - lower.box.max[1];
        if (gap <= epsilon || overlap(lower.box, upper.box, 0) <= epsilon || overlap(lower.box, upper.box, 2) <= epsilon) continue;
        const x = (Math.max(lower.box.min[0], upper.box.min[0]) + Math.min(lower.box.max[0], upper.box.max[0])) / 2;
        const z = Math.max(lower.box.max[2], upper.box.max[2]) + margin;
        dimensions.push({ key: `opening-${assembly.id}-${index}`, label: "Gap between shelves", inches: gap,
          a: [x, lower.box.max[1], z], b: [x, upper.box.min[1], z],
          detail: `${partLabel(project, lower.part.id)} to ${partLabel(project, upper.part.id)}` });
      }
    }
  }
  return { title, scope, dimensions };
}

export const modelDimensionText = ({ label, inches }: ModelDimension) => `${label} · ${formatPreciseInches(inches)}`;
