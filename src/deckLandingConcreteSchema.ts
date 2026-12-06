import { z } from "zod";

export const footingBarSizes = ["3", "4", "5", "6", "7", "8"] as const;
export const footingBarCountBounds = { min: 2, max: 80 } as const;
const detail = z.string().trim().min(1).max(400);
export const footingBarLayoutSchema = z.strictObject({ size: z.enum(footingBarSizes),
  count: z.number().int().min(footingBarCountBounds.min).max(footingBarCountBounds.max) });
export type FootingBarLayout = z.infer<typeof footingBarLayoutSchema>;

export const landingConcreteSchema = z.strictObject({
  concretePsi: z.number().min(2500).max(8000),
  pedestalTravelIn: z.number().positive().max(240),
  pedestalAcrossIn: z.number().positive().max(240),
  aggregateIn: z.number().positive().max(3),
  travel: footingBarLayoutSchema,
  across: footingBarLayoutSchema,
  bottomLayer: z.enum(["travel", "across"]),
  development: z.discriminatedUnion("method", [
    z.strictObject({ method: z.literal("straight") }),
    z.strictObject({ method: z.literal("documented"), source: detail }),
  ]),
  source: detail,
});

export type LandingConcreteInput = z.infer<typeof landingConcreteSchema>;
