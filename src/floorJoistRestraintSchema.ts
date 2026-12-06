import { z } from "zod";

export const floorJoistRestraintInputSchema = z.strictObject({
  optionKey: z.string().min(1).max(160),
  source: z.string().trim().min(1).max(400),
});
export type FloorJoistRestraintInput = z.infer<typeof floorJoistRestraintInputSchema>;

const floorJoistRestraintEvidenceSchema = floorJoistRestraintInputSchema.extend({
  joistId: z.uuid(),
  end: z.enum(["start", "far"]),
  signature: z.string().min(1).max(256),
});
export type FloorJoistRestraintEvidence = z.infer<typeof floorJoistRestraintEvidenceSchema>;
export const floorJoistRestraintEvidenceListSchema = z.array(floorJoistRestraintEvidenceSchema).max(4000).refine(
  (rows) => new Set(rows.map(({ joistId, end }) => `${joistId}/${end}`)).size === rows.length,
  "Keep one lateral restraint record per joist end.",
);
