import { z } from "zod";

const moment = z.number().min(-1e9).max(1e9);
const stress = z.number().min(1).max(100_000);
const length = z.number().min(0.1).max(10_000);
export const floorPostMomentPatternSchema = z.discriminatedUnion("distribution", [
  z.strictObject({ distribution: z.literal("uniform"), spanIn: length }),
  z.strictObject({ distribution: z.literal("point"), spanIn: length, heightIn: length }),
]).refine((pattern) => pattern.distribution !== "point" || pattern.heightIn < pattern.spanIn,
  "The point load must be between the lower and upper restraints.");
export type FloorPostMomentPattern = z.infer<typeof floorPostMomentPatternSchema>;

const input = z.strictObject({
  axialCompressionLbf: z.number().min(0).max(1_000_000),
  widthMomentLbfIn: moment,
  depthMomentLbfIn: moment,
  compressionPsi: stress,
  stabilityPsi: z.number().min(1000).max(20_000_000),
  widthBendingPsi: stress.nullable(),
  depthBendingPsi: stress.nullable(),
  effectiveWidthIn: length,
  effectiveDepthIn: length,
  effectiveBendingIn: length.nullable(),
  source: z.string().trim().min(1).max(400),
  confirmed: z.literal(true),
  momentPattern: floorPostMomentPatternSchema.optional(),
});
const canCheck = ({ widthMomentLbfIn, depthMomentLbfIn, widthBendingPsi, depthBendingPsi, effectiveBendingIn }: z.infer<typeof input>) =>
  (widthMomentLbfIn !== 0 || depthMomentLbfIn !== 0) && (!widthMomentLbfIn || !!widthBendingPsi) && (!depthMomentLbfIn || !!depthBendingPsi) &&
  (!widthMomentLbfIn || !depthMomentLbfIn || !!effectiveBendingIn);
const valuesMessage = "Record a nonzero bending moment, an adjusted bending value in each loaded direction and the effective bending length for biaxial bending.";
export const floorPostLateralInputSchema = input.refine(canCheck, valuesMessage);
export type FloorPostLateralInput = z.infer<typeof floorPostLateralInputSchema>;
export const upperPostRestraintInputSchema = z.strictObject({
  beamId: z.uuid(),
  caseName: z.string().trim().min(1).max(120),
  source: z.string().trim().min(1).max(400),
  coversSameLoadCase: z.literal(true),
});
export type UpperPostRestraintInput = z.infer<typeof upperPostRestraintInputSchema>;
export const beamBracingLayoutSchema = z.strictObject({
  nearIn: z.number().min(0).max(10_000),
  farIn: z.number().min(0).max(10_000),
  axialAt: z.enum(["near", "far"]),
});
export type BeamBracingLayout = z.infer<typeof beamBracingLayoutSchema>;
const braceAllowable = z.number().positive().max(1_000_000);
export const beamDiagonalCompressionSchema = z.strictObject({
  grade: z.string().trim().min(1).max(160),
  compressionPsi: stress,
  stabilityPsi: z.number().min(1000).max(20_000_000),
});
export type BeamDiagonalCompressionInput = z.infer<typeof beamDiagonalCompressionSchema>;
const boltRowSchema = z.strictObject({
  boltCount: z.number().int().min(2).max(128),
  criticalShearAreaIn2: z.number().positive().max(10_000),
});
const beamDiagonalRowTearOutSchema = z.strictObject({
  adjustedFvPsi: stress,
  upper: boltRowSchema.optional(),
  lower: boltRowSchema.optional(),
}).refine(({ upper, lower }) => !!upper || !!lower, "Choose at least one bolted pin for the row tear-out check.");
export const beamDiagonalTensionSchema = z.strictObject({
  grade: z.string().trim().min(1).max(160),
  adjustedFtPsi: stress,
  netAreaIn2: z.number().positive().max(10_000),
  rowTearOut: beamDiagonalRowTearOutSchema.optional(),
});
export type BeamDiagonalTensionInput = z.infer<typeof beamDiagonalTensionSchema>;
const boltStock = z.enum(["softwood", "hardwood"]);
const supportBoltLayoutSchema = z.discriminatedUnion("grain", [
  z.strictObject({
    grain: z.literal("parallel"), species: boltStock, bearing: z.enum(["toward-end", "away-from-end"]),
    endIn: length, edgeIn: length,
  }),
  z.strictObject({
    grain: z.literal("perpendicular"), endIn: length, edgeIn: length, unloadedEdgeIn: length,
    attachedFullSpacingIn: length.optional(),
  }),
]);
const groupModulus = z.number().min(1000).max(50_000_000);
const groupArea = z.number().min(0.001).max(10_000);
const boltShear = z.enum(["single", "symmetric-double"]);
const bearingLength = z.number().min(0.03).max(1_000);
const boltBearingMemberSchema = z.discriminatedUnion("material", [
  z.strictObject({ material: z.literal("wood"), bearingIn: bearingLength, specificGravity: z.number().min(0.25).max(0.8),
    grainAngleDegrees: z.number().min(0).max(90) }),
  z.strictObject({ material: z.literal("steel"), bearingIn: bearingLength, bearingPsi: z.number().min(1000).max(200_000) }),
]);
export const boltYieldDesignSchema = z.strictObject({
  shear: boltShear,
  main: boltBearingMemberSchema,
  side: boltBearingMemberSchema,
  boltYieldPsi: z.number().min(1000).max(200_000),
  otherAsdFactors: z.number().positive().max(1.6),
  confirmedFit: z.literal(true),
}).refine(({ main, side }) => main.material === "wood" || side.material === "wood", "The bolt yield calculation requires a wood member.");
export type BoltYieldDesignInput = z.infer<typeof boltYieldDesignSchema>;
export const boltGroupActionSchema = z.strictObject({
  materials: z.enum(["wood-wood", "wood-metal"]),
  shear: boltShear,
  mainModulusPsi: groupModulus,
  mainAreaIn2: groupArea,
  sideModulusPsi: groupModulus,
  sideAreaIn2: groupArea,
  perBoltLbf: braceAllowable.optional(),
  confirmedUniformRow: z.literal(true),
});
export type BoltGroupActionInput = z.infer<typeof boltGroupActionSchema>;
const steelBlockShearSchema = z.strictObject({
  grossShearIn2: groupArea,
  netShearIn2: z.number().nonnegative().max(10_000),
  netTensionIn2: z.number().nonnegative().max(10_000),
  stressFactor: z.union([z.literal(0.5), z.literal(1)]),
}).refine(({ grossShearIn2, netShearIn2 }) => netShearIn2 < grossShearIn2,
  "Enter the net shear area with bolt holes deducted from the gross shear area.");
