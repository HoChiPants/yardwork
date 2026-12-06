import { z } from "zod";
import type { Point2 } from "./convexHull";

const viewSchema = z.enum(["front", "top", "left", "right", "back", "bottom"]);
export type BlueprintView = z.infer<typeof viewSchema>;
const directionSchema = z.enum(["distance", "horizontal", "vertical"]);
export type BlueprintDimensionDirection = z.infer<typeof directionSchema>;
// Allow paper margins beyond the workspace coordinate range.
const coordinate = z.number().min(-100000).max(100000);
const projectedPoint = z.tuple([coordinate, coordinate]);

export function blueprintDimensionLength({ a, b, direction }: {
  a: Point2;
  b: Point2;
  direction: BlueprintDimensionDirection;
}) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (direction === "horizontal") return Math.abs(dx);
  if (direction === "vertical") return Math.abs(dy);
  return Math.hypot(dx, dy);
}

const blueprintDimensionSchema = z.strictObject({
  id: z.string().uuid(),
  view: viewSchema,
  direction: directionSchema,
  name: z.string().trim().min(1).max(80).regex(/^[^\r\n]+$/).optional(),
  a: projectedPoint,
  b: projectedPoint,
}).refine((mark) => {
  const length = blueprintDimensionLength(mark);
  return Number.isFinite(length) && length > 1e-6;
}, "Choose two points with a measurable distance.");

export type BlueprintDimension = z.infer<typeof blueprintDimensionSchema>;
export const blueprintDimensionsSchema = z.array(blueprintDimensionSchema).max(100)
  .refine((marks) => new Set(marks.map(({ id }) => id)).size === marks.length, "Keep one entry per blueprint dimension.");

export function snapBlueprintPoint(point: Point2, edges: readonly [Point2, Point2][], radius: number): Point2 {
  let corner: Point2 | undefined, edge: Point2 | undefined;
  let cornerDistance = radius, edgeDistance = radius;
  for (const [a, b] of edges) {
    for (const end of [a, b]) {
      const distance = Math.hypot(end[0] - point[0], end[1] - point[1]);
      if (distance < cornerDistance) {
        corner = end;
        cornerDistance = distance;
      }
    }
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) continue;
    const t = Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared));
    const nearest: Point2 = [a[0] + t * dx, a[1] + t * dy];
    const distance = Math.hypot(nearest[0] - point[0], nearest[1] - point[1]);
    if (distance < edgeDistance) {
      edge = nearest;
      edgeDistance = distance;
    }
  }
  return corner ?? edge ?? [Math.round(point[0] * 8) / 8, Math.round(point[1] * 8) / 8];
}
