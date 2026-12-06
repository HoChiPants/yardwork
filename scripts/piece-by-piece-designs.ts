import { blank, part, step, type MaterialId, type Piece, type V3 } from "../src/model";
import { ensurePartLabels } from "../src/partLabels";
import type { WorkspaceCommand } from "../src/workspaceChatSchema";

export type TrialEdit = {
  prompt: string;
  selected: Piece[];
  command: WorkspaceCommand;
  outcome: "apply" | "blocked" | "support-warning";
  translations?: { piece: Piece; offset: V3 }[];
};

function layout(name: string, idea: string, hold: string) {
  const project = { ...blank(name), notes: [idea, hold].join("\n\n") };
  project.steps[0].notes = idea;
  function phase(title: string, notes: string) {
    const current = step(title, notes);
    const assembly = `${String(project.steps.length).padStart(2, "0")} · ${title}`;
    project.steps.push(current);
    return (name: string, dimensions: V3, lower: V3, material: MaterialId = "plywood") => {
      const center = lower.map((edge, axis) => edge + dimensions[axis] / 2) as V3;
      const piece = part(name, material, dimensions, center, current.id, assembly);
      if (material === "stud") piece.stockLengthAxis = dimensions.indexOf(Math.max(...dimensions)) as 0 | 1 | 2;
      project.pieces.push(piece);
      return piece;
    };
  }
  return { phase, finish: (edits: TrialEdit[]) => ({ project: ensurePartLabels(project), idea, hold, edits }) };
}

function shift(piece: Piece, prompt: string, axis: "X" | "Y" | "Z", amount: number, outcome: TrialEdit["outcome"] = "apply"): TrialEdit {
  const offset: V3 = [0, 0, 0];
  offset[["X", "Y", "Z"].indexOf(axis)] = amount;
  return {
    prompt, selected: [piece], outcome, translations: [{ piece, offset }],
    command: { kind: "move", axis, inches: Math.abs(amount), direction: amount > 0 ? "positive" : "negative" },
  };
}

function dollhouse() {
  const job = layout("Two-story dollhouse", "An open-front, flat-roof dollhouse with two play levels and four rooms. Overall envelope 36 in wide × 24 in high × 14 in deep. The 14 in depth and nominal ¾ in plywood are design assumptions.",
    "Before cutting or child use, verify actual thickness and joint fit, select and dry-fit a concealed joinery schedule, check rear bracing and tip stability on the intended surface, inspect for accessible sharp or splintered edges and protruding hardware, and confirm finish and age-appropriate small-part hazards. No hinges or loose accessories are modeled.");
  const base = job.phase("Set the base", "Dry-fit the base on a flat surface. Mark the front edge and both story lines.");
  base("Base", [36, 0.75, 14], [-18, 0, -7]);
  const lower = job.phase("Fit the lower walls", "Stand the sides, then fit the back and divider. Dry-fit and hold square before making any permanent connection.");
  lower("Lower left wall", [0.75, 10.5, 14], [-18, 0.75, -7]);
  lower("Lower right wall", [0.75, 10.5, 14], [17.25, 0.75, -7]);
  lower("Lower back", [34.5, 10.5, 0.75], [-17.25, 0.75, -7]);
  lower("Lower divider", [0.75, 10.5, 13.25], [-0.375, 0.75, -6.25]);
  const floor = job.phase("Seat the second floor", "Lower the panel onto the lower walls and divider. Check that all bearing faces seat with the actual stock.");
  const middle = floor("Second-floor panel", [36, 0.75, 14], [-18, 11.25, -7]);
  const upper = job.phase("Fit the upper walls", "Dry-fit the sides, back and divider on the second floor. Record the divider location and check the rear joints for racking resistance.");
  upper("Upper left wall", [0.75, 11.25, 14], [-18, 12, -7]);
  upper("Upper right wall", [0.75, 11.25, 14], [17.25, 12, -7]);
  upper("Upper back", [34.5, 11.25, 0.75], [-17.25, 12, -7]);
  const divider = upper("Upper divider", [0.75, 11.25, 13.25], [-0.375, 12, -6.25]);
  const roof = job.phase("Seat the roof and inspect", "Fit the cap, check the complete box for square and stability, then inspect the surfaces a child can reach.");
  const cap = roof("Flat roof", [36, 0.75, 14], [-18, 23.25, -7]);
  return job.finish([
    shift(divider, "Could the selected upper divider sit three inches farther to the right for a wider left room? Please make that a move along X.", "X", 3),
    shift(middle, "Could the selected second floor sit a quarter inch higher? Try it as a move along Y.", "Y", 0.25, "blocked"),
    shift(cap, "Could the selected roof sit half an inch higher? Try it as a move along Y.", "Y", 0.5, "support-warning"),
  ]);
}

