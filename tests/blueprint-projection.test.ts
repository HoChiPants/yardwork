import assert from "node:assert/strict";
import test from "node:test";
import { blueprintProjection, blueprintShapes } from "../src/blueprintProjection";
import { blueprintDimensionLength, blueprintDimensionsSchema, snapBlueprintPoint } from "../src/blueprintDimensions";
import { blank, part, projectSchema, type Piece } from "../src/model";

const project = blank();
const panel = part("Panel", "plywood", [8, 4, 1], [0, 0, 0], project.steps[0].id, "Test");

test("blueprint dimensions snap to corners before edges and measure each direction", () => {
  const edges: Parameters<typeof snapBlueprintPoint>[1] = [[[0, 0], [12, 0]]];
  assert.deepEqual(snapBlueprintPoint([11.8, 0.1], edges, 0.5), [12, 0]);
  assert.deepEqual(snapBlueprintPoint([10, 0.2], edges, 0.5), [10, 0]);
  assert.deepEqual(snapBlueprintPoint([2.13, 1.39], edges, 0.5), [2.125, 1.375]);
  const mark = { id: crypto.randomUUID(), view: "left" as const, a: [3, 4] as [number, number], b: [6, 8] as [number, number] };
  assert.equal(blueprintDimensionLength({ ...mark, direction: "distance" }), 5);
  assert.equal(blueprintDimensionLength({ ...mark, direction: "horizontal" }), 3);
  assert.equal(blueprintDimensionLength({ ...mark, direction: "vertical" }), 4);
  assert.equal(blueprintDimensionsSchema.safeParse([{ ...mark, b: [3, 7], direction: "horizontal" }]).success, false);
});

test("saved blueprint annotations round-trip in editable project JSON", () => {
  const mark = { id: crypto.randomUUID(), view: "back", name: "Shelf gap", direction: "vertical", a: [0, -18], b: [2, -30] };
  const stored = JSON.stringify({ ...project, pieces: [panel], blueprintDimensions: [mark] });
  const loaded = projectSchema.parse(JSON.parse(stored));
  assert.deepEqual(loaded.blueprintDimensions, [mark]);
  assert.equal(loaded.workspaceDimensions, undefined);
  assert.equal(projectSchema.parse(project).blueprintDimensions, undefined);
});

test("orthographic elevations preserve dimensions and mirror opposite sides", () => {
  const offset: Piece = { ...panel, position: [0, 0, 3] };
  const shapes = blueprintShapes([offset, {
    ...panel, id: "offcut", offcut: true, position: [100, 100, 100],
  }]);
  const front = blueprintProjection(shapes, "front");
  assert.deepEqual([front.left, front.right, front.top, front.bottom], [-4, 4, -2, 2]);
  const left = blueprintProjection(shapes, "left");
  const right = blueprintProjection(shapes, "right");
  const top = blueprintProjection(shapes, "top");
  const bottom = blueprintProjection(shapes, "bottom");
  assert.deepEqual([left.left, left.right, right.left, right.right], [2.5, 3.5, -3.5, -2.5]);
  assert.deepEqual([top.top, top.bottom, bottom.top, bottom.bottom], [2.5, 3.5, -3.5, -2.5]);
  assert.equal(bottom.right - bottom.left, front.right - front.left);
  assert.equal(front.parts.length, 1);
});

test("a front obstruction hides only the covered portion of an edge", () => {
  const blockingPanel: Piece = { ...panel, id: "blocking", size: [2, 8, 1], position: [0, 0, 3] };
  const projection = blueprintProjection(blueprintShapes([panel, blockingPanel]), "front");
  const projectedPanel = projection.parts[0];
  const hasTopSpan = (edges: typeof projectedPanel.visible, start: number, end: number) => edges.some(([a, b]) =>
    a[1] === -2 && b[1] === -2 && Math.abs(Math.min(a[0], b[0]) - start) < 1e-5 &&
    Math.abs(Math.max(a[0], b[0]) - end) < 1e-5);
  assert.ok(hasTopSpan(projectedPanel.visible, -4, -1));
  assert.ok(hasTopSpan(projectedPanel.visible, 1, 4));
  assert.ok(hasTopSpan(projectedPanel.hidden, -1, 1));
});

test("an open hole leaves a real opening through the projected panel", () => {
  const hole: Piece = { ...panel, roundOpenings: [{ axis: 2, center: [0, 0], diameter: 2 }] };
  const behind: Piece = { ...panel, id: "behind", size: [1, 1, 1], position: [0, 0, -2] };
  const front = blueprintProjection(blueprintShapes([hole, behind]), "front");
  assert.ok(front.parts[0].visible.length >= 48, "face-on hole has a ring of visible edges");
  assert.equal(front.parts[1].visible.length, 4, "the edges behind the hole are visible through it");
});

test("a cut plane reduces the drawing to the actual retained stock", () => {
  const cut: Piece = { ...panel, cutPlanes: [{ normal: [1, 0, 0], constant: 2 }] };
  const front = blueprintProjection(blueprintShapes([cut]), "front");
  assert.equal(front.right - front.left, 6);
});
