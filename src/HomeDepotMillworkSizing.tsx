import { useState } from "react";
import type { HomeDepotProductDetails } from "./homeDepotCatalogSchema";

type Dimensions = { width: number; height: number };
type ProjectionDimensions = Dimensions & { projection: number };
type MillworkDimensions = ProjectionDimensions & (
  { profile?: undefined } | { profile: "Rafter tail" } | { profile: "Gable pediment"; roofPitch: number }
);
type VentDimensions = { frame?: Dimensions; roughOpening?: Dimensions };
type VentMeasure = keyof VentDimensions;

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const inches = (value: number) => `${number.format(value)} in.`;
const valid = (value: number) => Number.isFinite(value) && value > 0;
const measureLabel = { frame: "Overall frame", roughOpening: "Published rough opening" };
const accessoryAxes = [
  { key: "width", field: "Accessory overall width", label: "Available width", summary: "wide" },
  { key: "height", field: "Accessory overall height", label: "Available height", summary: "high" },
  { key: "projection", field: "Accessory wall projection", label: "Available projection", summary: "wall projection" },
  { key: "horizontalCenters", field: "Horizontal accessory mounting centers", label: "Horizontal mounting centers", summary: "horizontal centers" },
  { key: "verticalCenters", field: "Vertical accessory mounting centers", label: "Vertical mounting centers", summary: "vertical centers" },
] as const;
type AccessoryAxis = (typeof accessoryAxes)[number]["key"];
type WallAccessoryDimensions = Partial<Record<AccessoryAxis, number>>;

function documentedDimension(product: HomeDepotProductDetails, group: string, name: string) {
  const fields = product.specifications.filter((field) => field.name === name);
  if (fields.length !== 1 || fields[0].group !== group) return;
  const match = /^(\d+(?:\.\d+)?) in\.$/.exec(fields[0].value);
  const value = match ? Number(match[1]) : 0;
  return valid(value) ? value : undefined;
}

export function homeDepotHomeRootsClearance(product: HomeDepotProductDetails) {
  if (product.brand !== "HomeRoots") return;
  const types = product.specifications.filter(({ group, name }) => group === "Details" && name === "Product type");
  if (types.length !== 1) return;
  const type = types[0].value;
  if (type !== "Furniture" && type !== "Wall decor") return;
  const group = type === "Furniture" ? "Furniture dimensions" : "Wall decor dimensions";
  const width = documentedDimension(product, group, "Published product width");
  const height = documentedDimension(product, group, "Published product height");
  const projection = documentedDimension(product, group, "Published product depth");
  if (width !== undefined && height !== undefined && projection !== undefined) {
    return { dimensions: { width, height, projection }, type };
  }
}

export function homeDepotGableDimensions(product: HomeDepotProductDetails): VentDimensions | undefined {
  if (product.brand !== "Ekena Millwork") return;
  const pairs = (label: string) => {
    const width = documentedDimension(product, "Gable vent sizing", `${label} width`);
    const height = documentedDimension(product, "Gable vent sizing", `${label} height`);
    return width !== undefined && height !== undefined ? { width, height } : undefined;
  };
  const frame = pairs("Overall frame");
  const roughOpening = pairs("Published rough opening");
  if (frame || roughOpening) return { frame, roughOpening };
}

export function homeDepotMedallionDimensions(product: HomeDepotProductDetails) {
  if (product.brand !== "Ekena Millwork") return;
  const canopy = documentedDimension(product, "Ceiling medallion sizing", "Listed canopy diameter");
  const bore = documentedDimension(product, "Ceiling medallion sizing", "Inside diameter");
  if (canopy !== undefined) return { canopy, bore };
}

export function homeDepotMedallionFootprint(product: HomeDepotProductDetails): ProjectionDimensions | undefined {
  if (product.brand !== "Ekena Millwork") return;
  const group = "Ceiling medallion sizing";
  const projection = documentedDimension(product, group, "Projection");
  const diameter = documentedDimension(product, group, "Outside diameter");
  const hasOverallSize = product.specifications.some((field) => field.group === group
    && (field.name === "Overall width" || field.name === "Overall height"));
  const width = hasOverallSize ? documentedDimension(product, group, "Overall width") : diameter;
  const height = hasOverallSize ? documentedDimension(product, group, "Overall height") : diameter;
  if (projection === undefined || width === undefined || height === undefined) return;
  if (diameter !== undefined && (width !== diameter || height !== diameter)) return;
  return { width, height, projection };
}

