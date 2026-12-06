import { z } from "zod";

const station = z.number().min(-2400).max(4800);
const note = z.string().trim().min(1).max(400);
const device = z.strictObject({
  joistId: z.uuid(),
  atIn: station,
  allowableLbf: z.number().positive().max(100_000),
  detail: note,
});
const common = {
  bandId: z.uuid(),
  deckStartIn: station,
  deckEndIn: station,
  source: note,
};
const inside = z.strictObject({
  ...common, method: z.literal("floor-joists"),
  sheathingSpacingIn: z.number().positive().max(2400),
  devices: z.array(device).min(1).max(64),
});
const wall = z.strictObject({
  ...common, method: z.literal("wall-framing"),
  evenDistributionConfirmed: z.boolean(),
  devices: z.array(device.extend({
    anchor: z.enum(["top-plate", "stud", "header"]),
    penetrationIn: z.number().min(0).max(120),
  })).min(1).max(64),
});

export const deckLateralInputSchema = z.discriminatedUnion("method", [inside, wall]);
export type DeckLateralInput = z.infer<typeof deckLateralInputSchema>;
export type DeckLateralMethod = DeckLateralInput["method"];

const saved = { ledgerId: z.uuid(), signature: z.string().min(1).max(256) };
export const deckLateralEvidenceSchema = z.array(z.discriminatedUnion("method", [inside.extend(saved), wall.extend(saved)]))
  .max(128).refine((rows) => new Set(rows.map(({ ledgerId }) => ledgerId)).size === rows.length,
    "Keep one lateral connection record per deck ledger.");
