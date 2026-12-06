import { z } from "zod";
import { wallProductEvidence } from "./wallProductEvidence";

export const wallSidingSchema = z.strictObject({
  face: z.enum(["front", "back"]),
  extraPercent: z.number().finite().min(0).max(30),
  panel: wallProductEvidence.refine(({ role }) => role === "siding-panel"),
  starter: wallProductEvidence.refine(({ role }) => role === "siding-starter"),
  jChannel: wallProductEvidence.refine(({ role }) => role === "siding-trim"),
  finishTrim: wallProductEvidence.refine(({ role }) => role === "siding-trim"),
});
export type WallSiding = z.infer<typeof wallSidingSchema>;
