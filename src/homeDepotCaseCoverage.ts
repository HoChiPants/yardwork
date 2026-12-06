import { homeDepotListingId, type HomeDepotProductDetails } from "./homeDepotCatalogSchema";

const areaPerCase = /(?<![\w.,+-])((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)\s*(?:sq\.?\s*ft\.?|ft²)\s*(?:\/|\bper\b)\s*case\b/gi;
const explicitCaseField = /^(?:case coverage|coverage per case|square feet per case|square footage per case)(?:\s*\(sq\.?\s*ft\.?\))?$/i;
const squareFeetLabel = /square (?:feet|footage)|sq\.?\s*ft/i;
const squareFootValue = /^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)\s*(sq\.?\s*ft\.?|ft²)?$/i;

function publishedArea(value: string) {
  return Number(value.replaceAll(",", ""));
}

export function homeDepotCaseCoverage(product: HomeDepotProductDetails) {
  const source = product.sources[0];
  if (!source || homeDepotListingId(source.url) !== product.internetNumber) return undefined;

  const labelAreas = product.specifications.flatMap(({ name, value }) => {
    if (!explicitCaseField.test(name)) return [];
    const match = squareFootValue.exec(value.trim());
    return match && (match[2] || squareFeetLabel.test(name)) ? [publishedArea(match[1])] : [];
  });
  if (!labelAreas.length) return undefined;
  // The title can label an individual sheet as a case, so it can veto the estimate only.
  const name = product.name.replaceAll("\u200B", "");
  const titleAreas = Array.from(name.matchAll(areaPerCase), ([, value]) => publishedArea(value));
  const values = new Set([...titleAreas, ...labelAreas]);
  const squareFeet = values.values().next().value;
  if (values.size !== 1 || squareFeet === undefined || !Number.isFinite(squareFeet) || squareFeet <= 0) return undefined;
  return { squareFeet, source };
}
