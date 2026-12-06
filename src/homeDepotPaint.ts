import type { HomeDepotProjectReference } from "./homeDepotCatalogSchema";

export function homeDepotPaintCoat(reference: HomeDepotProjectReference) {
  if (!("internetNumber" in reference) || !reference.product) return undefined;
  const fields = reference.product.specifications;
  const coverage = fields.filter(({ group, name }) => group === "Paint technical data" && name === "Published coverage per gallon");
  const container = fields.filter(({ group, name }) => group === "Retailer container" && name === "Nominal container size");
  const recoat = fields.filter(({ group, name }) => group === "Paint technical data" && name === "Recoat interval");
  const published = coverage.length === 1 ? coverage[0].value : "";
  const range = /^(\d{2,4})[–-](\d{2,4}) sq ft\/gal$/.exec(published);
  const singleValue = /^(?:Up to|Approximately) ([1-9]\d{1,3}) sq ft\/gal$/.exec(published);
  const size = container.length === 1 ? container[0].value : undefined;
  const recoatValue = recoat.length === 1 ? recoat[0].value : "";
  const recoatRange = /^(\d+(?:\.\d+)?)(?:[–-](\d+(?:\.\d+)?))? hr at 77°F and 50% RH$/.exec(recoatValue);
  const recoatHours = recoatRange ? Number(recoatRange[2] ?? recoatRange[1]) : undefined;
  const validRecoat = recoatRange && recoatHours !== undefined && recoatHours >= Number(recoatRange[1]) && recoatHours <= 720;
  const canGallons = size === "1 qt" ? 0.25 : size === "1 gal" ? 1 : size === "5 gal" ? 5 : undefined;
  const hasValidRange = range && Number(range[1]) >= 1 && Number(range[1]) <= Number(range[2]) && Number(range[2]) <= 5000;
  if (!canGallons || (!hasValidRange && (!singleValue || Number(singleValue[1]) > 5000))) return undefined;
  const id = reference.internetNumber;
  return {
    id,
    label: reference.name,
    product: `${reference.name.slice(0, 106).trim()} · #${id}`,
    coverage: hasValidRange ? Number(range[1]) : undefined,
    publishedCoverage: published,
    canGallons,
    recoatHours: validRecoat ? recoatHours : undefined,
    publishedRecoat: validRecoat ? recoatValue : undefined,
    technicalSheetUrl: reference.product.sources.find(({ provider }) => /technical data sheet/i.test(provider))?.url,
  };
}
