import { previewCabinetDoors } from "./cabinetDoors";
import { defaultCabinetDoorPull } from "./cabinetDoorsSchema";
import { cabinetGridBoxRole, cabinetGridDrawerRole, cabinetGridSpacerRole } from "./cabinetGridRoles";
import { defaultDrawerSideGap, drawerBoxOpening, drawerBoxSlideChoices, drawerBoxStock, drawerMemberSetback, previewDrawerBox } from "./drawerBoxes";
import type { DrawerSlideProductId } from "./drawerSlideReference";
import { drawerSlideDemand } from "./drawerSlides";
import { bounds, validate } from "./engine";
import { furnitureMeasurements, normalizeIdeaText } from "./ideaEdits";
import { motionReviewPasses, runMotionTest, saveMotionTestSetup } from "./mechanismMotion";
import { material, part, step, type Project, type V3 } from "./model";
import { createSection } from "./sections";
import { addSupply } from "./supplies";

export const cabinetFronts = {
  drawers: "Drawers",
  door: "Door",
  inside: "Door + inside drawers",
} as const;
export type CabinetFront = keyof typeof cabinetFronts;
export type CabinetGridInput = {
  columns: number;
  rows: number;
  width: number;
  height: number;
  depth: number;
  fronts: Readonly<Record<string, CabinetFront>>;
  rowFronts: readonly CabinetFront[];
};
export const cabinetCellKey = (row: number, column: number) => `${row}/${column}`;
export function cabinetFrontAt(input: CabinetGridInput, row: number, column: number) {
  return input.fronts[cabinetCellKey(row, column)] ?? input.rowFronts[row % input.rowFronts.length] ?? "door";
}

export function cabinetGridRequest(prompt: string): CabinetGridInput | undefined {
  const text = normalizeIdeaText(prompt);
  if (!/\bcabinets?\b/.test(text)) return;
  const columns = /\b(\d+|one|two|three)\s*-?\s*columns?\b/.exec(text)?.[1];
  const rows = /\b(\d+|one|two|three|four)\s*-?\s*rows?\b/.exec(text)?.[1];
  const pairs = /\b(\d+)\s*(?:x|×|by)\s*(\d+)\s+cabinet/.exec(text) ??
    /\bcabinet\s+(?:grid|array)\s+(?:of\s+)?(\d+)\s*(?:x|×|by)\s*(\d+)\b(?!\s*(?:inches|inch|in\b|feet|foot|ft))/.exec(text);
  if (!/\b(?:grid|array)\b/.test(text) && !(rows && columns)) return;
  const startingLayout = /^(?:(?:please|can you|could you|try) )*(?:make|making|create|build|plan|design|preview|add|model)\b/.test(text);
  if (!startingLayout && !/^(?:cabinet\s+(?:grid|array)\b|\d|one |two |three )/.test(text)) return;
  const count = (value: string | undefined, fallback: number) => {
    if (!value) return fallback;
    const words = ["one", "two", "three", "four"];
    return Number(value) || words.indexOf(value) + 1;
  };
  const sizeText = /\b(?:each cabinet|per cabinet|each unit)\b/.test(text);
  const size = sizeText ? furnitureMeasurements(text) : undefined;
  const hasDoor = /\bdoors?\b/.test(text);
  const hasDrawer = /\bdrawers?\b/.test(text);
  return {
    columns: Math.min(3, Math.max(1, count(columns ?? pairs?.[1], 2))),
    rows: Math.min(4, Math.max(1, count(rows ?? pairs?.[2], 3))),
    width: size?.width?.inches ?? 18, height: size?.height?.inches ?? 18, depth: size?.depth?.inches ?? 24,
    fronts: {},
    rowFronts: hasDoor && hasDrawer ? ["drawers", "door", "inside"] : [hasDrawer ? "drawers" : "door"],
  };
}

type GridChat = { input: CabinetGridInput; preview: boolean } | { question: string };
const frontTarget = /\bcabinet\s+(\d+)\.(\d+)\b|\brow\s+(\d+)(?:\s*,?\s+column\s+(\d+))?\b|\b(top|middle|bottom)\s+row\b/;

function cabinetFrontClauses(text: string) {
  const clauses: string[] = [];
  for (const phrase of text.split(/,(?!\s*column\s+\d)|[;\n]|\.(?=\s|$)/)) {
    let current = "";
    for (const segment of phrase.split(/\band\b/)) {
      if (frontTarget.test(current) && frontTarget.test(segment)) {
        clauses.push(current);
        current = segment;
      } else current = current ? `${current} and ${segment}` : segment;
    }
    if (current) clauses.push(current);
  }
  return clauses;
}

