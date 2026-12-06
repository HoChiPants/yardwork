import { AI_CLIENT_TIMEOUT_MS } from "./aiTiming";
import { assemblyStages } from "./assemblyStages";
import { beamResizeObstructions, beamSizingDemandLine, beamSizingRequest, beamSizingScope, beamSizingSource, compareBearingBeamSizes, previewBearingBeamSize } from "./beamSizing";
import { answerBuildQuestion, buildQuestion } from "./buildQuestions";
import { cabinetGridChat, previewCabinetGrid, type CabinetGridInput } from "./cabinetGrid";
import { coopHatchPlacementRequest } from "./coopPlanning";
import { answerConnectionQuestion, connectionQuestion } from "./connectionQuestions";
import { compoundIdeaRequest } from "./compositeIdea";
import { bounds, validate, type Finding } from "./engine";
import { generateBuildGuide, guideIsCurrent } from "./guide";
import { floorCenterBeamExample, floorCenterBeamRequest, floorCenterBeamScope, previewFloorCenterBeam } from "./floorCenterBeamPreview";
import { concreteBaseComparisonRequest, concreteBaseRequest, concreteBaseScope, cpt44BaseScope, previewConcretePostBase } from "./floorConcreteBasePreview";
import { concretePostBases, concretePostBaseForMaterial } from "./concretePostBaseReference";
import { concreteStandoffMatches, concreteStandoffObstruction } from "./concretePostStandoff";
import { floorLoadPathAnalyses } from "./floorLoadPaths";
import { floorJoistReference } from "./floorJoistReference";
import { interiorLedgerLines } from "./interiorLedgerChecks";
import {
  interiorLedgerPreviewExample, interiorLedgerPreviewRequest, interiorLedgerPreviewScope, interiorLedgerRevisionSource, interiorLedgerTrialFit,
  previewInteriorLedger, type InteriorLedgerTrial,
} from "./interiorLedgerPreview";
import { concretePostBaseListing, screenConcreteBaseWind, screenSignedConcreteBaseWind } from "./floorPostBases";
import { postWindDescription, type PostWindDemand } from "./postConnectionWind";
import { floorReceiverLoadSummary, floorReceiverLoadTitle, floorReceiverSupportLines } from "./floorReceiverLoads";
import { framedWallRequest, type FramedWallDimensions } from "./framedWallRequest";
import { dimensionPairs, namedMeasurement, normalizeIdeaText, resolveDimensionUnitReply } from "./ideaEdits";
import { bindingPlan, bindingToken, previewIdeaRevision } from "./ideaBindings";
import { uid, type ModuleRecipe, type Piece, type Project, type Section, type V3 } from "./model";
import { formatPreciseInches, formatStockLength } from "./measurement";
import { inverseRotation, rotate } from "./spatial";
import { ensurePartLabels, partLabel } from "./partLabels";
import { partitionBackingScope, previewPartitionFloorBacking } from "./partitionFloorBacking";
import { floorNailPlanLines } from "./partitionFloorFastening";
import { trialFloorNailLayout, type FloorNailLayout } from "./partitionFloorFasteningSchema";
import { partitionIrcSource } from "./partitionFraming";
import { ideaPlanSchema, localIdeaPlan, plannerRequestSchema, previewIdeaPlan, workspacePlanningResult, type IdeaPlan } from "./planning";
import { previewProposalStock, proposalStockRequest } from "./proposalStock";
import { planStockCutLayouts } from "./recordStockCutLayout";
import { reviewWallTrace, wallTraceFromDimensions } from "./wallTrace";
import { applyWorkspaceCommand, exactWorkspacePositions, parseWorkspaceCommand, requestWorkspaceCommand, restoreWorkspacePlacements, workspaceBearingMove, workspaceMoveOffset } from "./workspaceChat";
import type { WorkspaceChat, WorkspaceCommand } from "./workspaceChatSchema";
import { plannerReferenceSchema, type PlannerImage, type PlannerReference } from "./plannerImages";
import { browserWorkshop, workshopRequest } from "./workshopTransport";
import { frameWorkZone, workshopZoneRequest, workZoneDimensions } from "./workshopZone";
import { planShelfFasteners } from "./shelfFastening";
import { shelfNeighbors } from "./modelMeasurements";
import { binShelfFitText, shelfDeckElevations, shelfRailBearing } from "./binShelving";
import { reviewWoodSupport } from "./woodSupport";
import { movingSections } from "./sectionAttachments";
import { reconcileSections, transformSection } from "./sections";
import type { ShelfBins } from "./recipeSchemas";
import { isPressureTreated } from "./treatedWood";
import { proposalMotionChanges } from "./motionImpact";
import { proposalRevisionChanges, proposalStructuralReview } from "./proposalStructure";
import { answerBackingBlockLoads, answerBackingNails, answerPartitionMethods, answerStructuralReview, partitionQuestionPanels, partitionReviewText, structuralReviewRequest } from "./structuralReview";
import { reviewWorkshopBuild } from "./workshopBuildReview";
import { toolChecklist } from "./tools";
import { toolOnHand, type WorkshopTools } from "./workshopTools";

export type WorkshopTarget = { bindingId: string; entryIds?: string[] };
type PartReference = Pick<Piece, "id" | "assembly" | "designRole" | "name">;
type PlacementRestore = { part: PartReference; position: V3 };
type PartEdit = { command: WorkspaceCommand; parts: PartReference[]; addedId?: string } | { placements: PlacementRestore[] };

export type WorkshopProposal = {
  project: Project;
  title: string;
  plan?: IdeaPlan;
  cabinetGrid?: CabinetGridInput;
  focusAfterApply?: string[];
  shelfDimensionChanges?: string;
  wall?: FramedWallDimensions;
  bindingId?: string;
  sectionIds?: string[];
  requiresRebuild?: boolean;
  fasteningNote?: string;
  planBlock?: string;
  blocked?: string;
  editedParts?: PartEdit[];
  replannedPartIds?: string[];
  frameAdded?: boolean;
  stockReviewed?: boolean;
  showBuildImpact?: boolean;
  beamResizeIds?: string[];
  centerBeamIds?: string[];
  interiorLedgerSites?: InteriorLedgerTrial[];
  concreteBaseSites?: { baseId: string; postId: string; wind?: PostWindDemand }[];
  structuralReview?: ReturnType<typeof proposalStructuralReview>;
  buildReview?: ReturnType<typeof reviewWorkshopBuild>;
};

export type WorkshopAnswer = { kind: "build"; value: ReturnType<typeof answerBuildQuestion> } |
  { kind: "connection"; value: ReturnType<typeof answerConnectionQuestion> } |
  { kind: "cabinet-grid"; value: CabinetGridInput };

export function sameWorkshopSource(source: Project, current: Project) {
  return source === current || (Object.keys(source) as (keyof Project)[]).every((key) =>
    key === "workspaceChats" || source[key] === current[key]) &&
    Object.keys(current).every((key) => key === "workspaceChats" || Object.hasOwn(source, key));
}

type Turn = {
  text: string;
  project?: never;
  proposal?: WorkshopProposal;
  selected?: string[];
  answer?: WorkshopAnswer;
  pendingRequest?: string;
};
function planText(plan: IdeaPlan) {
  return [
    plan.summary,
    ...plan.assumptions,
    ...plan.questions,
    ...(plan.pendingPlacement?.map(({ question }) => question) ?? []),
  ].join("\n\n");
}

function proposalPartIds(source: Project, proposal: WorkshopProposal) {
  const original = new Map(source.pieces.map((piece) => [piece.id, piece]));
  return new Set(proposal.project.pieces.filter((part) => {
    const before = original.get(part.id);
    return !part.offcut && (!before || before.offcut || before.material !== part.material || before.size.some((size, i) => size !== part.size[i]) ||
      before.position.some((position, i) => position !== part.position[i]) ||
      before.rotation.some((rotation, i) => rotation !== part.rotation[i]) ||
      JSON.stringify([before.cutPlanes, before.roundOpenings, before.rectangularOpenings]) !==
        JSON.stringify([part.cutPlanes, part.roundOpenings, part.rectangularOpenings]));
  }).map(({ id }) => id));
}

function guideForReview(project: Project) {
  try {
    return { project: guideIsCurrent(project) ? project : generateBuildGuide(project) };
  } catch (error) {
    return { project, error: error instanceof Error ? error.message : "The build guide could not be generated." };
  }
}

