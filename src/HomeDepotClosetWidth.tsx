import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const inches = (value: number) => `${format.format(value)} in.`;

export function homeDepotClosetWallSpan(product: HomeDepotProductDetails) {
  if (product.brand !== "VIA Closets") return;
  const layout = product.specifications.filter(({ group, name }) => group === "Details" && name === "Listed layout");
  if (layout.length !== 1 || !["Straight reach-in", "Tower unit"].includes(layout[0].value)) return;
  const widths = product.specifications.filter(({ name }) => name === "Listed straight wall span");
  if (widths.length !== 1 || widths[0].group !== "Closet wall comparison") return;
  const match = /^(\d+(?:\.\d+)?) in\.$/.exec(widths[0].value);
  const width = Number(match?.[1]);
  return width >= 18 && width <= 240 ? width : undefined;
}

export function compareClosetWallWidth(span: number, available: string) {
  const width = Number(available);
  if (!Number.isFinite(width) || width <= 0) return;
  const difference = Number((width - span).toFixed(4));
  if (difference < 0) return `The wall is ${inches(-difference)} narrower than the listed closet width.`;
  if (difference > 0) return `The measured wall is ${inches(difference)} wider than the listed closet width.`;
  return "The measured wall matches the listed closet width.";
}

export function HomeDepotClosetWidth({ span }: { span: number }) {
  const [width, setWidth] = useState("");
  const comparison = compareClosetWallWidth(span, width);
  return <details>
    <summary>Compare closet width</summary>
    <p>Listed straight wall span {inches(span)}. Measure between the nearest side obstructions.</p>
    <label className="field">Available closet wall width (in.)
      <input type="number" inputMode="decimal" min="0.01" step="any" value={width}
        onChange={(event) => setWidth(event.currentTarget.value)} />
    </label>
    <div role="status">{comparison && <p>{comparison}</p>}</div>
  </details>;
}
