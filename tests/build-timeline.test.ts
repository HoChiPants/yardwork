import assert from "node:assert/strict";
import test from "node:test";
import { cutPiece, guideMarkdown } from "../src/engine";
import { addFastenerLocation, makeFastenerPlan, saveFastenerPlan } from "../src/fastenings";
import { blank, part, step } from "../src/model";
import { buildTimeline, placementPath } from "../src/timelineModel";
import { fastenerFinishStepId, fastenerStepsByStage } from "../src/timelineFasteners";
import { guideReadingSteps } from "../src/guideReadingSteps";
import { generateBuildGuide } from "../src/guide";

test("a shared board is cut at first use and both labeled pieces appear in their guide stages", () => {
  const first = step("Fit the first rail");
  const second = step("Fit the second rail");
  const base = blank("Two stage build");
  const rail = part("First rail", "stud", [1.5, 60, 3.5], [0, 30, 0], first.id, "Rails");
  const nextRail = part("Second rail", "stud", [1.5, 35.875, 3.5], [19, 17.9375, 0], second.id, "Rails");
  const project = { ...base, steps: [first, second], pieces: [rail, nextRail] };
  const before = structuredClone(project);
  const { actions, placed } = buildTimeline(project);
  assert.deepEqual(actions.map(({ kind, stageId, installedCount }) => [kind, stageId, installedCount]), [
    ["stock", first.id, 0],
    ["stock", first.id, 0],
    ["place", first.id, 0],
    ["place", second.id, 1],
  ]);
  const [cut, whole] = actions;
  assert.equal(cut.kind, "stock");
  assert.deepEqual(cut.visual?.cut, {
    axis: "length", input: { x: 0, y: 0, width: 3.5, length: 96 },
    size: 60, kerf: 0.125, whole: false, partIds: [rail.id],
  });
  assert.equal(whole.kind, "stock");
  assert.equal(whole.visual?.cut?.whole, true);
  assert.equal(whole.visual?.cut?.input.y, 60.125);
  assert.deepEqual(placed.map(({ id, position }) => ({ id, position })),
    project.pieces.map(({ id, position }) => ({ id, position })));
  assert.deepEqual(project, before);
});

test("an older cut source uses its real long axis and keeps loose stock out of assembly", () => {
  const base = blank("Earlier cut");
  const board = part("Wall rail", "stud", [96, 1.5, 3.5], [0, 0.75, 0], base.steps[0].id, "Rails");
  const project = cutPiece({ ...base, pieces: [board] }, board.id, 40, 0);
  const { actions, placed } = buildTimeline(project);
  const [stock] = actions;
  assert.equal(stock.kind, "stock");
  assert.equal(stock.visual?.length, 96);
  assert.equal(stock.visual?.width, 3.5);
  assert.equal(stock.visual?.parts.find(({ label }) => label === "P001")?.length, 40);
  assert.deepEqual(placed.map(({ id }) => id), [board.id]);
});

test("a shelf can fit in its final pose but be blocked by a rail installed too early", () => {
  const { id } = step("Lower shelf");
  const shelf = part("Shelf", "plywood", [36, 0.75, 16], [0, 10, 0], id, "Shelving");
  const overhead = part("Upper rail", "stud", [36, 1.5, 3.5], [0, 31, 5], id, "Shelving");
  const under = part("Bearing rail", "stud", [36, 1.5, 3.5], [0, 8.875, 5], id, "Shelving");
  const labels = new Map([[overhead.id, "P002"], [under.id, "P003"]]);
  assert.equal(placementPath(shelf, [under], labels, true).obstruction, undefined);
  const result = placementPath(shelf, [under, overhead], labels, true);
  assert.equal(result.obstruction?.label, "P002 Upper rail");
  assert.ok(result.obstruction.progress > 0 && result.obstruction.progress < 1);
});

test("a back panel can lower between already installed sides", () => {
  const { id } = step("Fit the case");
  const left = part("Left side", "plywood", [0.75, 12, 14], [-5.375, 6, 0], id, "Case");
  const right = part("Right side", "plywood", [0.75, 12, 14], [5.375, 6, 0], id, "Case");
  const back = part("Back", "plywood", [10, 12, 0.75], [0, 6, -6.625], id, "Case");
  const path = placementPath(back, [left, right], new Map());
  assert.equal(path.obstruction, undefined);
  assert.equal(path.start[0], back.position[0]);
  assert.equal(path.start[2], back.position[2]);
  assert.ok(path.start[1] > back.position[1]);
});

test("the guide and timeline name an obstruction when all tried approaches are blocked", () => {
  const project = blank("Enclosed placement");
  const { id } = project.steps[0];
  const add = (name: string, size: [number, number, number], position: [number, number, number]) =>
    part(name, "plywood", size, position, id, "Case");
  const insert = add("Captured block", [2, 2, 2], [0, 3, 0]);
  project.pieces = [
    add("Left wall", [0.75, 6, 5], [-1.875, 3, 0]),
    add("Right wall", [0.75, 6, 5], [1.875, 3, 0]),
    add("Back wall", [3, 6, 0.75], [0, 3, -1.875]),
    add("Front wall", [3, 6, 0.75], [0, 3, 1.875]),
    add("Cap", [5, 0.75, 5], [0, 6.375, 0]),
    insert,
  ];
  const action = buildTimeline(project).actions.find((action) => action.kind === "place" && action.piece.id === insert.id);
  const warning = action?.notes?.[0];
  assert.ok(warning);
  assert.match(warning, /The shown approach crosses/);
  const markdown = guideMarkdown(project, { workshopOrder: true });
  assert.match(markdown, /Placement approach review/);
  assert.ok(markdown.includes(`Captured block · ${warning}`));
});

