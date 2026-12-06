import { z } from "zod";

export const landingFrameFaces = ["travel-left", "travel-right", "cross-lower", "cross-upper"] as const;
export const landingFrameLabels = {
  "travel-left": "Left side facing uphill", "travel-right": "Right side facing uphill",
  "cross-lower": "Across the lower flight edge", "cross-upper": "Across the upper flight edge",
};
export type LandingFrameFace = typeof landingFrameFaces[number];
const force = z.number().min(-1_000_000).max(1_000_000);
const allowable = z.number().positive().max(1_000_000);
const detail = z.string().trim().min(1).max(400);
const frameSchema = z.strictObject({ face: z.enum(landingFrameFaces), braceId: z.uuid(), stiffnessLbfPerIn: z.number().positive().max(1_000_000_000),
  collectorLbf: allowable, tensionLbf: allowable, compressionLbf: allowable, tailMomentLbfIn: z.number().min(0).max(1e9) });
const baseSchema = z.strictObject({ postId: z.uuid(), travelLbf: allowable, crossLbf: allowable, upliftLbf: allowable,
  downwardLbf: allowable, interaction: z.enum(["linear", "unknown"]), combinedCompressionConfirmed: z.boolean(), source: detail });
const signedMoment = z.number().min(-1e9).max(1e9);
const soilPost = z.strictObject({ postId: z.uuid(), shearHeightIn: z.number().min(0).max(240),
  sliding: z.discriminatedUnion("method", [
    z.strictObject({ method: z.literal("friction"), coefficient: z.number().min(0).max(2) }),
    z.strictObject({ method: z.literal("documented"), allowableLbf: allowable }),
  ]),
});
const soilPadActions = z.strictObject({ postId: z.uuid(), extraDownwardLbf: force.optional(),
  travelMomentLbfIn: signedMoment, crossMomentLbfIn: signedMoment });
const soilCase = z.strictObject({ padWeightFactor: z.number().min(0).max(1).optional(),
  padActions: z.array(soilPadActions).max(4).refine((rows) => new Set(rows.map(({ postId }) => postId)).size === rows.length,
    "Use one set of supplemental pad actions per post."),
});
const loadCase = z.strictObject({ name: z.string().trim().min(1).max(100), travelLbf: force, crossLbf: force,
  torqueLbfIn: signedMoment,
  axial: z.array(z.strictObject({ postId: z.uuid(), downwardLbf: force })).max(4)
    .refine((actions) => new Set(actions.map(({ postId }) => postId)).size === actions.length, "Use at most one concurrent axial force per post."),
  soil: soilCase.optional(),
}).refine(({ travelLbf, crossLbf, torqueLbfIn }) => travelLbf !== 0 || crossLbf !== 0 || torqueLbfIn !== 0, "Enter at least one lateral or torsional action.");
export const deckLandingLateralSchema = z.strictObject({
  frames: z.array(frameSchema).length(4).refine((frames) => new Set(frames.map(({ face }) => face)).size === 4 &&
    new Set(frames.map(({ braceId }) => braceId)).size === 4, "Use one distinct diagonal in each perimeter frame."),
  bases: z.array(baseSchema).max(4).refine((rows) => new Set(rows.map(({ postId }) => postId)).size === rows.length, "Use one combined allowance per post and foundation."),
  cases: z.array(loadCase).min(1).max(12).refine((cases) => new Set(cases.map(({ name }) => name)).size === cases.length, "Name each lateral load case distinctly."),
  driftLimitIn: z.number().positive().max(100),
  source: detail,
  soil: z.strictObject({ source: detail,
    posts: z.array(soilPost).max(4).refine((rows) => new Set(rows.map(({ postId }) => postId)).size === rows.length,
      "Use one soil-plane transfer detail per post."),
  }).optional(),
});
export type DeckLandingLateralInput = z.infer<typeof deckLandingLateralSchema>;
export type LandingSoilPost = z.infer<typeof soilPost>;
export type LandingSoilPadActions = z.infer<typeof soilPadActions>;
