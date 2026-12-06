import type { HomeDepotProductDetails, HomeDepotProjectReference } from "./homeDepotCatalogSchema";
import type { PlumbingFixtureInput } from "./plumbingRoughInSchema";

type OnlineReference = Extract<HomeDepotProjectReference, { internetNumber: string }>;

export function fixtureCatalogReferences(references: HomeDepotProjectReference[] = []): OnlineReference[] {
  return references.filter((row): row is OnlineReference => "internetNumber" in row);
}

export function inspectFixtureMounting(
  references: HomeDepotProjectReference[] | undefined,
  selected: PlumbingFixtureInput["catalog"],
) {
  const reference = selected && fixtureCatalogReferences(references).find(({ internetNumber, product }) =>
    internetNumber === selected.internetNumber && (!selected.model || selected.model === product?.model));
  const mounting = reference?.product?.fixtureMounting;
  const checks: { name: string; entered: string; requirement: string; pass: boolean }[] = [];
  if (selected && mounting) {
    if (selected.deckThickness !== undefined) checks.push({
      name: "Deck thickness", entered: `${selected.deckThickness} in`, requirement: `${mounting.deckThicknessMax} in max`,
      pass: selected.deckThickness <= mounting.deckThicknessMax,
    });
    if (selected.holeDiameter !== undefined) checks.push({
      name: "Mounting hole diameter", entered: `${selected.holeDiameter} in`, requirement: `${mounting.holeDiameterMin} in min`,
      pass: selected.holeDiameter >= mounting.holeDiameterMin,
    });
    if (selected.holeCount !== undefined) checks.push({
      name: "Mounting hole count", entered: String(selected.holeCount), requirement: mounting.holeCounts.join(" or "),
      pass: mounting.holeCounts.includes(selected.holeCount),
    });
  }
  return { reference, mounting, checks };
}

export function fixtureMountingCheckLine(check: ReturnType<typeof inspectFixtureMounting>["checks"][number]) {
  return `${check.name} · ${check.entered} · drawing ${check.requirement} · ${check.pass ? "within limit" : "outside limit"}`;
}

export function fixtureMountingSummary(mounting: NonNullable<HomeDepotProductDetails["fixtureMounting"]>) {
  return `Deck ${mounting.deckThicknessMax} in max · Holes ${mounting.holeCounts.join(" or ")} at ${mounting.holeDiameterMin} in minimum diameter · Supply ${mounting.supplyConnection}`;
}
