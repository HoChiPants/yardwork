import type { HomeDepotProjectReference } from "./homeDepotCatalogSchema";

export function savedHomeDepotDrainPipe(reference: HomeDepotProjectReference) {
  if (!("internetNumber" in reference) || reference.product?.brand !== "Charlotte Pipe") return undefined;
  const specifications = reference.product.specifications;
  const value = (label: string) => {
    const entries = specifications.filter(({ name }) => name === label);
    if (entries.length === 1 && entries[0].group === "Verified pipe dimensions") return entries[0].value;
  };
  const dimension = (label: string) => {
    const match = /^(\d+(?:\.\d+)?) in\.$/.exec(value(label) ?? "");
    return match ? Number(match[1]) : NaN;
  };
  const service = value("Pipe service");
  if (service !== "DWV" && service !== "DWV and pressure") return undefined;
  const nominal = dimension("Nominal pipe size");
  const outsideDiameter = dimension("Pipe outside diameter");
  if (!(nominal > 0 && outsideDiameter > nominal && outsideDiameter <= 24)) return undefined;
  return { internetNumber: reference.internetNumber, url: reference.url, name: reference.name,
    size: `${nominal} in. PVC Schedule 40`, outsideDiameter };
}
