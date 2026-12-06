import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

const inches = new Intl.NumberFormat("en-US", { maximumFractionDigits: 5 });

export function homeDepotShutterSize(product: HomeDepotProductDetails) {
  const dimensions = product.specifications.filter(({ group }) => group === "Retailer variant");
  if (!dimensions.some(({ name, value }) => name === "Purchase unit" && value === "Pair of shutters")) return undefined;
  const numberOfInches = (name: string) => {
    const values = dimensions.filter((row) => row.name === name);
    if (values.length !== 1) return undefined;
    const match = /^(\d+(?:\.\d+)?) in\.$/.exec(values[0].value);
    const value = match ? Number(match[1]) : 0;
    return Number.isFinite(value) && value > 0 ? value : undefined;
  };
  const width = numberOfInches("Listed shutter width");
  const height = numberOfInches("Listed shutter height");
  return width && height ? { width, height } : undefined;
}

function difference(value: number, opening: number, axis: "width" | "height") {
  const delta = value - opening;
  if (Math.abs(delta) < 0.000005) return `Matches opening ${axis}`;
  const comparison = axis === "width" ? (delta > 0 ? "wider" : "narrower") : (delta > 0 ? "taller" : "shorter");
  return `${inches.format(Math.abs(delta))} in. ${comparison} than the opening`;
}

export function HomeDepotShutterComparison({ width, height }: { width: number; height: number }) {
  const [openingWidth, setOpeningWidth] = useState("");
  const [openingHeight, setOpeningHeight] = useState("");
  const [clearance, setClearance] = useState("");
  const measuredWidth = Number(openingWidth);
  const measuredHeight = Number(openingHeight);
  const reservedWidth = Number(clearance);
  const pairWidth = 2 * width;
  const requiredWidth = pairWidth + reservedWidth;
  const compare = Number.isFinite(measuredWidth) && Number.isFinite(measuredHeight) && Number.isFinite(requiredWidth)
    && measuredWidth > 0 && measuredHeight > 0 && reservedWidth >= 0;
  return <details className="home-depot-shutter-comparison">
    <summary>Compare shutter dimensions</summary>
    <p>Listed size per shutter · {inches.format(width)} in. wide × {inches.format(height)} in. high</p>
    <label className="field">Opening width (in.)
      <input type="number" min="0" step="any" inputMode="decimal" value={openingWidth}
        onChange={(event) => setOpeningWidth(event.currentTarget.value)} />
    </label>
    <label className="field">Opening height (in.)
      <input type="number" min="0" step="any" inputMode="decimal" value={openingHeight}
        onChange={(event) => setOpeningHeight(event.currentTarget.value)} />
    </label>
    <label className="field">Total horizontal clearance to reserve (in.)
      <input type="number" min="0" step="any" inputMode="decimal" placeholder="0" value={clearance}
        onChange={(event) => setClearance(event.currentTarget.value)} />
    </label>
    <div role="status">{compare && <>
      <p>Pair laid side by side · {inches.format(pairWidth)} in. wide × {inches.format(height)} in. high</p>
      {reservedWidth > 0 && <p>Width including reserved clearance · {inches.format(requiredWidth)} in.</p>}
      <p>{difference(requiredWidth, measuredWidth, "width")} · {difference(height, measuredHeight, "height")}</p>
    </>}</div>
  </details>;
}
