import { z } from "zod";
import { partitionNailIds } from "./partitionNailingSchema";
import { backingReactionLinkSchema } from "./partitionBackingLoadsSchema";

export const backingNailMethods = ["end", "toe-first", "toe-opposite"] as const;
export const backingToeAngle = Math.PI / 6;
export const backingNailWoodGravitySchema = z.number().min(0.31).max(0.73);
export const backingNailLayoutSchema = z.strictObject({
  method: z.enum(backingNailMethods),
  nail: z.enum(partitionNailIds),
  count: z.number().int().min(1).max(8),
  spacingIn: z.number().min(0.125).max(8),
  rowRiseIn: z.number().optional(),
  edgeIn: z.number().min(0.125).max(3),
  entryClearanceIn: z.number().min(0.125).max(24),
  pilot: z.strictObject({
    diameterIn: z.number().positive().max(0.25),
    blockGravity: backingNailWoodGravitySchema,
    joistGravity: backingNailWoodGravitySchema,
  }).optional(),
});

export const backingNailYieldInputSchema = z.strictObject({
  blockGravity: backingNailWoodGravitySchema,
  joistGravity: backingNailWoodGravitySchema,
  dowelYieldPsi: z.number().positive().max(500_000),
  otherFactors: z.number().positive().max(10),
});

export const backingNailPlanSchema = backingNailLayoutSchema.extend({
  action: z.enum(["lateral", "withdrawal"]),
  demandLbf: z.number().positive().max(100_000),
  allowableLbf: z.number().positive().max(100_000),
  basis: z.string().trim().min(1).max(500),
  blockReaction: backingReactionLinkSchema.optional(),
  lateralYield: backingNailYieldInputSchema.optional(),
  placementBasis: z.string().trim().min(1).max(500).optional(),
}).refine(({ action, blockReaction, lateralYield }) => !(blockReaction || lateralYield) || action === "lateral",
  "A block reaction or nail yield check requires lateral load.")
  .refine(({ pilot, lateralYield }) => !pilot || !lateralYield ||
    pilot.blockGravity === lateralYield.blockGravity && pilot.joistGravity === lateralYield.joistGravity,
  "Use the same wood specific gravities for pilot holes and nail yield.");

export type BackingNailLayout = z.infer<typeof backingNailLayoutSchema>;
export type BackingNailPlan = z.infer<typeof backingNailPlanSchema>;
export type BackingNailYieldInput = z.infer<typeof backingNailYieldInputSchema>;
export const trialBackingNails: BackingNailLayout = {
  method: "end", nail: "8d-common", count: 2, spacingIn: 1.5, edgeIn: 0.375, entryClearanceIn: 3,
};
