import { z } from "zod";

export const paintFaces = ["+X", "-X", "+Y", "-Y", "+Z", "-Z", "cut edges"] as const;
const unique = (values: readonly string[]) => new Set(values).size === values.length;
const area = z.number().min(0).max(1_000_000);

export const paintCoatSchema = z.strictObject({
  product: z.string().trim().min(1).max(120),
  coats: z.number().int().min(1).max(12),
  coverage: z.number().min(1).max(5000),
  canGallons: z.number().min(0.03125).max(55),
  recoatHours: z.number().min(0).max(720).optional(),
});

export const paintInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  surface: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("measured"), gross: area.positive() }),
    z.strictObject({
      kind: z.literal("modeled"),
      partIds: z.array(z.string().min(1).max(100)).min(1).max(200).refine(unique, "Choose each part once."),
      faces: z.array(z.enum(paintFaces)).min(1).max(paintFaces.length).refine(unique, "Choose each face once."),
    }),
  ]),
  excluded: area,
  allowance: z.number().min(0).max(100),
  primer: paintCoatSchema.optional(),
  topcoat: paintCoatSchema,
  notes: z.string().trim().max(500),
});

export const paintPlanSchema = paintInputSchema.extend({
  id: z.string().min(1).max(100),
  geometry: z.array(z.string().min(1).max(4000)).max(200).optional(),
}).refine(({ surface, geometry }) => surface.kind === "modeled"
  ? geometry?.length === surface.partIds.length
  : geometry === undefined, "Modeled paint plans need a geometry record for each part.");

export const paintPlansSchema = z.array(paintPlanSchema).max(30)
  .refine((plans) => unique(plans.map(({ id }) => id)), "Paint plan IDs must be unique.");

export type PaintCoat = z.infer<typeof paintCoatSchema>;
export type PaintFace = typeof paintFaces[number];
export type PaintInput = z.infer<typeof paintInputSchema>;
export type PaintPlan = z.infer<typeof paintPlanSchema>;
