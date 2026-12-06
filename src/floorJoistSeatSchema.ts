import { z } from "zod";
import { woodSeatBearingInputSchema } from "./floorBeamSchema";

const joistSeatKey = z.strictObject({ joistId: z.uuid(), supportId: z.uuid(), end: z.enum(["start", "interior", "far"]) });
export type FloorJoistSeatKey = z.infer<typeof joistSeatKey>;

const floorJoistSeatEvidenceSchema = woodSeatBearingInputSchema.extend(joistSeatKey.shape).extend({
  caseKey: z.string().min(1).max(1800),
  signature: z.string().min(1).max(2000),
});

export type FloorJoistSeatEvidence = z.infer<typeof floorJoistSeatEvidenceSchema>;

export function floorJoistSeatKey({ joistId, supportId, end }: FloorJoistSeatKey) {
  return `${joistId}/${supportId}/${end}`;
}

export const floorJoistSeatEvidenceListSchema = z.array(floorJoistSeatEvidenceSchema).max(4000).refine(
  (records) => new Set(records.map((record) => `${floorJoistSeatKey(record)}/${record.caseKey}`)).size === records.length,
  "Keep one bearing comparison per joist seat and load case.",
);

export const floorJoistUpliftInputSchema = z.strictObject({
  allowableLbf: z.number().positive().max(100_000),
  hangerDownwardLbf: z.number().positive().max(100_000).optional(),
  source: z.string().trim().min(1).max(500),
  engagesAtSeat: z.literal(true),
});
export type FloorJoistUpliftInput = z.infer<typeof floorJoistUpliftInputSchema>;

const floorJoistUpliftEvidenceSchema = floorJoistUpliftInputSchema.extend(joistSeatKey.shape).extend({
  caseKey: z.string().min(1).max(1800),
  signature: z.string().min(1).max(80),
});
export type FloorJoistUpliftEvidence = z.infer<typeof floorJoistUpliftEvidenceSchema>;
export const floorJoistUpliftEvidenceListSchema = z.array(floorJoistUpliftEvidenceSchema).max(4000).refine(
  (records) => new Set(records.map((record) => `${floorJoistSeatKey(record)}/${record.caseKey}`)).size === records.length,
  "Keep one uplift comparison per joist seat and load case.",
);
