import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

type FaucetMounting = {
  surface: "Deck" | "Wall";
  holeCounts: number[];
  spacing?: { minimum: number; maximum: number };
};

const inches = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

export function homeDepotFaucetMounting(product: HomeDepotProductDetails): FaucetMounting | undefined {
  if (product.brand !== "Kingston Brass") return;
  function value(name: string) {
    const rows = product.specifications.filter((row) => row.name === name);
    if (rows.length === 1 && rows[0].group === "Faucet mounting") return rows[0].value;
  }
  function spacingValue(name: string) {
    const match = /^(\d+(?:\.\d+)?) in\.$/.exec(value(name) ?? "");
    const measurement = match ? Number(match[1]) : NaN;
    if (measurement > 0 && measurement <= 48) return measurement;
  }
  const surface = value("Mounting surface");
  const listedHoles = value("Mounting hole counts");
  if ((surface !== "Deck" && surface !== "Wall") || !listedHoles || !/^[1-8](?: or [1-8])*$/.test(listedHoles)) return;
  const holeCounts = [...new Set(listedHoles.split(" or ").map(Number))].sort((first, second) => first - second);
  const minimum = spacingValue("Minimum mounting-center spacing");
  const maximum = spacingValue("Maximum mounting-center spacing");
  const spacing = !holeCounts.includes(1) && minimum !== undefined && maximum !== undefined && maximum >= minimum
    ? { minimum, maximum } : undefined;
  return { surface, holeCounts, ...(spacing && { spacing }) };
}

export function compareFaucetMounting(mounting: FaucetMounting, holes: string, centers: string) {
  const holeCount = Number(holes);
  const measured = Number(centers);
  const holeCountMatches = holes.trim() && Number.isInteger(holeCount) && holeCount >= 0
    ? mounting.holeCounts.includes(holeCount) : undefined;
  if (!mounting.spacing || !Number.isFinite(measured) || measured <= 0) return { holeCountMatches };
  const { minimum, maximum } = mounting.spacing;
  const difference = measured < minimum ? measured - minimum : measured > maximum ? measured - maximum : 0;
  return { holeCountMatches, difference };
}

export function HomeDepotFaucetMounting({ mounting }: { mounting: FaucetMounting }) {
  const [holes, setHoles] = useState("");
  const [centers, setCenters] = useState("");
  const { holeCountMatches, difference } = compareFaucetMounting(mounting, holes, centers);
  const holeLabel = mounting.holeCounts.join(" or ");
  const spacing = mounting.spacing;
  return <details>
    <summary>Check faucet mounting</summary>
    <p>{mounting.surface}-mount faucet · {holeLabel} mounting {holeLabel === "1" ? "hole" : "holes"}
      {spacing && ` · ${inches.format(spacing.minimum)}${spacing.maximum === spacing.minimum ? "" : ` to ${inches.format(spacing.maximum)}`} in. mounting centers`}</p>
    <label className="field">Existing mounting holes
      <input type="number" inputMode="numeric" min="0" step="1" value={holes} onChange={(event) => setHoles(event.currentTarget.value)} />
    </label>
    {spacing && <label className="field">Faucet mounting centers (in.)
      <input type="number" inputMode="decimal" min="0" step="any" value={centers} onChange={(event) => setCenters(event.currentTarget.value)} />
      <span>Measure between the main faucet mounting centers. Count accessory holes separately in the total above.</span>
    </label>}
    <div role="status">
      {holeCountMatches !== undefined && <p>{holeCountMatches
        ? "The hole count matches a published layout." : `The published layout requires ${holeLabel} ${holeLabel === "1" ? "hole" : "holes"}.`}</p>}
      {difference !== undefined && <p>{difference === 0
        ? "The measured spacing is within the published limits."
        : `The measured spacing is ${inches.format(Math.abs(difference))} in. ${difference < 0 ? "under the minimum" : "over the maximum"}.`}</p>}
    </div>
  </details>;
}
