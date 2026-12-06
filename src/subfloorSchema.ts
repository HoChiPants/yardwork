import { z } from "zod";

export const subfloorChecksSchema = z.array(z.uuid()).max(32).refine(
  (ids) => new Set(ids).size === ids.length,
  "Keep one subfloor check per panel.",
);

export const subfloorAdhesivePlansSchema = z.array(z.strictObject({
  panelId: z.uuid(),
  contactSignature: z.string().min(1).max(32_000),
})).max(32).refine(
  (rows) => new Set(rows.map(({ panelId }) => panelId)).size === rows.length,
  "Keep one adhesive plan per subfloor sheet.",
);

export const subfloorNailPlanSchema = z.strictObject({
  panelId: z.uuid(),
  schedule: z.enum(["deformed-6d", "common-8d"]),
  signature: z.string().min(1).max(64),
});

export const subfloorNailPlansSchema = z.array(subfloorNailPlanSchema).max(32).refine(
  (rows) => new Set(rows.map(({ panelId }) => panelId)).size === rows.length,
  "Keep one fastening plan per subfloor sheet.",
);

export type SubfloorNailPlan = z.infer<typeof subfloorNailPlanSchema>;

export const subfloorJoistSpanInputSchema = z.strictObject({
  species: z.enum(["spf", "dfir", "hemfir", "syp"]),
  spacing: z.literal([12, 16, 19.2, 24]),
});
export const subfloorJoistLoadSchema = z.strictObject({
  livePsf: z.number().min(0).max(500),
  deadPsf: z.number().min(0).max(500),
  widthIn: z.number().min(0.01).max(240),
  basis: z.string().trim().min(1).max(250),
  normalDuration: z.literal(true).optional(),
}).refine(({ livePsf, deadPsf }) => livePsf + deadPsf >= 0.01, "Enter a total load of at least 0.01 psf.");
export type SubfloorJoistLoad = z.infer<typeof subfloorJoistLoadSchema>;

export const floorOpeningAllowanceSchema = z.strictObject({
  allowableLbf: z.number().min(0.01).max(100_000),
  basis: z.string().trim().min(1).max(400),
  confirmed: z.literal(true),
});
export type FloorOpeningAllowance = z.infer<typeof floorOpeningAllowanceSchema>;
const openingKey = z.string().regex(/^binding-v1-[a-f0-9]{16}$/);
export const floorOpeningLoadPlansSchema = z.array(z.strictObject({
  panelId: z.uuid(),
  openingIndex: z.number().int().min(0).max(5),
  cutKey: openingKey,
  membersKey: openingKey,
  load: subfloorJoistLoadSchema,
  allowances: z.array(z.strictObject({
    pairKey: openingKey,
    jointKey: openingKey,
    detail: floorOpeningAllowanceSchema,
  })).max(64).refine((rows) => new Set(rows.map(({ pairKey }) => pairKey)).size === rows.length,
    "Record one allowance for each opening joint.").optional(),
})).max(192).refine((rows) => new Set(rows.map(({ panelId, cutKey }) => `${panelId}/${cutKey}`)).size === rows.length,
  "Keep one load case per floor opening.");
export type FloorOpeningLoadPlan = z.infer<typeof floorOpeningLoadPlansSchema>[number];

export const subfloorJoistPlansSchema = z.array(z.strictObject({
  panelId: z.uuid(),
  reference: subfloorJoistSpanInputSchema.extend({ members: z.string().min(1).max(4000) }).nullable(),
  load: subfloorJoistLoadSchema.optional(),
})).max(32).refine((rows) => new Set(rows.map(({ panelId }) => panelId)).size === rows.length,
  "Keep one joist bearing check per subfloor sheet.");
export type SubfloorJoistSpanInput = z.infer<typeof subfloorJoistSpanInputSchema>;
