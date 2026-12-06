import { useEffect, useState } from "react";
import type { HomeDepotCatalogCoverage as Coverage, HomeDepotStoreCoverage } from "./homeDepotCatalogSchema";

const integer = new Intl.NumberFormat("en-US");

export function HomeDepotCatalogCoverage({ store, zip }: { store: string; zip: string }) {
  const [open, setOpen] = useState(false);
  const [coverage, setCoverage] = useState<Coverage>();
  const [failed, setFailed] = useState(false);
  const [storeResult, setStoreResult] = useState<HomeDepotStoreCoverage>();
  const [failedStore, setFailedStore] = useState(false);
  const hasStore = !!store && /^\d{5}$/.test(zip);
  const selectedStore = storeResult?.store === store && storeResult.zip === zip ? storeResult : undefined;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setCoverage(undefined);
    setFailed(false);
    void fetch("/api/home-depot/products?view=coverage", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error("Catalog coverage unavailable");
        const result: Coverage = await response.json();
        if (!controller.signal.aborted) setCoverage(result);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open]);

  useEffect(() => {
    if (!open || !hasStore) return;
    const controller = new AbortController();
    const parameters = new URLSearchParams({ view: "store-coverage", store, zip });
    setFailedStore(false);
    void fetch(`/api/home-depot/products?${parameters}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error("Store coverage unavailable");
        const result: HomeDepotStoreCoverage = await response.json();
        if (!controller.signal.aborted) setStoreResult(result);
      })
      .catch(() => { if (!controller.signal.aborted) setFailedStore(true); });
    return () => controller.abort();
  }, [open, hasStore, store, zip]);

  return <details className="reference-card" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Catalog coverage</summary>
    {open && hasStore && !selectedStore && <p role="status">{failedStore ? "Store coverage is unavailable." : "Checking store coverage…"}</p>}
    {selectedStore && <>
      <p>Store #{selectedStore.store} · {selectedStore.zip} · {integer.format(selectedStore.listingsWithChecks)} listings with checks · {integer.format(selectedStore.storeOnlyItems)} Store SKU records without an Internet number.</p>
      <dl aria-label="Selected store specification coverage">
        <div><dt>Recorded store items with specs</dt><dd>{integer.format(selectedStore.itemsWithSpecifications)}</dd></div>
        <div><dt>Recorded store items missing specs</dt><dd>{integer.format(selectedStore.listingsWithChecks + selectedStore.storeOnlyItems - selectedStore.itemsWithSpecifications)}</dd></div>
      </dl>
    </>}
    {open && !coverage && <p role="status">{failed ? "Catalog-wide coverage is unavailable." : "Checking catalog-wide coverage…"}</p>}
    {coverage &&
      <dl>
        <div><dt>Indexed product listings</dt><dd>{integer.format(coverage.indexedListings)}</dd></div>
        <div><dt>Indexed listings missing specs</dt><dd>{integer.format(coverage.indexedListings - coverage.indexedWithSpecifications)}</dd></div>
        <div><dt>Listings with sourced specs</dt><dd>{integer.format(coverage.indexedWithSpecifications + coverage.otherListingsWithSpecifications)}</dd></div>
        <div><dt>Sourced product records awaiting specs</dt><dd>{integer.format(coverage.productRecordsWithoutSpecifications)}</dd></div>
        <div><dt>Store directory entries</dt><dd>{integer.format(coverage.directoryStores)}</dd></div>
        <div><dt>Stores with recorded inventory</dt><dd>{integer.format(coverage.storesWithRecords)}</dd></div>
        <div><dt>Dated stock checks</dt><dd>{integer.format(coverage.datedStockChecks)}</dd></div>
        <div><dt>Listings marked for in-store purchase</dt><dd>{integer.format(coverage.inStorePurchaseListings)}</dd></div>
        <div><dt>Store SKU records without an Internet number</dt><dd>{integer.format(coverage.storeOnlyItems)}</dd></div>
      </dl>
    }
  </details>;
}
