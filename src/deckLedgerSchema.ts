import { z } from "zod";

export const deckLedgerMethods = ["lag", "bolt"] as const;
export const deckLedgerSheathing = ["direct", "wood", "other-bolt"] as const;
const inches = z.number().min(0).max(2400);
export const deckLedgerInputSchema = z.strictObject({
  bandId: z.uuid(),
  method: z.enum(deckLedgerMethods),
  sheathing: z.enum(deckLedgerSheathing),
  upperFromTopIn: inches,
  lowerFromTopIn: inches,
  fasteners: z.array(z.strictObject({ atIn: inches, row: z.enum(["upper", "lower"]) })).min(2).max(256),
  source: z.string().trim().min(1).max(400),
});
export type DeckLedgerInput = z.infer<typeof deckLedgerInputSchema>;

const ledgerEvidence = deckLedgerInputSchema.extend({
  ledgerId: z.uuid(),
  signature: z.string().min(1).max(256),
});
export const deckLedgerEvidenceSchema = z.array(ledgerEvidence).max(128).refine(
  (rows) => new Set(rows.map(({ ledgerId }) => ledgerId)).size === rows.length,
  "Keep one attachment layout per deck ledger.",
);
