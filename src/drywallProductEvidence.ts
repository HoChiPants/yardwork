import { drywallCompound, drywallSpecification, drywallStock } from "./drywallReference";
import type { HomeDepotProjectReference } from "./homeDepotCatalogSchema";
import { wallListingIssue, wallProductBatch, type WallProductEvidence } from "./wallProductEvidence";

export type DrywallStockId = (typeof drywallStock)[number]["id"];
const drywallCatalogReview = "2026-12-02T16:57:20.000Z";
export const drywallProductBatch = wallProductBatch.parse([
  ...drywallStock.map(({ id, length, model, internet, sku, reviewedAt }) => {
    const listing = `https://www.homedepot.com/p/${internet}`;
    const fact = (label: string, original: string, provider = "USG", url: string = drywallSpecification) =>
      ({ label, original, provider, url, observedAt: drywallCatalogReview });
    return {
      id, name: `USG Sheetrock UltraLight 4 ft × ${length / 12} ft`, manufacturer: "USG", model, role: "drywall-sheet",
      listing: { internetNumber: internet, ...(length === 96 ? {} : { storeSku: sku }), url: listing, observedAt: reviewedAt },
      facts: [
        fact("Nominal panel size", `4 ft × ${length / 12} ft`, "Home Depot", listing),
        fact("Thickness", "1/2 in. (12.7 mm)"),
        fact("Manufacturer width options", "4 ft. (1219 mm), 54 in. (1372 mm)"),
        fact("Manufacturer length range", "8–16 ft. (2438–4877 mm)"),
        fact("Manufacturer packaging", "Two panels per bundle"),
        fact("Purchase unit", "One sheet", "Home Depot", listing),
        ...(length === 96 ? [fact("Retailer Store SKU shown", "893749", "Home Depot", listing)] : []),
      ],
      discrepancies: length === 96
        ? ["Home Depot has displayed Store SKUs 630204 and 893749 for this Internet number. Confirm the exact store SKU before pickup."]
        : [],
    };
  }),
  {
    id: drywallCompound.id, name: drywallCompound.name, manufacturer: "USG", model: drywallCompound.model,
    role: "joint-compound",
    listing: { internetNumber: drywallCompound.internet, storeSku: drywallCompound.sku,
      url: drywallCompound.listing, observedAt: drywallCompound.reviewedAt },
    facts: [
      { label: "Finishing coverage", original: "Approximately 10 gal./1,000 sq. ft. (37.8 L/100 sq. m)",
        provider: "USG", url: drywallCompound.specification, observedAt: drywallCompound.reviewedAt },
      { label: "Purchase unit", original: "3.5 qt.", provider: "Home Depot",
        url: drywallCompound.listing, observedAt: drywallCompound.reviewedAt },
    ],
    discrepancies: [],
  },
]);

export const drywallSheetEvidence = (id: string) => drywallProductBatch.find((product) => product.id === id && product.role === "drywall-sheet");
export const drywallCompoundEvidence = drywallProductBatch.find(({ id }) => id === drywallCompound.id)!;

export function drywallReferenceIssue(reference: HomeDepotProjectReference, sheet: WallProductEvidence | undefined) {
  if (!("internetNumber" in reference) || !sheet?.listing || sheet.listing.internetNumber !== reference.internetNumber) {
    return "Reference only. This listing has no reviewed fit for the ½ in dry-interior wall layout.";
  }
  const stock = drywallStock.find(({ id }) => id === sheet.id);
  if (!stock) return "Reference only. No reviewed drywall stock matches this listing.";
  return wallListingIssue(reference, sheet, { thickness: 0.5, length: stock.length, width: 48 });
}
