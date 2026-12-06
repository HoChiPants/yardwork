import { z } from "zod";
import { cpt44CatalogAnchorSchema } from "./cpt44Anchorage";
import { floorPostLateralRecordSchema } from "./floorPostLateralSchema";

const upper = 1_000_000;
export const postConnectionCaseLimit = 8;
export const postConnectionCaseSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  demand: z.strictObject({
    uplift: z.number().min(0).max(upper),
    width: z.number().min(-upper).max(upper),
    depth: z.number().min(-upper).max(upper),
  }).refine(({ uplift, width, depth }) => uplift !== 0 || width !== 0 || depth !== 0, "Enter a nonzero design action."),
  allowable: z.strictObject({
    uplift: z.number().positive().max(upper).nullable(),
    width: z.number().positive().max(upper).nullable(),
    depth: z.number().positive().max(upper).nullable(),
  }),
  interaction: z.enum(["unverified", "linear"]),
});

export type PostConnectionCase = z.infer<typeof postConnectionCaseSchema>;
export const hasLateralPostActions = ({ width, depth }: PostConnectionCase["demand"]) => width !== 0 || depth !== 0;
export const cpt44CombinedCheckSchema = z.strictObject({
  source: z.string().trim().min(1).max(400),
  connectorRatio: z.number().positive().max(1000),
  anchorRatio: z.number().positive().max(1000),
  coversInstalledJoint: z.literal(true),
});
export type Cpt44CombinedCheck = z.infer<typeof cpt44CombinedCheckSchema>;
const cpt44CombinedEvidence = cpt44CombinedCheckSchema.extend({
  caseName: z.string().trim().min(1).max(120),
  basis: z.string().min(1).max(256),
});

export function hasConcurrentPostActions(demand: PostConnectionCase["demand"]) {
  return Object.values(demand).filter((value) => value !== 0).length > 1;
}

export const listedPostCapModels = ["PC44-16", "PC44", "EPC44-16", "EPC44"] as const;
export type ListedPostCapModel = (typeof listedPostCapModels)[number];
export const listedPostBaseModels = ["BC40", "BC60", "ABA44", "CPT44Z"] as const;
export type ListedPostBaseModel = (typeof listedPostBaseModels)[number];
export type ListedPostHardwareModel = ListedPostCapModel | ListedPostBaseModel;
export type PostBaseFlangeNormal = "width" | "depth";

export const listedPostConditions = {
  reportRevision: z.string().trim().min(1).max(120),
  specificGravity: z.number().min(0.50),
  moisturePercent: z.number().min(0).max(19),
  temperatureF: z.number().min(-459.67).max(100),
  dryServiceAndScheduleConfirmed: z.literal(true),
};
const listedPostCapSchema = z.strictObject({ model: z.enum(listedPostCapModels), ...listedPostConditions });
export type ListedPostCap = z.infer<typeof listedPostCapSchema>;
const anchorAllowable = z.number().positive().max(upper);
const anchorSource = z.string().trim().min(1).max(400);
const woodBaseFields = { supportId: z.uuid(), flangeNormal: z.enum(["width", "depth"]), ...listedPostConditions };
const listedPostBaseSchema = z.discriminatedUnion("model", [
  z.strictObject({ model: z.literal("BC40"), ...woodBaseFields }),
  z.strictObject({ model: z.literal("BC60"), ...woodBaseFields }),
  z.strictObject({ model: z.literal("ABA44"), supportId: z.uuid(), ...listedPostConditions,
    anchorUpliftLbf: anchorAllowable, anchorSource }),
  z.strictObject({ model: z.literal("CPT44Z"), supportId: z.uuid(), ...listedPostConditions,
    f1Axis: z.enum(["width", "depth"]), anchorSource, anchorUpliftLbf: anchorAllowable.nullable(),
    anchorF1Lbf: anchorAllowable.nullable(), anchorF2Lbf: anchorAllowable.nullable(), catalogAnchor: cpt44CatalogAnchorSchema.optional() })
    .refine(({ catalogAnchor, anchorUpliftLbf, anchorF1Lbf, anchorF2Lbf }) =>
      !catalogAnchor || [anchorUpliftLbf, anchorF1Lbf, anchorF2Lbf].every((limit) => limit === null),
    "Catalog anchorage uses the published limits for the confirmed detail."),
]);
export type ListedPostBase = z.infer<typeof listedPostBaseSchema>;

