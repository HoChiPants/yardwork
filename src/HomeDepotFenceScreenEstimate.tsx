import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";
import { wholePurchaseUnits } from "./wholePurchaseUnits";

const feet = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

export function homeDepotFenceScreenLength(product: HomeDepotProductDetails) {
  const types = product.specifications.filter(({ name }) => name === "Product type");
  if (types.length !== 1 || types[0].group !== "Details" || types[0].value !== "Fence privacy screen") return;
  const sizes = product.specifications.filter(({ name }) => name === "Listed screen length");
  if (sizes.length !== 1 || sizes[0].group !== "Listed dimensions") return;
  const match = /^(\d+(?:\.\d+)?) ft\.$/.exec(sizes[0].value);
  const length = Number(match?.[1]);
  if (Number.isFinite(length) && length > 0) return length;
}

export function estimateFenceScreenPanels(runFeet: number, panelFeet: number, overlapInches: number) {
  if (![runFeet, panelFeet, overlapInches].every(Number.isFinite) || runFeet <= 0 || panelFeet <= 0 || overlapInches < 0) return;
  const overlapFeet = overlapInches / 12;
  if (overlapFeet >= panelFeet) return;
  if (runFeet <= panelFeet) return 1;
  return wholePurchaseUnits(runFeet - overlapFeet, 0, panelFeet - overlapFeet);
}

export function HomeDepotFenceScreenEstimate({ length }: { length: number }) {
  const [run, setRun] = useState("");
  const [overlap, setOverlap] = useState("");
  const count = estimateFenceScreenPanels(Number(run), length, Number(overlap));
  const invalidOverlap = Number(overlap) >= length * 12;
  return <details>
    <summary>Estimate fence screens</summary>
    <p>Listed length per screen {feet.format(length)} ft.</p>
    <label className="field">Straight fence run (ft.)
      <input type="number" inputMode="decimal" min="0.01" step="any" value={run}
        onChange={(event) => setRun(event.currentTarget.value)} />
    </label>
    <label className="field">Overlap at each joint (in., optional)
      <input type="number" inputMode="decimal" min="0" step="any" placeholder="0" value={overlap}
        onChange={(event) => setOverlap(event.currentTarget.value)} />
    </label>
    <div role="status">{count !== undefined && <p><strong>{count.toLocaleString()} {count === 1 ? "screen" : "screens"}</strong></p>}
      {invalidOverlap && <p>Enter an overlap shorter than one screen.</p>}
    </div>
  </details>;
}
