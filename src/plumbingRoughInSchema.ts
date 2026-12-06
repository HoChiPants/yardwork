import { z } from "zod";
import { waterRunEnd } from "./waterFittingSchema";
import { homeDepotInternetNumber } from "./homeDepotCatalogSchema";

const id = z.uuid();
const name = z.string().trim().min(1).max(80);
const inch = z.number().finite().min(-12000).max(12000);
export const plumbingPoint = z.tuple([inch, inch, inch]);
const anchor = z.strictObject({ pieceId: id, basis: z.string().min(1).max(32000) });
const supply = z.strictObject({
  fixtureEnd: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("stop"), stopId: id }),
    z.strictObject({ kind: z.literal("stub"), port: waterRunEnd }),
  ]).optional(),
  source: waterRunEnd.optional(),
});
const waypoint = z.strictObject({
  id,
  point: plumbingPoint,
  fitting: name.optional(),
  vent: z.boolean().optional(),
  anchor: anchor.optional(),
});

export const gravityDrainSchema = z.strictObject({
  start: z.enum(["trap-outlet", "wall-stub"]),
  size: name,
  outsideDiameter: z.number().finite().positive().max(24),
  designSlope: z.number().finite().positive().max(12),
  waypoints: z.array(waypoint).min(2).max(16),
}).superRefine(({ waypoints }, ctx) => {
  if (new Set(waypoints.map(({ id }) => id)).size !== waypoints.length)
    ctx.addIssue({ code: "custom", path: ["waypoints"], message: "Use distinct waypoint IDs." });
  for (let i = 1; i < waypoints.length; i++) {
    const first = waypoints[i - 1].point, next = waypoints[i].point;
    if (Math.hypot(...next.map((value, axis) => value - first[axis])) < 0.0001)
      ctx.addIssue({ code: "custom", path: ["waypoints", i], message: "Give each segment a nonzero length." });
  }
});

export const plumbingFixtureInput = z.strictObject({
  name,
  hot: supply,
  cold: supply,
  sinkDrainId: id.optional(),
  gravity: gravityDrainSchema.optional(),
  catalog: z.strictObject({
    internetNumber: homeDepotInternetNumber,
    model: z.string().trim().min(1).max(120).optional(),
    deckThickness: z.number().finite().positive().max(24).optional(),
    holeDiameter: z.number().finite().positive().max(24).optional(),
    holeCount: z.number().int().min(1).max(12).optional(),
  }).optional(),
});
const observation = z.strictObject({
  id,
  basis: gravityDrainSchema,
  sinkDrainId: id.optional(),
  measuredIds: z.array(id).min(1).max(16),
  notes: z.string().trim().max(500),
}).refine(({ basis, measuredIds }) =>
  new Set(measuredIds).size === measuredIds.length &&
  measuredIds.every((id) => basis.waypoints.some((row) => row.id === id)),
"Field observations must refer to recorded waypoints.");

export const plumbingFixtureSchema = plumbingFixtureInput.extend({
  id,
  observations: z.array(observation).max(32).optional(),
});
export type PlumbingFixtureInput = z.infer<typeof plumbingFixtureInput>;
export type PlumbingFixture = z.infer<typeof plumbingFixtureSchema>;
export type GravityDrain = z.infer<typeof gravityDrainSchema>;
export type DrainWaypoint = GravityDrain["waypoints"][number];
export type FixtureSupply = PlumbingFixture["hot"];
