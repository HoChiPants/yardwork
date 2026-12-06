import { namedMeasurement, normalizeIdeaText } from "./ideaEdits";
import { formatPreciseInches } from "./measurement";
import { material, maxProjectPieces, part, step, uid, type MaterialId, type Piece, type Project, type V3 } from "./model";
import { planningZoneSchema, type PlanningZone } from "./planSchema";
import { separateWood } from "./placement";

const zoneWords = /\b(?:work[ -]?zone|work[ -]?area|workspace (?:bounds|size|dimensions))\b/i;
const frameWords = /\b(?:wood(?:en)?|lumber|2\s*[x×]\s*4|frame|framing|rails|posts|structure)\b/i;
const units = "feet|foot|ft\\b|inches|inch|in\\b|[′'″\"]";
const dimension = `(\\d+(?:\\.\\d+)?)\\s*(${units})?`;
const dimensions = new RegExp(`${dimension}\\s*(?:x|×|by)\\s*${dimension}\\s*(?:x|×|by)\\s*${dimension}`, "i");

export function workshopZoneRequest(prompt: string, previous?: string, current?: PlanningZone | null) {
  if (!zoneWords.test(prompt) && (!previous || !zoneWords.test(previous))) return null;
  const text = normalizeIdeaText(prompt);
  if (/\b(?:remove|clear|unset|delete)\b.*\b(?:work[ -]?zone|work[ -]?area|workspace bounds)\b/i.test(text))
    return { zone: null, frame: false } as const;
  const fields = ["wide|width", "deep|depth|long|length", "tall|height|high"];
  const currentLengths = [current?.width, current?.depth, current?.height];
  const combined = previous && !zoneWords.test(prompt) ? `${previous}\n${text}` : text;
  const triple = text.match(dimensions) ?? combined.match(dimensions);
  const sharedUnit = triple?.[6] ?? triple?.[4] ?? triple?.[2];
  const sizes = fields.map((field, axis) =>
    namedMeasurement(text, field)?.inches ??
    (triple && sharedUnit ? namedMeasurement(`${triple[axis * 2 + 1]}${triple[axis * 2 + 2] || sharedUnit} distance`, "distance")?.inches : undefined) ??
    (previous ? namedMeasurement(previous, field)?.inches : undefined) ?? currentLengths[axis]);
  const zone = planningZoneSchema.safeParse({ width: sizes[0], depth: sizes[1], height: sizes[2] });
  if (!zone.success) return { question: "What width, depth and height should I use for the work zone? Include feet or inches, such as 8 × 10 × 7 ft." } as const;
  return { zone: zone.data, frame: frameWords.test(combined) } as const;
}

export const workZoneDimensions = (zone: PlanningZone) =>
  `${formatPreciseInches(zone.width)} wide × ${formatPreciseInches(zone.depth)} deep × ${formatPreciseInches(zone.height)} high`;

export function frameWorkZone(project: Project, zone: PlanningZone) {
  const width = 3.5;
  const thickness = 1.5;
  if (zone.width <= 2 * width || zone.depth <= 2 * width || zone.height < 2 * thickness)
    throw Error("A 2×4 perimeter needs more than 7 inches of width and depth and at least 3 inches of height.");
  if (project.pieces.length + 12 > maxProjectPieces || project.sections.length >= 300 || project.steps.length >= 500)
    throw Error("This project has reached its section, part or step limit.");
  const stockIds: MaterialId[] = ["stud", "stud-10", "stud-12"];
  const name = "Work zone frame";
  const frameStep = step(name, "Dry-fit the corner posts and perimeter rails. Review joints, fasteners and bracing before assembly.");
  const pieces: Piece[] = [];
  function member(label: string, size: V3, position: V3, axis: 0 | 1 | 2) {
    const stock = stockIds.find((id) => material(id).size[1] >= size[axis]);
    if (!stock) throw Error("A frame member exceeds 12-foot stock. Use a smaller work zone or model a supported splice.");
    pieces.push({ ...part(label, stock, size, position, frameStep.id, name), stockLengthAxis: axis });
  }
  const x = (zone.width - width) / 2;
  const z = (zone.depth - width) / 2;
  // Rails terminate at the post faces so the members touch without overlapping.
  const postDepth = thickness;
  const postZ = (zone.depth - postDepth) / 2;
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    const label = `${end < 0 ? "Back" : "Front"} ${side < 0 ? "left" : "right"}`;
    member(`${label} corner post`, [width, zone.height, postDepth], [x * side, zone.height / 2, postZ * end], 1);
  }
  for (const [level, y] of [["Bottom", thickness / 2], ["Top", zone.height - thickness / 2]] as const) {
    for (const end of [-1, 1])
      member(`${level} ${end < 0 ? "back" : "front"} rail`, [zone.width - 2 * width, thickness, width], [0, y, z * end], 0);
    for (const side of [-1, 1])
      member(`${level} ${side < 0 ? "left" : "right"} rail`, [width, thickness, zone.depth - 2 * postDepth], [x * side, y, 0], 2);
  }
  const placement = separateWood(project, pieces);
  if (placement.blocked || placement.adjusted)
    throw Error("The frame overlaps existing wood at the edges of this work zone. Clear the perimeter or use a different size.");
  const sectionId = uid();
  return {
    sectionId,
    project: {
      ...project, workZone: zone, steps: [...project.steps, frameStep], pieces: [...project.pieces, ...pieces],
      sections: [...project.sections, { id: sectionId, name, generator: null, recipe: null, origin: [0, 0, 0] as V3,
        rotation: [0, 0, 0] as V3, pieceIds: pieces.map(({ id }) => id) }],
    },
  };
}
