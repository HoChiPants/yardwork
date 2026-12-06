import { z } from "zod";

const lbf = z.number().positive().max(1_000_000);
const designLbf = z.number().min(0).max(1_000_000);
const detail = z.string().trim().min(1).max(400);
const foundation = z.discriminatedUnion("method", [
  z.strictObject({ method: z.literal("documented"), allowableLbf: lbf }),
  z.strictObject({ method: z.literal("footing-weight"), effectivePcf: z.number().positive().max(400), weightFactor: z.number().positive().max(1) }),
]);
const post = z.strictObject({
  postId: z.uuid(), designLbf, upperLbf: lbf, baseLbf: lbf, foundation,
  connections: detail, foundationSource: detail,
});
const transfer = z.strictObject({
  bearingId: z.uuid(), joistId: z.uuid().optional(), designLbf, allowableLbf: lbf, source: detail,
});
export const landingTransferKey = (bearingId: string, joistId?: string) => `${bearingId}/${joistId ?? "direct"}`;
export const deckStairLandingUpliftSchema = z.strictObject({
  gravityFactor: z.number().min(0).max(1), source: detail,
  posts: z.array(post).max(4).refine((rows) => new Set(rows.map(({ postId }) => postId)).size === rows.length,
    "Use one uplift detail per post."),
  transfers: z.array(transfer).max(192).refine((rows) => new Set(rows.map(({ bearingId, joistId }) => landingTransferKey(bearingId, joistId))).size === rows.length,
    "Use one detail per load-transfer joint."),
});
export type DeckStairLandingUpliftInput = z.infer<typeof deckStairLandingUpliftSchema>;