export function cabinetGridChat(prompt: string, current?: CabinetGridInput): GridChat | undefined {
  const text = normalizeIdeaText(prompt).trim().replace(/[.!?]+$/, "");
  const initial = cabinetGridRequest(prompt);
  const preview = /^(?:please\s+)?preview\s+(?:the\s+)?(?:cabinets?|(?:cabinet\s+)?(?:grid|array))(?:\s+now)?$/.test(text);
  const assignment = frontTarget.test(text);
  const dimensions = /\b(?:each cabinet|per cabinet|each unit|all cabinets)\b/.test(text);
  if (!initial && (!current || !(preview || assignment || dimensions))) return;
  const input = { ...(initial ?? current!), fronts: { ...(!initial && current?.fronts) } };
  if (initial) {
    const adjacent = text.match(/\b(\d+)\s*(?:x|×|by)\s*(\d+)\s+cabinet/);
    const columns = Number(text.match(/\b(\d+)\s*-?\s*columns?\b/)?.[1] ?? adjacent?.[1] ?? input.columns);
    const rows = Number(text.match(/\b(\d+)\s*-?\s*rows?\b/)?.[1] ?? adjacent?.[2] ?? input.rows);
    if (columns < 1 || columns > 3 || rows < 1 || rows > 4)
      return { question: "Choose 1 to 3 columns and 1 to 4 rows for the cabinet grid." };
  }
  if (dimensions) {
    const sizes = furnitureMeasurements(text);
    for (const key of ["width", "height", "depth"] as const) {
      const measurement = sizes[key];
      if (!measurement) continue;
      if (measurement.inches == null) return { question: `Give the cabinet ${key} in inches or feet.` };
      if (measurement.inches < 8 || measurement.inches > 48)
        return { question: `Set the cabinet ${key} from 8 to 48 inches.` };
      input[key] = measurement.inches;
    }
  }
  for (const clause of cabinetFrontClauses(text)) {
    const target = clause.match(frontTarget);
    if (!target) continue;
    const door = /\bdoors?\b/.test(clause), drawers = /\bdrawers?\b/.test(clause);
    if (!door && !drawers) continue;
    if (target[5] === "middle" && input.rows % 2 === 0)
      return { question: "Which row should change? Count rows from the top." };
    const row = target[5] === "top" ? 0 : target[5] === "bottom" ? input.rows - 1 :
      target[5] === "middle" ? (input.rows - 1) / 2 : Number(target[1] ?? target[3]) - 1;
    const column = Number(target[2] ?? target[4] ?? 0) - 1;
    const cell = target[2] !== undefined || target[4] !== undefined;
    if (row < 0 || row >= input.rows || (cell && (column < 0 || column >= input.columns)))
      return { question: `Use rows 1 to ${input.rows} and columns 1 to ${input.columns}, counted from the top left.` };
    const front: CabinetFront = door && drawers ? "inside" : drawers ? "drawers" : "door";
    for (let i = 0; i < input.columns; i++)
      if (!cell || i === column) input.fronts[cabinetCellKey(row, i)] = front;
  }
  return { input, preview };
}

const stock = drawerBoxStock[0];
const thickness = Math.min(...material(stock).size);
const gap = 0.125;

