import assert from "node:assert/strict";
import { test } from "node:test";
import { guideMarkdown, validate } from "../src/engine";
import { part, projectSchema, type V3 } from "../src/model";
import { partLabel } from "../src/partLabels";
import { partitionBackingFindingId, previewPartitionFloorBacking } from "../src/partitionFloorBacking";
import { currentPartitionFloorNails, fitPartitionFloorNails, partitionFloorFasteningId, savePartitionFloorNails } from "../src/partitionFloorFastening";
import { trialFloorNailLayout } from "../src/partitionFloorFasteningSchema";
import { reviewPartitions, savePartitionNailing } from "../src/partitionFraming";
import { newWorkspaceThread } from "../src/workspaceChat";
import { workshopTurn } from "../src/workshopPlanning";
import { partitionFloorFixture } from "./fixtures/partitionFloor";

test("bottom plate layout fits six backed stations at 16 inches and identifies the gap for a 12-inch schedule", async () => {
  const { project, plate, sheet, joists } = partitionFloorFixture();
  const [review] = reviewPartitions(project);
  const common = trialFloorNailLayout;
  const result = fitPartitionFloorNails(project, review, common);
  assert.equal(result.marks?.length, 6);
  assert.equal(result.plateId, plate.id);
  assert.deepEqual(result.marks?.map(({ receiverId }) => receiverId), joists.map(({ id }) => id));
  assert.ok(result.marks?.every(({ sheetId, penetration, station }, index, marks) => sheetId === sheet.id &&
    Math.abs(penetration - 1.297) < 1e-8 && (!index || station - marks[index - 1].station <= 16.000001)));
  const closer = fitPartitionFloorNails(project, review, { ...common, nail: "16d-box" });
  assert.match(closer.detail, /gap exceeds 12 in/);
  const shorter = fitPartitionFloorNails(project, review, { ...common, nail: "3x131" });
  assert.equal(shorter.runs.length, 0);

  const saved = projectSchema.parse(JSON.parse(JSON.stringify(savePartitionFloorNails(project, review,
    { ...common, basis: "Synthetic driving access and applicable floor fastening detail" }))));
  assert.equal(currentPartitionFloorNails(saved, reviewPartitions(saved)[0]), true);
  assert.match(guideMarkdown(saved), /bottom plate · 16d common.*6 backed marks/);
  assert.ok(!validate(saved).some(({ id }) => id === partitionFloorFasteningId(review.section.id)));
  const prompt = "Move the selected joist 21 inches along Z";
  const turn = await workshopTurn({ project: saved, prompt, selected: [joists[2].id], stepId: saved.steps[0].id,
    thread: newWorkspaceThread(prompt, []), findings: validate(saved), selectedSectionId: null, signal: new AbortController().signal });
  assert.match(turn.proposal?.structuralReview?.detail ?? "", /1 partition fastening plan needs rechecking/);
  assert.doesNotMatch(guideMarkdown(turn.proposal!.project), /bottom plate · 16d common.*6 backed marks/);
  assert.ok(validate(turn.proposal!.project).some(({ id }) => id === partitionFloorFasteningId(review.section.id)));
});

test("plate-first driving exposes receivers under studs and conflicts with a saved bottom end-nailing sequence", () => {
  const { project } = partitionFloorFixture([4, 16, 32, 48, 64, 76]);
  const [review] = reviewPartitions(project);
  assert.ok(review.joints.length);
  const standing = fitPartitionFloorNails(project, review, trialFloorNailLayout);
  assert.equal(standing.marks, undefined);
  const early = { ...trialFloorNailLayout, sequence: "plate-first" } as const;
  const fit = fitPartitionFloorNails(project, review, early);
  assert.equal(fit.marks?.length, 6);
  const end = { method: "end", nail: "16d-common" } as const;
  const withEndNails = savePartitionNailing(project, review.section.id, { top: end, bottom: end, basis: "Synthetic end nailing" });
  const conflict = fitPartitionFloorNails(withEndNails, reviewPartitions(withEndNails)[0], early);
  assert.match(conflict.detail, /Revise the saved bottom stud-to-plate end-nailing plan/);
  assert.equal(conflict.marks, undefined);
});

test("Workshop fits one stock block in a missing backing bay and reruns the floor nail layout", async () => {
  const { project, plate, joists } = partitionFloorFixture([4, 20, 52, 68, 76]);
  const [review] = reviewPartitions(project);
  assert.equal(fitPartitionFloorNails(project, review, trialFloorNailLayout).marks, undefined);
  const result = previewPartitionFloorBacking(project, review, trialFloorNailLayout);
  assert.ok(result.project, result.detail);
  const [block] = result.blocks;
  assert.equal(result.blocks.length, 1);
  assert.deepEqual(block.joistIds, [joists[1].id, joists[2].id]);
  assert.ok(Math.abs(block.length - 30.5) < 1e-9);
  assert.ok(result.fit.marks?.some(({ receiverId }) => receiverId === block.blockId));
  assert.equal(project.pieces.some(({ id }) => id === block.blockId), false);
  assert.equal(result.project.sections[0].partitionFloorFastening, undefined);
  assert.match(guideMarkdown(projectSchema.parse(result.project)), /30.5 in floor backing between .*Both modeled ends fit/);

  const prompt = `Preview bottom plate blocking for ${partLabel(project, plate.id)}`;
  const turn = await workshopTurn({ project, prompt, selected: [], stepId: project.steps[0].id, selectedSectionId: null,
    thread: newWorkspaceThread(prompt, []), findings: validate(project), signal: new AbortController().signal });
  assert.equal(turn.proposal?.blocked, undefined);
  assert.equal(turn.proposal?.project.sections[0].partitionFloorBacking?.length, 1);
  assert.match(turn.text, /Previewed 1 backing block/);
  assert.equal(turn.answer?.kind, "build");
  const used = joists[2];
  const moved = { ...result.project, pieces: result.project.pieces.map((piece) => piece.id === used.id
    ? { ...piece, position: [piece.position[0], piece.position[1], piece.position[2] + 25] as V3 } : piece) };
  assert.ok(validate(moved).some(({ id }) => id === partitionBackingFindingId(block.blockId)));
  assert.match(guideMarkdown(moved), /Recheck both fitted ends/);
  const move = "Move the selected joist 25 inches along Z";
  const revision = await workshopTurn({ project: result.project, prompt: move, selected: [used.id], stepId: project.steps[0].id,
    selectedSectionId: null, thread: newWorkspaceThread(move, []), findings: validate(result.project), signal: new AbortController().signal });
  assert.equal(revision.project, undefined);
  assert.ok(revision.proposal?.structuralReview?.rows?.some(({ id }) => id === `revision/${partitionBackingFindingId(block.blockId)}`));

  const obstruction = part("Existing service backing", "stud", [3, 1.5, 1.5], [36, 3, 1.25], project.steps[0].id, "Floor");
  const blocked = previewPartitionFloorBacking({ ...project, pieces: [...project.pieces, obstruction] }, review, trialFloorNailLayout);
  assert.equal(blocked.project, undefined);
  assert.match(blocked.detail, /obstructs the fitted stock/);
});
