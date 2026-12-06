import { useState } from "react";
import { homeDepotListingId, type HomeDepotProductDetails } from "./homeDepotCatalogSchema";
import { wholePurchaseUnits } from "./wholePurchaseUnits";

const quantity = /^(?:\d{1,3}(?:,\d{3})+|[1-9]\d*)$/;
const packInTitle = /(?<![\w.,/+-])(\d{1,3}(?:,\d{3})+|[1-9]\d*)\s*(?:[-‐‑–—]\s*)?packs?\b/gi;
const assortment = /\b(?:assort(?:ed|ment)|bundle|combo|kit|mixed|set|variety)\b/i;

export function homeDepotPackSize(product: HomeDepotProductDetails) {
  const source = product.sources[0];
  if (!source || source.provider !== "Home Depot product specification table"
    || homeDepotListingId(source.url) !== product.internetNumber || assortment.test(product.name)) return undefined;

  const counts = product.specifications.filter(({ group, name }) =>
    group === "Details" && /^package quantity$/i.test(name.trim()));
  if (!counts.length || counts.some(({ value }) => !quantity.test(value.trim()))) return undefined;

  const title = product.name.replaceAll("\u200B", "");
  const titleCounts = Array.from(title.matchAll(packInTitle), ([, count]) => count);
  if (!titleCounts.length) return undefined;

  const values = new Set([...titleCounts, ...counts.map(({ value }) => value)]
    .map((value) => Number(value.replaceAll(",", ""))));
  const pieces = values.values().next().value;
  if (values.size !== 1 || pieces === undefined || !Number.isSafeInteger(pieces) || pieces < 2) return undefined;
  return { pieces, source };
}

export function HomeDepotPackEstimate({ pack }: { pack: NonNullable<ReturnType<typeof homeDepotPackSize>> }) {
  const [input, setInput] = useState("");
  const needed = Number(input);
  const packs = Number.isSafeInteger(needed) ? wholePurchaseUnits(needed, 0, pack.pieces) : undefined;
  const total = packs === undefined ? undefined : packs * pack.pieces;

  return <details>
    <summary>Estimate packs</summary>
    <p>{pack.pieces.toLocaleString()} pieces per pack · <a href={pack.source.url} target="_blank" rel="noreferrer">Home Depot specifications</a></p>
    <label className="field">Pieces needed
      <input type="number" inputMode="numeric" min="1" step="1" value={input}
        onChange={(event) => setInput(event.currentTarget.value)} />
    </label>
    <div role="status">{packs !== undefined && total !== undefined && Number.isSafeInteger(total) &&
      <p><strong>{packs.toLocaleString()} {packs === 1 ? "pack" : "packs"}</strong> · {total.toLocaleString()} pieces total</p>}
    </div>
  </details>;
}