const steelTensionPlateSchema = z.strictObject({
  count: z.union([z.literal(1), z.literal(2)]),
  thicknessIn: bearingLength,
  widthIn: length,
  effectiveWidthIn: length,
  shearLag: z.number().positive().max(1),
  loadedEndIn: length,
  oppositeEndIn: length,
  yieldKsi: z.number().positive().max(200),
  tensileKsi: z.number().positive().max(200),
  confirmedDetail: z.literal(true),
  blockShear: steelBlockShearSchema.optional(),
}).refine(({ yieldKsi, tensileKsi, widthIn, effectiveWidthIn }) => yieldKsi <= tensileKsi && effectiveWidthIn <= widthIn,
  "Steel tensile strength must be at least its yield strength, and effective width cannot exceed plate width.");
export type SteelTensionPlateInput = z.infer<typeof steelTensionPlateSchema>;
const boltRow = z.strictObject({
  boltCount: z.number().int().min(1).max(128),
  diameterIn: z.number().min(0.25).max(3), holeIn: z.number().positive().max(4),
  spacingIn: length.optional(), fullGeometryLateralLbf: braceAllowable.optional(), groupAction: boltGroupActionSchema.optional(),
  yieldDesign: boltYieldDesignSchema.optional(), steelPlate: steelTensionPlateSchema.optional(),
});
const boltCapacityBasis = ({ fullGeometryLateralLbf, groupAction, yieldDesign, boltCount }: z.infer<typeof boltRow>) => {
  if (fullGeometryLateralLbf !== undefined) return !groupAction && !yieldDesign;
  if (groupAction) return (groupAction.perBoltLbf !== undefined) !== (yieldDesign !== undefined);
  return !!yieldDesign && boltCount === 1;
};
const boltCapacityBasisMessage = "Choose a documented group allowance or calculate group action from a documented per-bolt allowance or bolt yield. Single bolts can use bolt yield directly.";
const boltGroupApplicability = ({ groupAction, boltCount, diameterIn }: z.infer<typeof boltRow>) =>
  !groupAction || boltCount >= 2 && diameterIn <= 1;