test("screw playback follows both members and withholds missing or conflicting tip geometry", () => {
  const base = blank("Screw playback");
  const fit = step("Fit the front");
  const back = part("Back", "plywood", [10, 10, 0.75], [0, 5, 0], base.steps[0].id, "Box");
  const front = part("Front", "plywood", [10, 10, 0.75], [0, 5, 0.75], fit.id, "Box");
  const project = { ...base, steps: [...base.steps, fit], pieces: [front, back] };
  const draft = addFastenerLocation(makeFastenerPlan(project, front.id, back.id));
  draft.locations[0].entranceLocal = [0, 0, 0.375];
  draft.locations[0].driveLocal = [0, 0, -1];

  const actionsFor = (depth: number | null) => buildTimeline(saveFastenerPlan(project, {
    ...draft, measurements: { ...draft.measurements, surfaceToTipDepth: depth,
      basis: "Synthetic test measurement", measuredAt: "2026-11-17T09:00:00Z" },
  })).actions;

  const measured = actionsFor(1);
  const action = measured.at(-1);
  assert.equal(action?.kind, "fastener");
  assert.equal(action.stageId, fit.id);
  assert.equal(action.installedCount, 2);
  assert.match(measured.at(-2)?.title ?? "", /Drill pilot holes/);
  assert.equal(measured.at(-3)?.kind, "place");
  const drill = measured.at(-2);
  assert.equal(drill?.kind, "fastener");
  assert.match(drill.hold ?? "", /Pilot diameter and depth are pending/);
  assert.deepEqual(drill.worksheet?.columns, ["From −X edge", "From −Y edge"]);
  assert.deepEqual(drill.worksheet?.rows, [{ label: "W001/F001", values: ["5 in", "5 in"] }]);
  assert.deepEqual(action.visual?.entry, [0, 5, 1.125]);
  assert.deepEqual(action.visual?.tip, [0, 5, 0.125]);

  const mark = actionsFor(null).at(-1);
  assert.equal(mark?.kind, "fastener");
  assert.deepEqual(mark.visual?.entry, action.visual?.entry);
  assert.equal(mark.visual?.tip, undefined);
  const conflict = actionsFor(2).at(-1);
  assert.equal(conflict?.kind, "fastener");
  assert.equal(conflict.visual, undefined);
});


test("the filled screw finish follows assembly and precedes the coating step", () => {
  const assembly = step("Assemble");
  const paint = step("Paint");
  const finish = step("Finish");
  const generated = { kind: "painting" as const, planId: paint.id, fingerprint: "synthetic", title: "Paint", notes: "" };
  assert.equal(fastenerFinishStepId([assembly, { ...paint, generated }, finish], assembly.id), paint.id);
});


test("the reading order joins routine prep and matched instructions to their assembly without changing saved steps", () => {
  const project = blank("Guided case");
  const fit = step("Fit the case", "Clamp the outside corner first.");
  const back = part("Back", "plywood", [6, 8, 0.75], [0, 4, 0], fit.id, "01 · Fit the case");
  const front = part("Front", "plywood", [6, 8, 0.75], [0, 4, 0.75], fit.id, "01 · Fit the case");
  const model = { ...project, steps: [...project.steps, fit], pieces: [back, front] };
  const draft = addFastenerLocation(makeFastenerPlan(model, front.id, back.id));
  draft.locations[0].entranceLocal = [0, 0, 0.375];
  draft.locations[0].driveLocal = [0, 0, -1];
  const saved = generateBuildGuide(saveFastenerPlan(model, draft));
  const target = saved.pieces[0].stepId;
  const prep = saved.steps.find(({ generated }) => generated?.kind === "wood-fastener-preparation")!;
  const scheduled = fastenerStepsByStage(saved);
  const before = structuredClone(saved);
  const guide = guideReadingSteps(saved, scheduled);
  assert.equal(guide.redirects.get(prep.id), target);
  const assembly = guide.steps.find(({ id }) => id === target);
  assert.equal(assembly?.title, "Fit the case");
  assert.match(assembly?.notes ?? "", /Clamp the outside corner first/);
  const timeline = buildTimeline(saved);
  assert.equal(timeline.stepRedirects.get(prep.id), target);
  assert.deepEqual(timeline.placed.map(({ id }) => id), [back.id, front.id]);
  const markdown = guideMarkdown(saved, { workshopOrder: true });
  assert.doesNotMatch(markdown, /^## \d+\. Review wood-fastener locations:/m);
  assert.match(markdown, /\| W001\/F001 \| 3 in \| 4 in \|/);
  assert.deepEqual(saved, before);

  const custom = { ...saved, steps: saved.steps.map((item) => item.id === prep.id
    ? { ...item, notes: item.notes + "\nUse my test block." } : item) };
  assert.ok(guideReadingSteps(custom, scheduled).steps.some(({ id }) => id === prep.id));
  const completed = { ...saved, steps: saved.steps.map((item) => item.id === prep.id
    ? { ...item, complete: true } : item) };
  assert.ok(guideReadingSteps(completed, scheduled).steps.some(({ id }) => id === prep.id));
});
