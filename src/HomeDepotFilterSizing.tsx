import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

const axes = [
  { key: "short", label: "Short side", field: "Actual short side", larger: "wider", smaller: "narrower" },
  { key: "long", label: "Long side", field: "Actual long side", larger: "longer", smaller: "shorter" },
  { key: "thickness", label: "Thickness", field: "Actual thickness", larger: "thicker", smaller: "thinner" },
] as const;

type Axis = (typeof axes)[number]["key"];
const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

export function homeDepotFilterActualSize(product: HomeDepotProductDetails) {
  if (product.brand !== "Filterbuy") return;
  const field = (name: string) => {
    const candidates = product.specifications.filter((row) => row.name === name);
    if (candidates.length !== 1 || candidates[0].group !== "Air filter actual dimensions") return;
    const quoted = /^(\d+(?:\.\d+)?) in\.$/.exec(candidates[0].value);
    const length = quoted ? Number(quoted[1]) : 0;
    if (Number.isFinite(length) && length > 0) return length;
  };
  const short = field("Actual short side");
  const long = field("Actual long side");
  const thickness = field("Actual thickness");
  if (short === undefined || long === undefined || thickness === undefined || short > long) return;
  const nominal = product.specifications.find((row) => row.group === "Dimensions" && row.name === "Nominal filter size");
  return { actual: { short, long, thickness }, nominal: nominal?.value };
}

export function HomeDepotFilterSizing({ size }: { size: NonNullable<ReturnType<typeof homeDepotFilterActualSize>> }) {
  const [existing, setExisting] = useState<Record<Axis, string>>({ short: "", long: "", thickness: "" });
  const changes = axes.flatMap(({ key, label, larger, smaller }) => {
    const value = Number(existing[key]);
    if (!Number.isFinite(value) || value <= 0) return [];
    const delta = size.actual[key] - value;
    if (Math.abs(delta) < 0.0005) return [label + " matches"];
    return [label + " " + format.format(Math.abs(delta)) + " in. " + (delta > 0 ? larger : smaller)];
  });
  return <details>
    <summary>Compare air filter dimensions</summary>
    {size.nominal && <p>Nominal size · {size.nominal}</p>}
    <p>Actual size · {format.format(size.actual.short)} × {format.format(size.actual.long)} × {format.format(size.actual.thickness)} in.</p>
    <div className="two-col">
      {axes.map(({ key, label }) => <label className="field" key={key}>
        Existing filter {label.toLowerCase()} (in.)
        <input type="number" inputMode="decimal" min="0.001" step="any" value={existing[key]}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setExisting((previous) => ({ ...previous, [key]: value }));
          }} />
      </label>)}
    </div>
    <div role="status">{changes.length > 0 && <p>{changes.join(" · ")}</p>}</div>
  </details>;
}
