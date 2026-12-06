import { z } from "zod";
import { trimKitKinds, trimKitStock } from "./trimKitReference";

export const trimKitFaces = ["front", "back", "right", "left", "top", "bottom"] as const;
export const trimKitEdges = ["top", "bottom", "left", "right"] as const;

export const trimKitSchema = z.strictObject({
  kind: z.enum(trimKitKinds),
  target: z.union([
    z.strictObject({ kind: z.enum(["piece", "section", "build"]), id: z.uuid() }),
    z.strictObject({ kind: z.literal("parts"), ids: z.array(z.uuid()).min(2).max(2000)
      .refine((ids) => new Set(ids).size === ids.length, "Select each target part once.") }),
  ]),
  face: z.enum(trimKitFaces),
  edge: z.enum(trimKitEdges),
  inset: z.number().finite().min(0).max(120),
  endInset: z.number().finite().min(0).max(120),
  material: z.enum(trimKitStock.map(({ id }) => id)),
});

export type TrimKitInput = z.infer<typeof trimKitSchema>;
