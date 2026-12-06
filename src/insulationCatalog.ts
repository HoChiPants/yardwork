import { homeDepotListingId, type HomeDepotProjectReference } from "./homeDepotCatalogSchema";

const retailerProvider = "Home Depot listing";
const retailerSpecGroup = "Home Depot specifications table";
const archiveProvider = "Home Depot listing via Common Crawl";

export function savedInsulationRatings(references: readonly HomeDepotProjectReference[] = []) {
  return references.flatMap((reference) => {
    if (!("internetNumber" in reference) || !reference.product) return [];
    const { name, specifications, sources } = reference.product;
    const exactSources = sources.filter(({ url }) => homeDepotListingId(url) === reference.internetNumber);
    const direct = exactSources.find(({ provider }) => provider === retailerProvider);
    const archived = exactSources.find(({ provider }) => provider === archiveProvider);
    const source = direct ?? archived;
    if (!source) return [];

    const ratedGroups = direct ? [retailerSpecGroup] : ["Details", "Dimensions"];
    const fields = specifications.filter(({ group }) => ratedGroups.includes(group));
    const values = (name: string, pattern: RegExp) => new Set(fields.filter((field) => field.name === name)
      .map(({ value }) => Number(value.match(pattern)?.[1])).filter((value) => Number.isFinite(value) && value > 0));
    const rValues = values("Insulation R-Value", /^R\s*-?\s*(\d+(?:\.\d+)?)$/i);
    const thicknesses = values("Product Thickness (in.)", /^(\d+(?:\.\d+)?)(?:\s*(?:in\.?|inches|"))?$/i);
    if (rValues.size !== 1 || thicknesses.size !== 1) return [];
    const [rValue] = rValues;
    const [thickness] = thicknesses;
    return [{ key: reference.internetNumber, name, rValue, thickness, source }];
  });
}