const floorPostConnectionRecord = z.strictObject({
  detail: z.string().trim().min(1).max(400),
  source: z.string().trim().min(1).max(400),
  cases: z.array(postConnectionCaseSchema).min(1).max(postConnectionCaseLimit).refine(
    (cases) => new Set(cases.map(({ name }) => name.toLowerCase())).size === cases.length,
    "Label each load case distinctly.",
  ),
  listedCap: listedPostCapSchema.optional(),
  listedBase: listedPostBaseSchema.optional(),
});

const usesOnlyListedValues = ({ listedCap, listedBase, cases }: z.infer<typeof floorPostConnectionRecord>) => !listedCap && !listedBase ||
  cases.every(({ allowable, interaction }) => interaction === "unverified" && Object.values(allowable).every((limit) => limit === null));
const oneListing = ({ listedCap, listedBase }: z.infer<typeof floorPostConnectionRecord>) => !listedCap || !listedBase;
const listedValuesError = "Listed post connection cases use the report limits and have no combined-load rule.";
export const floorPostConnectionInputSchema = floorPostConnectionRecord.refine(usesOnlyListedValues, listedValuesError)
  .refine(oneListing, "Choose one listed connector per joint.");
export type FloorPostConnectionInput = z.infer<typeof floorPostConnectionInputSchema>;

const floorPostConnectionEvidenceSchema = floorPostConnectionRecord.extend({
  postId: z.uuid(),
  jointKey: z.string().regex(/^(?:base|top\/[0-9a-f-]{36})$/i),
  signature: z.string().min(1).max(256),
  padCenterSignature: z.string().min(1).max(256).optional(),
  combinedChecks: z.array(cpt44CombinedEvidence).max(postConnectionCaseLimit).optional(),
  lateralPostChecks: z.array(floorPostLateralRecordSchema).max(postConnectionCaseLimit).optional(),
}).refine(usesOnlyListedValues, listedValuesError).refine(oneListing, "Choose one listed connector per joint.")
  .refine(({ listedBase, cases, combinedChecks }) => !combinedChecks || listedBase?.model === "CPT44Z" &&
    new Set(combinedChecks.map(({ caseName }) => caseName)).size === combinedChecks.length &&
    combinedChecks.every(({ caseName }) => cases.some(({ name, demand }) => name === caseName && hasConcurrentPostActions(demand))),
  "Keep one CPT44Z interaction check per concurrent load case.")
  .refine(({ jointKey, cases, lateralPostChecks }) => !lateralPostChecks || jointKey === "base" &&
    new Set(lateralPostChecks.map(({ caseName }) => caseName)).size === lateralPostChecks.length &&
    lateralPostChecks.every(({ caseName }) => cases.some(({ name, demand }) => name === caseName && hasLateralPostActions(demand))),
  "Keep one post strength check per saved lateral base case.")
  .refine(({ listedBase, padCenterSignature }) => !padCenterSignature || listedBase?.model === "CPT44Z" && !!listedBase.catalogAnchor?.padCenters,
    "A footing anchor-center binding belongs to a CPT44Z with recorded pad centers.")
  .refine(({ listedCap, jointKey }) => !listedCap || jointKey.startsWith("top/"), "The listed post cap belongs to a beam-to-post joint.")
  .refine(({ listedBase, postId, jointKey }) => !listedBase || (jointKey === "base" && listedBase.supportId !== postId),
    "The listed post base needs a separate supporting piece at the base joint.");

export type FloorPostConnectionEvidence = z.infer<typeof floorPostConnectionEvidenceSchema>;
export const floorPostConnectionEvidenceListSchema = z.array(floorPostConnectionEvidenceSchema).max(256).refine(
  (rows) => new Set(rows.map(({ postId, jointKey }) => `${postId}/${jointKey}`)).size === rows.length,
  "Keep one connection record per post joint.",
);

export const floorPostTensionInputSchema = z.strictObject({
  netAreaIn2: z.number().positive().max(10_000),
  adjustedFtPsi: z.number().positive().max(100_000),
  source: z.string().trim().min(1).max(500),
  centeredAndRestrained: z.literal(true),
});
export type FloorPostTensionInput = z.infer<typeof floorPostTensionInputSchema>;

export const floorPostTensionEvidenceListSchema = z.array(floorPostTensionInputSchema.extend({
  postId: z.uuid(), signature: z.string().min(1).max(256),
})).max(256).refine((rows) => new Set(rows.map(({ postId }) => postId)).size === rows.length,
  "Keep one axial tension record per post.");
