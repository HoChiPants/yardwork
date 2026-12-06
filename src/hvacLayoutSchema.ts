import { z } from "zod";
import { roundDuctAirflows, roundDuctDiameterSchema, roundDuctEndSchema } from "./roundDuctSchema";
import { ductTipKey, roundDuctTipSchema } from "./roundDuctElbowSchema";

export const hvacAxes = ["+X", "-X", "+Y", "-Y", "+Z", "-Z"] as const;
export const hvacFittingKinds = ["collar", "tee", "terminal"] as const;
export const hvacFittingPorts = ["face", "inlet", "outlet", "branch"] as const;

const coordinate = z.number().finite().min(-12000).max(12000);
const span = z.number().finite().min(0.125).max(120);
const point = z.tuple([coordinate, coordinate, coordinate]);
const partPose = z.strictObject({
  position: point,
  size: z.tuple([z.number().finite().positive(), z.number().finite().positive(), z.number().finite().positive()]),
  rotation: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  shape: z.string().min(1).max(100),
});
const airFitting = {
  id: z.uuid(),
  name: z.string().trim().min(1).max(100),
  airflow: z.enum(roundDuctAirflows),
  diameter: roundDuctDiameterSchema,
  position: point,
  forward: z.enum(hvacAxes),
  up: z.enum(hvacAxes),
  width: span,
  height: span,
  depth: span,
  anchor: partPose.extend({ partId: z.uuid() }).optional(),
};

export const hvacFittingSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...airFitting, kind: z.literal("collar"), face: roundDuctEndSchema }),
  z.strictObject({ ...airFitting, kind: z.literal("terminal"), face: roundDuctEndSchema }),
  z.strictObject({ ...airFitting, kind: z.literal("tee"), length: span,
    inlet: roundDuctEndSchema, outlet: roundDuctEndSchema, branch: roundDuctEndSchema }),
]).superRefine((fitting, context) => {
  if (fitting.forward[1] === fitting.up[1])
    context.addIssue({ code: "custom", path: ["up"], message: "Choose perpendicular fitting axes." });
  if (fitting.width < fitting.diameter || fitting.height < fitting.diameter || (fitting.kind === "tee" &&
      (fitting.depth < fitting.diameter / 2 || fitting.length < fitting.diameter)))
    context.addIssue({ code: "custom", path: ["width"], message: "Enter a measured envelope large enough for the duct and each tee port." });
});

const hvacConnectionSchema = z.strictObject({
  run: roundDuctTipSchema,
  fittingId: z.uuid(),
  port: z.enum(hvacFittingPorts),
});
const fieldReview = z.strictObject({
  note: z.string().trim().min(1).max(1500),
  geometry: z.string().min(1).max(100),
});

export const hvacLayoutSchema = z.strictObject({
  fittings: z.array(hvacFittingSchema).max(36).refine(
    (fittings) => new Set(fittings.map(({ id }) => id)).size === fittings.length, "Use distinct HVAC fitting IDs."),
  connections: z.array(hvacConnectionSchema).max(48).superRefine((connections, context) => {
    const tips = new Set<string>();
    const faces = new Set<string>();
    for (const [index, { run, fittingId, port }] of connections.entries()) {
      const tip = ductTipKey(run);
      const face = `${fittingId}/${port}`;
      if (tips.has(tip) || faces.has(face))
        context.addIssue({ code: "custom", path: [index], message: "Connect each duct tip and fitting port at most once." });
      tips.add(tip);
      faces.add(face);
    }
  }),
  fieldReviews: z.array(fieldReview).max(20).optional(),
});

export type HvacLayout = z.infer<typeof hvacLayoutSchema>;
export type HvacFitting = z.infer<typeof hvacFittingSchema>;
export type HvacConnection = z.infer<typeof hvacConnectionSchema>;
export type HvacPortName = HvacConnection["port"];
