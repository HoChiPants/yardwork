import { faceContactPatch, retainedWoodFaces } from "./connectionContacts";
import { isDrywall } from "./drywallReference";
import { doorwayLeafRole } from "./doorWall";
import { bounds } from "./engine";
import { motionObstacleWarnings } from "./mechanismMotion";
import { material, part, projectSchema, step, uid, type Piece, type Project, type Section, type V3 } from "./model";
import { prepareCollisionSolid, solidOverlap } from "./solidCollision";
import { movingSections } from "./sectionAttachments";
import { composeRotation, inverseRotation, rotate } from "./spatial";
import { trimKitProducts, trimKits } from "./trimKitReference";
import { trimKitSchema, type TrimKitInput } from "./trimKitSchema";

const epsilon = 1e-6;
const vertical: V3 = [Math.PI / 2, 0, 0];
const horizontal = composeRotation([0, 0, Math.PI / 2], vertical);
const faceTurns: Record<TrimKitInput["face"], V3> = {
  front: [0, 0, 0],
  back: [0, Math.PI, 0],
  right: [0, Math.PI / 2, 0],
  left: [0, -Math.PI / 2, 0],
  top: [-Math.PI / 2, 0, 0],
  bottom: [Math.PI / 2, 0, 0],
};
const allAxes: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const directions = [
  { positive: "right", negative: "left" },
  { positive: "top", negative: "bottom" },
  { positive: "front", negative: "back" },
] as const;
const shift = (a: V3, b: V3) => a.map((value, i) => value + b[i]) as V3;
const difference = (a: V3, b: V3) => a.map((value, i) => value - b[i]) as V3;
const close = (a: V3, b: V3) => Math.hypot(...difference(a, b)) < epsilon;

function fitsTrim(piece: Piece) {
  const stock = material(piece.material);
  return !piece.offcut && !stock.shape && (stock.wood || isDrywall(piece.material)) &&
    !piece.designRole?.startsWith("finish-trim-") &&
    (stock.stockKind === "linear" || stock.stockKind === "sheet");
}

function movingParts(project: Project) {
  return new Set((project.motionPlans ?? []).flatMap(({ memberIds }) => memberIds));
}

export function trimKitTargets(project: Project) {
  const moving = movingParts(project);
  const excluded = new Set(project.sections.flatMap((section) =>
    section.trimKit || section.cabinetDoors || section.doorCasing ? section.pieceIds : []));
  const pieces = project.pieces.filter((piece) => fitsTrim(piece) && !moving.has(piece.id) && !excluded.has(piece.id) &&
    !["seat-lid", doorwayLeafRole].includes(piece.designRole ?? ""));
  const allowed = new Set(pieces.map(({ id }) => id));
  const sections = project.sections.filter(({ pieceIds }) => pieceIds.some((id) => allowed.has(id)));
  const sectionIds = new Set(sections.map(({ id }) => id));
  const builds = project.ideaBindings.flatMap(({ title, entries }) => entries.filter((entry) =>
    entry.sections.filter(({ sectionId }) => sectionIds.has(sectionId)).length > 1)
    .map((entry) => ({
      id: entry.id, pose: entry.pose, sectionIds: new Set(entry.sections.map(({ sectionId }) => sectionId)),
      name: entry.spec.type === "furniture" ? entry.spec.recipe.name
        : entries.length === 1 ? title : `${title} · ${entry.spec.structure.kind.replaceAll("-", " ")}`,
    })));
  return { pieces, sections, builds };
}

export function defaultTrimFace(piece: Piece): TrimKitInput["face"] {
  const axis = piece.size.indexOf(Math.min(...piece.size));
  const normal = rotate(allAxes[axis], piece.rotation);
  // Prefer the broad side that faces the main front, then up, then right.
  const direction = [normal[2], normal[1], normal[0]].find((value) => Math.abs(value) > epsilon) ?? 1;
  return directions[axis][direction > 0 ? "positive" : "negative"];
}

function targetGeometry(project: Project, input: TrimKitInput) {
  const targets = trimKitTargets(project);
  const id = "id" in input.target ? input.target.id : null;
  const piece = input.target.kind === "piece" ? targets.pieces.find((row) => row.id === id) : undefined;
  const section = input.target.kind === "section" ? targets.sections.find((row) => row.id === id) : undefined;
  const build = input.target.kind === "build" ? targets.builds.find((row) => row.id === id) : undefined;
  const selection = input.target.kind === "parts" ? new Set(input.target.ids) : undefined;
  const roots = section ? [section] : project.sections.filter((row) => build?.sectionIds.has(row.id));
  const contextRoots = piece ? project.sections.filter(({ pieceIds }) => pieceIds.includes(piece.id)) : roots;
  const memberIds = selection ?? new Set(piece ? [piece.id] : roots.flatMap(({ pieceIds }) => pieceIds));
  const members = targets.pieces.filter((row) => memberIds.has(row.id));
  if (!members.length || (selection && members.length !== selection.size))
    throw Error("Choose fixed panels, boards or assemblies with a face for the trim.");
  const origin = build?.pose.origin ?? section?.origin ?? piece?.position ?? members[0].position;
  const rotation = composeRotation(build?.pose.rotation ?? section?.rotation ?? piece?.rotation ?? [0, 0, 0], faceTurns[input.face]);
  const contextIds = movingSections(project, contextRoots).pieceIds;
  for (const member of members) contextIds.add(member.id);
  const inverse = inverseRotation(rotation);
  const faces = members.flatMap((member) => retainedWoodFaces(member).map((face) => ({ face, member })));
  const points = faces.flatMap(({ face }) => face.points.map((point) => rotate(difference(point, origin), inverse)));
  const min = points[0].slice() as V3, max = points[0].slice() as V3;
  for (const point of points) {
    for (const axis of [0, 1, 2] as const) {
      min[axis] = Math.min(min[axis], point[axis]);
      max[axis] = Math.max(max[axis], point[axis]);
    }
  }
  return { targetName: piece?.name ?? section?.name ?? build?.name ?? "Selected parts",
    contextIds, origin, rotation, faces, min, max };
}

