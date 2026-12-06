import { guideReadingSteps } from "./guideReadingSteps";
import { inspectCutStock, pieceCutKerf } from "./cutStock";
import { cutStockLayout } from "./cutStockLayout";
import { bom, bounds } from "./engine";
import { formatPreciseInches } from "./measurement";
import { material, type Piece, type Project, type Step } from "./model";
import { formatCutDimensions, offcutCutRows } from "./offcutCutGuide";
import { ensurePartLabels } from "./partLabels";
import { plannedStockCutOrders, recordedStockCutOrderView } from "./plannedCutSources";
import { orientedStockSize } from "./stockAxes";
import { stockCutSequences, type StockCutAction } from "./stockCutSequence";
import { stockPreparationByStep } from "./stepStockPreparation";
import { fastenerActionsByStage, fastenerFinishStepId, timelineFasteners, type TimelineFastener } from "./timelineFasteners";
import { assemblyApproaches, placementReviewMessage } from "./assemblyApproaches";
import { paintCoatLine, paintReviews } from "./painting";
import type { PaintFace } from "./paintPlanSchema";
export { assemblyApproaches, placementPath, placementStart } from "./assemblyApproaches";

type Rectangle = StockCutAction["input"];
type StockVisual = {
  width: number;
  length: number;
  parts: (Rectangle & { label?: string; active?: boolean; offcut?: boolean })[];
  cut?: StockCutAction;
};

type TimelineAction = {
  title: string;
  detail?: string;
  notes?: string[];
};
type ActionContent = TimelineAction & (
  | { kind: "stock"; visual?: StockVisual }
  | { kind: "profile"; piece: Piece; validatedSource: boolean }
  | { kind: "place"; piece: Piece; benchPartIds?: readonly string[];
      path: ReturnType<typeof assemblyApproaches>[number]["path"] }
  | { kind: "instruction" }
  | { kind: "paint"; partIds: readonly string[]; faces: readonly PaintFace[]; coats: number; color: string }
  | TimelineFastener
);
export type BuildTimelineAction = ActionContent & { stageId: string; installedCount: number };
type BuildStage = Pick<Step, "id" | "title" | "notes"> & { first: number; count: number };

