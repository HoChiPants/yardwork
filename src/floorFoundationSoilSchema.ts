import { z } from "zod";

const downward = z.number().min(0).max(1_000_000);
const moment = z.number().min(-1e9).max(1e9);
const input = z.strictObject({
  padAngleDeg: z.number().min(-180).max(180),
  shearHeightIn: z.number().min(0).max(1200),
  concurrentDownwardLbf: downward,
  otherDownwardLbf: downward,
  widthMomentLbfIn: moment,
  lengthMomentLbfIn: moment,
  padWeightFactor: z.number().min(0).max(1),
  bearingAllowablePsf: z.number().positive().max(100_000),
  sliding: z.discriminatedUnion("method", [
    z.strictObject({ method: z.literal("friction"), coefficient: z.number().positive().max(2), deadDownwardLbf: downward }),
    z.strictObject({ method: z.literal("documented"), allowableLbf: z.number().positive().max(1_000_000) }),
  ]),
  source: z.string().trim().min(1).max(400),
});
const validDeadLoad = ({ sliding, concurrentDownwardLbf, otherDownwardLbf }: z.infer<typeof input>) =>
  sliding.method === "documented" || sliding.deadDownwardLbf <= concurrentDownwardLbf + otherDownwardLbf;
const deadLoadMessage = "Eligible dead load cannot exceed the simultaneous downward load before footing weight.";
export const floorFoundationSoilInputSchema = input.refine(validDeadLoad, deadLoadMessage);
export type FloorFoundationSoilInput = z.infer<typeof floorFoundationSoilInputSchema>;

export const floorFoundationSoilCasesSchema = z.array(input.extend({
  caseName: z.string().trim().min(1).max(120),
  signature: z.string().min(1).max(256),
}).refine(validDeadLoad, deadLoadMessage)).max(128).refine(
  (rows) => new Set(rows.map(({ caseName }) => caseName.toLowerCase())).size === rows.length,
  "Keep one soil-plane comparison per base load case.",
);