export function homeDepotMillworkClearance(product: HomeDepotProductDetails): MillworkDimensions | undefined {
  if (product.brand !== "Ekena Millwork") return;
  const profiles = product.specifications.filter(({ name }) => name === "Millwork profile");
  if (profiles.length !== 1 || profiles[0].group !== "Details") return;
  const profile = profiles[0].value;
  if (!["Bracket", "Corbel", "Knee brace", "Outlooker", "Rafter tail", "Gable pediment"].includes(profile)) return;
  const group = "Millwork clearance";
  const width = documentedDimension(product, group, "Listed width");
  const height = documentedDimension(product, group, "Listed height");
  const projection = documentedDimension(product, group, profile === "Rafter tail" ? "Listed length" : "Listed projection");
  if (width === undefined || height === undefined || projection === undefined) return;
  const size = { width, height, projection };
  if (profile === "Rafter tail") {
    if (product.specifications.some((field) => field.name === "Use" && field.group === "Manufacturer family"
      && field.value === "Decorative only")) return { ...size, profile };
    return;
  }
  if (profile === "Gable pediment") {
    const fields = product.specifications.filter((field) => field.name === "Listed roof pitch");
    if (fields.length !== 1 || fields[0].group !== group) return;
    const pitch = /^([4-9]|1[0-4])\/12$/.exec(fields[0].value);
    if (pitch) return { ...size, profile, roofPitch: Number(pitch[1]) };
    return;
  }
  return size;
}

export function homeDepotVanitySize(product: HomeDepotProductDetails) {
  if (product.brand !== "Wyndham Collection") return;
  const configuration = product.specifications.filter(({ group, name }) => group === "Vanity configuration" && name === "Type");
  const type = configuration.length === 1 ? configuration[0].value : undefined;
  if (type !== "Cabinet only" && type !== "Vanity with countertop") return;
  const width = documentedDimension(product, "Vanity clearance", "Width");
  const height = documentedDimension(product, "Vanity clearance", "Height");
  const depth = documentedDimension(product, "Vanity clearance", "Depth");
  if (width !== undefined && height !== undefined && depth !== undefined) return { width, height, depth, type };
}

export function homeDepotWallAccessoryDimensions(product: HomeDepotProductDetails): WallAccessoryDimensions | undefined {
  if (product.brand !== "Allied Brass") return;
  const dimensions: WallAccessoryDimensions = {};
  for (const { key, field } of accessoryAxes) {
    const found = documentedDimension(product, "Verified wall accessory dimensions", field);
    if (found !== undefined) dimensions[key] = found;
  }
  if (Object.keys(dimensions).length) return dimensions;
}

export function compareMillworkSize(measured: number, listed: number) {
  if (!valid(measured)) return;
  const difference = measured - listed;
  if (Math.abs(difference) < 0.0005) return "matches";
  return `${inches(Math.abs(difference))} ${difference > 0 ? "larger" : "smaller"}`;
}

export function HomeDepotWallAccessoryFit({ dimensions }: { dimensions: WallAccessoryDimensions }) {
  const [measured, setMeasured] = useState<Partial<Record<AccessoryAxis, string>>>({});
  const fields = accessoryAxes.flatMap((axis) => {
    const published = dimensions[axis.key];
    if (published !== undefined) return [{ ...axis, published }];
    return [];
  });
  const results = fields.flatMap(({ key, label, published }) => {
    const result = compareMillworkSize(Number(measured[key]), published);
    return result ? [`${label} ${result}`] : [];
  });
  return <details>
    <summary>Check wall accessory clearance</summary>
    <p>{fields.map(({ published, summary }) => `${inches(published)} ${summary}`).join(" · ")}</p>
    <div className="two-col">
      {fields.map(({ key, label }) => <label className="field" key={key}>{label} (in.)
        <input type="number" inputMode="decimal" min="0.01" step="any" value={measured[key] ?? ""}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setMeasured((previous) => ({ ...previous, [key]: value }));
          }} />
      </label>)}
    </div>
    <div role="status">{results.length > 0 && <p>{results.join(" · ")}</p>}</div>
  </details>;
}

export function HomeDepotGableSizing({ dimensions }: { dimensions: VentDimensions }) {
  const [measure, setMeasure] = useState<VentMeasure>(dimensions.frame ? "frame" : "roughOpening");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const listed = dimensions[measure];
  const widthComparison = listed && compareMillworkSize(Number(width), listed.width);
  const heightComparison = listed && compareMillworkSize(Number(height), listed.height);
  if (!listed) return null;

  return <details>
    <summary>Compare gable vent dimensions</summary>
    {dimensions.frame && dimensions.roughOpening && <label className="field">Dimensions to compare
      <select value={measure} onChange={(event) => {
        setMeasure(event.currentTarget.value === "frame" ? "frame" : "roughOpening");
        setWidth("");
        setHeight("");
      }}>
        <option value="frame">{measureLabel.frame}</option>
        <option value="roughOpening">{measureLabel.roughOpening}</option>
      </select>
    </label>}
    <p>{measureLabel[measure]} {inches(listed.width)} wide × {inches(listed.height)} high</p>
    <div className="two-col">
      <label className="field">{measure === "frame" ? "Available width" : "Measured rough opening width"} (in.)
        <input type="number" inputMode="decimal" min="0.01" step="any" value={width}
          onChange={(event) => setWidth(event.currentTarget.value)} />
      </label>
      <label className="field">{measure === "frame" ? "Available height" : "Measured rough opening height"} (in.)
        <input type="number" inputMode="decimal" min="0.01" step="any" value={height}
          onChange={(event) => setHeight(event.currentTarget.value)} />
      </label>
    </div>
    <div role="status">{widthComparison && heightComparison &&
      <p>Width {widthComparison} · Height {heightComparison}</p>}
    </div>
  </details>;
}

