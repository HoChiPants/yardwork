import { z } from "zod";

const ids = z.uuid();
const text = z.string().trim().min(1).max(400);
const allowable = z.number().positive().max(100_000);
const layout = {
  topId: ids,
  bottomId: ids,
  deckingId: ids,
  postIds: z.tuple([ids, ids]),
  balusterIds: z.array(ids).max(160),
};
const capacity = z.strictObject({
  source: text,
  detail: text,
  maxSpanIn: z.number().positive().max(1200),
  outwardLbf: allowable,
  downwardLbf: allowable,
  infillLbf: allowable,
});
const bay = { ...layout, capacity: capacity.optional() };
export const guardBayInputSchema = z.strictObject(bay).refine(({ topId, bottomId, deckingId, postIds, balusterIds }) => {
  const members = [topId, bottomId, deckingId, ...postIds, ...balusterIds];
  return new Set(members).size === members.length;
}, "Choose distinct members for the rails, deck surface, posts and balusters.");
export type GuardBayInput = z.infer<typeof guardBayInputSchema>;
export const guardBayEvidenceSchema = z.array(z.strictObject({ ...bay, signature: z.string().min(1).max(256) }))
  .max(128).refine((records) => records.every(({ signature: _signature, ...record }) => guardBayInputSchema.safeParse(record).success) &&
    new Set(records.map(({ topId }) => topId)).size === records.length, "Keep one valid bay record per top rail.");
