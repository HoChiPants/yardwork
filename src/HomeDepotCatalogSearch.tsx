import { drywallReferenceIssue, drywallSheetEvidence } from "./drywallProductEvidence";
import { useEffect, useRef, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import type { HomeDepotCatalogListing, HomeDepotCatalogPage, HomeDepotProductDetails, HomeDepotProjectReference, HomeDepotPurchasePolicy, HomeDepotStockObservation, HomeDepotTitleDetails } from "./homeDepotCatalogSchema";
import { homeDepotReferenceKey } from "./homeDepotCatalogSchema";
import { catalogPickupForProject } from "./homeDepotStoreSnapshots";
import { freshStoreCheck } from "./storeSnapshotTime";
import type { Material, MaterialId, Project } from "./model";
import { fixtureMountingSummary } from "./plumbingFixtureCatalog";
import { HomeDepotStockDetails, HomeDepotStoreComparison } from "./HomeDepotStoreComparison";
import { HomeDepotCatalogCoverage } from "./HomeDepotCatalogCoverage";
import { HomeDepotSpecComparison } from "./HomeDepotSpecComparison";
import { HomeDepotConcreteBagEstimate } from "./HomeDepotConcreteBagEstimate";
import { HomeDepotCaseEstimate } from "./HomeDepotCaseEstimate";
import { HomeDepotPackEstimate, homeDepotPackSize } from "./HomeDepotPackEstimate";
import { homeDepotCaseCoverage } from "./homeDepotCaseCoverage";
import { homeDepotProductSitemap } from "./homeDepotTitleDetails";
import { homeDepotAdditionalDocuments } from "./homeDepotReferences";
import { homeDepotShutterSize, HomeDepotShutterComparison } from "./HomeDepotShutterComparison";
import { homeDepotRugSize, HomeDepotRugFit } from "./HomeDepotRugFit";
import { homeDepotBarnDoorSize, HomeDepotBarnDoorFit } from "./HomeDepotBarnDoorFit";
import { homeDepotWindowTreatmentWidths, HomeDepotWindowTreatmentFit } from "./HomeDepotWindowTreatmentFit";
import { homeDepotBeamLength, HomeDepotBeamLength } from "./HomeDepotBeamLength";
import {
  homeDepotGableDimensions, homeDepotHomeRootsClearance, homeDepotMedallionDimensions, homeDepotMedallionFootprint, homeDepotMillworkClearance, homeDepotVanitySize,
  homeDepotWallAccessoryDimensions, HomeDepotGableSizing, HomeDepotMedallionSizing, HomeDepotMillworkClearance,
  HomeDepotHomeRootsFit, HomeDepotVanityClearance, HomeDepotWallAccessoryFit,
} from "./HomeDepotMillworkSizing";
import { HomeDepotShowerOpening, homeDepotShowerOpening } from "./HomeDepotShowerOpening";
import { HomeDepotFilterSizing, homeDepotFilterActualSize } from "./HomeDepotFilterSizing";
import { HomeDepotFaucetMounting, homeDepotFaucetMounting } from "./HomeDepotFaucetMounting";
import { HomeDepotPocketDoorFit, homeDepotPocketDoorFrame } from "./HomeDepotPocketDoorFit";
import { HomeDepotClosetWidth, homeDepotClosetWallSpan } from "./HomeDepotClosetWidth";
import { HomeDepotFenceScreenEstimate, homeDepotFenceScreenLength } from "./HomeDepotFenceScreenEstimate";

type CatalogView = "listings" | "store" | "in-store-purchase";

function InStorePurchase({ policy }: { policy?: HomeDepotPurchasePolicy }) {
  if (policy?.method !== "in-store-only") return null;
  return <p><a href={policy.source.url} target="_blank" rel="noreferrer">Purchase in store only <ExternalLink size={11} /></a>
    {" · "}Observed {new Date(policy.source.observedAt).toLocaleDateString()}</p>;
}

function ListingTitleDetails({ details }: { details?: HomeDepotTitleDetails }) {
  if (!details) return null;
  return <details>
    <summary>Details in listing title</summary>
    <dl>
      {details.dimensions && <div><dt>Size mentioned</dt><dd>{details.dimensions}</dd></div>}
      {details.measurement && <div><dt>Measurement mentioned</dt><dd>{details.measurement}</dd></div>}
      {details.pack && <div><dt>Pack mentioned</dt><dd>{details.pack}</dd></div>}
    </dl>
    <a href={homeDepotProductSitemap} target="_blank" rel="noreferrer">Home Depot product sitemap <ExternalLink size={11} /></a>
  </details>;
}

function ProductSpecs({ product }: {
  product: Pick<HomeDepotProductDetails, "brand" | "model" | "storeSku" | "upc" | "categoryPath" | "department" | "specifications" | "sources" | "documents" | "fixtureMounting">;
}) {
  const hasSpecifications = product.specifications.length > 0 || !!product.documents?.length || !!product.fixtureMounting;
  const documents = homeDepotAdditionalDocuments(product);
  return (
    <>
      <p>{[product.brand, product.model && `Model ${product.model}`, product.storeSku && `Store SKU ${product.storeSku}`,
        product.upc && `UPC ${product.upc}`, product.categoryPath?.join(" / ") || product.department].filter(Boolean).join(" · ")}</p>
      {!hasSpecifications && <p>No specifications imported for this listing.</p>}
      <details>
        <summary>{hasSpecifications ? `Specifications (${product.specifications.length})` : "Product sources"}</summary>
        {product.specifications.length > 0 && <dl>
          {product.specifications.map(({ group, name, value }, i) => (
            <div key={i}><dt>{group} · {name}</dt><dd>{value}</dd></div>
          ))}
        </dl>}
        {product.fixtureMounting && <p>{fixtureMountingSummary(product.fixtureMounting)}</p>}
        {!!documents.length && <ul aria-label="Product documents">
          {documents.map(({ name, url }, i) => <li key={i}>
            <a href={url} target="_blank" rel="noreferrer">{name} <ExternalLink size={11} /></a>
          </li>)}
        </ul>}
        <ul>{product.sources.map(({ url, provider, observedAt, timeBasis }, i) => (
          <li key={i}><a href={url} target="_blank" rel="noreferrer">{provider} <ExternalLink size={11} /></a>
            {" · "}{timeBasis === "published" ? "Published " : "Observed "}{new Date(observedAt).toLocaleDateString()}</li>
        ))}</ul>
      </details>
    </>
  );
}

function StoreDetails({ listing, project, onUsePickup, showHistory }: {
  listing: HomeDepotCatalogListing;
  project: Pick<Project, "store" | "zip">;
  onUsePickup?: (observation: HomeDepotStockObservation) => void;
  showHistory: boolean;
}) {
  const store = project.store.trim();
  if (!store) return null;
  const now = Date.now();
  const matching = listing.storeObservations.filter((row) => row.store === store && row.zip === project.zip);
  const recent = matching.filter((row) => freshStoreCheck(row.source.observedAt, now));
  if (!matching.length) return <p>No stock observation for store {store}.</p>;
  const historical = showHistory || !recent.length;
  const observations = historical ? matching : recent;
  return (
    <details open={showHistory || undefined}>
      <summary>{historical ? `Store ${store} checks${recent.length ? "" : " · historical only"}` : `Store ${store} availability`}</summary>
      <ul>
        {observations.map((observation) => (
          <li key={observation.channel}>
            <HomeDepotStockDetails observation={observation} now={now} />
            {onUsePickup && catalogPickupForProject(project, observation) && (
              <button type="button" className="text-button" onClick={() => onUsePickup(observation)}>
                Use in purchase list
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function HomeDepotCatalogSearch({ project, modeled, searchEnabled, onPlace, onSave, onRemove, purchasable, onUsePickup }: {
  project: Pick<Project, "store" | "zip" | "homeDepotReferences">;
  modeled: ReadonlyMap<string, Material>;
  searchEnabled: boolean;
  onPlace: (id: MaterialId, reference?: HomeDepotProjectReference) => void;
  onSave: (reference: HomeDepotProjectReference) => void;
  onRemove: (internetNumber: string) => void;
  purchasable: ReadonlySet<string>;
  onUsePickup: (observation: HomeDepotStockObservation) => void;
}) {
  const [query, setQuery] = useState("");
  const [specificationsOnly, setSpecificationsOnly] = useState(false);
  const [searched, setSearched] = useState<{ term: string; view: CatalogView; specificationsOnly: boolean; recentStock: boolean }>({
    term: "", view: "listings", specificationsOnly: false, recentStock: false,
  });
  const [page, setPage] = useState<HomeDepotCatalogPage>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => controller.current?.abort(), []);
  const storeNumber = project.store.trim();
  const store = /^\d{1,10}$/.test(storeNumber) ? storeNumber : "";

  async function lookup(
    term: string,
    { view = "listings", filterSpecs = specificationsOnly, recentStock = false, after, afterStoreSku }: {
      view?: CatalogView; filterSpecs?: boolean; recentStock?: boolean; after?: number; afterStoreSku?: string;
    } = {},
  ) {
    const needsSpecs = view !== "in-store-purchase" && filterSpecs;
    if (pending || (view === "store" && !store) || (view === "listings" && !term && !needsSpecs)) return;
    const hasCursor = !!after || !!afterStoreSku;
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setPending(true);
    setError("");
    if (!hasCursor) setPage(undefined);
    setSearched({ term, view, specificationsOnly: needsSpecs, recentStock });
    try {
      const params = new URLSearchParams(view === "listings" ? { q: term } : { view });
      if (needsSpecs) params.set("specificationsOnly", "1");
      if (view === "store" && recentStock) params.set("recentStock", "1");
      if (after) params.set("after", String(after));
      if (afterStoreSku) params.set("afterStoreSku", afterStoreSku);
      if (store) {
        params.set("store", store);
        params.set("zip", project.zip);
      }
      const response = await fetch(`/api/home-depot/products?${params}`, { signal: active.signal });
      if (!response.ok) throw Error("The catalog search is unavailable. Try again.");
      const result = await response.json() as HomeDepotCatalogPage;
      if (!active.signal.aborted) setPage((previous) => {
        if (!hasCursor || !previous) return result;
        if (afterStoreSku) {
          return { ...previous, nextStoreSku: result.nextStoreSku,
            storeProducts: [...(previous.storeProducts ?? []), ...(result.storeProducts ?? [])] };
        }
        return { ...previous, next: result.next, discovery: result.discovery,
          listings: [...previous.listings, ...result.listings] };
      });
    } catch {
      if (!active.signal.aborted) setError("The catalog search is unavailable. Try again.");
    } finally {
      if (!active.signal.aborted) setPending(false);
    }
  }

  const saved = project.homeDepotReferences ?? [];
  const savedByKey = new Map(saved.map((reference) => [homeDepotReferenceKey(reference), reference]));
  const browsingStore = searched.view === "store";
  const browsingInStorePurchases = searched.view === "in-store-purchase";
  return (
    <>
      {searchEnabled && <form onSubmit={(event) => { event.preventDefault(); void lookup(query.trim()); }}>
        <label className="field">Find a Home Depot listing
          <input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={2048}
            placeholder={specificationsOnly ? "Name, model, identifier or specification" : "Name, model, Internet #, Store SKU, UPC or product link"}
            required={!specificationsOnly} />
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={specificationsOnly} disabled={pending}
            onChange={(event) => setSpecificationsOnly(event.currentTarget.checked)} />
          Listings with specifications
        </label>
        <div className="inline">
          <button className="button secondary" disabled={pending || (!query.trim() && !specificationsOnly)}>
            <Search size={14} /> {specificationsOnly && !query.trim() ? "Browse specifications" : "Search listings"}
          </button>
          {store && <button type="button" className="button secondary" disabled={pending} onClick={() => void lookup("", { view: "store" })}>
            Browse store checks
          </button>}
          <button type="button" className="button secondary" disabled={pending} onClick={() => void lookup("", { view: "in-store-purchase" })}>
            Browse in-store purchases
          </button>
        </div>
      </form>}
      {searchEnabled && <HomeDepotCatalogCoverage store={store} zip={project.zip} />}
      {saved.length > 0 && <details className="reference-card" open={!searchEnabled || undefined}>
        <summary>Saved to this project ({saved.length})</summary>
        <HomeDepotSpecComparison references={saved} />
        {saved.map((reference) => {
          const key = homeDepotReferenceKey(reference);
          const online = "internetNumber" in reference;
          const specs = online ? reference.product : { ...reference, sources: [reference.source] };
          const caseCoverage = online && reference.product ? homeDepotCaseCoverage(reference.product) : undefined;
          const packSize = online && reference.product ? homeDepotPackSize(reference.product) : undefined;
          const shutterSize = online && reference.product ? homeDepotShutterSize(reference.product) : undefined;
          const rugSize = online && reference.product ? homeDepotRugSize(reference.product) : undefined;
          const barnDoorSize = online && reference.product ? homeDepotBarnDoorSize(reference.product) : undefined;
          const windowWidths = online && reference.product ? homeDepotWindowTreatmentWidths(reference.product) : undefined;
          const beamLength = online && reference.product ? homeDepotBeamLength(reference.product) : undefined;
          const gable = online && reference.product ? homeDepotGableDimensions(reference.product) : undefined;
          const medallion = online && reference.product ? homeDepotMedallionDimensions(reference.product) : undefined;
          const medallionFootprint = online && reference.product ? homeDepotMedallionFootprint(reference.product) : undefined;
          const millworkClearance = online && reference.product ? homeDepotMillworkClearance(reference.product) : undefined;
          const vanitySize = online && reference.product ? homeDepotVanitySize(reference.product) : undefined;
          const filterSize = online && reference.product ? homeDepotFilterActualSize(reference.product) : undefined;
          const showerOpening = online && reference.product ? homeDepotShowerOpening(reference.product) : undefined;
          const faucetMounting = online && reference.product ? homeDepotFaucetMounting(reference.product) : undefined;
          const pocketDoorFrame = online && reference.product ? homeDepotPocketDoorFrame(reference.product) : undefined;
          const wallAccessory = online && reference.product ? homeDepotWallAccessoryDimensions(reference.product) : undefined;
          const closetSpan = online && reference.product ? homeDepotClosetWallSpan(reference.product) : undefined;
          const screenLength = online && reference.product ? homeDepotFenceScreenLength(reference.product) : undefined;
          const homeRootsSizing = online && reference.product ? homeDepotHomeRootsClearance(reference.product) : undefined;
          return <article key={key}>
            <h3>{reference.name}</h3>
            {online && <InStorePurchase policy={reference.purchasePolicy} />}
            {specs && <ProductSpecs product={specs} />}
            {online && <ListingTitleDetails details={reference.titleDetails} />}
            {online && reference.product?.bagYield && <HomeDepotConcreteBagEstimate bag={reference.product.bagYield} />}
            {caseCoverage && <HomeDepotCaseEstimate coverage={caseCoverage} />}
            {packSize && <HomeDepotPackEstimate pack={packSize} />}
            {shutterSize && <HomeDepotShutterComparison {...shutterSize} />}
            {rugSize && <HomeDepotRugFit size={rugSize} />}
            {barnDoorSize && <HomeDepotBarnDoorFit size={barnDoorSize} />}
            {windowWidths && <HomeDepotWindowTreatmentFit widths={windowWidths} />}
            {beamLength && <HomeDepotBeamLength length={beamLength} />}
            {gable && <HomeDepotGableSizing dimensions={gable} />}
            {medallion && <HomeDepotMedallionSizing {...medallion} />}
            {medallionFootprint && <HomeDepotMillworkClearance dimensions={medallionFootprint} label="Compare ceiling medallion size" />}
            {millworkClearance && <HomeDepotMillworkClearance dimensions={millworkClearance} />}
            {vanitySize && <HomeDepotVanityClearance size={vanitySize} />}
            {filterSize && <HomeDepotFilterSizing size={filterSize} />}
            {showerOpening && <HomeDepotShowerOpening spec={showerOpening} />}
            {faucetMounting && <HomeDepotFaucetMounting mounting={faucetMounting} />}
            {pocketDoorFrame && <HomeDepotPocketDoorFit frame={pocketDoorFrame} />}
            {wallAccessory && <HomeDepotWallAccessoryFit dimensions={wallAccessory} />}
            {closetSpan !== undefined && <HomeDepotClosetWidth span={closetSpan} />}
            {screenLength !== undefined && <HomeDepotFenceScreenEstimate length={screenLength} />}
            {homeRootsSizing && <HomeDepotHomeRootsFit sizing={homeRootsSizing} />}
            <div className="inline">
              {online
                ? <a href={reference.url} target="_blank" rel="noreferrer">Internet #{reference.internetNumber} <ExternalLink size={11} /></a>
                : <p>Store {reference.store} · {reference.zip}</p>}
              <button type="button" className="text-button" onClick={() => onRemove(key)}>Remove saved reference</button>
            </div>
          </article>;
        })}
      </details>}
      {!searchEnabled && !saved.length && <p>No saved product references.</p>}
      {page?.discovery && <p className="small-note">
        {page.discovery.files} of {page.discovery.expectedFiles} public sitemap files indexed.
      </p>}
      {browsingStore && page && <h3>Recorded checks for store {store} · {project.zip}</h3>}
      {browsingStore && <>
        <label className="checkbox-field">
          <input type="checkbox" checked={searched.recentStock} disabled={pending}
            onChange={(event) => void lookup("", { view: "store", filterSpecs: searched.specificationsOnly,
              recentStock: event.currentTarget.checked })} />
          In stock within 24 hours
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={searched.specificationsOnly} disabled={pending}
            onChange={(event) => void lookup("", { view: "store", recentStock: searched.recentStock,
              filterSpecs: event.currentTarget.checked })} />
          Store items with specifications
        </label>
      </>}
      {browsingInStorePurchases && page && <h3>Listings marked for in-store purchase</h3>}
      {pending && <p role="status">{browsingStore ? "Loading store checks…"
        : browsingInStorePurchases ? "Loading in-store purchase listings…" : "Searching Home Depot listings…"}</p>}
      {error && <p role="alert">{error}</p>}
      {page && !page.listings.length && !page.storeProducts?.length && <p role="status">
        {browsingStore ? (searched.specificationsOnly ? "No store items with specifications match these filters."
          : searched.recentStock ? "No positive stock counts in the last 24 hours." : "No checks have been imported for this store and ZIP.")
          : browsingInStorePurchases ? "No in-store purchase listings have been imported."
          : searched.specificationsOnly ? "No listings with imported specifications match this search."
          : page.discovery ? "No indexed listings match this search." : "No imported listings match this search."}
      </p>}
      {page?.storeProducts?.map(({ quantity, aisle, bay, ...reference }) => {
        const { name, source } = reference;
        const key = homeDepotReferenceKey(reference);
        const previous = savedByKey.get(key);
        const update = previous && JSON.stringify(previous) !== JSON.stringify(reference);
        return <article className="reference-card" key={key}>
          <h3>{name}</h3>
          <p>Store {store}</p>
          <ProductSpecs product={{ ...reference, sources: [source] }} />
          {(browsingStore || freshStoreCheck(source.observedAt, Date.now())) && (quantity !== undefined || aisle || bay) && <p>
            {[quantity !== undefined && `${quantity} purchase units observed`,
              aisle && `Aisle ${aisle}`, bay && `Bay ${bay}`, new Date(source.observedAt).toLocaleString(),
              !freshStoreCheck(source.observedAt, Date.now()) && "Historical check"].filter(Boolean).join(" · ")}
          </p>}
          <div className="inline">
            <a href={source.url} target="_blank" rel="noreferrer">{source.provider} <ExternalLink size={11} /></a>
            <button type="button" className="text-button" disabled={!!previous && !update} onClick={() => onSave(reference)}>
              {update ? "Update saved specs" : previous ? "Saved to project" : "Save to project"}
            </button>
          </div>
        </article>;
      })}
      {page?.nextStoreSku && <button type="button" className="button secondary" disabled={pending}
        onClick={() => void lookup(searched.term, { view: "store", recentStock: searched.recentStock,
          filterSpecs: searched.specificationsOnly, afterStoreSku: page.nextStoreSku })}>Load more store-only items</button>}
      {page?.listings.map((listing) => {
        const { internetNumber, name, url, product, purchasePolicy, titleDetails } = listing;
        const stock = modeled.get(internetNumber);
        const bagPickup = product?.bagYield && listing.storeObservations.find((observation) => catalogPickupForProject(project, observation));
        const caseCoverage = product ? homeDepotCaseCoverage(product) : undefined;
        const packSize = product ? homeDepotPackSize(product) : undefined;
        const shutterSize = product ? homeDepotShutterSize(product) : undefined;
        const rugSize = product ? homeDepotRugSize(product) : undefined;
        const barnDoorSize = product ? homeDepotBarnDoorSize(product) : undefined;
        const windowWidths = product ? homeDepotWindowTreatmentWidths(product) : undefined;
        const beamLength = product ? homeDepotBeamLength(product) : undefined;
        const gable = product ? homeDepotGableDimensions(product) : undefined;
        const medallion = product ? homeDepotMedallionDimensions(product) : undefined;
        const medallionFootprint = product ? homeDepotMedallionFootprint(product) : undefined;
        const millworkClearance = product ? homeDepotMillworkClearance(product) : undefined;
        const vanitySize = product ? homeDepotVanitySize(product) : undefined;
        const filterSize = product ? homeDepotFilterActualSize(product) : undefined;
        const showerOpening = product ? homeDepotShowerOpening(product) : undefined;
        const faucetMounting = product ? homeDepotFaucetMounting(product) : undefined;
        const pocketDoorFrame = product ? homeDepotPocketDoorFrame(product) : undefined;
        const wallAccessory = product ? homeDepotWallAccessoryDimensions(product) : undefined;
        const closetSpan = product ? homeDepotClosetWallSpan(product) : undefined;
        const screenLength = product ? homeDepotFenceScreenLength(product) : undefined;
        const homeRootsSizing = product ? homeDepotHomeRootsClearance(product) : undefined;
        const reference = savedByKey.get(internetNumber);
        const savedReference = reference && "internetNumber" in reference ? reference : undefined;
        const listingReference = { internetNumber, name, url, product: product ?? savedReference?.product,
          purchasePolicy: purchasePolicy ?? savedReference?.purchasePolicy,
          titleDetails: titleDetails ?? savedReference?.titleDetails };
        const sheet = stock && drywallSheetEvidence(stock.id);
        const sheetIssue = sheet && drywallReferenceIssue(listingReference, sheet);
        const specsChanged = product && JSON.stringify(product) !== JSON.stringify(savedReference?.product);
        const policyChanged = purchasePolicy && JSON.stringify(purchasePolicy) !== JSON.stringify(savedReference?.purchasePolicy);
        const titleChanged = titleDetails && JSON.stringify(titleDetails) !== JSON.stringify(savedReference?.titleDetails);
        const update = savedReference && (specsChanged || policyChanged || titleChanged);
        return (
          <article className="reference-card" key={internetNumber}>
            <h3>{name}</h3>
            <p>Internet #{internetNumber}{stock && ` · Reviewed build stock · ${stock.subtitle}`}</p>
            {sheetIssue && <p>{sheetIssue} Save this listing as a reference.</p>}
            <InStorePurchase policy={purchasePolicy} />
            {product ? <ProductSpecs product={product} /> : <p>No imported specifications for this listing.</p>}
            <ListingTitleDetails details={titleDetails} />
            {product?.bagYield && <HomeDepotConcreteBagEstimate bag={product.bagYield} pickup={bagPickup} />}
            {caseCoverage && <HomeDepotCaseEstimate coverage={caseCoverage} />}
            {packSize && <HomeDepotPackEstimate pack={packSize} />}
            {shutterSize && <HomeDepotShutterComparison {...shutterSize} />}
            {rugSize && <HomeDepotRugFit size={rugSize} />}
            {barnDoorSize && <HomeDepotBarnDoorFit size={barnDoorSize} />}
            {windowWidths && <HomeDepotWindowTreatmentFit widths={windowWidths} />}
            {beamLength && <HomeDepotBeamLength length={beamLength} />}
            {gable && <HomeDepotGableSizing dimensions={gable} />}
            {medallion && <HomeDepotMedallionSizing {...medallion} />}
            {medallionFootprint && <HomeDepotMillworkClearance dimensions={medallionFootprint} label="Compare ceiling medallion size" />}
            {millworkClearance && <HomeDepotMillworkClearance dimensions={millworkClearance} />}
            {vanitySize && <HomeDepotVanityClearance size={vanitySize} />}
            {filterSize && <HomeDepotFilterSizing size={filterSize} />}
            {showerOpening && <HomeDepotShowerOpening spec={showerOpening} />}
            {faucetMounting && <HomeDepotFaucetMounting mounting={faucetMounting} />}
            {pocketDoorFrame && <HomeDepotPocketDoorFit frame={pocketDoorFrame} />}
            {wallAccessory && <HomeDepotWallAccessoryFit dimensions={wallAccessory} />}
            {closetSpan !== undefined && <HomeDepotClosetWidth span={closetSpan} />}
            {screenLength !== undefined && <HomeDepotFenceScreenEstimate length={screenLength} />}
            {homeRootsSizing && <HomeDepotHomeRootsFit sizing={homeRootsSizing} />}
            <StoreDetails listing={listing} project={project} showHistory={browsingStore && !searched.recentStock}
              onUsePickup={!sheetIssue && purchasable.has(internetNumber) ? onUsePickup : undefined} />
            {listing.hasStoreChecks && <HomeDepotStoreComparison internetNumber={internetNumber} />}
            <div className="inline">
              <a href={url} target="_blank" rel="noreferrer">Open Home Depot listing <ExternalLink size={12} /></a>
              <button type="button" className="text-button" disabled={!!reference && !update} onClick={() => onSave(listingReference)}>
                {update ? (specsChanged ? "Update saved specs" : "Update saved reference") : reference ? "Saved to project" : "Save to project"}
              </button>
              {stock && !sheetIssue && <button type="button" className="button secondary" onClick={() => onPlace(stock.id,
                titleDetails || product?.specifications.length || product?.documents?.length ? listingReference : undefined,
              )}>Place in build</button>}
            </div>
          </article>
        );
      })}
      {page?.next && <button type="button" className="button secondary" disabled={pending}
        onClick={() => void lookup(searched.term, {
          view: searched.view, filterSpecs: searched.specificationsOnly, recentStock: searched.recentStock, after: page.next,
        })}>Load more listings</button>}
    </>
  );
}
