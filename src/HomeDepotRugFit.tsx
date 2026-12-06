import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

const inches = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const inchValue = /^(\d+(?:\.\d+)?|\.\d+)\s*(in\.?|inches|")?$/i;
type Dimensions = { width: number; length: number; nominal?: true };

export function homeDepotRugSize(product: HomeDepotProductDetails): Dimensions | undefined {
  const specifications = product.specifications;
  if (!specifications.some(({ name, value }) => /^flooring product type$/i.test(name) && /^area rug$/i.test(value))) return;

  const readAxis = (label: RegExp) => {
    const values = new Set(specifications.filter(({ name }) => label.test(name)).map(({ name, value }) => {
      const match = inchValue.exec(value.trim());
      return match && (match[2] || /\(in\.\)$/i.test(name)) ? Number(match[1]) : NaN;
    }));
    const value = values.values().next().value;
    if (values.size === 1 && value !== undefined && Number.isFinite(value) && value > 0) return value;
  };
  const width = readAxis(/^product width(?: \(in\.\))?$/i);
  const length = readAxis(/^product length(?: \(in\.\))?$/i);
  if (width !== undefined && length !== undefined) return { width, length };
  if (product.brand !== "HomeRoots" || specifications.some(({ name }) => (
    /^(product (width|length)(?: \(in\.\))?|reported rug dimensions)$/i.test(name)
  ))) return;
  const listed = specifications.filter(({ group }) => group === "Retailer listed dimensions");
  if (listed.filter(({ name }) => name === "Listed rug width").length !== 1 ||
      listed.filter(({ name }) => name === "Listed rug length").length !== 1) return;
  const nominalWidth = readAxis(/^listed rug width$/i);
  const nominalLength = readAxis(/^listed rug length$/i);
  if (nominalWidth !== undefined && nominalLength !== undefined) {
    return { width: nominalWidth, length: nominalLength, nominal: true };
  }
}

export function homeDepotRugFit(rug: Dimensions, space: Dimensions) {
  if (![space.width, space.length].every((value) => Number.isFinite(value) && value > 0)) return;
  const straight = { width: space.width - rug.width, length: space.length - rug.length };
  if (straight.width >= 0 && straight.length >= 0) return { fits: true, rotated: false, clearance: straight } as const;
  const rotated = { width: space.width - rug.length, length: space.length - rug.width };
  if (rotated.width >= 0 && rotated.length >= 0) return { fits: true, rotated: true, clearance: rotated } as const;
  return { fits: false } as const;
}

export function HomeDepotRugFit({ size }: { size: Dimensions }) {
  const [width, setWidth] = useState("");
  const [length, setLength] = useState("");
  const result = homeDepotRugFit(size, { width: Number(width), length: Number(length) });
  const fitSubject = size.nominal ? "Nominal size fits" : "Fits";
  const fitLocation = result?.fits && result.rotated ? "when rotated 90°" : "the measured floor space";
  return <details className="home-depot-rug-fit">
    <summary>{size.nominal ? "Compare nominal rug size" : "Check rug fit"}</summary>
    <p>{size.nominal ? "Nominal size in retailer listing" : "Published rug size"} · {inches.format(size.width)} × {inches.format(size.length)} in.</p>
    <label className="field">Available floor width (in.)
      <input type="number" inputMode="decimal" min="0" step="any" value={width} onChange={(event) => setWidth(event.currentTarget.value)} />
    </label>
    <label className="field">Available floor length (in.)
      <input type="number" inputMode="decimal" min="0" step="any" value={length} onChange={(event) => setLength(event.currentTarget.value)} />
    </label>
    <div role="status">{result && (result.fits ? <>
      <p><strong>{fitSubject} {fitLocation}</strong></p>
      <p>If centered, {inches.format(result.clearance.width / 2)} in. at each side and {inches.format(result.clearance.length / 2)} in. at each end.</p>
    </> : <p><strong>{size.nominal ? "The nominal size" : "The rug"} exceeds the available space in both orientations.</strong></p>)}</div>
  </details>;
}