export function previewCabinetGrid(source: Project, input: CabinetGridInput) {
  const { columns, rows, width, height, depth } = input;
  if (!Number.isInteger(columns) || columns < 1 || columns > 3 || !Number.isInteger(rows) || rows < 1 || rows > 4)
    throw Error("Choose 1 to 3 columns and 1 to 4 rows.");
  if (![width, height, depth].every((value) => Number.isFinite(value) && value >= 8 && value <= 48))
    throw Error("Enter a width, height, and depth from 8 to 48 inches per cabinet.");
  let project = source;
  const sourceIds = new Set(source.pieces.map(({ id }) => id));
  const doors: string[] = [];
  const drawers: string[] = [];
  const slideProducts = new Set<DrawerSlideProductId>();
  for (let row = rows - 1; row >= 0; row--) {
    for (let column = 0; column < columns; column++) {
      const label = `Cabinet ${row + 1}.${column + 1}`;
      const front = cabinetFrontAt(input, row, column);
      const x = (column - (columns - 1) / 2) * width;
      const y = (rows - 1 - row) * height;
      const w = width - 2 * thickness;
      const h = height - 2 * thickness;
      const task = step(`Build ${label.toLowerCase()}`);
      const box = (name: string, size: V3, position: V3, stockLengthAxis: 1 | 2) => ({
        ...part(`${label} · ${name}`, stock, size, position, task.id, label), stockLengthAxis, designRole: cabinetGridBoxRole,
      });
      const parts = [
        box("left side", [thickness, height, depth], [x - (width - thickness) / 2, y + height / 2, 0], 1),
        box("right side", [thickness, height, depth], [x + (width - thickness) / 2, y + height / 2, 0], 1),
        box("bottom", [w, thickness, depth], [x, y + thickness / 2, 0], 2),
        box("top", [w, thickness, depth], [x, y + height - thickness / 2, 0], 2),
        box("back", [w, h, thickness], [x, y + height / 2, (thickness - depth) / 2], 1),
      ];
      const [left, right, bottom, top] = parts;
      project = createSection({ ...project, pieces: [...project.pieces, ...parts], steps: [...project.steps, task],
        guideFingerprint: null }, parts.map(({ id }) => id), `${label} · Box`).project;
      try {
        let doorId: string | undefined;
        if (front !== "drawers") {
          const door = previewCabinetDoors(project, {
            frameIds: [left.id, right.id, bottom.id, top.id], leaves: column < columns / 2 ? "left" : "right",
            stock, outerGap: gap, centerGap: gap, angle: 90, pinTowardFrame: gap, pinForward: gap,
            hingesPerLeaf: 2, hingeEnd: 2, hinge: "measured", pull: { ...defaultCabinetDoorPull, height: (h - 2 * gap) / 2 },
          }, label);
          if (door.issue) throw Error(door.issue);
          project = door.project;
          doorId = door.plans[0].id;
          doors.push(doorId);
        }
        if (front === "door") continue;
        const opening = drawerBoxOpening(project, [left.id, right.id]);
        const frontInset = front === "inside" ? 2.25 : 0;
        const rearGap = thickness + gap;
        const { available } = drawerBoxSlideChoices(opening, frontInset, rearGap, thickness);
        const slide = available.at(-1);
        if (!slide) throw Error("Make the cabinet deeper to fit a drawer slide.");
        slideProducts.add(slide.productId);
        const drawerHeight = (h - 3 * gap) / 2;
        for (let index = 0; index < 2; index++) {
          const drawer = previewDrawerBox(project, {
            panelIds: opening.panelIds, reverse: false, label: `${label} · Drawer ${index + 1}`, stockId: stock,
            bottomOffset: thickness + gap + (1 - index) * (drawerHeight + gap), height: drawerHeight,
            sideGap: defaultDrawerSideGap, frontInset, rearGap, finishFront: true, reveal: gap,
            depth: slide.closedLength + drawerMemberSetback, slideId: slide.productId, barPull: true,
            ...(doorId && { spacers: { left: 1, right: 1 } }),
          });
          drawers.push(drawer.plan.id);
          const moving = new Set(drawer.plan.memberIds);
          const spacers = new Set(drawer.spacers.map(({ id }) => id));
          const fitted = { ...drawer.project, pieces: drawer.project.pieces.map((piece) =>
            moving.has(piece.id) ? { ...piece, designRole: cabinetGridDrawerRole }
              : spacers.has(piece.id) ? { ...piece, designRole: cabinetGridSpacerRole } : piece) };
          project = doorId ? saveMotionTestSetup(fitted, drawer.plan.id, {
            linkedId: doorId, openingOrder: "companion-first", held: [],
          }) : fitted;
        }
      } catch (error) {
        throw Error(`${label}. ${error instanceof Error ? error.message : "Check the cabinet size."}`);
      }
    }
  }
  for (const id of slideProducts) {
    const added = drawerSlideDemand(project, id).missing - drawerSlideDemand(source, id).missing;
    if (added > 0) project = addSupply(project, id, added, "Cabinet drawer slides", "Check the delivered slides and mounting screws.");
  }
  const newParts = project.pieces.filter(({ id }) => !sourceIds.has(id));
  const collision = validate(project).find(({ id, pieceIds }) =>
    (id === "collision" || id === "work-zone") && pieceIds?.some((id) => !sourceIds.has(id)));
  if (collision) throw Error("The cabinet grid overlaps another part or crosses the work zone. Check its size and available space.");
  if (project.workZone && newParts.some((piece) => {
    const { min, max } = bounds(piece);
    const { width, depth, height } = project.workZone!;
    return min[0] < -width / 2 || max[0] > width / 2 || min[2] < -depth / 2 || max[2] > depth / 2 || min[1] < 0 || max[1] > height;
  })) throw Error("The cabinet grid is too large for the work zone.");
  const blocked = project.motionPlans?.find((plan) => {
    if (!doors.includes(plan.id) && !drawers.includes(plan.id)) return false;
    const { review } = runMotionTest(project, plan, plan.testSetup);
    return !review || !motionReviewPasses(review);
  });
  if (blocked) throw Error(`${blocked.label} cannot open all the way. Check the space in front of the cabinets.`);
  return { project, doors: doors.length, drawers: drawers.length };
}