export function buildTimeline(input: Project) {
  const project = ensurePartLabels(input);
  const active = project.pieces.filter(({ offcut }) => !offcut);
  const labels = new Map(project.partLabels.map(({ partId, label }) => [partId, label]));
  const rows = bom(project);
  const sequences = stockCutSequences(project, rows);
  const inspection = inspectCutStock(project);
  const planned = plannedStockCutOrders(project, inspection);
  const recorded = (project.recordedStockCutOrders ?? []).map(recordedStockCutOrderView);
  const offcuts = offcutCutRows(project, inspection, planned);
  const stockByStep = stockPreparationByStep(project, rows, sequences, inspection, planned, offcuts);
  const sourceStepIds = new Set([...planned, ...recorded].flatMap(({ stepIds }) => stepIds));
  const activeStepIds = new Set(active.map(({ stepId }) => stepId));
  const steps = project.steps.filter(({ id }) => !sourceStepIds.has(id) || activeStepIds.has(id));
  const stepsById = new Map(steps.map((step, index) => [step.id, index]));
  const looseId = "timeline-unassigned";
  const stepFor = (piece: Piece) => stepsById.has(piece.stepId) ? piece.stepId : looseId;
  const members = new Map<string, Piece[]>();
  const partStages = new Map<string, string>();
  for (const piece of active) {
    const stage = stepFor(piece);
    partStages.set(piece.id, stage);
    const group = members.get(stage) ?? [];
    group.push(piece);
    members.set(stage, group);
  }
  const firstUse = (ids: readonly string[]) => {
    let first = looseId;
    let earliest = Infinity;
    for (const id of ids) {
      const stage = partStages.get(id);
      const index = stage === undefined ? undefined : stepsById.get(stage);
      if (index !== undefined && index < earliest) {
        earliest = index;
        first = stage!;
      }
    }
    return first;
  };
  const stock = new Map<string, ActionContent[]>();
  const addStock = (stage: string, action: ActionContent) => {
    const group = stock.get(stage) ?? [];
    group.push(action);
    stock.set(stage, group);
  };

  for (const group of sequences.values()) {
    for (const sequence of group) {
      const stage = firstUse(sequence.partIds);
      const { width, length, kept, leftovers, materialId } = sequence.layout;
      const source = `${material(materialId).name} · ${sequence.title} · ${sequence.source}`;
      if (sequence.review) {
        addStock(stage, { kind: "stock", title: "Review the stock layout", detail: source, notes: [sequence.review] });
        continue;
      }
      sequence.actions.forEach((cut, index) => {
        const last = index === sequence.actions.length - 1;
        addStock(stage, {
          kind: "stock",
          title: sequence.steps[index],
          detail: source,
          notes: last ? [
            ...(sequence.remnants.length ? [`Set aside serviceable remnants · ${sequence.remnants.join(", ")}.`] : []),
            ...sequence.followUp,
          ] : undefined,
          visual: {
            width, length, cut,
            parts: [
              ...kept.map((piece) => ({ ...piece, label: labels.get(piece.id), active: cut.partIds.includes(piece.id) })),
              ...leftovers.map((piece) => ({ ...piece, offcut: true })),
            ],
          },
        });
      });
    }
  }

  const sourceOrders = new Map([...recorded, ...planned].map((order) => [order.sourceId, order]));
  const sourcesWithOffcutOrder = new Set(project.history.flatMap(({ offcutCut }) =>
    offcutCut && !offcutCut.releasedAt ? [offcutCut.sourceId] : []));
  for (const [sourceId, group] of inspection.groups) {
    if (!group.some(({ offcut }) => !offcut)) continue;
    const order = sourceOrders.get(sourceId);
    if (!order && sourcesWithOffcutOrder.has(sourceId)) continue;
    const stage = firstUse(group.map(({ id }) => id));
    const layout = cutStockLayout(project, sourceId, inspection);
    const detail = [
      order?.title ?? material(group[0].material).name,
      order?.size ?? (layout.length && layout.width && layout.thickness
        ? formatCutDimensions([layout.thickness, layout.width, layout.length]) : undefined),
      order?.bladeAllowance,
    ].filter(Boolean).join(" · ");
    if (order?.issue || layout.state === "invalid" || layout.state === "missing") {
      addStock(stage, { kind: "stock", title: "Review the saved stock source", detail, notes: order?.issue ? [order.issue] : layout.issues });
      continue;
    }
    const width = layout.width, length = layout.length;
    const diagram = width && length && layout.state === "planar" ? { width, length } : undefined;
    if (!order) {
      addStock(stage, {
        kind: "stock",
        title: "Check the saved blank layout",
        detail,
        notes: ["Match the labels to your stock and confirm the cut order at the bench.", ...layout.issues],
        visual: diagram && { ...diagram, parts: layout.regions },
      });
      continue;
    }
    order.steps.forEach((title) => {
      const named = new Set(title.match(/\b[PO]\d+\b/g));
      addStock(stage, {
        kind: "stock",
        title,
        detail,
        notes: [order.status, order.review, ...layout.issues].filter((line): line is string => !!line),
        visual: diagram && { ...diagram, parts: layout.regions.map((piece) => ({ ...piece, active: named.has(piece.label) })) },
      });
    });
  }

  const offcutStages = new Map<number, string>();
  for (const { id } of steps) {
    for (const row of stockByStep.get(id) ?? []) {
      for (const number of row.offcutOperations) {
        if (!offcutStages.has(number)) offcutStages.set(number, id);
      }
    }
  }
  const history = new Map(project.history.map(({ id, offcutCut }) => [id, offcutCut]));
  offcuts.forEach((row, index) => {
    const record = history.get(row.id);
    if (!record) return;
    const stage = offcutStages.get(index + 1) ?? partStages.get(record.targetId);
    if (stage === undefined) return;
    const detail = `Offcut operation ${index + 1} · ${row.title} · ${row.inputSize}`;
    if (row.issues.length) {
      addStock(stage, { kind: "stock", title: "Review the offcut operation", detail, notes: row.issues });
      return;
    }
    const piece = inspection.groups.get(record.sourceId)?.[0];
    const kerf = piece ? pieceCutKerf(piece) : 0;
    const [, width, length] = record.inputSize;
    let stockWidth = width;
    let stockLength = length;
    const notes = [
      ...(row.completedAt ? [`Cuts marked complete · ${row.completedAt.slice(0, 10)}.`] : []),
      ...(row.remnants.length ? [`Label and set aside ${row.remnants.join(", ")}.`] : []),
      ...row.remnantHandoffs,
    ];
    if (row.measurement || !row.cuts.length) {
      addStock(stage, {
        kind: "stock",
        title: row.measurement ?? row.title,
        detail,
        notes,
      });
    }
    record.cuts.forEach(({ kind, size }, cutIndex) => {
      const axis = kind === "crosscut" ? "length" : "width";
      const cut: StockCutAction = {
        axis, size, kerf, whole: false, partIds: [record.targetId],
        input: { x: 0, y: 0, width: stockWidth, length: stockLength },
      };
      if (axis === "length") stockLength = size;
      else stockWidth = size;
      addStock(stage, {
        kind: "stock",
        title: row.cuts[cutIndex],
        detail,
        notes: cutIndex === record.cuts.length - 1 ? notes : undefined,
        visual: {
          length, width, cut,
          parts: [{ x: 0, y: 0, width: stockWidth, length: stockLength, label: labels.get(record.targetId), active: true }],
        },
      });
    });
  });

  for (const row of rows) {
    for (const oversized of row.oversizedParts) {
      addStock(firstUse([oversized.id]), {
        kind: "stock",
        title: `Review stock size for ${labels.get(oversized.id) ?? material(row.id).name}`,
        detail: "This blank exceeds the selected stock size.",
      });
    }
  }

  const placed: Piece[] = [];
  const actions: BuildTimelineAction[] = [];
  const stages: BuildStage[] = [];
  const ordered: Pick<Step, "id" | "title" | "notes" | "generated">[] = [...steps, ...(members.has(looseId) ? [{ id: looseId, title: "Place remaining parts", notes: "" }] : [])];
  const placementOrder = ordered.flatMap(({ id }) => members.get(id) ?? []);
  const approaches = new Map(assemblyApproaches(project, placementOrder).map((row) => [row.piece.id, row]));
  const fastening = timelineFasteners(project, placementOrder, labels);
  const reading = guideReadingSteps(project, fastenerActionsByStage(placementOrder, fastening, ordered));
  const presentation = new Map(reading.steps.map((step) => [step.id, step]));
  const finalPlaced = placementOrder.at(-1);
  const finishStageId = fastenerFinishStepId(ordered, finalPlaced && stepFor(finalPlaced));
  const paint = ordered.some(({ generated }) => generated?.kind === "painting") ? paintReviews(project) : [];
  for (const original of ordered) {
    if (reading.redirects.has(original.id)) continue;
    const stage = presentation.get(original.id) ?? original;
    const first = actions.length;
    const append = (action: ActionContent) => actions.push({ ...action, stageId: stage.id, installedCount: placed.length });
    for (const action of stock.get(stage.id) ?? []) append(action);
    for (const piece of members.get(stage.id) ?? []) {
      const label = labels.get(piece.id);
      if (piece.cutPlanes.length || piece.roundOpenings?.length || piece.rectangularOpenings?.length) {
        append({
          kind: "profile", title: `Shape ${label} · ${piece.name}`, piece,
          validatedSource: !!piece.cutStock && inspection.valid.has(piece.cutStock.id),
        });
      }
      const { path, benchPartIds } = approaches.get(piece.id)!;
      const review = placementReviewMessage(path);
      append({
        kind: "place", title: `Place ${label} · ${piece.name}`, piece,
        detail: `${formatCutDimensions(orientedStockSize(piece))} · ${material(piece.material).name}`,
        path, benchPartIds,
        notes: review ? [review] : undefined,
      });
      placed.push(piece);
      for (const action of fastening.afterPart.get(piece.id) ?? []) append(action);
    }
    if (stage.id === finishStageId) for (const action of fastening.finish) append(action);
    if (stage.generated?.kind === "painting") for (const { plan, estimate, issue } of paint) {
      if (!estimate || plan.surface.kind === "measured") {
        append({ kind: "instruction", title: plan.name, detail: issue ?? "Field-measured coverage",
          notes: estimate ? [
            ...(estimate.primer ? [paintCoatLine("Primer", estimate.primer)] : []),
            paintCoatLine("Topcoat", estimate.topcoat),
          ] : undefined });
        continue;
      }
      const { partIds, faces } = plan.surface;
      if (estimate.primer) append({
        kind: "paint", title: `Prime · ${plan.name}`, detail: paintCoatLine("Primer", estimate.primer),
        partIds, faces, coats: estimate.primer.coats, color: "#d6d5c6",
      });
      append({
        kind: "paint", title: `Paint · ${plan.name}`, detail: paintCoatLine("Topcoat", estimate.topcoat),
        partIds, faces, coats: estimate.topcoat.coats, color: "#337787",
      });
    }
    if (first === actions.length || stage.generated?.kind === "painting" && !paint.length)
      append({ kind: "instruction", title: stage.title, detail: stage.notes });
    stages.push({ id: stage.id, title: stage.title, notes: stage.notes, first, count: actions.length - first });
  }
  const firstObstruction = actions.findIndex((action) => action.kind === "place" && !!action.path.obstruction);
  return { actions, stages, placed, labels, firstObstruction, stepRedirects: reading.redirects };
}

export function placementCoordinates(piece: Piece) {
  const { min } = bounds(piece);
  const format = (n: number) => formatPreciseInches(Math.abs(n) < 0.0005 ? 0 : n);
  return {
    position: piece.position.map(format).join(", "),
    height: format(min[1]),
    rotation: piece.rotation.map((r) => `${Math.round(r * 1800 / Math.PI) / 10}°`).join(", "),
  };
}
