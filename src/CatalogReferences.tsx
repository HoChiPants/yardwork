import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { catalog, format, material, type MaterialId, type Project } from "./model";
import { retailerCatalog, checkProductBinding, reviewedOfferForMaterial } from "./retailerCatalog";
import { retailerName } from "./retailers";
import { browserWorkshop } from "./workshopTransport";
import { HomeDepotCatalogSearch } from "./HomeDepotCatalogSearch";
import type { HomeDepotProjectReference, HomeDepotStockObservation } from "./homeDepotCatalogSchema";
import { homeDepotShoppingList } from "./handoff";

const modeledByInternetNumber = new Map(catalog.flatMap((stock) => {
  const offer = reviewedOfferForMaterial(stock, "home-depot");
  return offer?.seller === "The Home Depot" ? [[offer.productId, stock] as const] : [];
}));

export function CatalogReferences({ project, onPlace, onSave, onRemove, onUsePickup }: {
  project: Project;
  onPlace: (id: MaterialId, reference?: HomeDepotProjectReference) => void;
  onSave: (reference: HomeDepotProjectReference) => void;
  onRemove: (internetNumber: string) => void;
  onUsePickup: (observation: HomeDepotStockObservation) => void;
}) {
  const [mode, setMode] = useState<"reviewed" | "listings">("reviewed");
  const [family, setFamily] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(catalog[0].id);
  const purchasable = mode === "listings" && !browserWorkshop && project.retailer === "home-depot"
    ? new Set(homeDepotShoppingList(project).items.filter((item) => !item.suggested).map((item) => item.productId))
    : new Set<string>();
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = retailerCatalog.filter((product) => {
    if (family !== "all" && product.category !== family) return false;
    if (product.offers.length && !product.offers.some(({ retailer }) => retailer === "home-depot")) return false;
    const text = [product.name, product.manufacturer, product.manufacturerPartNumber,
      ...product.offers.filter(({ retailer }) => retailer === "home-depot").flatMap((offer) => [offer.productId, retailerName(offer.retailer)])].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
  return (
    <div className="catalog-references">
      <h2 id="modal-title">Product catalog</h2>
      {(!browserWorkshop || !!project.homeDepotReferences?.length) && <div className="inline" role="group" aria-label="Catalog view">
        <button className="button secondary" type="button" aria-pressed={mode === "reviewed"} onClick={() => setMode("reviewed")}>Reviewed products</button>
        <button className="button secondary" type="button" aria-pressed={mode === "listings"} onClick={() => setMode("listings")}>{browserWorkshop ? "Saved references" : "Search Home Depot"}</button>
      </div>}
      {mode === "listings" ? <HomeDepotCatalogSearch project={project} modeled={modeledByInternetNumber} searchEnabled={!browserWorkshop}
        onPlace={onPlace} onSave={onSave} onRemove={onRemove} purchasable={purchasable} onUsePickup={onUsePickup} /> : <>
      <p>Compare reviewed product dimensions and purchase quantities. Open the retailer listing for current store availability.</p>
      <a className="button secondary" href="https://www.homedepot.com/c/site_map" target="_blank" rel="noreferrer">
        Browse Home Depot departments <ExternalLink size={14} />
      </a>
      <label className="field">
        Find a product
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, brand or Internet #" />
      </label>
      <label className="field">
        Product category
        <select value={family} onChange={(e) => setFamily(e.target.value)}>
          <option value="all">All references</option>
          {["lumber", "rod", "panel", "fastener", "connector", "tool"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Compare with modeled stock
        <select
          aria-label="Compare modeled material"
          value={selected}
          onChange={(e) => setSelected(e.target.value as typeof selected)}
        >
          {catalog.filter(({ id }) => !id.startsWith("lowes-")).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {m.subtitle}
            </option>
          ))}
        </select>
      </label>
      {!matches.length && <p role="status">No reviewed products match this search.</p>}
      {matches.map((product) => {
        const check = checkProductBinding(material(selected), product);
        return (
          <article className="reference-card" key={product.id}>
            <h3>{product.name}</h3>
            <p>
              {product.manufacturer} ·{" "}
              {product.manufacturerPartNumber ??
                "Exact manufacturer identity unresolved"}
            </p>
            <span className="tag">
              {product.status === "candidate"
                ? "Candidate · verify identity"
                : "Specifications reviewed"}
            </span>
            <p className="small-note">
              {product.profile.stockSize
                ? `${product.profile.stockSize.map(format).join(" × ")} · ${product.profile.dimensionMeaning.replaceAll("-", " ")}`
                : "Body/stock dimensions unverified"}{" "}
              · {product.profile.packCount ?? "Unknown"} per purchase unit.
              Reviewed {new Date(product.verifiedAt).toLocaleDateString()}.
            </p>
            {product.profile.shankDiameter && (
              <p className="small-note">
                Shank {product.profile.shankDiameter} in · head{" "}
                {product.profile.headDiameter ?? "unknown"} in ·{" "}
                {product.profile.drive ?? "drive unspecified"}.
              </p>
            )}
            <div className="inline">
              {product.offers.filter(({ retailer }) => retailer === "home-depot").map((offer) => (
                <a
                  key={offer.retailer + offer.productId}
                  href={offer.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {retailerName(offer.retailer)} · {offer.productId}{" "}
                  <ExternalLink size={12} />
                  {offer.listingStatus !== "reference"
                    ? ` (${offer.listingStatus})`
                    : ""}
                </a>
              ))}
            </div>
            {product.category !== "tool" && (
              <details>
                <summary>
                  {check.compatible
                    ? "Dimensions/pack compatible · human confirmation required"
                    : "Not automatically interchangeable with selected stock"}
                </summary>
                <ul>
                  {check.issues.map((issue, i) => (
                    <li key={i}>{issue}</li>
                  ))}
                </ul>
                <p>{check.note}</p>
              </details>
            )}
            {product.discrepancies.length > 0 && (
              <ul className="small-note">
                {product.discrepancies.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
            <details>
              <summary>Specification sources</summary>
              {product.sources.map((source) => (
                <p className="small-note" key={source.url}>
                  <a href={source.url} target="_blank" rel="noreferrer">
                    Source <ExternalLink size={11} />
                  </a>{" "}
                  · {source.note}
                </p>
              ))}
            </details>
          </article>
        );
      })}
      </>}
    </div>
  );
}
