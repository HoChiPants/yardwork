import { material, type ModuleRecipe, type Piece, type Project, type Section, type V3 } from "./model";
import { bounds, type Finding } from "./engine";
import { formatPreciseInches } from "./measurement";
import { partLabel } from "./partLabels";
import type { ShelfBins } from "./recipeSchemas";
import type { WoodSupportReview } from "./woodSupport";
import { composeRotation, inverseRotation, rotate } from "./spatial";

type Shelf = Pick<ModuleRecipe, "width" | "depth" | "height" | "levels" | "frameMaterial" | "panelMaterial" | "shelfElevations">;

export function shelfDeckElevations(shelf: Shelf, bins?: ShelfBins) {
  const railHeight = Math.min(...material(shelf.frameMaterial).size);
  const thickness = Math.min(...material(shelf.panelMaterial).size);
  const top = shelf.height - thickness;
  const first = 6;
  const pitch = bins && shelf.levels > 1
    ? Math.min(bins.height + bins.clearance + thickness + railHeight, (top - first) / (shelf.levels - 1))
    : (top - railHeight) / shelf.levels;
  return Array.from({ length: shelf.levels }, (_, index) => index === shelf.levels - 1 ? top :
    shelf.shelfElevations?.[index + 1] ?? (bins ? first + pitch * index : pitch * (index + 1)));
}

export function binShelfClearances(shelf: Shelf, bins: ShelfBins) {
  const [railHeight, postWidth] = [...material(shelf.frameMaterial).size].sort((a, b) => a - b);
  const thickness = Math.min(...material(shelf.panelMaterial).size);
  const width = shelf.width - 2 * postWidth;
  const depth = shelf.depth - 4 * railHeight;
  const perShelf = Math.max(0, Math.floor((width + 1e-8) / (bins.width + bins.clearance)));
  const first = 6;
  const top = shelf.height - thickness;
  const pitch = Math.min(bins.height + bins.clearance + thickness + railHeight, (top - first) / (shelf.levels - 1));
  const levels = shelfDeckElevations(shelf, bins);
  const openings = levels.slice(1).map((next, i) => next - levels[i] - thickness - railHeight);
  const height = openings.length ? Math.min(...openings) : pitch - thickness - railHeight;
  const fits = perShelf * (shelf.levels - 1) >= bins.count &&
    depth + 1e-8 >= bins.depth && height + 1e-8 >= bins.height + bins.clearance;
  return { first, pitch, width, height, depth, perShelf, fits };
}

export function sizeBinShelving<T extends Shelf>(shelf: T, bins: ShelfBins, fitDepth: boolean): T {
  const [railHeight, postWidth] = [...material(shelf.frameMaterial).size].sort((a, b) => a - b);
  const depth = fitDepth ? Math.max(bins.depth + 4 * railHeight + bins.clearance, 4 * railHeight + 2 * postWidth + 0.125) : shelf.depth;
  const { perShelf } = binShelfClearances(shelf, bins);
  const levels = 1 + Math.min(5, Math.ceil(bins.count / Math.max(1, perShelf)));
  const shelfElevations = shelf.shelfElevations && Object.fromEntries(
    Object.entries(shelf.shelfElevations).filter(([level]) => Number(level) < levels));
  return { ...shelf, depth, levels, ...(shelfElevations && { shelfElevations }) };
}

export function binShelfFitText(shelf: Shelf, bins: ShelfBins) {
  const { width, height, depth, perShelf, fits } = binShelfClearances(shelf, bins);
  const size = [width, height, depth].map(formatPreciseInches).join(" × ");
  const binSize = [bins.width, bins.height, bins.depth].map(formatPreciseInches).join(" × ");
  return `${fits ? "Modeled bin fit" : "Bins need more space"}. ${bins.count} bin${bins.count === 1 ? "" : "s"} at ${binSize} (width × height × depth), with ${formatPreciseInches(bins.clearance)} handling clearance. Smallest planned opening: ${size}. ${perShelf} across each of ${shelf.levels - 1} interior shelves.` +
    (fits ? "" : " Increase shelf width, depth or height as needed, or reduce the bin count.");
}

export function binShelfSiteText(bins: ShelfBins) {
  return `Measure the actual bins at their widest points, including handles and lids. Dry-fit one through the posts. Leave at least ${formatPreciseInches(bins.depth)} clear in front for straight pull-out, plus space for the user and any lid or door swing. Confirm the floor, bracing, anchoring and loaded bin weight before use.`;
}