function plantRiser() {
  const job = layout("Three-pot plant riser", "A low, open-bottom indoor display with three separate decks over two long runners.",
    "Verify wet pot weights and footprint, deck span, racking, waterproof finish and drainage trays.");
  const feet = job.phase("Lay out the runners", "Set the runners parallel on a flat reference surface.");
  feet("Front runner", [30, 1.5, 3.5], [-15, 0, 2], "stud");
  feet("Back runner", [30, 1.5, 3.5], [-15, 0, -5.5], "stud");
  const deck = job.phase("Fit the decks", "Keep open gaps between the decks and check bearing on both runners.");
  deck("Left pot deck", [8, 0.75, 11], [-14, 1.5, -5.5]);
  const center = deck("Center pot deck", [8, 0.75, 11], [-4, 1.5, -5.5]);
  deck("Right pot deck", [8, 0.75, 11], [6, 1.5, -5.5]);
  return job.finish([shift(center, "Could the center deck sit an inch to the left? Adjust its position with a move along X.", "X", -1)]);
}

function teaTray() {
  const job = layout("Countertop tea tray", "A shallow tray with a lowered front lip and one short divider.",
    "Check the actual packets, corner joinery, edge finish and friction on the counter.");
  const base = job.phase("Lay out the bottom", "Check the bottom sits flat and mark the inside faces.");
  base("Tray bottom", [18, 0.75, 10], [-9, 0, -5]);
  const rim = job.phase("Fit the rim", "Fit the high back between the ends, then check the recessed front lip.");
  rim("Left end", [0.75, 3, 10], [-9, 0.75, -5]);
  rim("Right end", [0.75, 3, 10], [8.25, 0.75, -5]);
  rim("Back rim", [16.5, 3, 0.75], [-8.25, 0.75, -5]);
  const lip = rim("Front lip", [16.5, 1.5, 0.75], [-8.25, 0.75, 4.25]);
  const divider = job.phase("Fit the short divider", "Leave clearance to the movable lip position and confirm packet sizes.");
  divider("Tray divider", [0.75, 2, 7.5], [-0.375, 0.75, -4.25]);
  return job.finish([shift(lip, "Could the front lip sit half an inch inward from the front edge? Decrease Z by that amount with a move.", "Z", -0.5)]);
}

function photoBackdrop() {
  const job = layout("Tabletop photo backdrop", "An L-shaped backdrop with a continuous floor and two rear blocks for locating the upright panel.",
    "The free-standing panel needs a verified connection and a stability check. Keep cameras, lights and people from loading it.");
  const base = job.phase("Lay out the photo floor", "Mark the rear panel line and keep the front edge open.");
  base("Photo floor", [28, 0.75, 20], [-14, 0, -10]);
  const wall = job.phase("Stand the backdrop panel", "Hold the panel plumb while the rear blocks are dry-fitted.");
  wall("Upright backdrop", [28, 19, 0.75], [-14, 0.75, -6.5]);
  const stops = job.phase("Fit the rear blocks", "Keep the blocks behind the face and within the floor outline.");
  stops("Left locating block", [3.5, 1.5, 3.5], [-10, 0.75, -10], "stud");
  const right = stops("Right locating block", [3.5, 1.5, 3.5], [5, 0.75, -10], "stud");
  return job.finish([shift(right, "Could the right locating block sit two inches nearer the center? Give it a negative X move.", "X", -2)]);
}

function shoeRack() {
  const job = layout("Low entryway shoe rack", "A low two-bay shoe rack made of sheet parts, with a continuous floor and cap.",
    "Verify loaded shelf span, lateral bracing, front clearance and tip stability in the actual entryway.");
  const base = job.phase("Lay out the bottom deck", "Confirm the footprint clears the door swing and the floor is level.");
  base("Bottom deck", [32, 0.75, 12], [-16, 0, -6]);
  const walls = job.phase("Fit the sides and center bearing", "Stand the sides and divider on the deck, then check their tops are level.");
  walls("Left side", [0.75, 8, 12], [-16, 0.75, -6]);
  walls("Right side", [0.75, 8, 12], [15.25, 0.75, -6]);
  const divider = walls("Center bearing divider", [0.75, 8, 12], [-0.375, 0.75, -6]);
  const top = job.phase("Seat the upper deck", "Dry-fit on all three supports and check the longer opening against the actual load.");
  top("Upper shoe deck", [32, 0.75, 12], [-16, 8.75, -6]);
  return job.finish([shift(divider, "Could the center divider sit two inches to the right to widen the left shoe bay? Make that a move along X.", "X", 2)]);
}

