import { z } from "zod";
import { floorHangerHeaderFasteners, floorHangerProductIds } from "./floorHangerReference";

const capacityBasis = z.string().trim().min(1).max(400);
export const floorHangerCapacityInputSchema = z.discriminatedUnion("source", [
  z.strictObject({ source: z.literal("esr-3096-table-20"), basis: capacityBasis, confirmed: z.literal(true) }),
  z.strictObject({ source: z.literal("project-detail"), basis: capacityBasis, confirmed: z.literal(true),
    allowableLbf: z.number().min(0.01).max(100_000) }),
]);
export type FloorHangerCapacityInput = z.infer<typeof floorHangerCapacityInputSchema>;

export const floorHangerPlanSchema = z.strictObject({
  productId: z.enum(floorHangerProductIds),
  headerFastener: z.enum(floorHangerHeaderFasteners).optional(),
  flangeReach: z.number().positive(),
  checkedAt: z.iso.datetime(),
  ends: z.array(z.strictObject({
    joistId: z.uuid(),
    rimId: z.uuid(),
    capacity: z.strictObject({
      detail: floorHangerCapacityInputSchema,
      jointKey: z.string().min(1).max(4000),
    }).optional(),
  })).min(1).max(64),
}).superRefine(({ ends }, ctx) => {
  if (new Set(ends.map(({ joistId, rimId }) => `${joistId}/${rimId}`)).size !== ends.length)
    ctx.addIssue({ code: "custom", path: ["ends"], message: "Choose each joist end only once." });
});
export type FloorHangerPlan = z.infer<typeof floorHangerPlanSchema>;
