import { fileURLToPath } from "node:url";
import { homeDepotListingId, homeDepotProductDetails } from "../src/homeDepotCatalogSchema";
import { referenceOffersForProduct, retailerCatalog } from "../src/retailerCatalog";
import { productDetailsWriter } from "../server/homeDepotCatalog";
import { homeDepotCatalogFilename, openHomeDepotCatalog } from "../server/homeDepotCatalogDb";

const directory = process.env.DATA_DIR ?? fileURLToPath(new URL("../data", import.meta.url));
const db = openHomeDepotCatalog(process.env.HOME_DEPOT_CATALOG_DB ?? homeDepotCatalogFilename(directory));
const write = productDetailsWriter(db);
let imported = 0;

db.exec("BEGIN IMMEDIATE");
try {
  for (const product of retailerCatalog) {
    if (product.status !== "reviewed-specs") continue;
    for (const offer of referenceOffersForProduct(product)) {
      const { url, retailerItemNumber, retailerModel, productId } = offer;
      if (offer.retailer !== "home-depot" || offer.seller !== "The Home Depot" || homeDepotListingId(url) !== productId) continue;
      const profile = product.profile;
      const facts: [string, string, string | null | undefined][] = [
        ["Dimensions", profile.dimensionMeaning.replaceAll("-", " "), profile.stockSize?.join(" × ") && `${profile.stockSize.join(" × ")} in`],
        ["Dimensions", "Roll width", profile.rollWidth === undefined ? null : `${profile.rollWidth} in`],
        ["Dimensions", "Fastener length", profile.fastenerLength === null ? null : `${profile.fastenerLength} in`],
        ["Dimensions", "Shank diameter", profile.shankDiameter === null ? null : `${profile.shankDiameter} in`],
        ["Dimensions", "Head diameter", profile.headDiameter === null ? null : `${profile.headDiameter} in`],
        ["Product", "Material family", profile.materialFamily],
        ["Product", "Finish", profile.finish],
        ["Product", "Drive", profile.drive],
        ["Purchase", "Items per purchase unit", profile.packCount == null ? null : String(profile.packCount)],
        ...product.discrepancies.map((note): [string, string, string] => ["Review", "Check", note]),
      ];
      const exactSources = product.sources.filter((source) => source.url === url || homeDepotListingId(source.url) === productId);
      const otherSources = product.sources.filter((source) => !/https:\/\/[^/]*(homedepot|lowes)\.com/.test(source.url));
      const sources = [...new Map([...exactSources, ...otherSources].map((source) => [source.url, source])).values()];
      const listingSource = sources.length ? sources : [{ url, verifiedAt: product.verifiedAt }];
      imported += write(homeDepotProductDetails.parse({
        internetNumber: productId, url, name: product.name, brand: product.manufacturer,
        model: retailerModel ?? product.manufacturerPartNumber ?? undefined,
        department: product.category,
        storeSku: retailerItemNumber && /^\d{1,16}$/.test(retailerItemNumber) ? retailerItemNumber : undefined,
        specifications: facts.flatMap(([group, name, value]) => value ? [{ group, name, value }] : []),
        sources: listingSource.map(({ url, verifiedAt }) => ({
          url, provider: "Yardwork source review", observedAt: verifiedAt,
        })),
      }));
    }
  }
  db.exec("COMMIT");
  console.log(JSON.stringify({ reviewedListingsUpdated: imported }));
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
} finally {
  db.close();
}
