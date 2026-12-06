import { drywallAreaLines } from "./drywallFinishTakeoff";
import { reviewWallDrywallJoints } from "./wallDrywallJoints";
import { reviewWallDrywallScrews } from "./wallDrywallScrews";
import { assemblyApproaches, placementReviewMessage } from "./assemblyApproaches";
import type { Piece, Project, V3 } from "./model";
import { ensurePartLabels } from "./partLabels";
import { fastenerGuideActions, timelineFasteners, fastenerFinishStepId, type TimelineFastener } from "./timelineFasteners";

export type IllustratedPart = { piece: Piece; label: string };
type PlacementPanel = {
  kind: "placement";
  member: IllustratedPart;
  installed: IllustratedPart[];
  approach?: V3;
  review?: string;
  blocked: boolean;
  bench: boolean;
};
type JointPanel = { kind: "joint"; drill: TimelineFastener; drive?: TimelineFastener };
type ReviewPanel = { kind: "review"; action: TimelineFastener };
type FinishPanel = { kind: "finish"; plans: string[]; marks: number; pending: boolean };
type DrywallPanel = {
  kind: "drywall";
  joints: ReturnType<typeof reviewWallDrywallJoints>;
  screws: ReturnType<typeof reviewWallDrywallScrews>;
  notes: string[];
};
export type IllustratedPanel = PlacementPanel | JointPanel | ReviewPanel | FinishPanel | DrywallPanel;

export function illustratedGuide(project: Project) {
  const labeled = ensurePartLabels(project);
  const labels = new Map(labeled.partLabels.map(({ partId, label }) => [partId, label]));
  const placement = assemblyApproaches(labeled);
  const parts = placement.map(({ piece }) => piece);
  const fastening = timelineFasteners(labeled, parts, labels);
  const pages = new Map<string, IllustratedPanel[]>();
  const installed: IllustratedPart[] = [];

  for (const { piece, label, path, benchPartIds } of placement) {
    const member = { piece, label };
    const context = benchPartIds ? installed.filter(({ piece: p }) => benchPartIds.includes(p.id)) : installed;
    // Include the surrounding subassembly, with a nearest-member limit on large models.
    const relativeDistance = ({ piece: p }: IllustratedPart) => Math.hypot(
      ...p.position.map((coordinate, axis) => coordinate - piece.position[axis]),
    );
    const surroundings = context.length <= 10 ? [...context] :
      [...context].sort((a, b) => relativeDistance(a) - relativeDistance(b)).slice(0, 10);
    const review = placementReviewMessage(path);
    const panels = pages.get(piece.stepId) ?? [];
    panels.push({ kind: "placement", member, installed: surroundings,
      approach: review ? undefined : path.start, review, blocked: !!path.obstruction, bench: !!benchPartIds });
    const actions = fastenerGuideActions(fastening.afterPart.get(piece.id));
    for (const drill of actions.filter(({ operation }) => operation === "drill"))
      panels.push({ kind: "joint", drill,
        drive: actions.find(({ operation, planLabel }) => operation === "drive" && planLabel === drill.planLabel) });
    for (const action of actions.filter(({ operation }) => operation === "review"))
      panels.push({ kind: "review", action });
    pages.set(piece.stepId, panels);
    installed.push(member);
  }

  for (const section of labeled.sections) {
    if (!section.wallDrywall?.sheet) continue;
    const ids = new Set(section.pieceIds);
    const last = parts.filter(({ id }) => ids.has(id)).at(-1);
    if (!last) continue;
    const joints = reviewWallDrywallJoints(labeled, section);
    const screws = reviewWallDrywallScrews(labeled, section);
    pages.set(last.stepId, [...pages.get(last.stepId) ?? [], {
      kind: "drywall", joints, screws, notes: drywallAreaLines(labeled, section),
    }]);
  }

  const finish = fastenerFinishStepId(project.steps, parts.at(-1)?.stepId);
  if (finish && fastening.finish.length) {
    const plans = fastening.finish.map(({ planLabel }) => planLabel);
    const labels = new Set(plans);
    const marks = [...fastening.afterPart.values()].flat().filter(({ operation, planLabel }) =>
      operation === "drive" && labels.has(planLabel)).length;
    pages.set(finish, [...pages.get(finish) ?? [], { kind: "finish", plans, marks,
      pending: fastening.finish.some(({ notes }) => notes.length > 1) }]);
  }
  return pages;
}
