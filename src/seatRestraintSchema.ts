import { z } from "zod";

const source = z.string().trim().min(1).max(400);
const bearingPsi = z.number().positive().max(100_000);

const seatAttachmentScrewsSchema = z.strictObject({
  planId: z.uuid(),
  caseName: z.string().trim().min(1).max(100),
  inPlaneMomentAllowableLbfIn: z.number().finite().min(0).max(1_000_000_000),
  independentMomentAllowableLbfIn: z.number().finite().min(0).max(1_000_000_000),
  momentReceiverId: z.uuid().optional(),
  source,
});
export type SeatAttachmentScrews = z.infer<typeof seatAttachmentScrewsSchema>;

const transverseBlockSchema = z.strictObject({
  pieceId: z.uuid(),
  beamPsi: bearingPsi,
  blockPsi: bearingPsi,
  attachmentLbf: z.number().positive().max(1_000_000),
  screws: seatAttachmentScrewsSchema.optional(),
  backingId: z.uuid().optional(),
}).refine(({ screws, backingId }) => !screws || !backingId,
  "Choose either a linked screw group or a documented attachment to a modeled backing member.");

const blockingFields = {
  upper: transverseBlockSchema,
  lower: transverseBlockSchema,
  source,
};
export const seatBlockingSchema = z.strictObject(blockingFields)
  .refine(({ upper, lower }) => upper.pieceId !== lower.pieceId, "Select separate upper and lower blocking pieces.");
export type SeatBlockingInput = z.infer<typeof seatBlockingSchema>;

export const seatRestraintSchema = z.strictObject({
  seatId: z.uuid(),
  transverseLbf: z.number().finite().min(-1_000_000).max(1_000_000),
  rollLbfIn: z.number().finite().min(-1_000_000_000).max(1_000_000_000),
  ...blockingFields,
}).refine(({ transverseLbf, rollLbfIn }) => transverseLbf !== 0 || rollLbfIn !== 0,
  "Record a nonzero transverse force or twisting moment.")
  .refine(({ upper, lower }) => upper.pieceId !== lower.pieceId, "Select separate upper and lower blocking pieces.");
export type SeatRestraintInput = z.infer<typeof seatRestraintSchema>;
