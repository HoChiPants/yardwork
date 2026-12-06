import { useEffect, useRef, useState } from "react";
import type { HomeDepotStockObservation, HomeDepotStoreComparisonPage } from "./homeDepotCatalogSchema";
import { freshStoreCheck } from "./storeSnapshotTime";

export function HomeDepotStockDetails({ observation, now }: { observation: HomeDepotStockObservation; now: number }) {
  const { channel, availability, quantity, price, currency, aisle, bay, readyFrom, readyThrough, source } = observation;
  const shipping = channel === "ship-to-store" || channel === "delivery";
  const status = shipping && availability === "in-stock" ? "available to ship" : availability.replaceAll("-", " ");
  return <>
    {channel.replaceAll("-", " ")} · {status}
    {quantity !== undefined && ` · ${quantity} purchase units`}
    {price !== undefined && ` · ${price.toLocaleString("en-US", { style: "currency", currency })}`}
    {aisle && ` · Aisle ${aisle}`}{bay && ` · Bay ${bay}`}
    {readyFrom && ` · Estimated ${readyFrom}${readyThrough && readyThrough !== readyFrom ? ` to ${readyThrough}` : ""}`}
    {" · "}<a href={source.url} target="_blank" rel="noreferrer">{source.provider}</a>
    {" · "}{new Date(source.observedAt).toLocaleString()}
    {source.searchZip && ` · Nearby search ZIP ${source.searchZip}`}
    {!freshStoreCheck(source.observedAt, now) && " · Historical check"}
  </>;
}

export function HomeDepotStoreComparison({ internetNumber }: { internetNumber: string }) {
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  const [page, setPage] = useState<HomeDepotStoreComparisonPage>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => controller.current?.abort(), []);

  async function lookup(term: string, next?: HomeDepotStoreComparisonPage["next"]) {
    if (controller.current) return;
    const active = new AbortController();
    controller.current = active;
    setPending(true);
    setError(false);
    if (!next) setPage(undefined);
    setSearched(term);
    const params = new URLSearchParams({ view: "comparison", internetNumber });
    if (term) params.set("q", term);
    if (next) {
      params.set("afterStore", next.store);
      params.set("afterZip", next.zip);
    }
    try {
      const response = await fetch(`/api/home-depot/products?${params}`, { signal: active.signal });
      if (!response.ok) throw Error("Store checks unavailable");
      const result = await response.json() as HomeDepotStoreComparisonPage;
      if (!active.signal.aborted) setPage((previous) => next && previous
        ? { ...result, stores: [...previous.stores, ...result.stores] } : result);
    } catch {
      if (!active.signal.aborted) setError(true);
    } finally {
      if (!active.signal.aborted) setPending(false);
      if (controller.current === active) controller.current = undefined;
    }
  }

  const now = Date.now();
  return <details onToggle={(event) => {
    if (event.currentTarget.open && !page) void lookup(searched);
  }}>
    <summary>Compare store checks</summary>
    <form onSubmit={(event) => { event.preventDefault(); void lookup(query.trim()); }}>
      <label className="field">Filter by store, city, state, or ZIP
        <input value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <button type="submit" className="button secondary" disabled={pending}>Filter stores</button>
    </form>
    {pending && <p role="status">Loading store checks…</p>}
    {error && <p role="alert">Couldn’t load the store checks. Try again.</p>}
    {page && !page.stores.length && <p role="status">No recorded checks match this filter.</p>}
    {page?.stores.map(({ store, zip, location, checks, priorChecks }) => {
      const name = checks.find(({ source }) => source.storeName)?.source.storeName ?? location?.label;
      return <div className="field-section" key={`${store}/${zip}`}>
        <h4>{[name, location && `${location.city}, ${location.state}`, `#${store}`, zip].filter(Boolean).join(" · ")}</h4>
        <ul>{checks.map((observation) => <li key={observation.channel}>
          <HomeDepotStockDetails observation={observation} now={now} />
        </li>)}</ul>
        {!!priorChecks?.length && <details>
          <summary>Earlier checks</summary>
          <ul>{priorChecks.map((observation) => <li key={`${observation.channel}/${observation.source.observedAt}`}>
            <HomeDepotStockDetails observation={observation} now={now} />
          </li>)}</ul>
        </details>}
      </div>;
    })}
    {page?.next && <button type="button" className="button secondary" disabled={pending}
      onClick={() => void lookup(searched, page.next)}>Load more store checks</button>}
  </details>;
}
