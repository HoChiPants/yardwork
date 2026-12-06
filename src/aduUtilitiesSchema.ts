import { z } from "zod";

export const aduUtilityBasis = z.enum(["unknown", "assumed", "drawing", "field"]);
const coordinate = z.number().finite().min(-12000).max(12000);
const positive = (limit: number) => z.number().finite().positive().max(limit).optional();
const available = (limit: number) => z.number().finite().min(0).max(limit).optional();
const common = z.strictObject({
  basis: aduUtilityBasis,
  point: z.tuple([coordinate, coordinate, coordinate]).optional(),
  reference: z.string().trim().max(500),
});

export const aduUtilitiesSchema = z.strictObject({
  power: common.extend({ availableAmps: available(10000), designAmps: positive(10000) }),
  water: common.extend({ pipeSize: positive(48), designFlowGpm: positive(10000), residualPsi: available(1000), minimumPsi: positive(1000) }),
  sewer: common.extend({
    pipeSize: positive(48), startInvert: coordinate.optional(), horizontalFeet: positive(2000), designSlope: positive(12),
  }),
}).superRefine((utilities, ctx) => {
  for (const id of ["power", "water", "sewer"] as const) {
    const item = utilities[id];
    if ((item.basis === "drawing" || item.basis === "field") && (!item.point || !item.reference))
      ctx.addIssue({ code: "custom", path: [id], message: "A drawing or field connection needs a point and a source reference." });
  }
});

export type AduUtilities = z.infer<typeof aduUtilitiesSchema>;
export type AduUtilityId = keyof AduUtilities;
