import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { HomeDepotStoreDirectoryPage, HomeDepotStoreLocation } from "./homeDepotCatalogSchema";

export function HomeDepotStoreChooser({ store, zip, onSelect }: {
  store: string;
  zip: string;
  onSelect: (location: HomeDepotStoreLocation) => void;
}) {
  const [query, setQuery] = useState(zip);
  const [result, setResult] = useState<HomeDepotStoreDirectoryPage>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);

  async function search() {
    if (pending || !query.trim()) return;
    const active = new AbortController();
    request.current = active;
    setPending(true);
    setResult(undefined);
    setError(false);
    try {
      const params = new URLSearchParams({ q: query.trim() });
      const response = await fetch(`/api/home-depot/stores?${params}`, { signal: active.signal });
      if (!response.ok) throw Error("Store lookup failed.");
      const next = await response.json() as HomeDepotStoreDirectoryPage;
      if (!active.signal.aborted) setResult(next);
    } catch {
      if (!active.signal.aborted) setError(true);
    } finally {
      if (!active.signal.aborted) setPending(false);
    }
  }

  const status = pending ? "Searching the store directory…" : error ? "Couldn’t load the store directory." : result && (
    !result.directoryAvailable ? "The store directory needs to be imported. You can enter the store number above."
      : result.stores.length === 0 ? "No matching stores. Check the city, store number or Home Depot store link."
        : result.stores.length === 12 ? "Showing up to 12 stores. Enter a ZIP or store number to narrow results." : ""
  );

  return <details className="reference-card">
    <summary>Find a Home Depot store</summary>
    <form onSubmit={(event) => { event.preventDefault(); void search(); }}>
      <label className="field">Store name, ZIP, number, or link
        <input type="search" value={query} maxLength={2048} required onChange={(event) => setQuery(event.target.value)} />
      </label>
      <button type="submit" className="button secondary" disabled={pending || !query.trim()}>
        <Search size={14} /> Search stores
      </button>
    </form>
    {status && <p className="small-note" role="status">{status}</p>}
    {result?.stores.map((location) => {
      const selected = store.trim() === location.store && zip === location.zip;
      return <article key={location.store}>
        <h3>{location.label ?? location.city} · #{location.store}</h3>
        <p>{location.address}, {location.city}, {location.state} {location.zip}</p>
        <div className="inline">
          <button type="button" className="button secondary" disabled={selected} onClick={() => onSelect(location)}>
            {selected ? "Selected store" : `Use store #${location.store}`}
          </button>
          <a href={location.source.url} target="_blank" rel="noreferrer">{location.source.provider}</a>
          {location.labelSource && <a href={location.labelSource.url} target="_blank" rel="noreferrer">
            Retailer name · {location.labelSource.observedAt.slice(0, 10)}
          </a>}
        </div>
      </article>;
    })}
  </details>;
}
