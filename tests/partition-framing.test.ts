import assert from "node:assert/strict";
import test from "node:test";
import { connectionCoverage } from "../src/connectionCoverage";
import { guideMarkdown, validate } from "../src/engine";
import { blank, projectSchema } from "../src/model";
import { partLabel } from "../src/partLabels";
import { partitionNailingCheckId, partitionNailingTakeoff, reviewPartitions, savePartitionEvidence, savePartitionNailing } from "../src/partitionFraming";
import { blankProjectCode } from "../src/projectCodeSchema";
import { answerPartitionMethods, answerStructuralReview, structuralReviewRequest } from "../src/structuralReview";
import { emptyWallTrace, reviewWallTrace } from "../src/wallTrace";
import { newWorkspaceThread } from "../src/workspaceChat";
import { workshopTurn } from "../src/workshopPlanning";

const code = {
  ...blankProjectCode(),
  region: "utah", codePath: "irc", projectDate: "2026-11-23",
  buildingAuthority: "Local building department", authorityBasis: "Confirmed residential scope for this fixture",
  work: "new", trades: ["building"],
} as const;

function frame(spacing: 16 | 24 = 24) {
  const base = blank();
  base.projectCode = { ...code, trades: [...code.trades] };
  return reviewWallTrace(base, {
    ...emptyWallTrace(), a: [4, 7], b: [61.6, 83.8], spacing, reuse: false,
  }).candidate;
}

test("the partition comparison measures a rotated panel and applies the recorded grade row", () => {
  const project = frame();
  const [initial] = reviewPartitions(project);
  assert.equal(initial.studs.length, 5);
  assert.ok(Math.abs(initial.spacing! - 24) < 1e-6);
  assert.equal(initial.height, 93);
  assert.equal(initial.joints.length, 10);
  assert.ok(initial.joints.every(({ state }) => state === "full-contact"));
  assert.equal(initial.code.state, "needs-input");

  const standard = savePartitionEvidence(project, initial.section.id, "standard-or-stud");
  assert.equal(reviewPartitions(standard)[0].code.state, "within-limits");
  assert.equal(reviewPartitions(projectSchema.parse(JSON.parse(JSON.stringify(standard))))[0].code.state, "within-limits");
  assert.equal(reviewPartitions({ ...standard, projectCode: { ...standard.projectCode!, projectDate: "2026-11-24" } })[0].code.state, "reference");
  assert.equal(reviewPartitions({ ...standard, projectCode: { ...standard.projectCode!, region: "other" } })[0].code.state, "reference");

  const utility = savePartitionEvidence(project, initial.section.id, "utility");
  const [over] = reviewPartitions(utility);
  assert.equal(over.code.state, "discrepancy");
  assert.match(over.code.detail, /16 in on center/);
  assert.ok(validate(utility).some(({ id }) => id === `partition-framing-${initial.section.id}`));
  assert.match(guideMarkdown(utility), /Interior partition framing[\s\S]+End nail[\s\S]+Toe nail/);
});

test("plate contact, exterior evidence changes and unsupported cuts never carry a dimensional match", () => {
  const base = frame(16);
  const [review] = reviewPartitions(base);
  const project = savePartitionEvidence(base, review.section.id, "utility");
  assert.equal(reviewPartitions(project)[0].code.state, "within-limits");

  const moved = structuredClone(project);
  for (const piece of moved.pieces) piece.position[0] += 1;
  assert.equal(reviewPartitions(moved)[0].grade, null);
  assert.equal(reviewPartitions(moved)[0].code.state, "needs-input");

  const changed = structuredClone(project);
  changed.pieces.find(({ id }) => id === review.studs[1].id)!.size[1] -= 0.25;
  const [gap] = reviewPartitions(changed);
  assert.equal(gap.joints.filter(({ state }) => state === "gap").length, 2);
  assert.equal(gap.code.state, "needs-input");
  assert.match(answerStructuralReview(changed, validate(changed)).rows!.find(({ title }) => title === "Partition framing")!.detail,
    /only partly meet a plate/);

  const cut = structuredClone(project);
  cut.pieces.find(({ id }) => id === review.studs[1].id)!.roundOpenings = [{ axis: 2, center: [0, 0], diameter: 0.5 }];
  assert.equal(reviewPartitions(cut)[0].spacing, null);

  const materialChanged = structuredClone(project);
  materialChanged.pieces.find(({ id }) => id === review.studs[1].id)!.material = "stud";
  assert.equal(reviewPartitions(materialChanged)[0].grade, null);
});