function worsenedFit(before: readonly Finding[], after: readonly Finding[], id: "work-zone" | "collision") {
  const current = after.find((finding) => finding.id === id);
  if (!current) return false;
  const prior = before.find((finding) => finding.id === id);
  if (!prior) return true;
  const priorIds = new Set(prior.pieceIds);
  return (current.affectedCount ?? 0) > (prior.affectedCount ?? 0) ||
    current.pieceIds?.some((pieceId) => !priorIds.has(pieceId));
}

function assessProposal(source: Project, proposal: WorkshopProposal, previous: readonly Finding[] = validate(ensurePartLabels(source))) {
  const before = guideForReview(ensurePartLabels(source));
  const candidate = guideForReview(ensurePartLabels(reconcileSections(proposal.project)));
  const { project } = candidate;
  const proposed = validate(project);
  const outside = worsenedFit(previous, proposed, "work-zone");
  const collision = worsenedFit(previous, proposed, "collision");
  const beams = [...proposal.beamResizeIds ?? [], ...proposal.centerBeamIds ?? []];
  const beamObstruction = beams.length ? beamResizeObstructions(project, beams) : undefined;
  const ledgerObstruction = proposal.interiorLedgerSites?.map((site) => interiorLedgerTrialFit(project, site)).find(Boolean);
  const detachedBase = proposal.concreteBaseSites?.some(({ baseId, postId }) => {
    const base = project.pieces.find(({ id }) => id === baseId), post = project.pieces.find(({ id }) => id === postId);
    return !base || !post || !concreteStandoffMatches(base, post) || !!concreteStandoffObstruction(project, base);
  });
  const blocked = proposal.planBlock ?? (outside ? "Some parts extend beyond the work zone. Adjust the dimensions or position first."
    : detachedBase ? "Restore the full post contact and the concrete datum at the new base before applying."
      : beamObstruction ?? ledgerObstruction ?? (collision ? "The edit adds overlapping parts. Adjust their positions before applying." : undefined));
  const structuralReview = proposalStructuralReview(proposalRevisionChanges(source, project), previous, proposed);
  if (proposal.centerBeamIds?.length || proposal.concreteBaseSites?.length || proposal.interiorLedgerSites?.length)
    structuralReview.requiresReview = true;
  const buildReview = reviewWorkshopBuild(before.project, project, previous, proposed, structuralReview, candidate.error);
  return { ...proposal, project, blocked, structuralReview, buildReview };
}

export function restoreWorkshopProposal(source: Project, saved: WorkshopProposal) {
  return assessProposal(source, saved);
}

export function cabinetGridProposal(source: Project, input: CabinetGridInput) {
  const grid = previewCabinetGrid(source, input);
  const proposal = assessProposal(source, { project: grid.project, title: "Cabinet grid", cabinetGrid: input,
    sectionIds: grid.project.sections.slice(source.sections.length).map(({ id }) => id) });
  return { proposal, text: `${input.columns} columns × ${input.rows} rows. ${grid.doors} doors and ${grid.drawers} drawers. Check how the boxes join and anchor before building.` };
}

export function partitionBackingTurn(project: Project, proposal: WorkshopProposal | undefined, sectionId?: string | null,
  label?: string, input?: Partial<FloorNailLayout>): Turn {
  const source = proposal?.project ?? project;
  const { panels } = partitionQuestionPanels(source, sectionId, label);
  if (panels.length !== 1) return { text: "Choose one modeled interior partition. Ask to preview bottom plate blocking for a part label from that wall." };
  const review = panels[0];
  const layout = { ...(review.section.partitionFloorFastening?.input ?? trialFloorNailLayout), ...input };
  const result = previewPartitionFloorBacking(source, review, layout);
  if (!result.project) return { text: result.detail };
  const title = "Bottom plate backing";
  const next = assessProposal(project, { ...proposal, title: proposal?.title ?? title, project: result.project, stockReviewed: true });
  const part = (id: string) => partLabel(next.project, id);
  return { text: result.detail, proposal: next, selected: result.blocks.map(({ blockId }) => blockId),
    answer: { kind: "build", value: { title, detail: result.fit.detail,
      rows: [...result.blocks.map(({ blockId, joistIds, source: stock, length }) => ({
        id: blockId, title: `${part(blockId)} · Backing between ${joistIds.map(part).join(" and ")}`,
        detail: `Square cut to ${Number(length.toFixed(5))} in. ${stock ? `Cut from ${part(stock)}. ` : ""}Review the two block-to-joist attachments.`,
        link: { label: "Select block and joists", action: { kind: "proposal-members" as const, memberIds: [blockId, ...joistIds] } },
      })), { id: "row", title: "Rechecked nail row", detail: floorNailPlanLines(next.project, result.fit, layout).join(" ") },
        ...next.structuralReview?.rows ?? []],
      scope: partitionBackingScope, sources: [{ label: "2021 IRC Table R602.3(1), item 15", url: partitionIrcSource }] } } };
}

function resolvePart(project: Project, reference: PartReference) {
  if (project.pieces.some(({ id }) => id === reference.id)) return reference.id;
  const matching = project.pieces.filter((part) => !part.offcut && part.assembly === reference.assembly &&
    (reference.designRole ? part.designRole === reference.designRole : part.name === reference.name));
  if (matching.length !== 1) throw Error(`I couldn't carry the previous edit to ${reference.name}. Apply that edit first or discard the proposal before rebuilding.`);
  return matching[0].id;
}

function replayPartEdits(project: Project, edits: readonly PartEdit[] = []) {
  let next = ensurePartLabels(project);
  for (const edit of edits) {
    if ("placements" in edit) {
      next = restoreWorkspacePlacements(next, edit.placements.map(({ part, position }) => ({ id: resolvePart(next, part), position })));
    } else {
      const selected = edit.parts.map((part) => resolvePart(next, part));
      next = applyWorkspaceCommand(next, edit.command, selected, undefined, edit.addedId).project;
    }
  }
  return next;
}

export function restorableProposalPlacements(source: Project, candidate: Project, selected: readonly string[]): PlacementRestore[] {
  const selectedIds = new Set(selected);
  const positions = new Map(source.pieces.filter(({ id, offcut }) => !offcut && selectedIds.has(id)).map(({ id, position }) => [id, position]));
  return candidate.pieces.flatMap((part) => {
    const position = positions.get(part.id);
    return !part.offcut && position?.some((value, i) => value !== part.position[i]) ? [{ part, position }] : [];
  });
}

function restoreProposalPlacements(project: Project, proposal: WorkshopProposal | undefined, selected: readonly string[]): Turn {
  if (!proposal) return { text: "Open a proposal before restoring part placements." };
  const placements = restorableProposalPlacements(project, proposal.project, selected);
  if (!placements.length) return { proposal, text: "Select parts that have moved from their current workshop positions." };
  let restored: Project;
  try {
    restored = restoreWorkspacePlacements(proposal.project, placements.map(({ part, position }) => ({ id: part.id, position })));
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return { proposal, text: `Could not restore the selected placements. ${error.message}` };
  }
  const next = assessProposal(project, { ...proposal, project: restored, editedParts: [...proposal.editedParts ?? [], { placements }] });
  const labels = placements.map(({ part }) => partLabel(restored, part.id));
  return { proposal: next, text: `Restored the workshop positions for ${labels.length > 4 ? `${labels.length} parts` : labels.join(", ")} and reran the structural checks.` };
}

function proposeWall(project: Project, wall: FramedWallDimensions, previous?: WorkshopProposal): Turn {
  if (previous?.frameAdded || previous?.stockReviewed || previous?.beamResizeIds?.length || previous?.centerBeamIds?.length ||
    previous?.concreteBaseSites?.length || previous?.interiorLedgerSites?.length || previous?.plan)
    throw Error("Apply the current proposal before regenerating a wall so the existing edits are kept.");
  const base = previous ? { ...project, workZone: previous.project.workZone } : project;
  const review = reviewWallTrace(base, wallTraceFromDimensions(base, wall));
  const sectionIds = review.candidate.sections.filter(({ id }) => !project.sections.some((section) => section.id === id)).map(({ id }) => id);
  const proposal = assessProposal(project, {
    project: replayPartEdits(review.candidate, previous?.editedParts), title: "Framed wall", wall,
    sectionIds, editedParts: previous?.editedParts,
    planBlock: review.hasInternalOverlap || review.obstructions.length ? "The wall overlaps the existing layout. Choose a different position." : undefined,
  });
  return { proposal, text: `Framed wall preview, ${workZoneDimensions({ width: wall.width, depth: wall.lumber === "2x6" ? 5.5 : 3.5, height: wall.height })}. Studs are spaced ${wall.spacing} in on center.`, selected: [] };
}

