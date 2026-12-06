import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

type DoorSize = { width: number; height: number };
type CatalogDoorSize = DoorSize & { published?: true };
const inches = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

export function homeDepotBarnDoorSize(product: HomeDepotProductDetails): CatalogDoorSize | undefined {
  const installation = product.specifications.filter(({ name }) => name === "Door installation");
  if (installation.length !== 1 || installation[0].group !== "Details"
    || installation[0].value !== "Single sliding barn door kit") return;

  const readAxis = (label: string) => {
    const values = product.specifications.filter(({ name }) => name === label);
    const match = values.length === 1 && values[0].group === "Dimensions"
      && /^(\d+(?:\.\d+)?) in\.$/.exec(values[0].value);
    const value = match ? Number(match[1]) : NaN;
    return Number.isFinite(value) && value > 0 ? value : undefined;
  };
  if (product.specifications.some(({ name }) => name === "Door slab width" || name === "Door slab height")) {
    const width = readAxis("Door slab width");
    const height = readAxis("Door slab height");
    if (width !== undefined && height !== undefined) return { width, height, published: true };
    return;
  }
  const width = readAxis("Nominal door width");
  const height = readAxis("Nominal door height");
  if (width !== undefined && height !== undefined) return { width, height };
}

function readMeasurement(value: string, allowZero = false) {
  const measured = Number(value);
  if (value.trim() && Number.isFinite(measured) && (measured > 0 || allowZero && measured === 0)) return measured;
}

export function compareBarnDoorCoverage(size: DoorSize, openingWidth: string, openingHeight: string, sideWallLength: string) {
  const width = readMeasurement(openingWidth);
  const height = readMeasurement(openingHeight);
  const wall = readMeasurement(sideWallLength, true);
  return {
    extraWidth: width === undefined ? undefined : size.width - width,
    extraHeight: height === undefined ? undefined : size.height - height,
    extraWall: wall === undefined ? undefined : wall - size.width,
  };
}

export function HomeDepotBarnDoorFit({ size }: { size: CatalogDoorSize }) {
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [wall, setWall] = useState("");
  const { extraWidth, extraHeight, extraWall } = compareBarnDoorCoverage(size, width, height, wall);
  return <details className="home-depot-barn-door-fit">
    <summary>Check sliding barn door coverage</summary>
    <p>{size.published ? "Published door leaf" : "Nominal door leaf"} · {inches.format(size.width)} × {inches.format(size.height)} in.</p>
    <label className="field">Finished opening width (in.)
      <input type="number" inputMode="decimal" min="0" step="any" value={width} onChange={(event) => setWidth(event.currentTarget.value)} />
    </label>
    <label className="field">Finished opening height (in.)
      <input type="number" inputMode="decimal" min="0" step="any" value={height} onChange={(event) => setHeight(event.currentTarget.value)} />
    </label>
    <label className="field">Clear side wall from the opening edge (in.)
      <input type="number" inputMode="decimal" min="0" step="any" value={wall} onChange={(event) => setWall(event.currentTarget.value)} />
    </label>
    <div role="status">
      {extraWidth !== undefined && <p>{extraWidth > 0
        ? `${inches.format(extraWidth / 2)} in. overlap at each side when centered.`
        : extraWidth < 0 ? `The leaf is ${inches.format(-extraWidth)} in. narrower than the opening.`
          : "The leaf and opening have the same width."}</p>}
      {extraHeight !== undefined && <p>{extraHeight === 0
        ? "The leaf and opening have the same height."
        : `The leaf is ${inches.format(Math.abs(extraHeight))} in. ${extraHeight < 0 ? "shorter" : "taller"} than the opening.`}</p>}
      {extraWall !== undefined && <p>{extraWall < 0
        ? `The side wall is ${inches.format(-extraWall)} in. short of the full leaf width.`
        : "The full leaf width fits beside the opening."}</p>}
    </div>
  </details>;
}
