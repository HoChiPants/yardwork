import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

type PocketFrame = { configuration: "Single" | "Double"; width: number; height: number; minimumWall: number };
const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

export function homeDepotPocketDoorFrame(product: HomeDepotProductDetails): PocketFrame | undefined {
  if (product.brand?.toUpperCase() !== "ARK DESIGN") return;
  function exactValue(label: string) {
    const matches = product.specifications.filter(({ name }) => name === label);
    if (matches.length === 1 && matches[0].group === "Verified pocket door frame") return matches[0].value;
  }
  function measurement(label: string, max: number) {
    const match = /^(\d+(?:\.\d+)?) in\.$/.exec(exactValue(label) ?? "");
    if (!match) return;
    const amount = Number(match[1]);
    if (amount > 0 && amount <= max) return amount;
  }
  const configuration = exactValue("Pocket configuration");
  if (configuration !== "Single" && configuration !== "Double") return;
  const width = measurement("Rough opening width", 240);
  const height = measurement("Rough opening height", 144);
  const minimumWall = measurement("Minimum wall thickness", 24);
  if (width !== undefined && height !== undefined && minimumWall !== undefined) {
    return { configuration, width, height, minimumWall };
  }
}

export function comparePocketDoorFrame(frame: PocketFrame, width: string, height: string, thickness: string) {
  function difference(input: string, published: number) {
    const measured = Number(input);
    if (Number.isFinite(measured) && measured > 0) return measured - published;
  }
  return {
    width: difference(width, frame.width),
    height: difference(height, frame.height),
    wall: difference(thickness, frame.minimumWall),
  };
}

function describeOpening(label: string, delta: number | undefined, below: string, above: string) {
  if (delta === undefined) return;
  if (delta === 0) return `${label} matches the published opening.`;
  return `${label} is ${format.format(Math.abs(delta))} in. ${delta < 0 ? below : above} than the published opening.`;
}

export function HomeDepotPocketDoorFit({ frame }: { frame: PocketFrame }) {
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [thickness, setThickness] = useState("");
  const difference = comparePocketDoorFrame(frame, width, height, thickness);
  return <details>
    <summary>Check pocket door frame opening</summary>
    <p>{frame.configuration} pocket door · {format.format(frame.width)} × {format.format(frame.height)} in. rough opening
      · {format.format(frame.minimumWall)} in. minimum wall thickness</p>
    <div className="two-col">
      <label className="field">Rough opening width (in.)
        <input type="number" min="0" step="any" value={width} onChange={(event) => setWidth(event.currentTarget.value)} />
      </label>
      <label className="field">Rough opening height (in.)
        <input type="number" min="0" step="any" value={height} onChange={(event) => setHeight(event.currentTarget.value)} />
      </label>
      <label className="field">Available wall thickness (in.)
        <input type="number" min="0" step="any" value={thickness} onChange={(event) => setThickness(event.currentTarget.value)} />
      </label>
    </div>
    <div role="status">
      {difference.width !== undefined && <p>{describeOpening("Width", difference.width, "narrower", "wider")}</p>}
      {difference.height !== undefined && <p>{describeOpening("Height", difference.height, "shorter", "taller")}</p>}
      {difference.wall !== undefined && <p>{difference.wall < 0
        ? `The wall is ${format.format(-difference.wall)} in. thinner than the published minimum.`
        : "The wall meets the published minimum thickness."}</p>}
    </div>
  </details>;
}
