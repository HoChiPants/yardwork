import { pilotWorksheet, type PilotWorksheet } from "./fastenerWorksheet";
import { reviewDriverAccess } from "./fastenerAccess";
import { getWoodFastenerProduct } from "./fastenerProducts";
import { fastenerReviews, qualifiedFastenerLabel } from "./fastenings";
import { formatPreciseInches } from "./measurement";
import type { Piece, Project, Step, V3 } from "./model";

export type TimelineFastener = {
  kind: "fastener";
  operation: "drill" | "drive" | "fill" | "review";
  planLabel: string;
  title: string;
  detail: string;
  notes: string[];
  worksheet?: PilotWorksheet;
  hold?: string;
  benchAccess?: string;
  hardwareName?: string;
  visual?: { parts: [Piece, Piece]; entry: V3; tip?: V3; diameter?: number };
};

export function timelineFasteners(project: Project, orderedParts: readonly Piece[], labels: ReadonlyMap<string, string>) {
  const result = new Map<string, TimelineFastener[]>();
  const finish: TimelineFastener[] = [];
  if (!project.fastenerPlans.length) return { afterPart: result, finish };
  const reviews = fastenerReviews(project);
  const access = new Map(reviewDriverAccess(project, reviews).map(({ review, locations }) =>
    [review.plan.id, new Map(locations.map((location) => [location.id, location]))]));
  const partIndex = new Map(orderedParts.map((piece, index) => [piece.id, index]));
  for (const review of reviews) {
    const { plan } = review;
    const headIndex = partIndex.get(plan.head.pieceId);
    const receiverIndex = partIndex.get(plan.receiver.pieceId);
    if (headIndex === undefined || receiverIndex === undefined) continue;
    const head = orderedParts[headIndex];
    const receiver = orderedParts[receiverIndex];
    const after = orderedParts[Math.max(headIndex, receiverIndex)].id;
    const actions = result.get(after) ?? [];
    result.set(after, actions);
    const product = getWoodFastenerProduct(plan.productId);
    const caption = (part: Piece) => [labels.get(part.id), part.name].filter(Boolean).join(" · ");
    const detail = `${caption(head)} → ${caption(receiver)} · ${product?.name ?? plan.productId}${product ? ` · ${product.drive}` : ""}`;
    const located = review.locations.filter((item) => item.includedInDemand &&
      item.state !== "stale" && item.state !== "conflict" && item.entranceWorld && item.driveWorld);
    const inUse = access.get(plan.id);
    const hasHold = located.some(({ location }) => {
      const state = inUse?.get(location.id)?.state;
      return state === "blocked" || state === "within-stage";
    });
    const underside = located.some(({ entranceWorld, driveWorld }) =>
      entranceWorld![1] <= 1e-6 && driveWorld![1] > 1e-6);
    const beforeSetDown = "Dry-fit and clamp the parts with the underside accessible on the bench. Drill and drive before setting the assembly down.";
    const pilot = plan.measurements;
    const pilotRecorded = located.length > 0 && located.every(({ pathDimensions }) =>
      pathDimensions?.pilotDiameter != null && pathDimensions.pilotDepth != null);
    const recess = plan.measurements.filledCountersink;
    const firstPilot = located.find((item) => item.state === "path-reviewed" &&
      item.pathDimensions?.pilotDiameter && item.pathDimensions.pilotDepth);
    if (located.length) actions.push({
      kind: "fastener", operation: "drill", planLabel: plan.label,
      title: `Drill pilot holes · ${plan.label}`,
      detail, worksheet: pilotWorksheet(head, plan, located),
      hardwareName: product?.name ?? plan.productId,
      visual: firstPilot && !hasHold && pilotRecorded ? {
        parts: [head, receiver], entry: firstPilot.entranceWorld!,
        tip: firstPilot.entranceWorld!.map((coordinate, axis) =>
          coordinate + firstPilot.driveWorld![axis] * firstPilot.pathDimensions!.pilotDepth!) as V3,
        diameter: firstPilot.pathDimensions!.pilotDiameter!,
      } : undefined,
      benchAccess: underside ? beforeSetDown : undefined,
      hold: hasHold ? "Resolve the blocked tool approach and fastening order before drilling."
        : !pilotRecorded ? "Pilot diameter and depth are pending. Confirm the bit and depth on matching scrap before drilling." : undefined,
      notes: [
        `Dry-fit and clamp before transferring ${located.length} labeled marks from the worksheet.`,
        ...(underside ? [beforeSetDown] : []),
        ...(pilotRecorded ? [`Confirm the saved pilot setup on scrap · ${formatPreciseInches(pilot.pilotDiameter!)} diameter · ${formatPreciseInches(pilot.pilotDepth!)} to the deepest drill tip.`] : []),
        ...(recess ? [located.every(({ recess }) => recess)
          ? `After the pilots, check and cut the saved recess · ${formatPreciseInches(recess.diameter!)} opening · ${formatPreciseInches(recess.depth!)} maximum cut depth.`
          : "For a hidden head, confirm the recess opening and depth on scrap before cutting it."] : []),
      ],
    });
    for (const item of located) {
      const approach = inUse?.get(item.location.id);
      const blocked = approach?.state === "blocked" || approach?.state === "within-stage";
      const tip = item.state === "path-reviewed" && !blocked ? item.tipWorld ?? undefined : undefined;
      const notes = [
        "Drive after drilling the checked pilots and any chosen recess. Inspect the joint for seating and tip clearance.",
        ...(!tip ? ["Confirm the seated screw reach and tool access before driving."] : []),
        ...(underside && item.entranceWorld![1] <= 1e-6 ? [beforeSetDown] : []),
        ...(approach && approach.state !== "clear" ? [approach.detail] : []),
      ];
      actions.push({
        kind: "fastener", operation: "drive", planLabel: plan.label,
        title: `${blocked ? "Hold screw drive" : "Drive screw"} · ${qualifiedFastenerLabel(plan, item.location)}`,
        detail, notes,
        visual: { parts: [head, receiver], entry: item.entranceWorld!, tip, diameter: product?.nominalHeadDiameter },
      });
    }

    if (recess && located.length) finish.push({
      kind: "fastener", operation: "fill", planLabel: plan.label,
      title: `Fill recessed screw heads · ${plan.label}`, detail,
      notes: ["After the screws are driven, inspect the joints and confirm each head is below the surface. Apply compatible wood filler, let it cure, and sand flush before painting or finishing.",
        ...(!located.every(({ recess }) => recess) ? ["The recess measurements are pending. Complete the seating and recess checks before filling."] : [])],
    });
    const unlocated = review.locations.length - located.length;
    if (unlocated || !review.locations.length) actions.push({
      kind: "fastener", operation: "review", planLabel: plan.label,
      title: `Review screw plan ${plan.label}`,
      detail,
      notes: [unlocated
        ? `${unlocated} pending or excluded ${unlocated === 1 ? "location needs" : "locations need"} review before drilling.`
        : "This plan has no screw locations yet."],
    });
  }
  return { afterPart: result, finish };
}