export function HomeDepotMedallionSizing({ canopy, bore }: { canopy: number; bore?: number }) {
  const [diameter, setDiameter] = useState("");
  const result = compareMillworkSize(Number(diameter), canopy);
  return <details>
    <summary>Compare fixture canopy</summary>
    <p>Listed canopy diameter {inches(canopy)}{bore !== undefined && ` · Center hole diameter ${inches(bore)}`}</p>
    <label className="field">Fixture canopy diameter (in.)
      <input type="number" inputMode="decimal" min="0.01" step="any" value={diameter}
        onChange={(event) => setDiameter(event.currentTarget.value)} />
    </label>
    <div role="status">{result && <p>Fixture canopy diameter {result}.</p>}</div>
  </details>;
}

const clearanceAxes = ["width", "height", "projection"] as const;
type ClearanceAxis = typeof clearanceAxes[number];

export function HomeDepotVanityClearance({ size }: { size: NonNullable<ReturnType<typeof homeDepotVanitySize>> }) {
  return <HomeDepotMillworkClearance dimensions={{ width: size.width, height: size.height, projection: size.depth }}
    label="Compare vanity fit" listedLabel={size.type} thirdAxis="depth" />;
}

export function HomeDepotHomeRootsFit({ sizing }: { sizing: NonNullable<ReturnType<typeof homeDepotHomeRootsClearance>> }) {
  return <HomeDepotMillworkClearance dimensions={sizing.dimensions} listedLabel="Published size"
    label={sizing.type === "Furniture" ? "Compare furniture fit" : "Compare wall decor fit"} thirdAxis="depth" />;
}

export function HomeDepotMillworkClearance({ dimensions, label, listedLabel = "Listed size",
  thirdAxis = dimensions.profile === "Rafter tail" ? "length" : "projection" }: {
  dimensions: MillworkDimensions;
  label?: string;
  listedLabel?: string;
  thirdAxis?: "projection" | "depth" | "length";
}) {
  const [measured, setMeasured] = useState<Record<ClearanceAxis, string>>({ width: "", height: "", projection: "" });
  const [rise, setRise] = useState("");
  const roofPitch = dimensions.profile === "Gable pediment" ? dimensions.roofPitch : undefined;
  const axisLabels = { depth: "Depth", length: "Length", projection: "Projection" };
  const labels = { width: "Width", height: "Height", projection: axisLabels[thirdAxis] };
  const action = label ?? (dimensions.profile === "Gable pediment" ? "Check gable pediment fit"
    : dimensions.profile === "Rafter tail" ? "Check rafter tail clearance" : "Compare millwork clearance");
  const results = clearanceAxes.flatMap((axis) => {
    const comparison = compareMillworkSize(Number(measured[axis]), dimensions[axis]);
    return comparison ? [`${labels[axis]} ${comparison}`] : [];
  });
  if (roofPitch !== undefined && valid(Number(rise))) {
    results.push(Number(rise) === roofPitch ? "Roof pitch matches" : "Roof pitch differs from the listing");
  }

  return <details>
    <summary>{action}</summary>
    <p>{listedLabel} · {inches(dimensions.width)} wide × {inches(dimensions.height)} high × {inches(dimensions.projection)} {
      thirdAxis === "depth" ? "deep" : thirdAxis
    }{roofPitch !== undefined && ` · ${roofPitch}/12 pitch`}{dimensions.profile === "Rafter tail" && " · Decorative only"}</p>
    <div className="two-col">
      {clearanceAxes.map((axis) => <label className="field" key={axis}>
        Available {labels[axis].toLowerCase()} (in.)
        <input type="number" inputMode="decimal" min="0.01" step="any" value={measured[axis]}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setMeasured((previous) => ({ ...previous, [axis]: value }));
          }} />
      </label>)}
      {roofPitch !== undefined && <label className="field">Roof rise per 12 in. of run
        <input type="number" inputMode="decimal" min="0.01" step="any" value={rise}
          onChange={(event) => setRise(event.currentTarget.value)} />
      </label>}
    </div>
    <div role="status">{results.length > 0 && <p>{results.join(" · ")}</p>}</div>
  </details>;
}