function plannedTrim(project: Project, options: TrimKitInput) {
  const input = trimKitSchema.parse(options);
  const kit = trimKits[input.kind];
  const stock = trimKitProducts.find(({ id }) => id === input.material)!;
  if (!kit.stock.some((id) => id === stock.id)) throw Error("Choose Home Depot stock listed for this kit.");
  const geometry = targetGeometry(project, input);
  const { min, max, origin, rotation } = geometry;
  const [width, thickness, stockLength] = stock.size;
  const run = kit.layout === "run";
  const sideways = input.edge === "left" || input.edge === "right";
  const [xInset, yInset] = run
    ? sideways ? [input.inset, input.endInset] : [input.endInset, input.inset]
    : [input.inset, input.inset];
  const left = min[0] + xInset, right = max[0] - xInset;
  const bottom = min[1] + yInset, top = max[1] - yInset;
  const xSpan = right - left, ySpan = top - bottom;
  const xMid = (left + right) / 2, yMid = (bottom + top) / 2;
  if (run ? (sideways ? ySpan <= epsilon || xSpan <= epsilon : xSpan <= epsilon || ySpan <= epsilon)
    : xSpan <= 2 * width + epsilon || ySpan <= 2 * width + epsilon) {
    throw Error("The chosen face is too small for this stock and setback. Choose a larger face or reduce the setback.");
  }
  const mitered = kit.layout === "miter-frame";
  const board = (edge: TrimKitInput["edge"], length: number, x: number, y: number) => {
    if (length > stockLength + epsilon)
      throw Error(`The ${edge} cut exceeds the ${stockLength / 12} ft board. Select longer listed stock or shorten the run.`);
    const isVertical = edge === "left" || edge === "right";
    const outerSign = edge === "left" || edge === "bottom" ? -1 : 1;
    const label = { left: "Left stile", right: "Right stile", top: "Top rail", bottom: "Bottom rail" }[edge];
    return {
      name: run ? `${kit.name} · ${edge} edge` : label,
      designRole: `finish-trim-${edge}`,
      size: [width, thickness, Math.min(length, stockLength)] as V3,
      position: shift(origin, rotate([x, y, max[2] + thickness / 2], rotation)),
      rotation: composeRotation(rotation, isVertical ? vertical : horizontal),
      cutPlanes: mitered ? [-1, 1].map((end) => ({
        normal: [-outerSign * Math.SQRT1_2, 0, end * Math.SQRT1_2] as V3,
        constant: (length - width) * Math.SQRT1_2 / 2,
      })) : [],
    };
  };
  const make = {
    left: () => board("left", ySpan, left + width / 2, yMid),
    right: () => board("right", ySpan, right - width / 2, yMid),
    top: () => board("top", xSpan - (!run && !mitered ? 2 * width : 0), xMid, top - width / 2),
    bottom: () => board("bottom", xSpan - (!run && !mitered ? 2 * width : 0), xMid, bottom + width / 2),
  };
  const boards = run ? [make[input.edge]()] : [make.left(), make.right(), make.top(), make.bottom()];
  return { kit, stock, geometry, boards };
}

function backingForTrim(trim: Piece, geometry: ReturnType<typeof targetGeometry>) {
  const inward = rotate([0, 0, -1], geometry.rotation);
  const back = retainedWoodFaces(trim).find(({ normal }) => close(normal, inward))!;
  const fullArea = faceContactPatch(back, { points: back.points, normal: inward.map((v) => -v) as V3 })?.area ?? 0;
  let covered = 0;
  const contacts = new Set<Piece>();
  for (const { face, member } of geometry.faces) {
    const patch = faceContactPatch(back, face);
    if (patch) {
      covered += patch.area;
      contacts.add(member);
    }
  }
  return { full: covered >= fullArea - epsilon, contacts: [...contacts] };
}