function seedTray() {
  const job = layout("Seed-starting carrier", "An open carrier with a broad bottom and two end stops. Removable seed pots sit between the stops.",
    "Confirm wet load, a water-resistant liner, safe lifting points and end-stop joinery before carrying.");
  const bottom = job.phase("Fit the carrier deck", "Use the intended pot trays to mark the landing zones.");
  bottom("Carrier deck", [22, 0.75, 13], [-11, 0, -6.5]);
  const side = job.phase("Fit the long retaining rails", "Keep the inside opening parallel and check the actual tray width.");
  side("Front retaining rail", [22, 0.75, 3.5], [-11, 0.75, 3], "stud");
  side("Back retaining rail", [22, 0.75, 3.5], [-11, 0.75, -6.5], "stud");
  const stops = job.phase("Fit the end stops", "Set the distance between stops from the tray with handling clearance.");
  const left = stops("Fixed left stop", [0.75, 1, 6], [-9, 0.75, -3]);
  const right = stops("Right stop", [0.75, 1, 6], [8.25, 0.75, -3]);
  return job.finish([{
    prompt: "With the left stop fixed, could the opening finish at fifteen inches clear along X? Set that gap by moving the second selection only.",
    selected: [left, right], command: { kind: "gap", axis: "X", mode: "set", inches: 15 },
    outcome: "apply", translations: [{ piece: right, offset: [-1.5, 0, 0] }],
  }]);
}

function recordCrate() {
  const job = layout("Tabletop record crate", "A low front rail, tall back, and repositionable divider for two stacks of sleeves.",
    "Check the actual sleeve sizes, loaded weight, carrying method, corner joinery and racking.");
  const base = job.phase("Lay out the crate bottom", "Mark the side walls and the inside back edge.");
  base("Crate bottom", [22, 0.75, 15], [-11, 0, -7.5]);
  const shell = job.phase("Fit side walls and back", "Hold both side walls square to the base while the back seats between them.");
  shell("Left crate side", [0.75, 9, 15], [-11, 0.75, -7.5]);
  shell("Right crate side", [0.75, 9, 15], [10.25, 0.75, -7.5]);
  shell("Crate back", [20.5, 9, 0.75], [-10.25, 0.75, -7.5]);
  const div = job.phase("Fit the divider and front rail", "Set the divider from the actual stack widths before fastening the front rail.");
  const divider = div("Record divider", [0.75, 8, 13.5], [-0.375, 0.75, -6.75]);
  div("Low front rail", [20.5, 3, 0.75], [-10.25, 0.75, 6.75]);
  return job.finish([shift(divider, "Could the divider sit three inches closer to the left side? Use a negative X move.", "X", -3)]);
}

function mailSorter() {
  const job = layout("Desktop mail sorter", "Three upright dividers with unequal letter bays on a shallow base.",
    "Check intended envelope sizes, edge finishing and whether the supports and connections resist a sideways pull.");
  const base = job.phase("Lay out the sorter base", "Mark each letter slot from the same datum.");
  base("Sorter base", [15, 0.75, 9], [-7.5, 0, -4.5]);
  const div = job.phase("Stand the dividers", "Dry-fit upright dividers with their bottom faces flat against the base.");
  div("First divider", [0.75, 6, 9], [-7.5, 0.75, -4.5]);
  const middle = div("Middle divider", [0.75, 7, 9], [-2, 0.75, -4.5]);
  div("Third divider", [0.75, 8, 9], [3.75, 0.75, -4.5]);
  return job.finish([shift(middle, "Could the middle divider sit one and a half inches rightward for wider letters? Make a move in positive X.", "X", 1.5)]);
}

function bootScraper() {
  const job = layout("Slatted boot scraper", "A low slatted grid over two runners with open channels for debris.",
    "Check grip, wet load, slat spacing, fastener exposure and outdoor durability before use.");
  const feet = job.phase("Set the ground runners", "Place the runners on stable, level ground and confirm that they cannot rock.");
  feet("Left ground runner", [3.5, 1.5, 18], [-8, 0, -9], "stud");
  feet("Right ground runner", [3.5, 1.5, 18], [4.5, 0, -9], "stud");
  const deck = job.phase("Fit the three cross slats", "Dry-fit the slats with bearing on both runners and check the two clearance channels.");
  deck("Back slat", [16, 1.5, 3.5], [-8, 1.5, -8], "stud");
  const center = deck("Middle slat", [16, 1.5, 3.5], [-8, 1.5, -1.75], "stud");
  deck("Front slat", [16, 1.5, 3.5], [-8, 1.5, 4.5], "stud");
  return job.finish([shift(center, "Could the middle slat sit three quarters of an inch toward the front? Use a positive Z move.", "Z", 0.75)]);
}

export function pieceByPieceDesigns() {
  return [dollhouse(), plantRiser(), teaTray(), photoBackdrop(), shoeRack(), seedTray(), recordCrate(), mailSorter(), bootScraper()];
}
