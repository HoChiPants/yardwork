import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

const inches = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const profiles = new Set(["Two-sided L-shaped cover", "Three-sided U-shaped cover"]);

export function homeDepotBeamLength(product: HomeDepotProductDetails) {
  const fields = product.specifications;
  const listedProfiles = fields.filter(({ name }) => name === "Profile");
  if (listedProfiles.length !== 1 || !profiles.has(listedProfiles[0].value)) return;
  const lengths = fields.filter(({ name }) => name === "Nominal length");
  const match = lengths.length === 1 && /^(\d+(?:\.\d+)?) in\.$/.exec(lengths[0].value);
  const length = match ? Number(match[1]) : 0;
  if (Number.isFinite(length) && length > 0) return length;
}

export function HomeDepotBeamLength({ length }: { length: number }) {
  const [span, setSpan] = useState("");
  const measured = Number(span);
  const difference = length - measured;
  return <details className="home-depot-beam-length">
    <summary>Compare decorative beam length</summary>
    <p>Nominal length {inches.format(length)} in.</p>
    <label className="field">Measured span (in.)
      <input type="number" inputMode="decimal" min="0" step="any" value={span} onChange={(event) => setSpan(event.currentTarget.value)} />
    </label>
    <div role="status">{measured > 0 && Number.isFinite(measured) && <p>{
      Math.abs(difference) < 0.0005 ? "The nominal length matches the span." :
        difference > 0 ? `${inches.format(difference)} in. nominal excess length to trim.` :
          `One beam is ${inches.format(-difference)} in. shorter than the span.`
    }</p>}</div>
  </details>;
}
