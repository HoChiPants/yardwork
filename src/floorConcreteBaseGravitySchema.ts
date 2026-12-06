import { z } from "zod";
import { listedPostConditions } from "./floorPostConnectionSchema";

const { reportRevision, ...installationConditions } = listedPostConditions;

const gravityFields = {
  ...installationConditions,
  concreteAllowableLbf: z.number().positive().max(1_000_000),
  source: z.string().trim().min(1).max(400),
};
const abaGravity = z.strictObject({
  ...gravityFields,
  model: z.literal("ABA44").optional(),
  durationFactor: z.union([z.literal(1), z.literal(1.15), z.literal(1.25)]),
});
const cptGravity = z.strictObject({
  ...gravityFields,
  model: z.literal("CPT44Z"),
  durationFactor: z.literal(1),
  postAllowableLbf: z.number().positive().max(1_000_000),
});
export const floorConcreteBaseGravityInputSchema = z.union([abaGravity, cptGravity]);
export type FloorConcreteBaseGravityInput = z.infer<typeof floorConcreteBaseGravityInputSchema>;

const recordFields = {
  postId: z.uuid(),
  baseId: z.uuid(),
  caseKey: z.string().min(1).max(1800),
  signature: z.string().min(1).max(256),
  reportRevision,
};
export const floorConcreteBaseGravityEvidenceListSchema = z.array(z.union([abaGravity.extend(recordFields), cptGravity.extend(recordFields)]))
  .max(256).refine((rows) => new Set(rows.map(({ postId, caseKey }) => `${postId}/${caseKey}`)).size === rows.length,
  "Keep one concrete post base compression record per post and load case.");
