import { z } from "zod";

export const maxPlannerImages = 3;
export const maxPlannerImageCharacters = 950_000;
export const jpegDataPrefix = "data:image/jpeg;base64,";
export const imageNameSchema = z.string().trim().min(1).max(120);
export const plannerImagesSchema = z.array(z.strictObject({
  name: imageNameSchema,
  dataUrl: z.string().max(maxPlannerImageCharacters)
    .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/, "Add a JPEG photo or sketch."),
})).max(maxPlannerImages);
export type PlannerImage = z.infer<typeof plannerImagesSchema>[number];
export const plannerReferenceSchema = z.strictObject({
  notes: z.string().trim().min(1).max(500),
  prompt: z.string().trim().min(1).max(3000),
});
export type PlannerReference = z.infer<typeof plannerReferenceSchema>;
