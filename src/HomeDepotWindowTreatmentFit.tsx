import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

const inches = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
type MountDepth = { minimum: number; flush?: number };
type FitDimensions = { orderWidth: number; finishedWidth: number; mountDepth?: MountDepth };

export function homeDepotWindowTreatmentWidths(product: HomeDepotProductDetails): FitDimensions | undefined {
  if (!product.specifications.some(({ group, name, value }) =>
    group === "Details" && name === "Window treatment type" && /^(Blind|Cellular shade|Roman shade|Roller shade)$/.test(value))) return;

  const readInches = (label: string) => {
    const values = product.specifications.filter(({ name }) => name === label);
    const match = values.length === 1 && /^(\d+(?:\.\d+)?) in\.$/.exec(values[0].value);
    const measurement = match ? Number(match[1]) : 0;
    return Number.isFinite(measurement) && measurement > 0 ? measurement : undefined;
  };
  const orderWidth = readInches("Order width");
  const finishedWidth = readInches("Finished treatment width");
  if (orderWidth === undefined || finishedWidth === undefined || finishedWidth > orderWidth) return;

  const minimum = readInches("Minimum inside mount depth");
  const flush = readInches("Listed flush mount depth");
  const dimensions = { orderWidth, finishedWidth };
  if (minimum === undefined) return dimensions;
  const mountDepth = flush !== undefined && flush >= minimum ? { minimum, flush } : { minimum };
  return { ...dimensions, mountDepth };
}

function InsideMountDepth({ minimum, flush }: MountDepth) {
  const [available, setAvailable] = useState("");
  const measured = Number(available);
  const valid = Number.isFinite(measured) && measured > 0;
  let result = "Meets the listed inside mount minimum.";
  if (measured < minimum) {
    result = `${inches.format(minimum - measured)} in. short of the inside mount minimum.`;
  } else if (flush !== undefined) {
    result = measured >= flush ? "Meets the listed flush mount depth."
      : `Meets the inside mount minimum. ${inches.format(flush - measured)} in. short of the listed flush mount depth.`;
  }
  return <>
    <p>Inside mount minimum {inches.format(minimum)} in.{flush !== undefined && ` · Listed flush mount depth ${inches.format(flush)} in.`}</p>
    <label className="field">Available inside mount depth (in.)
      <input type="number" inputMode="decimal" min="0" step="any" value={available} onChange={(event) => setAvailable(event.currentTarget.value)} />
    </label>
    <div role="status" aria-label="Mount depth result">{valid && <p>{result}</p>}</div>
  </>;
}

export function HomeDepotWindowTreatmentFit({ widths }: { widths: FitDimensions }) {
  const [opening, setOpening] = useState("");
  const measured = Number(opening);
  const difference = measured - widths.finishedWidth;
  return <details className="home-depot-window-treatment-fit">
    <summary>Compare blind or shade width</summary>
    <p>Order width {inches.format(widths.orderWidth)} in. · Finished width {inches.format(widths.finishedWidth)} in.</p>
    <label className="field">Narrowest inside opening width (in.)
      <input type="number" inputMode="decimal" min="0" step="any" value={opening} onChange={(event) => setOpening(event.currentTarget.value)} />
    </label>
    <div role="status" aria-label="Width result">{measured > 0 && Number.isFinite(measured) && <p>{
      Math.abs(difference) < 0.0005 ? "The opening and finished width match." :
        difference > 0 ? `${inches.format(difference)} in. total horizontal clearance.` :
          `The finished treatment is ${inches.format(-difference)} in. wider than the opening.`
    }</p>}</div>
    {widths.mountDepth && <InsideMountDepth {...widths.mountDepth} />}
  </details>;
}
