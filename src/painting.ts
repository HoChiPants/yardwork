import { Vector3 } from "three";
import { clipBox } from "./cutProfiles";
import { isDrywall } from "./drywallReference";
import { material, type Piece, type Project, type V3 } from "./model";
import { paintInputSchema, paintPlansSchema, type PaintCoat, type PaintFace, type PaintInput, type PaintPlan } from "./paintPlanSchema";
import { partLabel } from "./partLabels";
import { pieceThroughOpenings, throughOpeningSurface } from "./throughOpenings";

export const paintPreparation = "Confirm the coating system for the surface and exposure. Check preparation, masking, application tools, recoat conditions and handling or cure time against each product label. Test the finish on matching scrap where practical.";
export const paintNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

export function canMeasurePaintFaces(piece: Piece) {
  const stock = material(piece.material);
  return !piece.offcut && !stock.shape && (stock.wood || isDrywall(piece.material));
}

function geometrySignature(piece: Piece) {
  return JSON.stringify([
    piece.material,
    piece.size,
    piece.cutPlanes.map(({ normal, constant }) => [normal, constant]),
    pieceThroughOpenings(piece).map((opening) => [opening.axis, opening.center, "spans" in opening ? opening.spans : opening.diameter]),
  ]);
}

function stockFace(normal: V3): PaintFace {
  const axis = normal.findIndex((component) => Math.abs(component) > 0.999);
  return `${normal[axis] > 0 ? "+" : "-"}${"XYZ"[axis]}` as PaintFace;
}

export function paintFacesForPiece(piece: Piece) {
  const openings = pieceThroughOpenings(piece);
  if (openings.length) return throughOpeningSurface(piece.size, openings).faces.map(({ points, normal, openingWall }) => ({
    points, normal, face: openingWall ? "cut edges" as const : stockFace(normal),
  }));
  const solid = clipBox(piece.size, piece.cutPlanes);
  return solid.faces.map(({ indices, normal, kind }) => ({
    points: indices.map((index) => solid.vertices[index]), normal,
    face: kind === "cut" ? "cut edges" as const : stockFace(normal),
  }));
}

function polygonArea(points: readonly V3[]) {
  const origin = new Vector3(...points[0]);
  let area = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const first = new Vector3(...points[i]).sub(origin);
    const next = new Vector3(...points[i + 1]).sub(origin);
    area += first.cross(next).length() / 2;
  }
  return area;
}

export function modeledPaintArea(pieces: readonly Piece[], faces: readonly PaintFace[]) {
  const chosen = new Set(faces);
  let squareInches = 0;
  for (const piece of pieces) {
    if (!canMeasurePaintFaces(piece)) throw Error("Use a field measurement for this material or shape.");
    for (const { points, face } of paintFacesForPiece(piece)) {
      if (chosen.has(face)) squareInches += polygonArea(points);
    }
  }
  return squareInches / 144;
}

function paintParts(project: Project, ids: readonly string[]) {
  const active = new Map(project.pieces.filter(canMeasurePaintFaces).map((piece) => [piece.id, piece]));
  const parts = ids.flatMap((id) => active.get(id) ?? []);
  if (parts.length !== ids.length) throw Error("Select the current parts again. A saved part is missing or has changed shape or material.");
  return parts;
}

export function paintSurfaceArea(project: Project, surface: PaintInput["surface"]) {
  return surface.kind === "measured" ? surface.gross : modeledPaintArea(paintParts(project, surface.partIds), surface.faces);
}

function coatEstimate(coat: PaintCoat, sqFt: number, allowance: number) {
  const gallons = sqFt * coat.coats * (1 + allowance / 100) / coat.coverage;
  return { ...coat, gallons, containers: canCount(gallons, coat.canGallons) };
}

const canCount = (gallons: number, canGallons: number) => Math.max(1, Math.ceil(gallons / canGallons - 1e-10));

export function estimatePaint(input: PaintInput, gross: number) {
  const sqFt = gross - input.excluded;
  if (sqFt <= 0) throw Error("Excluded area must be smaller than the area to paint.");
  return {
    sqFt,
    primer: input.primer && coatEstimate(input.primer, sqFt, input.allowance),
    topcoat: coatEstimate(input.topcoat, sqFt, input.allowance),
  };
}

function overlappingFace(plans: readonly PaintPlan[], plan: Pick<PaintPlan, "id" | "surface">) {
  const { surface } = plan;
  if (surface.kind !== "modeled") return undefined;
  const ids = new Set(surface.partIds), faces = new Set(surface.faces);
  return plans.find((other) => other.id !== plan.id && other.surface.kind === "modeled" &&
    other.surface.partIds.some((id) => ids.has(id)) && other.surface.faces.some((face) => faces.has(face)));
}