function reviseWallRequest(prompt: string, previous: FramedWallDimensions) {
  const text = normalizeIdeaText(prompt);
  if (!/^(?:please )?(?:make|resize|set|change) (?:it|(?:(?:the|this) )?(?:wall|width|height|spacing))\b/.test(text)) return null;
  const wider = namedMeasurement(text, "wider")?.inches;
  const narrower = namedMeasurement(text, "narrower")?.inches;
  const taller = namedMeasurement(text, "taller")?.inches;
  const lower = namedMeasurement(text, "lower")?.inches;
  const width = namedMeasurement(text, "wide|width")?.inches;
  const height = namedMeasurement(text, "high|tall|height")?.inches;
  const spacing = namedMeasurement(text, "on center|spacing")?.inches;
  if ([wider, narrower, taller, lower, width, height, spacing].every((value) => value == null)) return null;
  return framedWallRequest(
    `Framed wall ${width ?? previous.width + (wider ?? 0) - (narrower ?? 0)} inches wide, ${height ?? previous.height + (taller ?? 0) - (lower ?? 0)} inches tall, ${spacing ?? previous.spacing} inches on center, ${previous.lumber}`,
  );
}

function proposalForIdea(project: Project, previous: WorkshopProposal | undefined, raw: IdeaPlan, target?: WorkshopTarget): WorkshopProposal {
  const plan: IdeaPlan = { ...raw, modules: raw.modules.map((module) => module.kind === "shelf" ? { ...module, shelfRails: true } : module) };
  if (previous?.frameAdded || previous?.stockReviewed || previous?.beamResizeIds?.length || previous?.centerBeamIds?.length ||
    previous?.concreteBaseSites?.length || previous?.interiorLedgerSites?.length)
    throw Error("Apply the current proposal before regenerating its layout so the existing edits are kept.");
  const base = previous ? { ...project, workZone: previous.project.workZone } : project;
  const revised = target ? previewIdeaRevision(base, target.bindingId, plan, bindingToken(base, target.bindingId), { entryIds: target.entryIds }) : undefined;
  const candidate = revised?.project ?? previewIdeaPlan(base, plan).project;
  const edited = replayPartEdits(candidate, previous?.editedParts);
  const newPartIds = new Set(edited.pieces.filter(({ id }) => !project.pieces.some((piece) => piece.id === id)).map(({ id }) => id));
  const sectionIds = new Set(edited.sections.filter(({ pieceIds }) => pieceIds.some((id) => newPartIds.has(id))).map(({ id }) => id));
  const fasteners = planShelfFasteners(edited, sectionIds);
  const next = fasteners.project;
  const bindingId = target?.bindingId ?? next.ideaBindings.find((entry) => !project.ideaBindings.some(({ id }) => entry.id === id))?.id;
  return assessProposal(project, {
    project: next, title: plan.title, plan, bindingId,
    showBuildImpact: !!target,
    fasteningNote: fasteners.proposed
      ? `${fasteners.proposed} provisional screw locations on touching parts. Confirm the screws and pilot setup at dry-fit.${fasteners.unresolved ? ` ${fasteners.unresolved} paths still need review.` : ""}`
      : fasteners.unresolved ? `${fasteners.unresolved} screw paths need review.` : undefined,
    requiresRebuild: revised?.requiresRebuild,
    editedParts: previous?.editedParts,
    replannedPartIds: revised?.impact.replannedPartIds,
    planBlock: revised?.clearanceConflicts.length ? "This revision reduces a recorded site clearance below its minimum." :
      plan.pendingPlacement?.[0]?.question,
  });
}

export function shelfRepairProposal(project: Project, target: WorkshopTarget) {
  return proposalForIdea(project, undefined, bindingPlan(project, target.bindingId, target.entryIds), target);
}

export type ShelfDimensions = Pick<ModuleRecipe, "width" | "height"> & { depth?: number };

export function shelfSizingProposal(project: Project, target: WorkshopTarget | undefined, bins: ShelfBins, dimensions?: ShelfDimensions) {
  const measurements = `Bin width ${bins.width} in, bin height ${bins.height} in, bin depth ${bins.depth} in, bin count ${bins.count}, bin clearance ${bins.clearance} in.`;
  const size = dimensions
    ? ` Shelf width ${dimensions.width} in, shelf height ${dimensions.height} in.` +
      (dimensions.depth === undefined ? "" : ` Shelf depth ${dimensions.depth} in.`)
    : "";
  const plan = localIdeaPlan({
    prompt: `${target ? "" : "Build garage shelving for storage bins. "}${measurements}${size}`,
    previousPlan: target && bindingPlan(project, target.bindingId, target.entryIds),
    workZone: project.workZone,
  });
  if (plan.questions.length) throw Error(plan.questions[0]);
  return proposalForIdea(project, undefined, plan, target);
}

/** A resize can rebuild the shelf with fresh IDs while keeping the same design positions. */
export function shelfSelectionAfterSizing(source: Project, candidate: Project, ids: readonly string[]) {
  const active = candidate.pieces.filter(({ offcut }) => !offcut);
  const zone = (part: Piece, section: Section) => {
    const offset = part.position.map((position, index) => position - section.origin[index]) as V3;
    const [width, , depth] = rotate(offset, inverseRotation(section.rotation));
    return [width, depth].map((coordinate) => Math.abs(coordinate) < 1e-6 ? 0 : Math.sign(coordinate));
  };
  const selected = ids.flatMap((id) => {
    if (active.some((piece) => piece.id === id)) return [id];
    const former = source.pieces.find((piece) => piece.id === id && !piece.offcut);
    const previous = source.sections.find(({ pieceIds, recipe }) => recipe?.bins && pieceIds.includes(id));
    const section = candidate.sections.find((part) => part.id === previous?.id);
    if (!former?.designRole || !previous || !section) return [];
    const [side, end] = zone(former, previous);
    const matches = active.filter((part) => {
      if (part.designRole !== former.designRole || !section.pieceIds.includes(part.id)) return false;
      const [partSide, partEnd] = zone(part, section);
      return partSide === side && partEnd === end;
    });
    return matches.length === 1 ? [matches[0].id] : [];
  });
  return [...new Set(selected)];
}

function assemblyTranslation(project: Project, section: Section, wholeStructure: boolean, command: Extract<WorkspaceCommand, { kind: "move" }>) {
  const { axis, amount, translate } = workspaceMoveOffset(command);
  const owner = project.ideaBindings.find(({ entries }) => entries.some(({ sections }) => sections.some(({ sectionId }) => sectionId === section.id)));
  const entry = owner?.entries.find(({ sections }) => sections.some(({ sectionId }) => sectionId === section.id));
  const roots = wholeStructure && entry ? project.sections.filter(({ id }) => entry.sections.some(({ sectionId }) => sectionId === id)) : [section];
  const { pieceIds } = movingSections(project, roots);
  let next: Project;
  let blocked: string | undefined;
  if (owner && entry && (wholeStructure || entry.sections.length === 1)) {
    const plan = bindingPlan(project, owner.id, [entry.id]);
    plan.modules = plan.modules.map((recipe) => ({ ...recipe, position: translate(recipe.position) }));
    plan.structures = plan.structures.map((structure) => ({ ...structure,
      parameters: { ...structure.parameters, origin: translate(structure.parameters.origin) },
    }) as typeof structure);
    const result = previewIdeaRevision(project, owner.id, plan, bindingToken(project, owner.id), { entryIds: [entry.id] });
    next = result.project;
    if (result.clearanceConflicts.length) blocked = "This move reduces a saved site clearance below its minimum.";
  } else {
    next = transformSection(project, section.id, translate(section.origin), section.rotation);
  }
  exactWorkspacePositions(project, next.pieces.filter(({ id, offcut }) => pieceIds.has(id) && !offcut), axis);
  const text = `Moved ${section.name}${roots.length > 1 ? ` and its ${roots.length - 1} other ${roots.length === 2 ? "section" : "sections"}` : ""} ${formatPreciseInches(command.inches)} along ${amount < 0 ? "−" : "+"}${command.axis}. ${pieceIds.size} parts move in this preview, including any mounted parts.`;
  return { next, blocked, text, bindingId: owner?.id };
}

