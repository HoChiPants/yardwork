import { z } from "zod";

const inches = z.number().positive().max(1200);
const lbf = z.number().positive().max(1_000_000);
const resistanceSchema = z.discriminatedUnion("method", [
  z.strictObject({ method: z.literal("footing-weight"), widthIn: inches, lengthIn: inches, thicknessIn: inches,
    effectivePcf: z.number().positive().max(400), weightFactor: z.number().positive().max(1) }),
  z.strictObject({ method: z.literal("documented-resistance"), allowableLbf: lbf }),
]);

export const floorFoundationUpliftInputSchema = z.strictObject({
  source: z.string().trim().min(1).max(400),
  designDemandLbf: z.number().min(0).max(1_000_000),
  resistance: resistanceSchema,
});

export type FloorFoundationUpliftInput = z.infer<typeof floorFoundationUpliftInputSchema>;

const evidenceSchema = floorFoundationUpliftInputSchema.extend({
  postId: z.uuid(),
  signature: z.string().min(1).max(256),
});
export const floorFoundationUpliftEvidenceListSchema = z.array(evidenceSchema).max(256).refine(
  (rows) => new Set(rows.map(({ postId }) => postId)).size === rows.length,
  "Keep one foundation uplift record per post.",
);
