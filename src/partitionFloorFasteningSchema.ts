import { z } from "zod";
import { partitionNails } from "./partitionNailingSchema";

// 2021 IRC Table R602.3(1), item 15, outside braced wall panels.
export const partitionFloorNails = {
  "16d-common": { name: partitionNails["16d-common"].name, length: 3.5, spacing: 16 },
  "16d-box": { name: partitionNails["16d-box"].name, length: 3.5, spacing: 12 },
  "3x131": { name: partitionNails["3x131"].name, length: 3, spacing: 12 },
} as const;

export const floorNailLayoutSchema = z.strictObject({
  nail: z.enum(["16d-common", "16d-box", "3x131"]),
  sequence: z.enum(["standing", "plate-first"]),
  offsetIn: z.number().finite().min(-12).max(12),
  edgeIn: z.number().finite().min(0.125).max(3),
  endIn: z.number().finite().positive().max(16),
  minimumSpacingIn: z.number().finite().min(0.5).max(16),
  penetrationIn: z.number().finite().min(0.125).max(3.5),
  clearanceIn: z.number().finite().positive().max(24),
});

export const floorNailPlanInputSchema = floorNailLayoutSchema.extend({ basis: z.string().trim().min(1).max(500) });
export const partitionFloorFasteningSchema = z.strictObject({ input: floorNailPlanInputSchema, signature: z.string().min(1).max(80) });
export type FloorNailLayout = z.infer<typeof floorNailLayoutSchema>;
export type FloorNailPlanInput = z.infer<typeof floorNailPlanInputSchema>;

export const trialFloorNailLayout: FloorNailLayout = {
  nail: "16d-common", sequence: "standing", offsetIn: 0, edgeIn: 0.375,
  endIn: 8, minimumSpacingIn: 2, penetrationIn: 1, clearanceIn: 3,
};
