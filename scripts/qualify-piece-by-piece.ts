import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { assemblyPlacementReviews } from "../src/assemblyApproaches";
import { bom, bounds, guideMarkdown, validate } from "../src/engine";
import { guideIsCurrent } from "../src/guide";
import { projectSchema, type Project } from "../src/model";
import { buildTimeline } from "../src/timelineModel";
import { workshopTurn } from "../src/workshopPlanning";
import { newWorkspaceThread, parseWorkspaceCommand, saveWorkspaceThread } from "../src/workspaceChat";
import { workspaceCommandSchema } from "../src/workspaceChatSchema";
import { pieceByPieceDesigns, type TrialEdit } from "./piece-by-piece-designs";

const base = process.env.YARDWORK_TRIAL_URL ?? "http://127.0.0.1:4198";
const directory = resolve(process.env.YARDWORK_TRIAL_OUTPUT ?? "data/piece-by-piece-studies");
const saveProjects = process.env.YARDWORK_SAVE_TRIALS === "1";
const headers = { "x-yardwork-planner": "codex" };
const networkFetch = globalThis.fetch;
const replies = new Map<string, unknown>();
// Make the browser's relative workshop request hit the same real server in Node.
globalThis.fetch = async (input, options) => {
  if (input !== "/api/workspace-command") return networkFetch(input, options);
  const prompt = (JSON.parse(options!.body as string) as { text: string }).text;
  const response = await networkFetch(new URL(input, base), {
    ...options, headers: { "content-type": "application/json", ...headers },
  });
  const result = await response.clone().json();
  assert.equal(response.status, 200, JSON.stringify(result));
  replies.set(prompt, result.command);
  return response;
};

function dimensions(project: Project) {
  const boxes = project.pieces.map(bounds);
  return [0, 1, 2].map((axis) => Math.max(...boxes.map(({ max }) => max[axis])) - Math.min(...boxes.map(({ min }) => min[axis])));
}

function checkModel(project: Project) {
  projectSchema.parse(project);
  const findings = validate(project);
  const warnings = findings.filter(({ severity }) => severity !== "info");
  assert.deepEqual(warnings.map(({ id }) => id), ["connections"], project.name);
  const rows = bom(project);
  assert.ok(rows.every(({ oversize }) => !oversize), project.name);
  const timeline = buildTimeline(project);
  assert.deepEqual(timeline.placed.map(({ id }) => id), project.pieces.map(({ id }) => id), project.name);
  assert.equal(assemblyPlacementReviews(project).length, 0, project.name);
  const placementsByStep = new Set(timeline.placed.map(({ stepId }) => stepId));
  const phases = new Set(project.pieces.map(({ assembly }) => assembly));
  assert.equal(placementsByStep.size, phases.size, project.name);
  return {
    dimensions: dimensions(project),
    placementStages: placementsByStep.size,
    parts: timeline.placed.length,
    placements: timeline.placed.map(({ id, name }) => ({ label: timeline.labels.get(id), name })),
    stock: rows.filter(({ quantity }) => quantity).map(({ id, quantity }) => ({ id, quantity })),
    warnings: warnings.map(({ title, detail }) => ({ title, detail })),
  };
}

function checkMovement(before: Project, after: Project, trial: TrialEdit) {
  assert.deepEqual(after.pieces.map(({ id }) => id), before.pieces.map(({ id }) => id));
  for (const original of before.pieces) {
    const actual = after.pieces.find(({ id }) => id === original.id)!;
    const offset = trial.translations?.find(({ piece }) => piece.id === original.id)?.offset ?? [0, 0, 0];
    assert.deepEqual(actual.position, original.position.map((value, index) => value + offset[index]), original.name);
    assert.deepEqual(actual.size, original.size, original.name);
    assert.deepEqual(actual.rotation, original.rotation, original.name);
  }
}

await mkdir(directory, { recursive: true });
const health = await fetch(new URL("/api/health", base), { headers }).then((response) => response.json());
assert.equal(health.ai, "codex");

