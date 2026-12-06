import assert from "node:assert/strict";
import { test } from "node:test";
import { guideMarkdown, validate } from "../src/engine";
import { guideIsCurrent } from "../src/guide";
import { fastenerPurchaseSummary } from "../src/fastenerPurchases";
import { blank, part, type Project } from "../src/model";
import { ensurePartLabels } from "../src/partLabels";
import { applyIdeaPlan, localIdeaPlan } from "../src/planning";
import { planShelfFasteners } from "../src/shelfFastening";
import { reviewWorkshopBuild } from "../src/workshopBuildReview";
import { restoreWorkshopProposal, workshopTurn } from "../src/workshopPlanning";
import { newWorkspaceThread } from "../src/workspaceChat";

async function edit(project: Project, prompt: string, selected: string[]) {
  return workshopTurn({ project, prompt, selected, findings: validate(project),
    thread: newWorkspaceThread(prompt, []), stepId: project.steps[0].id,
    selectedSectionId: null, signal: new AbortController().signal });
}

test("moving a shelf post previews the reduced opening and excludes the affected screws in the reviewed project", async () => {
  const prompt = "Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in. Bin width 16 in, bin depth 12 in, bin height 12 in, bin clearance 1 in.";
  const plan = localIdeaPlan({ prompt });
  const model = applyIdeaPlan(blank(), { ...plan, modules: plan.modules.map((module) => ({ ...module, shelfRails: true })) });
  const { project } = planShelfFasteners(model, new Set(model.sections.map(({ id }) => id)));
  const post = project.pieces.find(({ designRole }) => designRole === "leg")!;
  const result = await edit(project, "Move the selected part 12 inches right", [post.id]);
  assert.ok(result.proposal);
  assert.equal(result.proposal.blocked, undefined);
  const { project: candidate, buildReview } = result.proposal;
  assert.equal(project.pieces.find(({ id }) => id === post.id)?.position[0], post.position[0]);
  assert.equal(candidate.pieces.find(({ id }) => id === post.id)?.position[0], post.position[0] + 12);
  assert.equal(guideIsCurrent(candidate), true);
  assert.equal(buildReview?.requiresReview, true);
  assert.match(buildReview?.changed.find(({ id }) => id.startsWith("bin-fit-"))?.detail ?? "", /Smallest modeled opening: 29 in/);
  assert.equal(fastenerPurchaseSummary(candidate).products.reduce((total, product) => total + product.excludedLocations, 0), 6);
  const guide = guideMarkdown(candidate);
  assert.match(guide, /Smallest modeled opening: 29 in/);
  assert.doesNotMatch(guide, /Smallest (?:planned|modeled) opening: 41 in/);
  const restored = restoreWorkshopProposal(project, JSON.parse(JSON.stringify(result.proposal)));
  assert.equal(restored.buildReview.requiresReview, true);
  assert.match(restored.buildReview.answer.detail, /Checked the full proposal/);
});

test("a placement obstruction is found when an edited part blocks another part's assembly approach", () => {
  const project = blank();
  const step = project.steps[0].id;
  const block = (name: string, size: [number, number, number], position: [number, number, number]) =>
    part(name, "plywood", size, position, step, "Assembly");
  const blocker = block("Installed cap", [5, 0.75, 5], [10, 6.375, 0]);
  const next = block("Later member", [2, 2, 2], [0, 3, 0]);
  const walls = [
    block("Left wall", [0.75, 6, 5], [-1.875, 3, 0]),
    block("Right wall", [0.75, 6, 5], [1.875, 3, 0]),
    block("Back wall", [3, 6, 0.75], [0, 3, -1.875]),
    block("Front wall", [3, 6, 0.75], [0, 3, 1.875]),
  ];
  const previous = ensurePartLabels({ ...project, pieces: [...walls, blocker, next] });
  const proposed: Project = { ...previous, pieces: [...walls, { ...blocker, position: [0, 6.375, 0] }, next] };
  const checks = validate(proposed);
  assert.ok(!checks.some(({ id }) => id === "collision"));
  const review = reviewWorkshopBuild(previous, proposed, validate(previous), checks, { title: "Structure", detail: "", requiresReview: false });
  const issue = review.changed.find(({ id }) => id === `placement-approach-${next.id}`);
  assert.match(issue?.detail ?? "", /crosses .*Installed cap/);
  assert.deepEqual(issue?.pieceIds, [next.id, blocker.id]);
});
