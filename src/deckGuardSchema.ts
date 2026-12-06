import { z } from "zod";

const evidenceText = z.string().trim().min(1).max(400);
const lbf = z.number().positive().max(100_000);
const inches = z.number().min(0).max(240);
const route = z.strictObject({
  joistId: z.uuid(),
  blockId: z.uuid().optional(),
  method: z.enum(["positive", "end-grain-withdrawal"]),
  detail: evidenceText,
});
const common = {
  deckingId: z.uuid(),
  supportId: z.uuid(),
  heightIn: inches.positive(),
  downwardLbf: lbf,
  detail: evidenceText,
  source: evidenceText,
  routes: z.array(route).min(1).max(8),
};
const side = z.strictObject({
  ...common, method: z.literal("side"),
  tensionBelowIn: inches,
  compressionBelowIn: inches,
  tensionLbf: lbf,
  compressionLbf: lbf,
});
const top = z.strictObject({
  ...common, method: z.literal("top"),
  ratedHeightIn: inches.positive(),
  outwardLbf: lbf,
});
export const deckGuardInputSchema = z.discriminatedUnion("method", [side, top]);
export type DeckGuardInput = z.infer<typeof deckGuardInputSchema>;
const saved = { postId: z.uuid(), signature: z.string().min(1).max(256) };
export const deckGuardEvidenceSchema = z.array(z.discriminatedUnion("method", [side.extend(saved), top.extend(saved)]))
  .max(128).refine((rows) => new Set(rows.map(({ postId }) => postId)).size === rows.length, "Keep one review per guard post.");
