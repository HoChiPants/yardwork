import type { Project } from "./model";
import type { TimelineFastener } from "./timelineFasteners";

/** A reading order only. Editing, completion records and source references keep their original step IDs. */
export function guideReadingSteps(project: Project, fastening: ReadonlyMap<string, readonly TimelineFastener[]>) {
  const redirects = new Map<string, string>();
  const occupied = new Set([
    ...project.pieces.map(({ stepId }) => stepId),
    ...project.joints.map(({ stepId }) => stepId),
    ...project.history.map(({ stepId }) => stepId),
  ]);
  const byId = new Map(project.steps.map((step, index) => [step.id, index]));
  const destinations = new Map([...fastening].flatMap(([stepId, operations]) =>
    operations.filter(({ operation }) => operation === "drill").map(({ planLabel }) => [planLabel, stepId] as const)));
  const plans = new Map(project.fastenerPlans.map((plan) => [plan.id, plan]));
  for (const [index, step] of project.steps.entries()) {
    const generated = step.generated;
    if (generated?.kind !== "wood-fastener-preparation" || step.complete || occupied.has(step.id) ||
        step.title !== generated.title || step.notes !== generated.notes) continue;
    const plan = plans.get(generated.planId);
    if (!plan || plan.sdwsStrength || plan.driverAccess) continue;
    const target = destinations.get(plan.label);
    if (target && (byId.get(target) ?? -1) > index) redirects.set(step.id, target);
  }

  const visible = project.steps.filter(({ id }) => !redirects.has(id));
  // A numbered custom assembly created from explicitly named phases repeats its manual heading.
  // Fold only the matching, unoccupied instruction step immediately before its assembly.
  for (const [index, current] of visible.entries()) {
    const next = visible[index + 1], generated = next?.generated;
    if (current.generated || current.complete || occupied.has(current.id) ||
        generated?.kind !== "assembly-stage" || next.title !== generated.title) continue;
    const authoredTitle = generated.stageKey.match(/^assembly:\d+ · (.+)$/)?.[1];
    if (authoredTitle === current.title) redirects.set(current.id, next.id);
  }

  return {
    steps: visible.flatMap((stage, index) => {
      if (redirects.has(stage.id)) return [];
      const authored = visible[index - 1];
      return authored && redirects.get(authored.id) === stage.id
        ? [{ ...stage, title: authored.title, notes: [authored.notes.trim(), stage.notes].filter(Boolean).join("\n\n") }]
        : [stage];
    }),
    redirects,
  };
}
