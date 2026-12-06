import { useState } from "react";
import type { homeDepotCaseCoverage } from "./homeDepotCaseCoverage";
import { wholePurchaseUnits } from "./wholePurchaseUnits";

type Coverage = NonNullable<ReturnType<typeof homeDepotCaseCoverage>>;

export function HomeDepotCaseEstimate({ coverage }: { coverage: Coverage }) {
  const [area, setArea] = useState("");
  const [extra, setExtra] = useState("");
  const cases = wholePurchaseUnits(Number(area), Number(extra), coverage.squareFeet);
  return <details className="home-depot-case-estimate">
    <summary>Estimate cases</summary>
    <p>{coverage.squareFeet.toLocaleString("en-US", { maximumFractionDigits: 10 })} sq ft per case · <a href={coverage.source.url}
      target="_blank" rel="noreferrer">Home Depot listing</a></p>
    <label className="field">Area to cover (sq ft)
      <input type="number" inputMode="decimal" min="0" step="any" value={area}
        onChange={(event) => setArea(event.currentTarget.value)} />
    </label>
    <label className="field">Extra for cuts and waste (%)
      <input type="number" inputMode="decimal" min="0" step="any" placeholder="0" value={extra}
        onChange={(event) => setExtra(event.currentTarget.value)} />
    </label>
    <div role="status">{cases !== undefined && <p><strong>{cases.toLocaleString()} {cases === 1 ? "case" : "cases"}</strong></p>}</div>
  </details>;
}
