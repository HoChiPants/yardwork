import { suggestCenteredFastener, saveFastenerPlan } from "./fastenings";
import { getWoodFastenerProduct } from "./fastenerProducts";
import type { Project } from "./model";
import { ensurePartLabels } from "./partLabels";
import { reviewConnectionContact } from "./connectionContacts";

const frameScrew = "grk-r4-103101";
const deckScrew = "grk-cabinet-114069";
const pairKey = (first: string, second: string) => [first, second].sort().join("/");
export const shelfFastenerNote = "Suggested shelf fastener. Confirm the installed screw depth, pilot setup and fastening schedule at dry-fit.";

export function planShelfFasteners(source: Project, sectionIds: ReadonlySet<string>) {
  const sections = source.sections.filter(({ id, recipe }) => sectionIds.has(id) && recipe?.kind === "shelf" && recipe.shelfRails);
  if (!sections.length) return { project: source, proposed: 0, unresolved: 0 };
  let project = ensurePartLabels(source);
  const recorded = new Set([
    ...source.joints.map(({ a, b }) => pairKey(a, b)),
    ...source.fastenerPlans.map(({ head, receiver }) => pairKey(head.pieceId, receiver.pieceId)),
  ]);
  let proposed = 0, unresolved = 0;
  const members = new Map(project.pieces.filter(({ offcut }) => !offcut).map((part) => [part.id, part]));
  for (const section of sections) {
    const pieces = section.pieceIds.flatMap((id) => members.get(id) ?? []);
    const rails = pieces.filter(({ designRole }) => designRole?.startsWith("shelf-rail-"));
    const blocks = pieces.filter(({ designRole }) => designRole?.startsWith("shelf-bearing-block-"));
    const posts = pieces.filter(({ designRole }) => designRole === "leg");
    const decks = pieces.filter(({ designRole }) => designRole === "top" || /^shelf-\d+$/.test(designRole ?? ""));
    const pairs = [
      ...posts.flatMap((post) => rails.map((rail) => ({ head: post, receiver: rail, productId: frameScrew as typeof frameScrew, name: "Shelf rail to post" }))),
      ...posts.flatMap((post) => blocks.map((block) => ({ head: post, receiver: block, productId: frameScrew as typeof frameScrew, name: "Bearing block to shelf post" }))),
      ...decks.flatMap((deck) => rails.map((rail) => ({ head: deck, receiver: rail, productId: deckScrew as typeof deckScrew, name: "Shelf panel to rail" }))),
    ];
    for (const { head, receiver, productId, name } of pairs) {
      const key = pairKey(head.id, receiver.id);
      if (recorded.has(key) || reviewConnectionContact(head, receiver, 0).state !== "face-contact") continue;
      if (project.fastenerPlans.length >= 100) { unresolved++; continue; }
      try {
        // The seed checks actual face contact and an exposed entry direction.
        // Preserve label reservations while reviewing just this new path.
        const { plan, review } = suggestCenteredFastener({ ...project, fastenerPlans: [] }, head.id, receiver.id, {
          productId, name, notes: shelfFastenerNote,
        });
        const [point] = review.locations;
        const length = getWoodFastenerProduct(productId)!.nominalLength;
        if (point.receiverEnterDepth == null || point.receiverExitDepth == null ||
          length <= point.receiverEnterDepth || length >= point.receiverExitDepth) {
          unresolved++;
          continue;
        }
        project = saveFastenerPlan(project, plan);
        recorded.add(key);
        proposed++;
      } catch {
        unresolved++;
      }
    }
  }
  return { project, proposed, unresolved };
}