function modeledBinOpenings(section: Section, pieces: readonly Piece[], bins: ShelfBins) {
  const localRotation = inverseRotation(section.rotation ?? [0, 0, 0]);
  const members = pieces.map((piece) => ({
    role: piece.designRole ?? "",
    ...bounds({
      ...piece,
      position: rotate(piece.position.map((coordinate, i) => coordinate - section.origin[i]) as V3, localRotation),
      rotation: composeRotation(localRotation, piece.rotation),
    }),
  }));
  const decks = members.filter(({ role }) => role === "top" || /^shelf-\d+$/.test(role)).sort((a, b) => a.min[1] - b.min[1]);
  const posts = members.filter(({ role }) => role === "leg" || role.startsWith("shelf-bearing-block-"));
  const epsilon = 1e-6;
  const openings = decks.slice(0, -1).flatMap((deck, index) => {
    if (deck.role === "top") return [];
    const ceiling = decks[index + 1];
    const upperLevel = ceiling.role === "top" ? section.recipe?.levels : Number(ceiling.role.slice("shelf-".length));
    const rails = members.filter(({ role, min, max }) => role === `shelf-rail-${upperLevel}` &&
      min[0] < deck.max[0] - epsilon && max[0] > deck.min[0] + epsilon);
    const height = Math.max(0, Math.min(ceiling.min[1], ...rails.map(({ min }) => min[1])) - deck.max[1]);
    const depth = deck.max[2] - deck.min[2];
    // These posts and blocks can obstruct a straight insertion through the frame.
    const obstructions = posts.filter(({ min, max }) => min[1] < deck.max[1] + bins.height + bins.clearance - epsilon &&
      max[1] > deck.max[1] + epsilon)
      .map(({ min, max }) => [Math.max(min[0], deck.min[0]), Math.min(max[0], deck.max[0])])
      .filter(([start, end]) => end - start > epsilon)
      .sort(([a], [b]) => a - b);
    const spans: number[] = [];
    let cursor = deck.min[0];
    for (const [start, end] of obstructions) {
      if (start > cursor) spans.push(start - cursor);
      cursor = Math.max(cursor, end);
    }
    spans.push(deck.max[0] - cursor);
    const width = Math.max(...spans);
    const slots = height + epsilon >= bins.height + bins.clearance && depth + epsilon >= bins.depth
      ? spans.reduce((count, span) => count + Math.floor((span + epsilon) / (bins.width + bins.clearance)), 0) : 0;
    return [{ width, height, depth, slots }];
  });
  const slots = openings.reduce((total, opening) => total + opening.slots, 0);
  const complete = decks.at(-1)?.role === "top" && decks.length === section.recipe?.levels;
  const fits = complete && slots >= bins.count;
  const binSize = [bins.width, bins.height, bins.depth].map(formatPreciseInches).join(" × ");
  const smallest = openings.length ? (["width", "height", "depth"] as const)
    .map((key) => formatPreciseInches(Math.min(...openings.map((opening) => opening[key])))).join(" × ") : null;
  const detail = `${fits ? "Modeled bin fit" : "Bins need more space"}. ${bins.count} bin${bins.count === 1 ? "" : "s"} at ${binSize} (width × height × depth), with ${formatPreciseInches(bins.clearance)} handling clearance.` +
    (smallest ? ` Smallest modeled opening: ${smallest}. ${slots} bin positions across ${openings.length} interior shelves.` : " No interior shelf openings could be measured.") +
    (!complete ? " Review the missing or relocated shelf levels." : "");
  return { fits, detail };
}

export function shelfRailBearing(deckId: string, rails: readonly Piece[], support: WoodSupportReview) {
  const contacts = support.get(deckId)?.supports ?? [];
  const bearing = rails.filter((rail) => contacts.some(({ pieceId }) => pieceId === rail.id));
  const interrupted = bearing.filter((rail) => {
    const seats = support.get(rail.id)?.supports ?? [];
    return seats.filter(({ pieceId }) => {
      const seat = support.get(pieceId);
      return seat?.onFloor || seat?.next;
    }).length < 2;
  });
  return { bearing, interrupted };
}

export function binShelfFindings(project: Project, support: WoodSupportReview): Finding[] {
  const active = new Map(project.pieces.filter(({ offcut }) => !offcut).map((piece) => [piece.id, piece]));
  return project.sections.flatMap((section) => {
    const { id, recipe, pieceIds } = section;
    if (!recipe?.bins) return [];
    const pieces = pieceIds.flatMap((id) => active.get(id) ?? []);
    const decks = pieces.filter(({ designRole }) => designRole === "top" || /^shelf-\d+$/.test(designRole ?? ""));
    const rails = pieces.filter(({ designRole }) => /^shelf-rail-\d+$/.test(designRole ?? ""));
    const fit = modeledBinOpenings(section, pieces, recipe.bins);
    const checks: Finding[] = [{ id: `bin-fit-${id}`, severity: fit.fits ? "info" : "warning",
      title: fit.fits ? "Modeled bin openings" : "Bins need more space", detail: fit.detail, pieceIds }];
    for (const deck of decks) {
      const { bearing, interrupted } = shelfRailBearing(deck.id, rails, support);
      if (bearing.length < 2 || interrupted.length) checks.push({ id: `support-bin-shelf-${deck.id}`, severity: "warning",
        title: `Shelf support missing · ${partLabel(project, deck.id)}`,
        detail: "Restore contact with both rails and check the bearing blocks beneath each end. Each end needs a modeled path down to the floor.",
        pieceId: deck.id, pieceIds: [deck.id, ...interrupted.map(({ id }) => id)] });
    }
    if (rails.length) {
      const longest = Math.max(...rails.map(({ size }) => Math.max(...size)));
      const span = longest - 2 * [...material(recipe.frameMaterial).size].sort((a, b) => a - b)[1];
      checks.push({ id: `support-bin-load-${id}`, severity: "warning", title: "Shelf load needs review",
        detail: `The planned rail span between blocks is ${formatPreciseInches(span)}. Record the loaded bin weight and actual lumber species and grade to check rail strength and deflection. Check the plywood span and its grade separately.`,
        pieceId: rails[0].id, pieceIds: rails.map(({ id }) => id) });
    }
    return checks;
  });
}

export function binShelfGuideLines(project: Project, findings: readonly Finding[]) {
  return [
    ...findings.filter(({ id }) => /^(?:bin-fit|support-bin)-/.test(id))
      .map(({ id, title, detail }) => id.startsWith("bin-fit-") ? detail : `${title}. ${detail}`),
    ...project.sections.flatMap(({ recipe }) => recipe?.bins ? [binShelfSiteText(recipe.bins)] : []),
  ];
}
