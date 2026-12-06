import { z } from "zod";

const allowable = z.number().positive().max(100_000_000);
const screwLinkSchema = z.strictObject({ planId: z.uuid(), caseName: z.string().trim().min(1).max(100) });
export type InteriorLedgerScrewLink = z.infer<typeof screwLinkSchema>;
export const interiorLedgerInputSchema = z.strictObject({
  backingId: z.uuid(),
  centeredDeadLbf: z.number().nonnegative().max(1_000_000),
  verticalLbf: allowable,
  rollLbfIn: allowable,
  inPlaneLbfIn: allowable,
  source: z.string().trim().min(1).max(400),
  confirmedCombined: z.literal(true),
  screws: screwLinkSchema.optional(),
});
export type InteriorLedgerInput = z.infer<typeof interiorLedgerInputSchema>;
const interiorLedgerEvidence = interiorLedgerInputSchema.extend({
  ledgerId: z.uuid(),
  caseKey: z.string().min(1).max(1_600),
  signature: z.string().min(1).max(256),
});
export type InteriorLedgerEvidence = z.infer<typeof interiorLedgerEvidence>;
export const interiorLedgerEvidenceSchema = z.array(interiorLedgerEvidence).max(256).refine(
  (rows) => new Set(rows.map(({ ledgerId, caseKey }) => JSON.stringify([ledgerId, caseKey]))).size === rows.length,
  "Keep one interior ledger check per ledger and service load case.",
);
