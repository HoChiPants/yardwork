import { z } from "zod";

export const sdwsWoodGroups = ["SPF/HF", "DFL", "SP"] as const;
const load = z.number().min(0).max(100_000);
const reduction = z.number().positive().max(1);
const offset = z.number().finite().min(-12000).max(12000);
const moment = z.number().finite().min(0).max(1_000_000_000);
const loadSet = z.string().trim().min(1).max(100);
const compressionBearing = z.strictObject({
  supportId: z.string().min(1).max(120),
  loadedPsi: z.number().positive().max(20_000),
  supportPsi: z.number().positive().max(20_000),
});
const pryingCouple = z.strictObject({
  tensionPoint: z.tuple([offset, offset, offset]),
  compressionPoint: z.tuple([offset, offset, offset]),
  tensionAllowableLbf: load.positive(),
  compressionAllowableLbf: load.positive(),
  compressionBearing: compressionBearing.optional(),
  loadSet: loadSet.optional(),
  tensionAnchor: z.strictObject({
    planId: z.string().min(1).max(120),
    caseName: z.string().trim().min(1).max(100),
    loadSet: loadSet.optional(),
  }).optional(),
  source: z.string().trim().min(1).max(500),
});
const eccentricGroup = z.strictObject({
  offsetIn: z.tuple([offset, offset, offset]),
  loadSense: z.enum(["positive", "negative"]),
  inPlaneMomentAllowableLbfIn: moment,
  independentMomentAllowableLbfIn: moment,
  pryingCouple: pryingCouple.optional(),
  source: z.string().trim().min(1).max(500),
});
const obliqueShear = z.strictObject({
  allowableLbf: load.positive(),
  fittedMomentAllowableLbfIn: moment.optional(),
  source: z.string().trim().min(1).max(500),
});
const netTensionMember = z.strictObject({
  side: z.enum(["head", "receiver"]),
  demandLbf: load.positive(),
  adjustedFtPsi: z.number().positive().max(20_000),
  affectedWidthIn: z.number().positive().max(12),
  additionalLossIn2: z.number().nonnegative().max(1_000_000),
});
const netTension = z.strictObject({
  members: z.array(netTensionMember).min(1).max(2).refine((members) => new Set(members.map(({ side }) => side)).size === members.length, "Choose each member at most once."),
  source: z.string().trim().min(1).max(500),
});
const tearOutMember = z.strictObject({
  side: z.enum(["head", "receiver"]),
  adjustedFvPsi: z.number().positive().max(20_000),
  adjustedFtPsi: z.number().positive().max(20_000),
  effectiveDepthIn: z.number().positive().max(12),
  affectedWidthIn: z.number().positive().max(12),
  additionalLossIn2: z.number().nonnegative().max(1_000_000),
});
const tearOut = z.strictObject({
  members: z.array(tearOutMember).min(1).max(2).refine((members) => new Set(members.map(({ side }) => side)).size === members.length, "Choose each member at most once."),
  source: z.string().trim().min(1).max(500),
});
const beamShearMember = z.strictObject({
  side: z.enum(["head", "receiver"]),
  demandLbf: load.positive(),
  adjustedFvPsi: z.number().positive().max(20_000),
  load: z.enum(["downward", "upward", "reversing", "suspended"]),
});
const beamShear = z.strictObject({
  members: z.array(beamShearMember).min(1).max(2).refine((members) => new Set(members.map(({ side }) => side)).size === members.length, "Choose each member at most once."),
  source: z.string().trim().min(1).max(500),
});
const strengthCase = z.strictObject({ name: z.string().trim().min(1).max(100),
  lateralDirection: z.enum(["parallel", "perpendicular"]), lateralLbf: load, withdrawalLbf: load,
  woodAllowableLbf: load.positive().optional(),
  screwLateralLbf: load.optional(), screwWithdrawalLbf: load.optional(),
  eccentric: eccentricGroup.optional(),
  obliqueShear: obliqueShear.optional(),
  netTension: netTension.optional(),
  tearOut: tearOut.optional(),
  beamShear: beamShear.optional(),
}).refine(({ lateralLbf, withdrawalLbf }) => lateralLbf > 0 || withdrawalLbf > 0, "Enter a positive lateral or withdrawal load.")
  .refine(({ eccentric, obliqueShear, lateralLbf, withdrawalLbf }) => !(eccentric || obliqueShear) || lateralLbf > 0 && withdrawalLbf === 0,
    "The eccentric and off-axis checks need a lateral-only load.");

export const sdwsStrengthInputSchema = z.strictObject({
  woodGroup: z.enum(sdwsWoodGroups), wetService: z.boolean(),
  lateralFactor: reduction, withdrawalFactor: reduction,
  threadPenetrationIn: z.number().positive().max(3).nullable(),
  cases: z.array(strengthCase).min(1).max(6).refine((cases) => new Set(cases.map(({ name }) => name)).size === cases.length, "Use distinct case names."),
  source: z.string().trim().min(1).max(500),
  group: z.strictObject({ distribution: z.enum(["equal", "documented"]), source: z.string().trim().min(1).max(500) }).optional(),
}).refine(({ cases, threadPenetrationIn }) => threadPenetrationIn !== null || cases.every(({ withdrawalLbf }) => withdrawalLbf === 0),
  "Record the effective thread penetration for withdrawal cases.")
  .refine(({ cases, group }) => !!group || cases.every(({ eccentric, obliqueShear }) => !eccentric && !obliqueShear),
    "The eccentric and off-axis checks need a screw group.")
  .refine(({ cases, group }) => !group || cases.every(({ eccentric, woodAllowableLbf, screwLateralLbf, screwWithdrawalLbf }) => woodAllowableLbf !== undefined &&
    (eccentric || group.distribution === "equal" || screwLateralLbf !== undefined && screwWithdrawalLbf !== undefined)),
  "Record the local wood allowable and any required per-screw forces for every group case.");

export const sdwsStrengthEvidenceSchema = z.strictObject({ input: sdwsStrengthInputSchema, signature: z.string().min(1).max(100) });
export type SdwsStrengthInput = z.infer<typeof sdwsStrengthInputSchema>;
