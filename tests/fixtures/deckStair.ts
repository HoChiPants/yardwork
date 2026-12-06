import type { DeckStairInput } from "../../src/deckStairSchema";
import { blank, part, type V3 } from "../../src/model";
import { ensurePartLabels } from "../../src/partLabels";

export function deckStairFixture() {
  const empty = blank("Deck Stair Comparison");
  const member = (name: string, stock: Parameters<typeof part>[1], size: V3, origin: V3) =>
    part(name, stock, size, origin, empty.steps[0].id, "Stair area");
  const lower = member("Finished lower landing", "plywood", [36, 1, 48], [-18, -0.5, 0]);
  const upper = member("Finished upper deck", "plywood", [48, 1, 48], [94, 55.5, 0]);
  const rim = member("Upper stair receiver", "two-eight", [1.5, 7.25, 48], [70.75, 51.375, 0]);
  const overhead = member("Overhead beam", "two-eight", [1.5, 7.25, 48], [35, 105, 0]);
  const project = ensurePartLabels({ ...empty, pieces: [lower, upper, rim] });
  const input: DeckStairInput = { upperId: upper.id, lowerId: lower.id, clearWidthIn: 36, risers: 8, nosingIn: 1,
    handrail: "Synthetic one-side rail detail",
    framing: { method: "cut", upperSupportId: rim.id, spanIn: 70, blankDepthIn: 11.25, blankThicknessIn: 1.5,
      spacingIn: 18, count: 3, throatIn: 5.25, hangerLbf: 625,
      upperDetail: "Synthetic sloped hanger into structural rim", bottomDetail: "Synthetic bearing and positive toe anchorage",
      source: "Synthetic stair detail S-1" },
  };
  return { project, lower, upper, rim, overhead, input, member };
}