const boltGroupApplicabilityMessage = "Use calculated group action for two or more bolts up to one inch in diameter.";
const boltYieldApplicability = ({ yieldDesign, diameterIn, groupAction }: z.infer<typeof boltRow>) => !yieldDesign || diameterIn <= 1 &&
  (!groupAction || groupAction.shear === yieldDesign.shear &&
    groupAction.materials === (yieldDesign.main.material === yieldDesign.side.material ? "wood-wood" : "wood-metal"));
const boltYieldApplicabilityMessage = "Use matching shear and materials for bolt yield and group action, with a bolt no larger than one inch.";
const separateSupportRowSchema = boltRow.refine(boltCapacityBasis, boltCapacityBasisMessage)
  .refine(boltGroupApplicability, boltGroupApplicabilityMessage)
  .refine(boltYieldApplicability, boltYieldApplicabilityMessage)
  .refine(({ boltCount, spacingIn }) => (boltCount > 1) === (spacingIn !== undefined),
    "Enter minimum center spacing for a row of two or more bolts.");
const pinSupportBoltLayoutSchema = z.discriminatedUnion("group", [
  z.strictObject({ group: z.literal("shared"), layout: supportBoltLayoutSchema }),
  z.strictObject({ group: z.literal("separate"), layout: supportBoltLayoutSchema, row: separateSupportRowSchema }),
]);
export type PinSupportBoltLayoutInput = z.infer<typeof pinSupportBoltLayoutSchema>;
export const braceBoltLayoutSchema = boltRow.extend({
  endIn: length,
  edgeIn: length,
  support: pinSupportBoltLayoutSchema.optional(),
}).refine(boltCapacityBasis, boltCapacityBasisMessage)
  .refine(boltGroupApplicability, boltGroupApplicabilityMessage)
  .refine(boltYieldApplicability, boltYieldApplicabilityMessage)
  .refine(({ boltCount, spacingIn }) => (boltCount > 1) === (spacingIn !== undefined),
  "Enter minimum center spacing for a row of two or more bolts.");
export type BraceBoltLayoutInput = z.infer<typeof braceBoltLayoutSchema>;
export const braceBoltLayoutsSchema = z.strictObject({
  species: boltStock,
  upper: braceBoltLayoutSchema.optional(),
  lower: braceBoltLayoutSchema.optional(),
}).refine(({ upper, lower }) => !!upper || !!lower, "Choose at least one bolted pin.");
export type BraceBoltLayoutsInput = z.infer<typeof braceBoltLayoutsSchema>;
const beamDiagonalJoints = z.strictObject({
  pieceId: z.uuid(),
  anchorId: z.uuid(),
  mode: z.enum(["reversible", "tension-only", "compression-only"]),
  upperJointLbf: braceAllowable,
  lowerJointLbf: braceAllowable,
  boltLayouts: braceBoltLayoutsSchema.optional(),
});
const beamDiagonalInputSchema = z.union([
  beamDiagonalJoints.extend({ memberLbf: braceAllowable }),
  beamDiagonalJoints.extend({ compression: beamDiagonalCompressionSchema, memberLbf: braceAllowable.optional() }),
  beamDiagonalJoints.extend({ tension: beamDiagonalTensionSchema, memberLbf: braceAllowable.optional() }),
]);
export type BeamDiagonalInput = z.infer<typeof beamDiagonalInputSchema>;
const bracingRatio = z.number().min(0).max(1000);
const restraintDetail = z.string().trim().min(1).max(160);
export const beamBracingInputSchema = beamBracingLayoutSchema.extend({
  nearDetail: restraintDetail,
  farDetail: restraintDetail,
  beamRatio: bracingRatio,
  nearRatio: bracingRatio,
  farRatio: bracingRatio,
  nearBrace: beamDiagonalInputSchema.optional(),
  farBrace: beamDiagonalInputSchema.optional(),
  source: z.string().trim().min(1).max(400),
  confirmed: z.literal(true),
});
export type BeamBracingInput = z.infer<typeof beamBracingInputSchema>;
export const floorPostLateralRecordSchema = input.extend({ caseName: z.string().trim().min(1).max(120), basis: z.string().min(1).max(256),
  upperRestraint: upperPostRestraintInputSchema.extend({ basis: z.string().min(1).max(256) }).optional(),
  beamBracing: beamBracingInputSchema.extend({
    basis: z.string().min(1).max(256),
    diagonalsBasis: z.string().min(1).max(256).optional(),
  }).optional() })
  .refine(canCheck, valuesMessage).refine(({ momentPattern, upperRestraint }) => !upperRestraint || !!momentPattern,
    "An upper restraint comparison belongs to a pinned-post load model.");