async function buildIdea(project: Project, prompt: string, previous: WorkshopProposal | undefined,
  target: WorkshopTarget | undefined, signal: AbortSignal, images?: PlannerImage[]): Promise<{
  plan: IdeaPlan; fallback: boolean; reference?: PlannerReference;
}> {
  const excluded = new Set(target && project.ideaBindings.find(({ id }) => id === target.bindingId)?.entries
    .filter(({ id }) => !target.entryIds || target.entryIds.includes(id)).flatMap(({ sections }) => sections.map(({ sectionId }) => sectionId)));
  const members = new Map(project.pieces.map((piece) => [piece.id, piece]));
  const existingSections = project.sections.filter(({ id }) => !excluded.has(id)).flatMap((section) => {
    const boxes = section.pieceIds.flatMap((id) => {
      const part = members.get(id);
      return part && !part.offcut ? [bounds(part)] : [];
    });
    if (!boxes.length) return [];
    return [{ name: section.name, min: [0, 1, 2].map((i) => Math.min(...boxes.map(({ min }) => min[i]))) as V3,
      max: [0, 1, 2].map((i) => Math.max(...boxes.map(({ max }) => max[i]))) as V3 }];
  });
  const request = plannerRequestSchema.parse({
    prompt, images, existingSections, workZone: previous ? previous.project.workZone : project.workZone,
    previousPlan: previous?.plan ?? (target && bindingPlan(project, target.bindingId, target.entryIds)),
  });
  const local = !images?.length && workspacePlanningResult(request);
  if (local) return { plan: local.plan, fallback: false };
  try {
    const response = await workshopRequest("/api/planner", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
      signal: AbortSignal.any([signal, AbortSignal.timeout(AI_CLIENT_TIMEOUT_MS)]),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error ?? "The planner is unavailable.");
    const plan = ideaPlanSchema.parse(data.plan);
    if (images?.length) {
      const reference = plannerReferenceSchema.safeParse(data.reference);
      if (!reference.success) throw Error("The planner couldn’t read the reference. Try sending the picture again.");
      return { plan, fallback: false, reference: reference.data };
    }
    const pairs = dimensionPairs(normalizeIdeaText(prompt));
    const unitQuestion = (question: string) => /\b(?:inches or feet|feet or inches|in ft or in|in in or ft)\b/i.test(question);
    if (pairs.length && pairs.every(({ inches }) => inches) && plan.questions.some(unitQuestion)) {
      const grounded = localIdeaPlan(request);
      if (grounded.modules.length || grounded.structures.length) {
        const remaining = plan.questions.filter((question) => !unitQuestion(question));
        if (!plan.modules.length && !plan.structures.length && !remaining.length)
          return { plan: grounded, fallback: false };
        return { plan: { ...plan, questions: remaining }, fallback: false };
      }
    }
    return { plan, fallback: false };
  } catch (error) {
    if (signal.aborted || browserWorkshop || images?.length) throw error;
    return { plan: localIdeaPlan(request), fallback: true };
  }
}

function workshopToolReview(project: Project, owned: WorkshopTools) {
  const rows = toolChecklist(project).requirements.map((row) => ({
    ...row, onHand: toolOnHand(owned, row.capability),
  }));
  const required = rows.filter(({ necessity }) => necessity === "required");
  const covered = required.filter(({ onHand }) => onHand).length;
  const summary = required.length
    ? `Your workshop has tools for ${covered} of ${required.length} required operations.`
    : "There are no required tool operations in this model yet.";
  return { rows, summary };
}

export function workshopProposalReview(source: Project, proposal: WorkshopProposal, owned?: WorkshopTools) {
  const movement = proposalMotionChanges(source, proposal.project).map(({ label, detail }) => `${label}. ${detail}`);
  const partition = proposal.wall && proposal.sectionIds ? partitionReviewText(proposal.project, proposal.sectionIds) : [];
  const steps = new Map<string, string>();
  if (proposal.showBuildImpact) {
    const changed = proposalPartIds(source, proposal);
    const active = new Set(proposal.project.pieces.filter(({ offcut }) => !offcut).map(({ id }) => id));
    const removed = new Set(source.pieces.filter(({ id, offcut }) => !offcut && !active.has(id)).map(({ id }) => id));
    for (const stage of assemblyStages(proposal.project))
      if (stage.memberIds.some((id) => changed.has(id))) steps.set(`${stage.ownerId}/${stage.key}`, stage.title);
    if (removed.size) for (const stage of assemblyStages(source))
      if (stage.memberIds.some((id) => removed.has(id)) && !steps.has(`${stage.ownerId}/${stage.key}`))
        steps.set(`${stage.ownerId}/${stage.key}`, stage.title);
  }
  return [
    proposal.blocked,
    proposal.fasteningNote,
    proposal.buildReview?.answer.detail,
    ...partition.slice(0, 3),
    partition.length > 3 ? "Open Checks to review the remaining wall panels." : undefined,
    proposal.requiresRebuild ? "Applying this revision replaces affected custom geometry, connections or stock plans. Review the model before applying." : undefined,
    steps.size ? `The guide will update ${steps.size} assembly ${steps.size === 1 ? "step" : "steps"}, including ${[...steps.values()].slice(0, 3).join(", ")}.` : undefined,
    owned && (owned.tools.length > 0 || owned.operations.length > 0) &&
      `${workshopToolReview(proposal.project, owned).summary} Ask “What tools do I need?” to see the matches.`,
    ...movement.slice(0, 5),
  ].filter(Boolean).join("\n\n");
}

