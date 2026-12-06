import { z } from "zod";
import { seatBlockingSchema } from "./seatRestraintSchema";

export const floorBeamEvidenceInputSchema = z.strictObject({
  stock: z.string().trim().min(1).max(160),
  source: z.string().trim().min(1).max(400),
  bendingPsi: z.number().positive().max(100_000),
  shearPsi: z.number().positive().max(100_000),
  modulusPsi: z.number().positive().max(100_000_000),
  weightPlf: z.number().positive().max(10_000),
});
export type FloorBeamEvidenceInput = z.infer<typeof floorBeamEvidenceInputSchema>;

const floorBeamEvidenceSchema = floorBeamEvidenceInputSchema.extend({
  pieceId: z.uuid(),
  caseKey: z.string().min(1).max(1800),
  signature: z.string().min(1).max(500_000),
});
export type FloorBeamEvidence = z.infer<typeof floorBeamEvidenceSchema>;

export const floorBeamEvidenceListSchema = z.array(floorBeamEvidenceSchema).max(128).refine(
  (rows) => new Set(rows.map(({ pieceId, caseKey }) => `${pieceId}/${caseKey}`)).size === rows.length,
  "Keep one beam evidence record per member and load case.",
);

const torqueLimit = z.number().positive().max(100_000_000);
export const floorBeamRollInputSchema = z.strictObject({
  source: z.string().trim().min(1).max(500),
  memberLbfIn: torqueLimit,
  restraints: z.array(z.union([
    z.strictObject({ supportId: z.uuid(), clockwiseLbfIn: z.number().min(0).max(100_000_000),
      counterclockwiseLbfIn: z.number().min(0).max(100_000_000) }),
    z.strictObject({ supportId: z.uuid(), blocking: z.strictObject({
      clockwise: seatBlockingSchema.optional(),
      counterclockwise: seatBlockingSchema.optional(),
    }).refine(({ clockwise, counterclockwise }) => clockwise !== undefined || counterclockwise !== undefined,
      "Record the blocks that resist at least one direction.") }),
  ])).min(1).max(3).refine((seats) => new Set(seats.map(({ supportId }) => supportId)).size === seats.length,
    "Record each rotation restraint once."),
  confirmed: z.literal(true),
});
export type FloorBeamRollInput = z.infer<typeof floorBeamRollInputSchema>;

export const floorBeamRollEvidenceListSchema = z.array(floorBeamRollInputSchema.extend({
  pieceId: z.uuid(),
  caseKey: z.string().min(1).max(1800),
  signature: z.string().min(1).max(256),
})).max(256).refine(
  (rows) => new Set(rows.map(({ pieceId, caseKey }) => `${pieceId}/${caseKey}`)).size === rows.length,
  "Keep one beam roll comparison per member and load case.",
);

export const woodSeatBearingInputSchema = z.strictObject({
  loadedPsi: z.number().positive().max(100_000),
  supportPsi: z.number().positive().max(100_000),
  source: z.string().trim().min(1).max(400),
});
export type WoodSeatBearingInput = z.infer<typeof woodSeatBearingInputSchema>;

export const floorSeatEvidenceInputSchema = z.strictObject({
  beamPsi: z.number().positive().max(100_000),
  supportPsi: z.number().positive().max(100_000),
  source: z.string().trim().min(1).max(400),
});
export type FloorSeatEvidenceInput = z.infer<typeof floorSeatEvidenceInputSchema>;

const floorSeatEvidenceSchema = floorSeatEvidenceInputSchema.extend({
  beamId: z.uuid(),
  supportId: z.uuid(),
  caseKey: z.string().min(1).max(1800),
  signature: z.string().min(1).max(2000),
});
export type FloorSeatEvidence = z.infer<typeof floorSeatEvidenceSchema>;

export const floorSeatEvidenceListSchema = z.array(floorSeatEvidenceSchema).max(256).refine(
  (rows) => new Set(rows.map(({ beamId, supportId, caseKey }) => `${beamId}/${supportId}/${caseKey}`)).size === rows.length,
  "Keep one bearing evidence record per wood seat and load case.",
);

export const floorPostEvidenceInputSchema = z.strictObject({
  stock: z.string().trim().min(1).max(160),
  source: z.string().trim().min(1).max(400),
  compressionPsi: z.number().positive().max(100_000),
  stabilityPsi: z.number().positive().max(100_000_000),
  effectiveWidthIn: z.number().positive().max(1200),
  effectiveDepthIn: z.number().positive().max(1200),
  selfWeightLbf: z.number().positive().max(10_000),
  bending: z.strictObject({
    widthPsi: z.number().positive().max(100_000).optional(),
    depthPsi: z.number().positive().max(100_000).optional(),
    effectiveEdgewiseIn: z.number().positive().max(1200).optional(),
    confirmed: z.literal(true),
  }).refine(({ widthPsi, depthPsi }) => widthPsi !== undefined || depthPsi !== undefined,
    "Enter an adjusted bending design value for at least one direction.").optional(),
});

export type FloorPostEvidenceInput = z.infer<typeof floorPostEvidenceInputSchema>;

const floorPostEvidenceSchema = floorPostEvidenceInputSchema.extend({
  postId: z.uuid(),
  caseKey: z.string().min(1).max(1800),
  signature: z.string().min(1).max(256),
});
export type FloorPostEvidence = z.infer<typeof floorPostEvidenceSchema>;
export const floorPostEvidenceListSchema = z.array(floorPostEvidenceSchema).max(128).refine(
  (rows) => new Set(rows.map(({ postId, caseKey }) => `${postId}/${caseKey}`)).size === rows.length,
  "Keep one post record per member and load case.",
);
