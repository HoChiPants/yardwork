import type { HomeDepotProjectReference } from "./homeDepotCatalogSchema";

const verifiedDimensions = "Verified retailer dimensions";

export function savedHomeDepotDoorOpening(reference: HomeDepotProjectReference) {
  if (!("internetNumber" in reference) || !reference.product) return null;
  const specifications = reference.product.specifications;
  function value(group: string, name: string) {
    const rows = specifications.filter((row) => row.name === name);
    if (rows.length === 1 && rows[0].group === group) return rows[0].value;
    return undefined;
  }
  function inches(name: string) {
    const match = /^(\d+(?:\.\d+)?) in\.$/.exec(value(verifiedDimensions, name) ?? "");
    return match ? Number(match[1]) : NaN;
  }
  if (value("Details", "Door installation") !== "Prehung interior" ||
      value(verifiedDimensions, "Rough opening shape") !== "Rectangular") return null;
  const width = inches("Rough opening width");
  const height = inches("Rough opening height");
  if (!(width > 0 && width <= 96 && height >= 12 && height <= 115)) return null;
  return { width, height, internetNumber: reference.internetNumber, url: reference.url,
    label: reference.product.model ?? reference.name };
}
