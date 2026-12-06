import { z } from "zod";

const limit = z.number().positive().max(100_000_000).nullable();
export const floorRollBackingInputSchema = z.strictObject({
  allowables: z.tuple([limit, limit, limit, limit, limit, limit]),
  interaction: z.enum(["unverified", "linear"]),
  source: z.string().trim().min(1).max(500),
  confirmed: z.literal(true),
});
export type FloorRollBackingInput = z.infer<typeof floorRollBackingInputSchema>;

export const floorRollBackingEvidenceSchema = floorRollBackingInputSchema.extend({
  backingId: z.uuid(),
  caseKey: z.string().min(1).max(1800),
  signature: z.string().min(1).max(256),
});
export const floorRollBackingEvidenceListSchema = z.array(floorRollBackingEvidenceSchema).max(256).refine((rows) =>
  new Set(rows.map(({ backingId, caseKey }) => JSON.stringify([backingId, caseKey]))).size === rows.length,
  "Keep one backing comparison per member and floor case.");
