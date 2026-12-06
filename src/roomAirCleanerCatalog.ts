import type { HomeDepotProjectReference } from "./homeDepotCatalogSchema";

const activeGroup = "EPA ENERGY STAR";
const historicalGroup = "EPA ENERGY STAR room air cleaner analysis";
const archiveUrl = "https://www.energystar.gov/sites/default/files/2025-01/ENERGY%20STAR%20Version%203.0%20Room%20Air%20Cleaners%20Data%20and%20Analysis.pdf#page=16";
const airCleanerDataset = "https://data.energystar.gov/resource/gaa3-swy6.json";
const particles = [
  ["Smoke", "Smoke-Free Clean Air Delivery Rate (cfm)"],
  ["Dust", "Dust-Free Clean Air Delivery Rate (cfm)"],
  ["Pollen", "Pollen-Free Clean Air Delivery Rate (cfm)"],
  ["PM2.5", "PM2.5-Free Clean Air Delivery Rate (cfm)"],
] as const;

export function savedRoomAirCleanerRatings(references: readonly HomeDepotProjectReference[] = []) {
  return references.flatMap((reference) => {
    if (!("internetNumber" in reference) || !reference.product?.model) return [];
    const { name, specifications, sources } = reference.product;
    const valuesFor = (group: string) => new Map(specifications.filter((value) => value.group === group)
      .map(({ name, value }) => [name, value]));
    const activeValues = valuesFor(activeGroup);
    const id = activeValues.get("ENERGY STAR Unique ID");
    const activeSource = id && /^\d+$/.test(id) ? sources.find(({ provider, url }) =>
      provider === activeGroup && url === `${airCleanerDataset}?pd_id=${id}`) : undefined;
    const historicalSource = sources.find(({ provider, url }) => provider === historicalGroup && url === archiveUrl);
    const source = activeSource ?? historicalSource;
    if (!source) return [];

    const values = activeSource ? activeValues : valuesFor(historicalGroup);
    return particles.flatMap(([particle, field]) => {
      const rate = Number(values.get(field)?.match(/^\d+(?:\.\d+)?$/)?.[0]);
      return Number.isFinite(rate) && rate > 0 ? [{
        key: `${reference.internetNumber}/${particle}`,
        name,
        particle,
        rate,
        source,
      }] : [];
    });
  });
}

export type RoomAirCleanerRating = ReturnType<typeof savedRoomAirCleanerRatings>[number];

export function roomCleanAirChanges(rateCfm: number, floorAreaSqFt: number, ceilingHeightFt: number) {
  if (![rateCfm, floorAreaSqFt, ceilingHeightFt].every((value) => Number.isFinite(value) && value > 0)) return undefined;
  const changes = (rateCfm / floorAreaSqFt / ceilingHeightFt) * 60;
  return Number.isFinite(changes) && changes > 0 ? changes : undefined;
}
