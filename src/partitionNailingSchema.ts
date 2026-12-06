import { z } from "zod";

// 2021 IRC Table R602.3(1), item 17. Entries apply per stud end.
export const partitionNails = {
  "8d-box": { name: "8d box (2½ in × 0.113 in)", length: 2.5, diameter: 0.113, toe: 4, end: 0 },
  "16d-box": { name: "16d box (3½ in × 0.135 in)", length: 3.5, diameter: 0.135, toe: 3, end: 3 },
  "8d-common": { name: "8d common (2½ in × 0.131 in)", length: 2.5, diameter: 0.131, toe: 4, end: 0 },
  "10d-box": { name: "10d box (3 in × 0.128 in)", length: 3, diameter: 0.128, toe: 4, end: 3 },
  "3x131": { name: "3 in × 0.131 in nail", length: 3, diameter: 0.131, toe: 4, end: 3 },
  "16d-common": { name: "16d common (3½ in × 0.162 in)", length: 3.5, diameter: 0.162, toe: 0, end: 2 },
} as const;

export type PartitionNail = keyof typeof partitionNails;
export const partitionNailIds = Object.keys(partitionNails) as PartitionNail[];
export const partitionNailingChoiceSchema = z.strictObject({ method: z.enum(["end", "toe"]), nail: z.enum(partitionNailIds) })
  .refine(({ method, nail }) => partitionNails[nail][method] > 0, "Choose a nail listed for this method.");
export const partitionNailingInputSchema = z.strictObject({
  top: partitionNailingChoiceSchema,
  bottom: partitionNailingChoiceSchema,
  basis: z.string().trim().min(1).max(500),
});
export const partitionNailingSchema = z.strictObject({
  input: partitionNailingInputSchema,
  signature: z.string().min(1).max(80),
});
export type PartitionNailingChoice = z.infer<typeof partitionNailingChoiceSchema>;
export type PartitionNailingInput = z.infer<typeof partitionNailingInputSchema>;