function validateFit(project: Project, pieces: Piece[], geometry: ReturnType<typeof targetGeometry>) {
  const trimIds = new Set(pieces.map(({ id }) => id));
  const existing = project.pieces.filter(({ id, offcut }) => !offcut && !trimIds.has(id))
    .map((piece) => ({ piece, box: bounds(piece) }));
  const warnings = new Set<string>();
  const zone = project.workZone;
  for (const trim of pieces) {
    const solid = prepareCollisionSolid(trim)!;
    const { min, max } = solid.bounds;
    if (min[1] < -epsilon || (zone && (
      min[0] < -zone.width / 2 - epsilon || max[0] > zone.width / 2 + epsilon ||
      min[2] < -zone.depth / 2 - epsilon || max[2] > zone.depth / 2 + epsilon || max[1] > zone.height + epsilon
    ))) throw Error(`${trim.name} extends outside the floor or work zone.`);
    for (const { piece, box } of existing) {
      if (!min.every((value, i) => value < box.max[i] - epsilon && max[i] > box.min[i] + epsilon)) continue;
      const other = prepareCollisionSolid(piece);
      if (other && solidOverlap(solid, other, epsilon))
        throw Error(`${trim.name} intersects ${piece.name}. Choose another face, edge or setback.`);
      if (!other && !["fastener", "connector"].includes(material(piece.material).stockKind))
        warnings.add(`Check clearance around ${piece.name} on site.`);
    }
    const { contacts, full } = backingForTrim(trim, geometry);
    if (!contacts.length) throw Error(`${trim.name} has no modeled contact on this face. Choose a supported face or edge.`);
    if (!full || contacts.some(({ material }) => isDrywall(material))) {
      warnings.add(`${trim.name}: confirm solid fastening backing along the run.`);
    }
  }
  return [...warnings];
}

export function previewTrimKit(project: Project, input: TrimKitInput) {
  const { kit, stock, boards, geometry } = plannedTrim(project, input);
  const name = `${kit.name} · ${geometry.targetName}`.slice(0, 80);
  const task = step(`Fit ${name}`);
  const pieces = boards.map((board) => ({
    ...part(board.name, stock.id, board.size, board.position, task.id, name, board.rotation),
    ...board,
    stockLengthAxis: 2 as const,
  }));
  const warnings = validateFit(project, pieces, geometry);
  const section: Section = {
    id: uid(), name, pieceIds: pieces.map(({ id }) => id), origin: geometry.origin,
    rotation: geometry.rotation, generator: null, recipe: null, trimKit: input,
  };
  const candidate = projectSchema.parse({ ...project, sections: [...project.sections, section],
    pieces: [...project.pieces, ...pieces], steps: [...project.steps, task] });
  const moving = motionObstacleWarnings(candidate, new Set(section.pieceIds), kit.name.toLowerCase());
  if (moving.length) throw Error(`${moving[0]} Try a different face, setback or profile.`);
  return { project: candidate, section, pieces, contextIds: geometry.contextIds,
    warnings, stock, mitered: kit.layout === "miter-frame" };
}

export function trimKitFitIssue(project: Project, section: Section, parts: Piece[]) {
  if (!section.trimKit) return;
  try {
    const { boards, geometry } = plannedTrim(project, section.trimKit);
    if (parts.length === boards.length && boards.every((expected) => {
      const saved = parts.find(({ designRole }) => designRole === expected.designRole);
      return saved && saved.material === section.trimKit?.material && close(saved.size, expected.size) &&
        close(saved.position, expected.position) &&
        allAxes.every((axis) => close(rotate(axis, saved.rotation), rotate(axis, expected.rotation))) &&
        saved.cutPlanes.length === expected.cutPlanes.length &&
        saved.cutPlanes.every((plane, i) => close(plane.normal, expected.cutPlanes[i].normal) &&
          Math.abs(plane.constant - expected.cutPlanes[i].constant) < epsilon);
    })) {
      try {
        validateFit(project, parts, geometry);
      } catch (cause) {
        return cause instanceof Error ? cause.message : "Review the trim fit again before installing.";
      }
      return;
    }
  } catch {
    // A deleted, reshaped or moving host invalidates the recorded fit.
  }
  return "The host or trim has changed. Refit this kit before cutting or installing it.";
}

export function trimKitGuide(project: Project, section: Section, parts: Piece[]) {
  const issue = trimKitFitIssue(project, section, parts);
  if (issue) return issue;
  const kind = section.trimKit!.kind;
  const stock = material(section.trimKit!.material).name;
  const cut = ({
    "miter-frame": "Mark outer long points and cut the paired 45° miters with the stock face oriented as shown. Dry-fit all four corners.",
    "butt-frame": "Square-cut the stiles to full height. Fit the shorter rails between the stiles and check the frame diagonals.",
    run: "Mark the two ends from the fitted edge and square-cut the board. Check any adjoining trim and clearances at both ends.",
  })[trimKits[kind].layout];
  const finish = kind === "fascia"
    ? "Follow the board maker’s exterior instructions for end sealing, compatible corrosion-resistant fasteners and coating. Verify the flashing and drainage detail at the trim."
    : "Fill and finish the visible joints and fastener holes with products compatible with the trim.";
  return `Use ${stock}. ${cut} Mark the real backing and check clearance at doors, drawers and nearby hardware. Choose attachment and pilot depth for the measured backing and finish. ${finish}`;
}
