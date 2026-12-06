import { z } from "zod";

const allowable = z.number().positive().max(100_000);
export const floorJoistDesignInputSchema = z.strictObject({
  stock: z.string().trim().min(1).max(160),
  source: z.string().trim().min(1).max(400),
  positiveBendingPsi: allowable,
  negativeBendingPsi: allowable,
  shearPsi: allowable,
  modulusPsi: z.number().positive().max(100_000_000),
});
export type FloorJoistDesignInput = z.infer<typeof floorJoistDesignInputSchema>;

const floorJoistDesignEvidenceSchema = floorJoistDesignInputSchema.extend({
  joistId: z.uuid(),
  caseKey: z.string().min(1).max(1800),
  signature: z.string().min(1).max(256),
});
export type FloorJoistDesignEvidence = z.infer<typeof floorJoistDesignEvidenceSchema>;
export const floorJoistDesignEvidenceListSchema = z.array(floorJoistDesignEvidenceSchema).max(4000).refine(
  (rows) => new Set(rows.map(({ joistId, caseKey }) => `${joistId}/${caseKey}`)).size === rows.length,
  "Keep one joist design record per member and load case.",
);
