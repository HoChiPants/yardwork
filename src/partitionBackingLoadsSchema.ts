import { z } from "zod";

const loadPoint = z.strictObject({
  stationIn: z.number().min(0).max(240),
  forceLbf: z.number().positive().max(100_000),
  direction: z.enum(["down", "up"]),
});

export const backingBlockLoadSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  basis: z.string().trim().min(1).max(500),
  uniformLbf: z.number().min(0).max(100_000),
  points: z.array(loadPoint.extend({ from: z.enum(["block-end", "plate-mark"]) })).max(40),
  section: z.strictObject({ bendingPsi: z.number().positive().max(100_000), shearPsi: z.number().positive().max(100_000),
    basis: z.string().trim().min(1).max(500) }).optional(),
}).refine(({ uniformLbf, points }) => uniformLbf > 0 || points.length > 0, "Record at least one concurrent load.");

export const backingReactionLinkSchema = z.strictObject({
  basisSignature: z.string().min(1).max(80),
  direction: z.enum(["up", "down"]),
});

const category = z.enum(["dead", "live"]);
export const backingJoistTransferInputSchema = z.strictObject({
  caseKey: z.string().min(1).max(4000),
  basis: z.string().trim().min(1).max(500),
  uniformKind: category,
  pointKinds: z.array(category).max(40),
  restraint: z.array(z.strictObject({ joistId: z.uuid(), allowableLbfIn: z.number().positive().max(10_000_000),
    basis: z.string().trim().min(1).max(500) })).max(2).refine((rows) => new Set(rows.map(({ joistId }) => joistId)).size === rows.length,
      "Record one torsional restraint detail per receiving joist."),
});
export const backingJoistTransferSchema = z.strictObject({ input: backingJoistTransferInputSchema, loadSignature: z.string().min(1).max(80) });

export const sharedBackingRestraintInputSchema = z.strictObject({
  clockwiseLbfIn: z.number().min(0).max(10_000_000),
  counterclockwiseLbfIn: z.number().min(0).max(10_000_000),
  basis: z.string().trim().min(1).max(500),
}).refine(({ clockwiseLbfIn, counterclockwiseLbfIn }) => clockwiseLbfIn > 0 || counterclockwiseLbfIn > 0,
  "Record a positive allowable for at least one direction.");

export const sharedBackingRestraintsSchema = z.array(z.strictObject({
  groupId: z.string().min(1).max(80),
  signature: z.string().min(1).max(80),
  input: sharedBackingRestraintInputSchema,
})).refine((rows) => new Set(rows.map(({ groupId }) => groupId)).size === rows.length,
  "Record one shared restraint per joist station and floor load case.");

export type BackingBlockLoad = z.infer<typeof backingBlockLoadSchema>;
export type BackingReactionLink = z.infer<typeof backingReactionLinkSchema>;
export type BackingJoistTransferInput = z.infer<typeof backingJoistTransferInputSchema>;
export type SharedBackingRestraintInput = z.infer<typeof sharedBackingRestraintInputSchema>;