export async function workshopTurn({ project, proposal, target, prompt, images, thread, cabinetGrid, selected, stepId, findings, selectedSectionId, signal, owned }: {
  project: Project;
  proposal?: WorkshopProposal;
  target?: WorkshopTarget;
  prompt: string;
  images?: PlannerImage[];
  thread: WorkspaceChat;
  cabinetGrid?: CabinetGridInput;
  selected: string[];
  stepId: string;
  findings: readonly Finding[];
  selectedSectionId: string | null;
  signal: AbortSignal;
  owned?: WorkshopTools;
}): Promise<Turn> {
  const pending = thread.pendingRequest;
  async function planDesign(designTarget = target): Promise<Turn> {
    const clarification = pending && !/^(?:build|design|make|plan|create|add)\b/i.test(prompt)
      ? resolveDimensionUnitReply(pending, prompt) ?? `${pending}\n${prompt}` : prompt;
    const { plan, fallback, reference } = await buildIdea(project, clarification.slice(0, 3000), proposal, designTarget, signal, images);
    const text = [reference && `From your picture\n${reference.notes}`,
      fallback && "The selected AI was unavailable, so I used Yardwork’s local planner.", planText(plan)].filter(Boolean).join("\n\n");
    if (!plan.modules.length && !plan.structures.length)
      return { text, pendingRequest: reference?.prompt ?? clarification.slice(0, 3000) };
    const before = proposal?.plan ?? (designTarget && bindingPlan(project, designTarget.bindingId, designTarget.entryIds));
    if (plan.questions.length && before &&
        JSON.stringify([before.modules, before.structures, before.pendingPlacement]) ===
          JSON.stringify([plan.modules, plan.structures, plan.pendingPlacement]) && !plan.placementChanges?.length)
      return { text };
    if (proposal?.sectionIds?.length && !proposal.plan)
      throw Error("Apply the current proposal before starting a different layout.");
    return { proposal: proposalForIdea(project, proposal, plan, designTarget), text, selected: [] };
  }
  if (images?.length) return planDesign();
  if (owned && /^(?:what tools\b|which tools\b|do i (?:have|own) (?:all |the |enough )?(?:tools|tooling)\b|(?:show|list|check) (?:me )?(?:the |my )?tools\b)/i.test(prompt.trim())) {
    const { rows, summary } = workshopToolReview(proposal?.project ?? project, owned);
    const details = rows.slice(0, 14).map(({ name, necessity, onHand }) =>
      `• ${name} · ${onHand && onHand.length > 140 ? "Owned tools listed in Tools" : onHand ?? "no owned tool recorded"}${necessity === "conditional" ? " (if required)" : ""}`);
    return { text: [summary, details.join("\n"), rows.length && "Open Tools for the full checklist and setup details."].filter(Boolean).join("\n\n"), pendingRequest: pending };
  }
  if (coopHatchPlacementRequest(prompt)) {
    const coops = !proposal && !target ? project.ideaBindings.flatMap(({ id, entries }) => entries.flatMap((entry) =>
      entry.spec.type === "structure" && entry.spec.structure.kind === "chicken-coop"
        ? [{ bindingId: id, entryIds: [entry.id] }] : [])) : [];
    if (coops.length > 1) return { text: "Select the coop you want to change, then ask again." };
    const coopTarget = target ?? coops[0];
    if ((proposal?.plan ?? (coopTarget && bindingPlan(project, coopTarget.bindingId, coopTarget.entryIds)))?.structures.some(({ kind }) => kind === "chicken-coop"))
      return planDesign(coopTarget);
  }
  const source = proposal?.project ?? project;
  const grid = cabinetGridChat(prompt, proposal?.cabinetGrid ?? cabinetGrid);
  if (grid) {
    if (proposal && !proposal.cabinetGrid) return { text: "Apply or discard the current preview before starting a cabinet grid." };
    const answer = cabinetGrid && { kind: "cabinet-grid" as const, value: cabinetGrid };
    if ("question" in grid) return { text: grid.question, ...(answer && { answer }) };
    if (grid.preview || proposal?.cabinetGrid) {
      if (proposal?.editedParts?.length || proposal?.frameAdded || proposal?.stockReviewed)
        return { text: "Apply or discard the part or stock changes before rebuilding this grid." };
      try { return { ...cabinetGridProposal(project, grid.input), selected: [] }; }
      catch (error) {
        return { text: error instanceof Error ? error.message : "Check the cabinet size.", ...(answer && { answer }) };
      }
    }
    return { text: "Check the sizes and fronts. Say “Preview cabinets” when you’re ready.",
      answer: { kind: "cabinet-grid", value: grid.input } };
  }
  const concreteBase = concreteBaseComparisonRequest(prompt) ?? concreteBaseRequest(prompt);
  if (concreteBase) {
    const { label, wind, windText } = concreteBase;
    const lateral = concreteBase.kind === "compare" ? concreteBase.lateral : undefined;
    if (windText && !wind && (lateral === undefined || lateral <= 0 || lateral > 1_000_000))
      return { text: "Enter a 10-minute ASD wind case with nonzero forces of at most 1,000,000 lbf. For simultaneous actions, use wording like ‘600 lbf wind uplift and -200 lbf lateral along post width’." };
    const postId = ensurePartLabels(source).partLabels.find((row) => row.label === label)?.partId;
    const draftBaseId = proposal?.concreteBaseSites?.find((site) => site.postId === postId &&
      !project.pieces.some(({ id }) => id === site.baseId))?.baseId;
    const draftBase = source.pieces.find(({ id }) => id === draftBaseId);
    const staged = concretePostBaseForMaterial(draftBase?.material);
    if (concreteBase.kind === "compare") {
      const timber = source.pieces.find(({ id, offcut }) => id === postId && !offcut);
      if (!timber) return { text: `Choose the label of a modeled stationary 4×4 post. ${label} is unavailable in this design.` };
      const reactions = floorLoadPathAnalyses(source).posts.flatMap((post) => post.postId === postId && post.baseLoad ? [post.baseLoad] : []);
      const reactionContext = reactions.length ? ` The current floor cases show up to ${Number(Math.max(...reactions.map(({ force }) => force)).toPrecision(4))} lbf modeled compression at the base.` +
        (reactions.some(({ complete }) => !complete) ? " Some upstream loads or self-weight are still open." : "") : "";
      const actions = wind ? postWindDescription(wind) : lateral ? `${lateral} lbf wind lateral` : undefined;
      const detail = `Compared two 1 in standoff options for ${label}${actions ? ` with ${actions}` : ""}. The fit checks use the modeled concrete datum and keep the beam elevation fixed.${reactionContext}`;
      return { text: detail, answer: { kind: "build", value: {
        title: "Compare concrete post bases", detail,
        scope: "Confirm the concrete, anchor layout, footing resistance and bracing. The 10-minute ASD screen compares each wind action with its isolated connector limit. Simultaneous actions require a separate combined-load check." +
          (lateral ? " Specify the post width or depth axis to carry the lateral force into the connection draft." : !wind
            ? " Add ‘with 900 lbf wind uplift and -250 lbf lateral along post width’ to compare a wind case." : ""),
        rows: concretePostBases.map((reference) => {
          const trial = previewConcretePostBase(source, label, reference, draftBaseId);
          const fits = trial.problem === undefined;
          const current = fits && reference.model === staged?.model;
          const screen = wind ? screenSignedConcreteBaseWind(reference, wind) : lateral ? screenConcreteBaseWind(reference, { direction: "lateral", magnitude: lateral }) : undefined;
          const geometry = !fits ? trial.problem : current ? "In the current proposal."
            : trial.trim ? "Seat fits by reserving 1 in at the bottom of the post." : "Seat fits in the modeled 1 in clearance.";
          return { id: reference.model, title: `${reference.model} · ${label}`,
            detail: [geometry, screen?.detail, concretePostBaseListing(reference),
              reference.model === "CPT44Z" ? "Allow access to cut the knife-plate slot and drill the supplied dowels." : "Allow access to the exterior flanges for the screws.",
              isPressureTreated(timber.material) ? "Document treated-wood compatibility and capacity for this installation." : undefined,
            ].filter(Boolean).join(" "),
            ...(fits && (!current || wind) && screen?.candidate !== false && { link: { label: current ? "Carry wind case into proposal" : `Preview ${reference.model}`, action: {
              kind: "concrete-post-base-preview" as const, model: reference.model, label, ...(wind && { wind }) } } }),
          };
        }),
        sources: concretePostBases.map((reference) => ({ label: reference.revision, url: reference.source })),
      } } };
    }
    const { reference } = concreteBase;
    const screen = wind && screenSignedConcreteBaseWind(reference, wind);
    if (screen?.candidate === false) return { text: screen.detail };
    const trial = previewConcretePostBase(source, label, reference, draftBaseId);
    if ("problem" in trial) return { text: trial.problem! };
    if (staged?.model === reference.model && !wind) return { text: `${reference.model} is already in the proposal for ${label}.` };
    const previousWind = proposal?.concreteBaseSites?.find((site) => site.baseId === trial.base.id)?.wind;
    const retainedWind = wind ?? (previousWind && screenSignedConcreteBaseWind(reference, previousWind).candidate ? previousWind : undefined);
    const next = assessProposal(project, { ...proposal, project: trial.project, title: proposal?.title ?? `${reference.model} concrete post base`,
      concreteBaseSites: [...(proposal?.concreteBaseSites ?? []).filter((site) => site.postId !== trial.post.id),
        { baseId: trial.base.id, postId: trial.post.id, ...(retainedWind && { wind: retainedWind }) }] });
    const detail = `Previewed a 1 in ${reference.model} standoff under ${label}. ${draftBaseId ? "Switched the trial hardware at the same beam elevation."
      : trial.trim ? "Shortened the modeled post at its bottom to keep the beam bearing elevation fixed." : "The post already had the required 1 in clearance."}` +
      (retainedWind ? ` The proposed case carries ${postWindDescription(retainedWind)} into the connection draft.` : previousWind
        ? " The previously proposed wind case exceeds the directional limits of this base. Review the load path separately." : "");
    return { text: detail, proposal: next, selected: [trial.post.id, trial.base.id], answer: { kind: "build", value: {
      title: "Concrete post base trial", detail, scope: [reference.model === "CPT44Z" ? cpt44BaseScope : concreteBaseScope, screen?.detail].filter(Boolean).join(" "),
      rows: next.structuralReview?.rows,
      sources: [{ label: reference.revision, url: reference.source }, { label: `Simpson ${reference.model} installation`, url: reference.installation }],
    } } };
  }
  if (/^restore (?:the )?selected placements[.!]?$/i.test(prompt.trim())) return restoreProposalPlacements(project, proposal, selected);
  const ledgerRequest = interiorLedgerPreviewRequest(prompt);
  if (ledgerRequest) {
    const prior = proposal?.interiorLedgerSites?.find(({ targetId, backingId }) =>
      partLabel(source, targetId) === ledgerRequest.target && partLabel(source, backingId) === ledgerRequest.backing);
    const trialSource = prior ? interiorLedgerRevisionSource(source, project, prior) : source;
    const trial = previewInteriorLedger(trialSource, ledgerRequest, prior?.ledgerId);
    if ("problem" in trial) return { text: trial.problem! };
    const next = assessProposal(project, { ...proposal, project: trial.project, title: proposal?.title ?? "Interior floor ledger",
      interiorLedgerSites: [...(proposal?.interiorLedgerSites ?? []).filter(({ ledgerId }) => ledgerId !== trial.site.ledgerId), trial.site] });
    const { receivers, interiorLedgers } = floorLoadPathAnalyses(next.project);
    const rows = receivers.flatMap((receiver) => {
      const review = interiorLedgers.get(receiver.id);
      if (receiver.pieceId !== trial.ledger.id || !review) return [];
      return [{ id: receiver.id, title: floorReceiverLoadTitle(next.project, receiver), detail: interiorLedgerLines(next.project, review).join(" "),
        link: { label: "Open trial ledger check", action: { kind: "floor-receiver-loads" as const, reviewId: receiver.id, interiorLedger: true as const } } }];
    });
    const lead = `Fitted a ${formatStockLength(trial.ledger.size[0])} 2×${ledgerRequest.nominal} under ${trial.site.joistIds.length} ${trial.site.joistIds.length === 1 ? "joist end" : "joist ends"} against ${ledgerRequest.backing}.`;
    const detail = [lead, `Each selected joist has ${formatPreciseInches(trial.projectionIn)} of modeled bearing across its full width.`,
      trial.hangerEnds ? `The proposal replaces ${trial.hangerEnds} saved hanger ${trial.hangerEnds === 1 ? "end" : "ends"}.` : "",
      rows.length ? "" : "The trial has no calculable ledger reaction. Record floor loads and resolve the other joist seats before checking the attachment.",
    ].filter(Boolean).join(" ");
    return { proposal: next, selected: [trial.ledger.id, trial.site.backingId], text: detail,
      answer: { kind: "build", value: { title: `${partLabel(next.project, trial.ledger.id)} · Interior ledger trial`, detail,
        scope: interiorLedgerPreviewScope, rows,
        sources: [{ label: "2021 Seattle Residential Code R502.6 floor bearing reference", url: floorJoistReference.code }],
      } } };
  }
  if (/^(?:(?:please|can you|could you) )*(?:preview|try|add|fit) (?:an? )?(?:2\s*[x×]\s*\d{1,2} )?(?:interior )?ledger\b/i.test(prompt.trim()))
    return { text: `Name the ledger stock size, a modeled floor sheet or joist, and its backing. Use your part labels, as in “${interiorLedgerPreviewExample}.”` };
  const centerBeam = floorCenterBeamRequest(prompt);
  if (centerBeam) {
    const trial = previewFloorCenterBeam(source, centerBeam);
    if ("problem" in trial) return { text: trial.problem! };
    const draft = assessProposal(project, { ...proposal, project: trial.project,
      title: proposal?.title ?? "Interior floor beam",
      centerBeamIds: [...proposal?.centerBeamIds ?? [], trial.beam.id] });
    const beamLabel = partLabel(draft.project, trial.beam.id);
    const title = `${beamLabel} · Interior floor beam trial`;
    const count = new Set(trial.comparisons.map(({ memberId }) => memberId)).size;
    const detail = `Modeled a ${formatStockLength(trial.beam.size[0])} 2×${centerBeam.nominal} on ${centerBeam.first} and ${centerBeam.last}. Compared the saved reactions on ${count} ${count === 1 ? "joist" : "joists"} in ${centerBeam.target}.`;
    return { proposal: draft, selected: [trial.beam.id, ...trial.supports], text: detail,
      answer: { kind: "build", value: { title, detail, scope: floorCenterBeamScope,
        rows: [
          ...trial.receivers.map((review) => ({ id: review.id, title: floorReceiverLoadTitle(draft.project, review),
            detail: [floorReceiverLoadSummary(draft.project, review), ...floorReceiverSupportLines(draft.project, review)].join(" "),
            link: { label: "Open trial beam and bearing checks", action: { kind: "floor-receiver-loads" as const, reviewId: review.id } } })),
          ...trial.comparisons.map(({ id, panelId, title, detail }) => ({ id, title, detail,
            link: { label: "Open trial joist load path", action: { kind: "floor-load-path" as const, panelId } } })),
        ],
        sources: [{ label: "AWC wood span and bearing design assumptions", url: "https://awc.org/resources/calculator-help/" }],
      } } };
  }
  if (/^(?:(?:please|can you|could you) )*(?:preview|try|add|fit) (?:an? )?(?:2\s*[x×]\s*\d{1,2} )?(?:cent(?:er|re)|intermediate) (?:bearing )?beam\b/i.test(prompt.trim()))
    return { text: `Name the beam stock size, a loaded floor sheet or joist, and two modeled posts. Use your part labels, as in “${floorCenterBeamExample}.”` };
  const edit = (command: WorkspaceCommand, includeSupports = false): Turn => {
    const addedId = proposal && command.kind === "board" ? uid() : undefined;
    const step = source.steps.find(({ id }) => id === stepId) ?? source.steps[0];
    const linked = includeSupports && command.kind === "move" ? workspaceBearingMove(source, selected, command.axis) : undefined;
    const editable = linked?.ids ?? selected;
    const output = applyWorkspaceCommand(source, command, editable, step.id, addedId);
    const fixed = linked?.fixed.map((id) => partLabel(source, id));
    const detail = fixed?.length ? `${output.text} Shared or fixed supports stayed in place (${fixed.slice(0, 5).join(", ")}).` : output.text;
    const focus = command.kind === "board" ? output.selected : output.selected.filter((id) => selected.includes(id));
    if (output.project === source) return { text: output.text };
    const parts = editable.flatMap((id) => source.pieces.find((part) => part.id === id) ?? []);
    const editRecord = { command, parts, addedId: command.kind === "board" ? output.selected[0] : undefined };
    const next = assessProposal(project, { ...proposal, project: output.project,
      title: proposal?.title ?? "Construction edit",
      showBuildImpact: true, focusAfterApply: focus,
      editedParts: [...proposal?.editedParts ?? [], editRecord] }, findings);
    return { proposal: next, text: detail, selected: output.selected };
  };
  const shelf = selected.length === 1 ? source.pieces.find(({ id, offcut }) => id === selected[0] && !offcut) : undefined;
  const level = Number(/^shelf-(\d+)$/.exec(shelf?.designRole ?? "")?.[1]);
  const furniture = shelf && source.sections.find(({ recipe, pieceIds }) => recipe && pieceIds.includes(shelf.id));
  const shelfSection = level && furniture?.recipe?.kind === "shelf" && furniture.recipe.shelfRails ? furniture : undefined;
  const topSurface = shelf && furniture?.recipe && !furniture.recipe.lidOpen && (
    (shelf.designRole === "top" && ["workbench", "shelf"].includes(furniture.recipe.kind)) ||
    (furniture.recipe.kind === "bench" && (shelf.designRole === "seat" || shelf.designRole === "seat-lid"))
  );
  const reviseFurniture = (surface: Piece, section: Section, update: (module: ModuleRecipe) => ModuleRecipe,
    resultText: string, supportsText: string): Turn => {
    const owner = source.ideaBindings.find(({ entries }) => entries.some(({ sections }) => sections.some(({ sectionId }) => sectionId === section.id)));
    const entry = owner?.entries.find(({ sections }) => sections.some(({ sectionId }) => sectionId === section.id));
    if (!owner || !entry) return { text: "I need the saved assembly design to rebuild its supports. Open that design and select the surface." };
    if (proposal && !proposal.plan) return { text: "Apply the current preview first so I can rebuild the supports at the right height." };
    if (section.rotation[0] || section.rotation[2]) return { text: "Level the assembly before adjusting the surface height." };
    const plan = proposal?.plan ?? bindingPlan(project, owner.id, [entry.id]);
    const module = plan.modules.find(({ entryId }) => entryId === entry.id) ??
      (plan.modules.filter(({ name }) => name === surface.assembly).length === 1
        ? plan.modules.find(({ name }) => name === surface.assembly) : undefined);
    if (!module) return { text: "I couldn’t identify the selected surface in this preview. Apply it first, then select the surface again." };
    const revised = update(module);
    const nextPlan = { ...plan, modules: plan.modules.map((item) => item === module ? revised : item), questions: [],
      assumptions: revised.bins ? [binShelfFitText(revised, revised.bins), ...plan.assumptions.filter((note) => !/^(?:Modeled bin fit|Bins need more space)/.test(note)).slice(0, 11)]
        : plan.assumptions };
    const saved = project.ideaBindings.find(({ id }) => id === owner.id);
    const entryIds = new Set([...plan.modules, ...plan.structures].map(({ entryId }) => entryId));
    const revisionTarget = saved && { bindingId: saved.id, entryIds: saved.entries.filter(({ id }) => entryIds.has(id)).map(({ id }) => id) };
    const next = proposalForIdea(project, proposal, nextPlan, revisionTarget);
    const revisedSection = next.project.sections.find(({ id }) => id === section.id) ??
      next.project.sections.find(({ recipe }) => recipe?.name === revised.name && recipe.height === revised.height &&
        recipe.shelfElevations?.[level] === revised.shelfElevations?.[level]);
    const focus = next.project.pieces.find(({ id, designRole }) => designRole === surface.designRole && revisedSection?.pieceIds.includes(id));
    next.focusAfterApply = focus ? [focus.id] : [];
    next.showBuildImpact = true;
    return { proposal: next, selected: next.focusAfterApply,
      text: [resultText, supportsText,
        revised.bins && binShelfFitText(revised, revised.bins)].filter(Boolean).join("\n\n") };
  };
  const reviseShelf = (part: Piece, section: Section, bottom: number, text: string) =>
    reviseFurniture(part, section, (module) => ({ ...module, shelfElevations: { ...module.shelfElevations, [level]: bottom - section.origin[1] } }),
      text, "The preview moves both rails and resizes the bearing blocks to fit.");
  const namesShelfSupports = /\b(?:supports?|rails?|bearing blocks?)\b/i.test(prompt) &&
    (!!shelfSection || /\b(?:supports?|rails?|bearing blocks?)\s+(?:for|under|of)\b.*\bshelf\b/i.test(prompt));
  const changesSupports = namesShelfSupports && /\b(?:raise|lower|move|shift|lift|adjust|fit|align|match|fix)\b/i.test(prompt);
  const supportFollowUp = /\ball\b.*\bones\b.*\bshelf\b.*\b(?:brought|moved|raised|lifted|lowered)\b/i.test(prompt);
  const direct = parseWorkspaceCommand(prompt);
  const withSupports = /\b(?:and|with|including|along with)\s+(?:all\s+)?(?:(?:its|their|the)\s+)?(?:supports?|rails?|bearing blocks?)\b/i.test(prompt);
  const movesTogether = direct?.kind === "move" && withSupports;
  if ((changesSupports || supportFollowUp) && !movesTogether) {
    if (!shelf || !shelfSection?.recipe) return { text: "Select the shelf panel you want the rails and bearing blocks to fit." };
    const bottom = bounds(shelf).min[1];
    const planned = shelfDeckElevations(shelfSection.recipe, shelfSection.recipe.bins)[level - 1] + shelfSection.origin[1];
    if (Math.abs(planned - bottom) < 1e-5) {
      const rails = source.pieces.filter(({ id, designRole, offcut }) => !offcut && designRole === `shelf-rail-${level}` && shelfSection.pieceIds.includes(id));
      const { bearing, interrupted } = shelfRailBearing(shelf.id, rails, reviewWoodSupport(source));
      return { text: bearing.length === 2 && !interrupted.length
        ? "Both rails and their bearing blocks already fit the selected shelf."
        : "The shelf is still at its planned height, but its supports are incomplete. Open Checks to see which parts need attention." };
    }
    return reviseShelf(shelf, shelfSection, bottom,
      `Fit the supports to the selected shelf at its current height, with the underside ${formatPreciseInches(bottom)} above the floor.`);
  }
  if (shelf && furniture?.recipe && topSurface && !movesTogether &&
    /\b(?:raise|lower|move|adjust|fit|align|match|fix)\b.*\b(?:supports?|frame|legs)\b/i.test(prompt)) {
    const height = bounds(shelf).max[1] - furniture.origin[1];
    if (Math.abs(height - furniture.recipe.height) > 1e-5) return reviseFurniture(shelf, furniture,
      (module) => ({ ...module, height }), "Fit the supports to the selected surface at its current height.",
      "The preview rebuilds the frame beneath the surface.");
    if (direct?.kind !== "move") return { text: "This surface is at the frame’s planned height. Open Checks to see its current support and connection details." };
  }
  const shelfMidpoint = /\b(?:half\s*-?\s*way|midway|middle|midpoint|cent(?:er|re)(?:ed)?)\b/i.test(prompt) && (
    /\bbetween\b/i.test(prompt) && (
      /\btop\b/i.test(prompt) && /\bbottom\b/i.test(prompt) || /\babove\b/i.test(prompt) && /\bbelow\b/i.test(prompt)
    ) ||
    /\bshelf\b/i.test(prompt) && /\b(?:vertically|up to the middle|half\s*-?\s*way up)\b/i.test(prompt)
  );
  if (shelfMidpoint) {
    if (!shelf) return { text: "Select the one shelf you want to move, then ask again." };
    const { above, below } = shelfNeighbors(source, shelf, /\babove\b/i.test(prompt));
    if (!above || !below)
      return { text: "I need a horizontal shelf above and below your selection in the same assembly." };
    const box = bounds(shelf);
    const midpoint = (below.box.max[1] + above.box.min[1]) / 2;
    const delta = midpoint - (box.min[1] + box.max[1]) / 2;
    if (Math.abs(delta) < 1e-5) return { text: "That shelf is already halfway between the two shelves." };
    const resultText = `Centered the shelf between ${partLabel(source, below.part.id)} and ${partLabel(source, above.part.id)}. The shelf center is ${formatPreciseInches(midpoint)} above the floor.`;
    if (shelfSection) return reviseShelf(shelf, shelfSection, box.min[1] + delta, resultText);
    const result = edit({ kind: "move", axis: "Y", direction: delta > 0 ? "positive" : "negative", inches: Math.abs(delta) });
    return { ...result, text: `${resultText}\n\n${result.text}` };
  }
  const selectedAssemblyMove = !!selectedSectionId && /\b(?:this|the|selected|whole|entire)\s+(?:(?:selected|whole|entire)\s+)?(?:section|assembly|structure|wall|unit|build)\b/i.test(prompt);
  const applySelectedEdit = (command: WorkspaceCommand): Turn => {
    if (command.kind === "move" && selectedAssemblyMove) {
      if (proposal) return { text: "Apply or discard the open preview, then move the assembly." };
      const section = source.sections.find(({ id }) => id === selectedSectionId);
      if (!section) return { text: "Select a modeled section to move." };
      const result = assemblyTranslation(source, section, !/\bsection\b/i.test(prompt), command);
      const focus = selected.filter((id) => section.pieceIds.includes(id));
      return { text: result.text, selected: focus,
        proposal: assessProposal(project, { project: result.next, title: `Move ${section.name}`, bindingId: result.bindingId,
          planBlock: result.blocked, focusAfterApply: focus, showBuildImpact: true }) };
    }
    const onlyPart = /\b(?:panel|board|deck|part|surface) only\b|\b(?:only|just) (?:the |this |that )?(?:panel|board|deck|part|surface)\b|\bwithout (?:moving )?(?:the )?(?:supports?|rails?|bearing blocks?)\b/i.test(prompt);
    if (shelf && command.kind === "move" && command.axis === "Y" && !onlyPart) {
      const { amount } = workspaceMoveOffset(command);
      const direction = amount > 0 ? "up" : "down";
      if (shelfSection) return reviseShelf(shelf, shelfSection, bounds(shelf).min[1] + amount,
        `Moved the selected shelf ${direction} ${formatPreciseInches(command.inches)}.`);
      if (topSurface && furniture) return reviseFurniture(shelf, furniture,
        (module) => ({ ...module, height: bounds(shelf).max[1] + amount - furniture.origin[1] }),
        `Moved the selected surface ${direction} ${formatPreciseInches(command.inches)}.`,
        "The preview rebuilds the frame to support the new height.");
    }
    return edit(command, withSupports && !onlyPart);
  };
  const resolved = workshopZoneRequest(prompt, pending, source.workZone);
  if (resolved) {
    if ("question" in resolved) return { text: resolved.question!, pendingRequest: pending ? `${pending}\n${prompt}`.slice(0, 3000) : prompt.slice(0, 3000) };
    if (resolved.zone && resolved.frame) {
      const frame = frameWorkZone(source, resolved.zone);
      const next = assessProposal(project, {
        ...proposal, title: proposal?.title ?? "Work zone frame", project: frame.project, frameAdded: true,
        sectionIds: [...proposal?.sectionIds ?? [], frame.sectionId],
      });
      return {
        proposal: next, selected: [],
        text: `I modeled a ${workZoneDimensions(resolved.zone)} work zone with four 2×4 corner posts and eight perimeter rails. Review the visible frame before applying. Joints, fasteners and bracing are open for review.`,
      };
    }
    const next = { ...source, workZone: resolved.zone };
    const text = resolved.zone ? `Work zone set to ${workZoneDimensions(resolved.zone)}.` : "Work zone cleared.";
    return { proposal: assessProposal(project, { ...proposal, project: next, title: proposal?.title ?? "Work zone" }), text };
  }

  const layoutMove = direct?.kind === "move" && !!(proposal?.plan || target) && !selectedAssemblyMove &&
    /\b(?:section|design|layout|proposal|assembly|module)\b/i.test(prompt) && !/\b(?:these|selected) parts?\b/i.test(prompt);
  if (direct && !layoutMove) return applySelectedEdit(direct);

  const beam = beamSizingRequest(prompt);
  if (beam) {
    if ("caseError" in beam) return { text: "Enter a saved bearing case name on one line." };
    const comparison = compareBearingBeamSizes(project, beam.label, beam.caseName);
    if ("problem" in comparison) return { text: comparison.problem };
    const label = `${beam.label}${comparison.entry.caseName ? ` · ${comparison.entry.caseName}` : ""}`;
    if (beam.nominalDepth === undefined) {
      const value: ReturnType<typeof answerBuildQuestion> = {
        title: `Beam sizes for ${label}`,
        detail: `Current section under saved loads · ${beamSizingDemandLine(comparison.current)}.`,
        rows: comparison.options.map((option) => ({
          id: option.material,
          title: `${option.label} · ${option.depth} in actual depth`,
          detail: `${beamSizingDemandLine(option.demand)}.`,
          link: { label: `Preview ${option.label}`, action: {
            kind: "beam-size-preview", label: beam.label, nominal: option.nominal, caseName: comparison.entry.caseName,
          } },
        })),
        scope: beamSizingScope,
        sources: [{ label: "AWC sawn lumber section properties", url: beamSizingSource }],
      };
      return { text: `${value.title}\n\n${value.detail}`, answer: { kind: "build", value } };
    }
    const option = comparison.options.find(({ nominal }) => nominal === beam.nominalDepth);
    if (!option) return { text: `Available deeper catalog sizes for ${label} are ${comparison.options.map(({ label }) => label).join(", ")}.` };
    const id = comparison.piece.id;
    const draft = assessProposal(project, {
      ...proposal,
      project: previewBearingBeamSize(source, id, option),
      title: proposal?.title ?? `Beam replacement · ${beam.label}`,
      beamResizeIds: [...new Set([...proposal?.beamResizeIds ?? [], id])],
      replannedPartIds: [...new Set([...proposal?.replannedPartIds ?? [], id])],
    });
    return {
      proposal: draft,
      selected: [id],
      text: `Previewed a ${option.label} for ${label} with the underside held at the same elevation.\n\nCurrent section · ${beamSizingDemandLine(comparison.current)}.\n\nProposed section under the saved loads · ${beamSizingDemandLine(option.demand)}.\n\n${beamSizingScope}`,
    };
  }

  const stock = proposal && proposalStockRequest(prompt);
  if (stock) {
    const review = previewProposalStock(project, source, stock.kind === "reuse" ? stock.labels : null, proposal.replannedPartIds);
    const descriptions = review.materials.flatMap(({ sequences }) => sequences.map(({ title }) => title)).slice(0, 12);
    const details = descriptions.length ? descriptions.join("\n") : "The proposal has no scheduled cuts.";
    if (stock.kind === "reuse") return { proposal: assessProposal(project, { ...proposal, project: review.project, stockReviewed: true }),
      text: `${review.plan?.assignments.length ?? 0} parts matched available offcuts.\n\n${details}` };
    if (stock.kind === "save-cuts") {
      const units = review.recordable.filter(({ existingPartIds }) => !existingPartIds.length);
      if (!units.length) return { text: "There are no new stock units dedicated to this proposal. Use List to review shared stock." };
      return { proposal: assessProposal(project, { ...proposal, project: planStockCutLayouts(source, units.map(({ layout }) => layout)).project, stockReviewed: true }),
        text: `I recorded ${units.length} stock cut orders in this proposal. They will be saved when you apply it.\n\n${details}` };
    }
    return { text: details };
  }

  const compound = compoundIdeaRequest({ prompt, previousPlan: proposal?.plan });
  const structural = structuralReviewRequest(prompt);
  if (structural === "backing-loads" || structural === "backing-transfer") {
    const value = answerBackingBlockLoads(source, prompt.match(/\bp\d{1,6}\b/i)?.[0], selected, structural === "backing-transfer");
    return { text: `${value.title}\n\n${value.detail}`, answer: { kind: "build", value } };
  }
  if (structural === "backing-nails") {
    const value = answerBackingNails(source, prompt.match(/\bp\d{1,6}\b/gi) ?? [], selected);
    return { text: value.title, answer: { kind: "build", value } };
  }
  if (structural === "partition-backing") {
    const label = prompt.match(/\bp\d{1,6}\b/i)?.[0];
    const nail = /\b16d box\b/i.test(prompt) ? "16d-box" : /\b16d common\b/i.test(prompt) ? "16d-common" : undefined;
    return partitionBackingTurn(project, proposal, selectedSectionId, label, nail && { nail });
  }
  if (structural === "partition-methods" || structural === "partition-floor") {
    const value = answerPartitionMethods(source, selectedSectionId, prompt.match(/\bp\d{1,6}\b/i)?.[0], structural === "partition-floor");
    return { text: value.title, answer: { kind: "build", value } };
  }
  if (structural === "proposal-review") {
    const value = proposal?.structuralReview;
    return value ? { text: `${value.title}\n\n${value.detail}`, answer: { kind: "build", value } }
      : { text: "Create a proposal to compare its structural checks with the current model." };
  }
  const selectedMethods = /^(?:(?:please |can you |could you )*(?:compare|show|review) (?:the )?(?:joint|connection|fastening) (?:methods|options|techniques) (?:between|for)|how (?:do|can|should) (?:i|we) (?:connect|fasten|join|attach)) (?:these(?: parts| members)?|the selected (?:parts|members))[.!?]*$/i.test(prompt.trim());
  const selectedJoint = selectedMethods || /^(?:please |can you |could you )*(?:review|check|compare) (?:the )?connection between (?:these|the selected) (?:parts|members)[.!?]*$/i.test(prompt.trim());
  if (selectedJoint && selected.length !== 2) return { text: "Select the two parts at the joint or give their part labels." };
  const joint = selectedJoint ? { first: partLabel(source, selected[0]), second: partLabel(source, selected[1]), compareMethods: selectedMethods }
    : compound ? null : connectionQuestion(source, prompt);
  if (joint) {
    const value = answerConnectionQuestion(source, joint);
    return { text: "message" in value ? value.message : `Reviewed ${value.pairs.length} connections for ${value.anchor.label}.`, answer: { kind: "connection", value } };
  }
  const combinedWall = pending && /\bwall\b/i.test(pending) && !/\bwall\b/i.test(prompt) ? buildQuestion(`${pending}
${prompt}`) : null;
  const question = compound ? null : combinedWall?.kind === "framed-wall" ? combinedWall : buildQuestion(prompt);
  const wallRevision = proposal?.wall && reviseWallRequest(prompt, proposal.wall);
  if (wallRevision) return "dimensions" in wallRevision
    ? proposeWall(project, wallRevision.dimensions, proposal)
    : { text: wallRevision.issue };
  if (question?.kind === "framed-wall" && "dimensions" in question.request)
    return proposeWall(project, question.request.dimensions, proposal);
  if (question && !(question.kind === "checks" && structural === "review")) {
    const value = answerBuildQuestion(source, question, proposal && question.kind === "checks" ? validate(source) : findings, selectedSectionId);
    const answer = proposal && question.kind === "wood-support" && question.bearing ? {
      ...value, link: undefined, rows: value.rows?.map((row) => ({ ...row, link: undefined })),
    } : value;
    return { text: `${value.title}\n\n${value.detail}`, answer: { kind: "build", value: answer },
      pendingRequest: question.kind === "framed-wall" ? prompt : undefined };
  }

  if (structural === "review") {
    const value = answerStructuralReview(source, proposal ? validate(source) : findings, {
      sectionId: /\b(?:this|selected) (?:section|assembly)\b/i.test(prompt) ? selectedSectionId : undefined,
      label: prompt.match(/\bp\d{1,6}\b/i)?.[0].toUpperCase(), preview: !!proposal,
    });
    return { text: `${value.title}\n\n${value.detail}`, answer: { kind: "build", value } };
  }

  if (!browserWorkshop && selected.length && /\b(?:move|shift|gap|spacing|attach|place|put|lift|raise|lower)\b/i.test(prompt)) {
    const command = await requestWorkspaceCommand(source, prompt, selected, thread.messages, signal);
    if (command) return applySelectedEdit(command);
  }
  return planDesign();
}
