import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

type OpeningSpec =
  | { kind: "sliding"; minimum: number; maximum: number; threshold: number }
  | { kind: "hinged-range"; minimum: number; maximum: number }
  | { kind: "fixed"; width: number; walkthrough: number }
  | { kind: "hinged"; width: number };
type Measurements = [number, number, number];

const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const inches = (value: number) => `${format.format(value)} in.`;
const validDimension = (value: number) => Number.isFinite(value) && value > 0 && value <= 180;

export function homeDepotShowerOpening(product: HomeDepotProductDetails): OpeningSpec | undefined {
  if (product.brand !== "Glass Warehouse" && product.brand !== "Aston" && product.brand !== "DreamLine") return;
  const value = (label: string) => {
    const rows = product.specifications.filter(({ name }) => name === label);
    if (rows.length === 1 && rows[0].group === "Finished opening") return rows[0].value;
  };
  const dimension = (label: string) => {
    const match = /^(\d+(?:\.\d+)?) in\.$/.exec(value(label) ?? "");
    const width = match ? Number(match[1]) : NaN;
    return validDimension(width) ? width : undefined;
  };
  if (product.brand === "Aston" || product.brand === "DreamLine") {
    const minimum = dimension("Minimum opening width");
    const maximum = dimension("Maximum opening width");
    if (minimum === undefined || maximum === undefined || maximum < minimum) return;
    const kind = value("Width check");
    if (kind === "Hinged width range") return { kind: "hinged-range", minimum, maximum };
    if (product.brand === "Aston" && kind === "Sliding width and flat threshold") {
      const threshold = dimension("Published minimum flat threshold width");
      if (threshold !== undefined) return { kind: "sliding", minimum, maximum, threshold };
    }
    return;
  }
  switch (value("Width check")) {
    case "Sliding range": {
      const minimum = dimension("Minimum opening width");
      const maximum = dimension("Maximum opening width");
      const productThreshold = dimension("Product-page minimum threshold width");
      const guideThreshold = dimension("Installation manual minimum threshold width");
      if (minimum !== undefined && maximum !== undefined && maximum >= minimum &&
          productThreshold !== undefined && guideThreshold !== undefined) {
        return { kind: "sliding", minimum, maximum, threshold: Math.max(productThreshold, guideThreshold) };
      }
      return;
    }
    case "Fixed panel clearance": {
      const width = dimension("Nominal panel width");
      const walkthrough = dimension("Recommended walkthrough width");
      if (width !== undefined && walkthrough !== undefined) return { kind: "fixed", width, walkthrough };
      return;
    }
    case "Hinged order width": {
      const width = dimension("Order width");
      if (width !== undefined) return { kind: "hinged", width };
    }
  }
}

export function compareShowerOpening(spec: OpeningSpec, widths: Measurements, threshold: number) {
  if (!widths.every(validDimension)) return undefined;
  const narrowest = Math.min(...widths);
  const widest = Math.max(...widths);

  if (spec.kind === "sliding" || spec.kind === "hinged-range") {
    const opening = narrowest < spec.minimum || widest > spec.maximum
      ? `The measured opening is outside the published ${inches(spec.minimum)} to ${inches(spec.maximum)} range.`
      : `All three widths are within the published ${inches(spec.minimum)} to ${inches(spec.maximum)} range.`;
    if (spec.kind === "hinged-range" || !validDimension(threshold)) return opening;
    const curb = threshold < spec.threshold
      ? `The threshold is ${inches(spec.threshold - threshold)} narrower than required.`
      : `The threshold meets the ${inches(spec.threshold)} minimum.`;
    return `${opening} ${curb}`;
  }

  const difference = narrowest - spec.width;
  if (spec.kind === "fixed") {
    if (difference <= 0) return "The nominal panel leaves no walkthrough at the narrowest measurement.";
    const recommendation = difference < spec.walkthrough
      ? `The manufacturer recommends at least ${inches(spec.walkthrough)}`
      : `This meets the manufacturer's ${inches(spec.walkthrough)} planning recommendation.`;
    return `Estimated walkthrough is ${inches(difference)} before mounting clearances. ${recommendation}`;
  }
  if (difference < 0) return `The listed order width exceeds the narrowest opening by ${inches(-difference)}`;
  if (difference === 0) return "The listed order width matches the narrowest opening.";
  return `The narrowest opening is ${inches(difference)} wider than the order width. Confirm this model's adjustment range.`;
}

const widthLabels = ["Top finished width", "Middle finished width", "Bottom finished width"] as const;

export function HomeDepotShowerOpening({ spec }: { spec: OpeningSpec }) {
  const [widths, setWidths] = useState<[string, string, string]>(["", "", ""]);
  const [threshold, setThreshold] = useState("");
  const measured: Measurements = [Number(widths[0]), Number(widths[1]), Number(widths[2])];
  const result = compareShowerOpening(spec, measured, Number(threshold));

  return <details>
    <summary>Check finished shower opening</summary>
    <p>Measure between the finished walls at the top of the glass, midway up and at the threshold.</p>
    {spec.kind === "sliding" || spec.kind === "hinged-range"
      ? <p>Published opening range {inches(spec.minimum)} to {inches(spec.maximum)}
        {spec.kind === "sliding" && ` · Minimum threshold width ${inches(spec.threshold)}`}</p>
      : <p>{spec.kind === "fixed" ? "Nominal panel width" : "Listed order width"} {inches(spec.width)}</p>}
    <div className="two-col">
      {widthLabels.map((label, index) => <label className="field" key={label}>{label} (in.)
        <input type="number" inputMode="decimal" min="0.01" max="180" step="any" value={widths[index]}
          onChange={(event) => {
            const next: [string, string, string] = [...widths];
            next[index] = event.currentTarget.value;
            setWidths(next);
          }} />
      </label>)}
      {spec.kind === "sliding" && <label className="field">Finished threshold width (in.)
        <input type="number" inputMode="decimal" min="0.01" max="180" step="any" value={threshold}
          onChange={(event) => setThreshold(event.currentTarget.value)} />
      </label>}
    </div>
    <div role="status">{result && <p>{result}</p>}</div>
  </details>;
}
