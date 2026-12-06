import { z } from "zod";
import { aduUtilitiesSchema } from "./aduUtilitiesSchema";

export const aduMilestone = z.enum([
  "site", "utilities", "building", "structure", "plumbing", "hvac", "electrical",
  "coordination", "permit", "foundation", "rough-in", "enclosure", "finals", "occupancy",
]);

export const aduDrawingRevision = z.string().trim().max(160);
export const aduEvidenceReference = z.string().trim().min(1).max(1000);
export const aduGapStatus = z.enum(["open", "in-progress", "recorded", "not-applicable"]);
export const aduGapProgress = z.strictObject({
  status: aduGapStatus,
  note: z.string().trim().max(1000),
}).refine(({ status, note }) => (status === "open" || status === "in-progress") || !!note,
  "Record a source or reason when closing an item.");
export const aduGapTitle = z.string().trim().min(1).max(140);
export const aduWorkflowSchema = z.strictObject({
  drawingRevision: aduDrawingRevision,
  utilities: aduUtilitiesSchema.optional(),
  evidence: z.partialRecord(aduMilestone, z.strictObject({
    reference: aduEvidenceReference,
    recordedAt: z.iso.datetime(),
    basis: z.string().regex(/^adu-v1-[0-9a-f]+$/),
    reopened: z.literal(true).optional(),
  })),
  gaps: z.record(z.string().regex(/^[a-z0-9-]{1,60}$/), aduGapProgress).optional(),
  customGaps: z.array(z.strictObject({ id: z.uuid(), title: aduGapTitle })).max(100)
    .refine((rows) => new Set(rows.map(({ id }) => id)).size === rows.length, "Use distinct ADU gap IDs.").optional(),
});

export type AduMilestoneId = z.infer<typeof aduMilestone>;
export type AduWorkflow = z.infer<typeof aduWorkflowSchema>;
export type AduGapProgress = z.infer<typeof aduGapProgress>;
