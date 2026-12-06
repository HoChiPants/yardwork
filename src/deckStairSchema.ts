import { z } from "zod";

const inches = z.number().positive().max(12_000);
const detail = z.string().trim().min(1).max(400);
const framing = {
  upperSupportId: z.uuid(),
  spanIn: inches,
  blankDepthIn: inches,
  blankThicknessIn: inches,
  spacingIn: inches,
  count: z.number().int().min(2).max(100),
  upperDetail: detail,
  bottomDetail: detail,
  source: detail,
  hangerLbf: z.number().positive().max(100_000),
};
export const deckStairFramingSchema = z.discriminatedUnion("method", [
  z.strictObject({ ...framing, method: z.literal("cut"), throatIn: inches }),
  z.strictObject({ ...framing, method: z.literal("solid") }),
]);
const flight = {
  upperId: z.uuid(),
  lowerId: z.uuid(),
  clearWidthIn: inches,
  risers: z.number().int().min(2).max(1_201),
  treadThicknessIn: inches.optional(),
  nosingIn: z.number().min(0).max(12).optional(),
  handrail: detail.optional(),
  framing: deckStairFramingSchema.optional(),
};
export const deckStairInputSchema = z.strictObject(flight).refine(({ upperId, lowerId, framing }) =>
  upperId !== lowerId && (!framing || ![upperId, lowerId].includes(framing.upperSupportId)),
"Use separate landing datums and a distinct structural receiver.");
export type DeckStairInput = z.infer<typeof deckStairInputSchema>;
export const deckStairEvidenceSchema = z.array(z.strictObject({ ...flight, signature: z.string().min(1).max(256) })).max(128)
  .refine((rows) => new Set(rows.map(({ upperId, lowerId }) => `${upperId}/${lowerId}`)).size === rows.length &&
    rows.every(({ signature: _signature, ...record }) => deckStairInputSchema.safeParse(record).success), "Keep one valid comparison per pair of stair landings.");
