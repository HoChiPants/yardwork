import { z } from "zod";
import { landingConcreteSchema } from "./deckLandingConcreteSchema";
import { deckLandingLateralSchema } from "./deckLandingLateralSchema";
import { deckStairLandingUpliftSchema } from "./deckStairLandingUpliftSchema";

const lbf = z.number().positive().max(100_000);
const detail = z.string().trim().min(1).max(400);
const route = z.strictObject({ joistId: z.uuid(), beamId: z.uuid().optional(), postId: z.uuid() });
const inches = z.number().positive().max(240);
const depthIn = z.number().min(0).max(240);
const footingPad = z.strictObject({
  postId: z.uuid(), widthIn: inches, lengthIn: inches, thicknessIn: inches,
  belowUndisturbedIn: depthIn, belowFinishedIn: depthIn.optional(),
  extraPermanentLbf: z.number().min(0).max(100_000), postAllowableLbf: lbf,
});
const footingBasis = z.discriminatedUnion("method", [
  z.strictObject({ method: z.literal("below-frost"), localFrostIn: depthIn, source: detail }),
  z.strictObject({ method: z.literal("approved-alternative"), source: detail }),
]);
export const stairLandingFootingsSchema = z.strictObject({
  grossAllowablePsf: lbf, concretePcf: z.number().positive().max(400), soilSource: detail, frost: footingBasis,
  concrete: landingConcreteSchema.optional(),
  pads: z.array(footingPad).length(4).refine((pads) => new Set(pads.map(({ postId }) => postId)).size === pads.length,
    "Enter a separate centered pad for each of the four posts."),
}).refine(({ frost, pads }) => frost.method !== "below-frost" || pads.every(({ belowFinishedIn }) => belowFinishedIn !== undefined),
"Enter the depth below finished grade at all four posts.");
export const stairLandingLoadsSchema = z.strictObject({
  stairDeadPsf: z.number().min(0).max(300),
  landingDeadPsf: z.number().min(0).max(300),
  livePsf: z.number().min(40).max(300),
});
export const stairLandingCapacitySchema = z.strictObject({
  lowerEdgeLbf: lbf,
  upperEdgeLbf: lbf,
  totalLbf: lbf,
  routes: z.array(route).min(2).max(8).refine((rows) => new Set(rows.map(({ postId }) => postId)).size === rows.length,
    "Use a distinct modeled post for each landing support route."),
  detail,
  source: detail,
  footings: stairLandingFootingsSchema.optional(),
  uplift: deckStairLandingUpliftSchema.optional(),
  lateral: deckLandingLateralSchema.optional(),
}).refine(({ routes, footings }) => !footings || (routes.length === 4 &&
  footings.pads.every(({ postId }) => routes.some((route) => route.postId === postId))),
"Assign the footing data to the four posts in this landing's bearing routes.")
  .refine(({ routes, uplift }) => !uplift || (routes.length === 4 &&
    uplift.posts.every(({ postId }) => routes.some((route) => route.postId === postId)) &&
    uplift.transfers.every(({ bearingId }) => routes.some((route) => (route.beamId ?? route.joistId) === bearingId))),
  "Assign uplift evidence to the modeled bearing rows and four support posts.")
  .refine(({ routes, lateral }) => {
    if (!lateral) return true;
    const postIds = new Set(routes.map(({ postId }) => postId));
    const modeled = (rows: { postId: string }[]) => rows.every(({ postId }) => postIds.has(postId));
    return routes.length === 4 && modeled(lateral.bases) && modeled(lateral.soil?.posts ?? []) &&
      lateral.cases.every(({ axial, soil }) => modeled(axial) && (!soil || Boolean(lateral.soil) && modeled(soil.padActions)));
  }, "Assign lateral base and soil data to the four modeled support posts and enable the soil comparison before including pad actions.");
const ids = { lowerId: z.uuid(), landingId: z.uuid(), upperId: z.uuid() };
const plan = {
  ...ids,
  widthIn: z.number().positive().max(12_000),
  method: z.enum(["cut", "solid"]),
  loads: stairLandingLoadsSchema,
  capacity: stairLandingCapacitySchema.optional(),
};
export const deckStairLandingInputSchema = z.strictObject(plan).refine(({ lowerId, landingId, upperId }) =>
  new Set([lowerId, landingId, upperId]).size === 3, "Choose three distinct modeled landings.");
export type DeckStairLandingInput = z.infer<typeof deckStairLandingInputSchema>;
export const deckStairLandingEvidenceSchema = z.array(z.strictObject({ ...plan, signature: z.string().min(1).max(256) })).max(128)
  .refine((rows) => rows.every(({ signature: _, ...row }) => deckStairLandingInputSchema.safeParse(row).success) &&
    new Set(rows.map(({ lowerId, landingId, upperId }) => `${upperId}/${landingId}/${lowerId}`)).size === rows.length,
  "Keep one comparison per ordered three-landing layout.");
