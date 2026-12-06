import { z } from "zod";
import { landingConcreteSchema } from "./deckLandingConcreteSchema";
import { floorFoundationSoilCasesSchema } from "./floorFoundationSoilSchema";

export const floorFootingDimensionLimitIn = 240;
const lengthIn = z.number().positive().max(floorFootingDimensionLimitIn);
const burialIn = z.number().min(0).max(240);
const source = z.string().trim().min(1).max(400);
const offsetIn = z.number().min(-240).max(240);
const momentLbfIn = z.number().min(-1e9).max(1e9);
const caseSignature = z.string().min(1).max(256);
const actionSchema = z.strictObject({
  axialLbf: z.number().min(0).max(1_000_000),
  widthMomentLbfIn: momentLbfIn,
  lengthMomentLbfIn: momentLbfIn,
});
const documentedActionsSchema = z.strictObject({
  source,
  deadOnly: actionSchema,
  deadPlusLive: actionSchema,
});
const bearingOffsetSchema = z.strictObject({ widthIn: offsetIn, lengthIn: offsetIn });

export const footingDepthSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("interior") }),
  z.strictObject({
    type: z.literal("exterior-below-frost"),
    belowUndisturbedIn: burialIn,
    belowFinishedIn: burialIn,
    localFrostMinimumIn: burialIn,
    source,
  }),
  z.strictObject({
    type: z.literal("exterior-alternative"),
    belowUndisturbedIn: burialIn,
    source,
  }),
]);

const footingGeometrySchema = z.strictObject({
  widthIn: lengthIn,
  lengthIn,
  thicknessIn: lengthIn,
  contactWidthIn: lengthIn,
  contactLengthIn: lengthIn,
  concretePcf: z.number().positive().max(400),
  extraPermanentLbf: z.number().min(0).max(1_000_000),
  grossAllowablePsf: z.number().positive().max(100_000),
  siteSource: source,
  depth: footingDepthSchema,
  bearingOffset: bearingOffsetSchema.optional(),
});

export const floorFootingInputSchema = footingGeometrySchema.extend({ actions: documentedActionsSchema.optional() });
export type FloorFootingInput = z.infer<typeof floorFootingInputSchema>;
export type FootingActions = z.infer<typeof documentedActionsSchema>;
export const floorFootingConcreteInputSchema = landingConcreteSchema.extend({ confirmed: z.literal(true) });
export type FloorFootingConcreteInput = z.infer<typeof floorFootingConcreteInputSchema>;
export const lateralFootingStrengthChecks = [
  ["flexureRatio", "Flexure"],
  ["oneWayShearRatio", "One-way shear"],
  ["punchingShearRatio", "Two-way punching shear"],
  ["transferRatio", "Pedestal and footing force transfer"],
] as const;
const ratio = z.number().nonnegative();
const lateralFootingStrength = z.strictObject({ flexureRatio: ratio, oneWayShearRatio: ratio, punchingShearRatio: ratio,
  transferRatio: ratio, source, confirmed: z.literal(true) });
const hasStrengthDemand = (input: z.infer<typeof lateralFootingStrength>) => lateralFootingStrengthChecks.some(([key]) => input[key] > 0);
const strengthMessage = "Record at least one nonzero strength demand-to-capacity ratio.";
export const lateralFootingStrengthInputSchema = lateralFootingStrength.refine(hasStrengthDemand, strengthMessage);
export type LateralFootingStrengthInput = z.infer<typeof lateralFootingStrengthInputSchema>;
const floorFootingEvidenceSchema = footingGeometrySchema.extend({
  postId: z.uuid(),
  signature: caseSignature,
  actionCases: z.array(documentedActionsSchema.extend({ caseKey: z.string().min(1).max(1024), signature: caseSignature }))
    .max(128).refine((rows) => new Set(rows.map(({ caseKey }) => caseKey)).size === rows.length).optional(),
  concreteCases: z.array(floorFootingConcreteInputSchema.extend({ caseKey: z.string().min(1).max(1800), signature: caseSignature }))
    .max(128).refine((rows) => new Set(rows.map(({ caseKey }) => caseKey)).size === rows.length).optional(),
  soilLateralCases: floorFoundationSoilCasesSchema.optional(),
  lateralStrengthCases: z.array(lateralFootingStrength.extend({ caseName: z.string().trim().min(1).max(120), signature: caseSignature })
    .refine(hasStrengthDemand, strengthMessage)).max(128).refine(
    (rows) => new Set(rows.map(({ caseName }) => caseName.toLowerCase())).size === rows.length).optional(),
});
export type FloorFootingEvidence = z.infer<typeof floorFootingEvidenceSchema>;
export const floorFootingEvidenceListSchema = z.array(floorFootingEvidenceSchema).max(128).refine(
  (rows) => new Set(rows.map(({ postId }) => postId)).size === rows.length,
  "Keep one measured footing record per post.",
);