export function fastenerFinishStepId(steps: readonly Pick<Step, "id" | "generated">[], lastPartStepId?: string) {
  const afterPlacement = steps.slice(steps.findIndex(({ id }) => id === lastPartStepId) + 1);
  return afterPlacement.find(({ generated }) => generated?.kind === "painting" ||
    generated?.kind === "project-finish")?.id ?? steps.at(-1)?.id;
}

export function fastenerActionsByStage(
  parts: readonly Piece[],
  { afterPart, finish }: ReturnType<typeof timelineFasteners>,
  steps: readonly Pick<Step, "id" | "generated">[],
) {
  const rows = new Map<string, TimelineFastener[]>();
  const add = (id: string, actions: TimelineFastener[]) => {
    if (actions.length) rows.set(id, [...rows.get(id) ?? [], ...actions]);
  };
  for (const { id, stepId } of parts) add(stepId, afterPart.get(id) ?? []);
  const finishStepId = fastenerFinishStepId(steps, parts.at(-1)?.stepId);
  if (finishStepId) add(finishStepId, finish);
  return rows;
}

export function fastenerStepsByStage(project: Project) {
  if (!project.fastenerPlans.length) return new Map<string, TimelineFastener[]>();
  const order = new Map(project.steps.map(({ id }, index) => [id, index]));
  const labels = new Map(project.partLabels.map(({ partId, label }) => [partId, label]));
  const parts = project.pieces.filter(({ offcut }) => !offcut).sort((a, b) =>
    (order.get(a.stepId) ?? order.size) - (order.get(b.stepId) ?? order.size));
  return fastenerActionsByStage(parts, timelineFasteners(project, parts, labels), project.steps);
}

/** Guide pages combine repeated drive notes while timeline playback keeps the individual locations. */
export function fastenerGuideActions(actions: readonly TimelineFastener[] = []) {
  const drives = new Map<string, TimelineFastener>();
  return actions.flatMap((action) => {
    if (action.operation !== "drive") return [action];
    const previous = drives.get(action.planLabel);
    if (previous) {
      for (const note of action.notes) if (!previous.notes.includes(note)) previous.notes.push(note);
      if (action.title.startsWith("Hold")) previous.title = `Resolve screw access · ${action.planLabel}`;
      return [];
    }
    const combined = { ...action, notes: [...action.notes], title: action.title.startsWith("Hold")
      ? `Resolve screw access · ${action.planLabel}` : `Drive screws · ${action.planLabel}` };
    drives.set(action.planLabel, combined);
    return [combined];
  });
}

export function fastenerStepMarkdown(actions: readonly TimelineFastener[] = []) {
  return fastenerGuideActions(actions).map(({ title, detail, notes, worksheet, hold }) => {
    const caption = detail.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}\[\]<>|#]/g, "\\$&");
    const text = [`**${title}** · ${caption}`, ...(hold ? [`- **Before drilling** · ${hold}`] : []), ...notes.map((note) => `- ${note}`)].join("\n");
    if (!worksheet?.rows.length) return text;
    const table = [
      ["Mark", ...worksheet.columns],
      Array<string>(1 + worksheet.columns.length).fill("---"),
      ...worksheet.rows.map(({ label, values }) => [label, ...values]),
    ].map((cells) => `| ${cells.join(" | ")} |`).join("\n");
    return `${text}\n\n${worksheet.basis}\n\n${table}`;
  }).join("\n\n");
}
