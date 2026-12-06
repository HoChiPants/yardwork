import { z } from "zod";

const force = z.number().min(0).max(100_000);
const reactions = z.array(z.strictObject({ joistId: z.uuid(), deadLbf: force, liveLbf: force })).min(1).max(160)
  .refine((rows) => new Set(rows.map(({ joistId }) => joistId)).size === rows.length, "Keep one reaction for each joist crossing.");

const source = z.string().trim().min(1).max(400);
const points = z.strictObject({ source, reactions });
const shares = z.array(z.strictObject({ joistId: z.uuid(), percent: z.number().min(0).max(100) })).min(1).max(160)
  .refine((rows) => new Set(rows.map(({ joistId }) => joistId)).size === rows.length, "Keep one share per joist.")
  .refine((rows) => Math.abs(rows.reduce((total, row) => total + row.percent, 0) - 100) <= 0.000001, "Shares must total 100% in each run.");
const longitudinal = z.strictObject({ source, lineLoad: z.strictObject({
  deadPlf: force,
  livePlf: force,
  runs: z.array(z.strictObject({ key: z.string().min(1).max(256), separatedForServices: z.literal(true).optional(), shares })).min(1).max(160)
    .refine((rows) => new Set(rows.map(({ key }) => key)).size === rows.length, "Keep one allocation per supported run."),
}) });

const positive = (input: z.infer<typeof points> | z.infer<typeof longitudinal>) => "reactions" in input
  ? input.reactions.some(({ deadLbf, liveLbf }) => deadLbf + liveLbf > 0)
  : input.lineLoad.deadPlf + input.lineLoad.livePlf > 0;

export const floorBearingPartitionLoadsSchema = z.union([points, longitudinal]).refine(positive, "Enter a positive bearing wall load.");

export type FloorBearingPartitionLoads = z.infer<typeof floorBearingPartitionLoadsSchema>;

const record = z.strictObject({
  sectionId: z.uuid(),
  evidence: z.union([
    points.extend({ signature: z.string().min(1).max(256) }),
    longitudinal.extend({ signature: z.string().min(1).max(256) }),
  ]).refine(positive, "Enter a positive bearing wall load.").optional(),
});

export const floorBearingPartitionsSchema = z.array(record).max(128)
  .refine((rows) => new Set(rows.map(({ sectionId }) => sectionId)).size === rows.length, "Keep one floor bearing record per wall.");
