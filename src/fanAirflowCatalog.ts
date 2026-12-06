import type { HomeDepotProjectReference } from "./homeDepotCatalogSchema";

export const outdoorAirflowMax = 500;

const epaProvider = "EPA ENERGY STAR";
const epaVentilationUrl = "https://data.energystar.gov/resource/8dv7-nngq.json";
const outdoorExhaustTypes = new Set(["Bathroom/Utility Room", "In-line (single-port)", "In-line (multi-port)"]);
const epaRatings = [
  ["Airflow 1 (cfm)", "Airflow 1 rating"],
  ["Airflow 2 (cfm)", "Airflow 2 rating"],
  ["Airflow 3 (cfm)", "Airflow 3 rating"],
  ["Bathroom and Utility Room Airflow at 0.25 in. w.g.", "At 0.25 in. water gauge"],
] as const;

export function savedFanAirflowRatings(references: readonly HomeDepotProjectReference[] = []) {
  return references.flatMap((reference) => {
    if (!("internetNumber" in reference) || !reference.product?.model) return [];
    const { brand, model, specifications, sources } = reference.product;
    const specs = new Map(specifications.filter(({ group }) => group === epaProvider)
      .map(({ name, value }) => [name, value]));
    if (!outdoorExhaustTypes.has(specs.get("Type") ?? "")) return [];

    const id = specs.get("ENERGY STAR Unique ID");
    const source = id && /^\d+$/.test(id) && sources.find(({ provider, url }) =>
      provider === epaProvider && url === `${epaVentilationUrl}?pd_id=${id}`);
    if (!source) return [];

    return epaRatings.flatMap(([name, condition]) => {
      const value = specs.get(name)?.match(/^(\d+(?:\.\d+)?)(?:\s*cfm)?$/i)?.[1];
      const cfm = Number(value);
      if (!Number.isFinite(cfm) || cfm <= 0 || cfm > outdoorAirflowMax) return [];
      return [{
        key: `${reference.internetNumber}/${id}/${name}`,
        fan: brand ? `${brand} ${model}` : model,
        condition,
        cfm,
        source,
      }];
    });
  });
}