async function editProject(before: Project, trial: TrialEdit) {
  assert.equal(parseWorkspaceCommand(trial.prompt), null, "The prompt must reach the live model.");
  const selected = trial.selected.map(({ id }) => id);
  const prior = before.workspaceChats?.at(-1) ?? newWorkspaceThread(trial.prompt, []);
  const thread = { ...prior, messages: [...prior.messages, { role: "user" as const, text: trial.prompt }] };
  const snapshot = structuredClone(before.pieces);
  const result = await workshopTurn({
    project: before, prompt: trial.prompt, thread, selected, selectedSectionId: null,
    stepId: before.steps[0].id, findings: validate(before), signal: AbortSignal.timeout(190000),
  }).then((turn) => ({ turn, error: undefined }), (error: unknown) => ({ turn: undefined, error }));
  const interpreted = workspaceCommandSchema.parse(replies.get(trial.prompt));
  assert.deepEqual(interpreted, trial.command, trial.prompt);
  assert.deepEqual(before.pieces, snapshot, "Building a preview must leave the live geometry unchanged.");
  let after = before;
  let message: string;
  if (trial.outcome === "blocked") {
    assert.ok(result.error instanceof Error);
    message = result.error.message;
    assert.match(message, /position is blocked/i);
    assert.equal(result.turn, undefined);
  } else {
    assert.ifError(result.error);
    const turn = result.turn;
    assert.ok(turn?.proposal, turn?.text);
    const preview = turn.proposal;
    assert.equal(preview.blocked, undefined);
    assert.ok(guideIsCurrent(preview.project));
    checkMovement(before, preview.project, trial);
    message = turn.text;
    if (trial.outcome === "support-warning") {
      assert.ok(preview.buildReview?.requiresReview);
      assert.ok(preview.buildReview.changed.find(({ id, pieceId }) => id === "floating" && pieceId === selected[0]));
      message += "\n" + preview.buildReview.answer.detail;
    } else {
      after = projectSchema.parse(saveWorkspaceThread(preview.project, { ...thread,
        messages: [...thread.messages, { role: "assistant", text: message }],
      }));
      checkMovement(before, after, trial);
      const restored = projectSchema.parse(JSON.parse(JSON.stringify(after)));
      assert.deepEqual(restored.pieces, after.pieces);
      assert.ok(guideIsCurrent(restored));
    }
  }
  return { after, evidence: { prompt: trial.prompt, interpreted, outcome: trial.outcome, message } };
}

async function qualify({ project, idea, hold, edits }: ReturnType<typeof pieceByPieceDesigns>[number]) {
  const slug = project.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
  const original = checkModel(project);
  if (slug === "two-story-dollhouse") assert.deepEqual(original.dimensions, [36, 24, 14]);
  await writeFile(join(directory, `${slug}-original.yardwork.json`), JSON.stringify(project, null, 2) + "\n");
  let current = project;
  const evidence = [];
  for (const edit of edits) {
    const { after, evidence: record } = await editProject(current, edit);
    evidence.push(record);
    current = after;
    console.log(`${project.name} · ${record.outcome} · ${JSON.stringify(record.interpreted)}`);
  }
  const final = checkModel(current);
  assert.deepEqual(final.dimensions, original.dimensions);
  const guide = guideMarkdown(current, { workshopOrder: true });
  for (const { name } of final.placements) assert.ok(guide.includes(name), name);
  await writeFile(join(directory, `${slug}.yardwork.json`), JSON.stringify(current, null, 2) + "\n");
  await writeFile(join(directory, `${slug}-guide.md`), guide);
  return { current, report: { name: project.name, slug, idea, hold, original, final, evidence } };
}

try {
  const designs = pieceByPieceDesigns();
  const results = [];
  for (let index = 0; index < designs.length; index += 3) {
    const batch = await Promise.allSettled(designs.slice(index, index + 3).map(qualify));
    for (const result of batch) {
      if (result.status === "fulfilled") results.push(result.value);
      else {
        console.error(result.reason);
        process.exitCode = 1;
      }
    }
  }
  if (saveProjects && results.length === designs.length) {
    for (const { current, report } of results) {
      const url = new URL(`/api/projects/${current.id}`, base);
      const save = await fetch(url, { method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ project: current, baseRevision: 0 }) });
      assert.equal(save.status, 200, await save.text());
      const stored = await fetch(url).then((result) => result.json());
      assert.equal(stored.revision, 1);
      assert.deepEqual(projectSchema.parse(stored.project).pieces, current.pieces);
      console.log(`Saved and reopened ${report.name}`);
    }
  }
  await writeFile(join(directory, "qualification.json"), JSON.stringify(results.map(({ report }) => report), null, 2) + "\n");
} finally {
  globalThis.fetch = networkFetch;
}