export function savePaintPlan(project: Project, input: PaintInput, id: string = crypto.randomUUID()): Project {
  const parsed = paintInputSchema.parse(input);
  const plan = {
    ...parsed,
    id,
    ...(parsed.surface.kind === "modeled" ? { geometry: paintParts(project, parsed.surface.partIds).map(geometrySignature) } : {}),
  };
  const plans = project.paintPlans ?? [];
  if (overlappingFace(plans, plan)) throw Error("Another paint plan already includes a selected part face.");
  estimatePaint(parsed, paintSurfaceArea(project, parsed.surface));
  const next = plans.some((previous) => previous.id === id)
    ? plans.map((previous) => previous.id === id ? plan : previous)
    : [...plans, plan];
  return { ...project, paintPlans: paintPlansSchema.parse(next) };
}

export function paintReviews(project: Project) {
  const plans = project.paintPlans ?? [];
  return plans.map((plan) => {
    try {
      const { surface, geometry } = plan;
      if (surface.kind === "modeled" && paintParts(project, surface.partIds)
        .some((piece, index) => geometrySignature(piece) !== geometry?.[index]))
        throw Error("Part geometry changed. Recheck the selected surfaces and save the paint plan to update quantities.");
      if (overlappingFace(plans, plan)) throw Error("This plan shares a part face with another paint plan. Resolve the overlap.");
      return { plan, estimate: estimatePaint(plan, paintSurfaceArea(project, surface)), issue: null };
    } catch (error) {
      return { plan, estimate: null, issue: error instanceof Error ? error.message : "Review the paint plan inputs." };
    }
  });
}

export function paintPurchaseSummary(reviews: ReturnType<typeof paintReviews>) {
  const totals = new Map<string, { label: string; product: string; gallons: number; canGallons: number }>();
  for (const { estimate } of reviews) {
    if (!estimate) continue;
    for (const [label, coat] of [["Primer", estimate.primer], ["Topcoat", estimate.topcoat]] as const) {
      if (!coat) continue;
      const key = JSON.stringify([label, coat.product, coat.canGallons]);
      const previous = totals.get(key);
      if (previous) previous.gallons += coat.gallons;
      else totals.set(key, { label, product: coat.product, gallons: coat.gallons, canGallons: coat.canGallons });
    }
  }
  return [...totals.values()].map((entry) => ({ ...entry, containers: canCount(entry.gallons, entry.canGallons) }));
}

export function paintCoatLine(label: string, coat: PaintCoat & { gallons: number }) {
  return `${label} · ${coat.product} · ${coat.coats} ${coat.coats === 1 ? "coat" : "coats"} at ${paintNumber.format(coat.coverage)} sq ft/gal · ${paintNumber.format(coat.gallons)} gal estimated` +
    (coat.recoatHours === undefined ? ". Check recoat time on the label." : `. Recorded recoat interval ${paintNumber.format(coat.recoatHours)} hr.`);
}

export function paintPurchaseLines(project: Project, reviews = paintReviews(project)) {
  return [
    ...paintPurchaseSummary(reviews).map(({ label, product, containers, canGallons }) =>
      `${label} · ${product} · ${containers} × ${paintNumber.format(canGallons)} gal containers (estimate)`),
    ...reviews.flatMap(({ plan, issue }) => issue ? [`${plan.name} · Quantity on hold. ${issue}`] : []),
  ];
}

export function paintGuideLines(project: Project) {
  const reviews = paintReviews(project);
  return reviews.length ? [
    paintPreparation,
    ...reviews.flatMap(({ plan, estimate, issue }) => {
      const { surface, name, allowance, excluded, notes } = plan;
      const source = surface.kind === "measured" ? "field measurement"
        : `${surface.partIds.map((id) => partLabel(project, id)).join(", ")} · local faces ${surface.faces.join(", ")}`;
      return [
        estimate
          ? `${name} · ${paintNumber.format(estimate.sqFt)} sq ft net · ${source} · ${paintNumber.format(excluded)} sq ft excluded · ${paintNumber.format(allowance)}% allowance.`
          : `${name} · ${issue}`,
        ...(estimate?.primer ? [paintCoatLine("Primer", estimate.primer)] : []),
        ...(estimate ? [paintCoatLine("Topcoat", estimate.topcoat)] : []),
        ...(notes ? [notes] : []),
      ];
    }),
    ...paintPurchaseLines(project, reviews),
  ] : [];
}