test("structural chat identifies review and technique questions while leaving layouts to the planner", () => {
  assert.equal(structuralReviewRequest("Can you check this build for structural issues?"), "review");
  assert.equal(structuralReviewRequest("Is this up to code?"), "review");
  assert.equal(structuralReviewRequest("How should I fasten studs to the plates?"), "partition-methods");
  assert.equal(structuralReviewRequest("How should I fasten the new wall to the floor?"), null);
  assert.equal(structuralReviewRequest("Build a wall 8 feet wide"), null);
  assert.equal(structuralReviewRequest("Move this stud 2 inches"), null);
});

test("partition nailing counts actual stud ends, combines exact nail types and holds stale plans from the guide", async () => {
  const project = frame();
  const [wall] = reviewPartitions(project);
  const { id } = wall.section;
  const draft = { top: { method: "end", nail: "16d-common" }, bottom: { method: "toe", nail: "8d-common" },
    basis: "Synthetic 2021 schedule and access check for the assembly sequence" } as const;
  assert.deepEqual(partitionNailingTakeoff(wall, draft)?.plates.map(({ side, ends, perEnd, count }) => [side, ends, perEnd, count]),
    [["top", 5, 2, 10], ["bottom", 5, 4, 20]]);
  const box = { method: "end", nail: "10d-box" } as const;
  const toe = { method: "toe", nail: "10d-box" } as const;
  assert.deepEqual(partitionNailingTakeoff(wall, { top: box, bottom: toe })?.materials.map(({ nail, count }) => [nail, count]), [["10d-box", 35]]);
  assert.throws(() => savePartitionNailing(project, id, { ...draft, top: { method: "end", nail: "8d-box" } }), /nail listed for this method/);

  const saved = projectSchema.parse(JSON.parse(JSON.stringify(savePartitionNailing(project, id, draft))));
  assert.equal(reviewPartitions(saved)[0].nailing, "current");
  assert.match(guideMarkdown(saved), /Nail takeoff · 10 × 16d common.* \+ 20 × 8d common/);
  const intents = connectionCoverage(saved).intents.filter(({ kind }) => kind === "partition-nailing");
  assert.equal(intents.length, 10);
  assert.ok(intents.every(({ state, current, explicitLocationCount }) => state === "pending" && current && explicitLocationCount === 0));
  assert.equal(new Set(intents.map(({ id }) => id)).size, intents.length);
  assert.equal(intents.filter(({ pieceIds }) => pieceIds.includes(wall.studs[0].id)).length, 2);

  const label = partLabel(saved, wall.studs[0].id);
  const answer = answerPartitionMethods(saved, undefined, label);
  assert.match(answer.rows![0].detail, /20 nails.*40 nails.*Nail takeoff/);
  assert.deepEqual(answer.rows![0].link?.action, { kind: "partition-nailing", sectionId: id });
  assert.match(answerPartitionMethods(saved, undefined, "P999").detail, /does not identify/);

  const prompt = "Move the selected plate 1 inch along Y";
  const topId = wall.joints.find(({ side }) => side === "top")!.plateId;
  const result = await workshopTurn({ project: saved, prompt, selected: [topId], stepId: saved.steps[0].id,
    thread: newWorkspaceThread(prompt, []), findings: validate(saved), selectedSectionId: id, signal: new AbortController().signal });
  const proposal = result.proposal!;
  assert.match(proposal.structuralReview?.detail ?? "", /1 partition fastening plan needs rechecking/);
  assert.equal(reviewPartitions(proposal.project)[0].nailing, "stale");
  assert.ok(validate(proposal.project).some((finding) => finding.id === partitionNailingCheckId(id)));
  assert.equal(connectionCoverage(proposal.project).intents.some(({ kind }) => kind === "partition-nailing"), false);
  assert.doesNotMatch(guideMarkdown(proposal.project), /Nail takeoff · 10 × 16d common/);
  assert.match(guideMarkdown(proposal.project), /Recheck the saved stud-to-plate fastening plan/);

  const changedAuthority = { ...saved, projectCode: { ...saved.projectCode!, buildingAuthority: "Another authority" } };
  assert.equal(reviewPartitions(changedAuthority)[0].nailing, "stale");
  const reclassified = { ...saved, sections: saved.sections.map((section) => section.id === id ? { ...section, generator: null } : section) };
  assert.ok(validate(reclassified).some((finding) => finding.id === partitionNailingCheckId(id)));
  assert.doesNotMatch(guideMarkdown(reclassified), /Nail takeoff · 10 × 16d common/);
  assert.equal(validate(savePartitionNailing(reclassified, id, null)).some((finding) => finding.id === partitionNailingCheckId(id)), false);
});
