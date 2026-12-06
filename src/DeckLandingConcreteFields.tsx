import { landingConcreteScope, landingConcreteSource } from "./deckLandingConcreteChecks";
import { footingBarSizes, type LandingConcreteInput } from "./deckLandingConcreteSchema";

const dimensions = {
  concretePsi: "Specified concrete compressive strength (psi)",
  pedestalTravelIn: "Concrete pedestal dimension along stair travel (in)",
  pedestalAcrossIn: "Concrete pedestal dimension across stair travel (in)",
  aggregateIn: "Maximum aggregate size (in)",
};
type Dimension = keyof typeof dimensions;
type Direction = LandingConcreteInput["bottomLayer"];
type Bars = { size: LandingConcreteInput["travel"]["size"]; count: string };
export type LandingConcreteDraft = Record<Dimension, string> & {
  travel: Bars; across: Bars; bottomLayer: Direction; development: LandingConcreteInput["development"]["method"];
  developmentSource: string; source: string;
};
const directions: Direction[] = ["travel", "across"];
const labels = { travel: "Along stair travel", across: "Across stair travel" };
const number = (value: string) => value.trim() ? Number(value) : undefined;
const dimensionKeys = Object.keys(dimensions) as Dimension[];

export function concreteFormDefaults(saved?: LandingConcreteInput): LandingConcreteDraft {
  return { concretePsi: String(saved?.concretePsi ?? ""), pedestalTravelIn: String(saved?.pedestalTravelIn ?? ""),
    pedestalAcrossIn: String(saved?.pedestalAcrossIn ?? ""), aggregateIn: String(saved?.aggregateIn ?? ""),
    travel: { size: saved?.travel.size ?? "4", count: String(saved?.travel.count ?? "") },
    across: { size: saved?.across.size ?? "4", count: String(saved?.across.count ?? "") }, bottomLayer: saved?.bottomLayer ?? "travel",
    development: saved?.development.method ?? "straight", developmentSource: saved?.development.method === "documented" ? saved.development.source : "",
    source: saved?.source ?? "" };
}

export function concreteFormInput(value: LandingConcreteDraft) {
  return { concretePsi: number(value.concretePsi), pedestalTravelIn: number(value.pedestalTravelIn), pedestalAcrossIn: number(value.pedestalAcrossIn),
    aggregateIn: number(value.aggregateIn), travel: { size: value.travel.size, count: number(value.travel.count) },
    across: { size: value.across.size, count: number(value.across.count) }, bottomLayer: value.bottomLayer,
    development: value.development === "straight" ? { method: value.development } : { method: value.development, source: value.developmentSource }, source: value.source };
}

export function DeckLandingConcreteFields({ value, onChange }: { value?: LandingConcreteDraft; onChange: (value?: LandingConcreteDraft) => void }) {
  return <fieldset>
    <legend>Reinforced concrete pad strength</legend>
    <label className="check-label"><input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked ? concreteFormDefaults() : undefined)} /> Check pad flexure and shear under gravity</label>
    {value && <>
      <p>{landingConcreteScope} Enter the reinforcement and pedestal detail shared by the four pads. Each pad uses its own geometry and post reaction.</p>
      <p><a href={landingConcreteSource}>ACI 318-19 structural concrete reference</a></p>
      <ConcretePadFields value={value} onChange={onChange} />
    </>}
  </fieldset>;
}

export function ConcretePadFields({ value, onChange, directionLabels = labels, pedestalLabels = dimensions }: {
  value: LandingConcreteDraft;
  onChange: (value: LandingConcreteDraft) => void;
  directionLabels?: Record<Direction, string>;
  pedestalLabels?: Pick<Record<Dimension, string>, "pedestalTravelIn" | "pedestalAcrossIn">;
}) {
  const fieldLabels = { ...dimensions, ...pedestalLabels };
  return <>
      {dimensionKeys.map((key) => <label className="field" key={key}>{fieldLabels[key]}<input type="number" required step="any" min={key === "concretePsi" ? 2500 : 0.01}
        max={key === "concretePsi" ? 8000 : key === "aggregateIn" ? 3 : 240}
        value={value[key]} onChange={(event) => onChange({ ...value, [key]: event.target.value })} /></label>)}
      {directions.map((direction) => <fieldset key={direction}>
        <legend>{directionLabels[direction]}</legend>
        <label className="field">Bar size<select value={value[direction].size} onChange={(event) => onChange({ ...value, [direction]: {
          ...value[direction], size: event.target.value as Bars["size"],
        } })}>{footingBarSizes.map((size) => <option key={size} value={size}>#{size}</option>)}</select></label>
        <label className="field">Number of bars<input type="number" required min="2" max="80" value={value[direction].count}
          onChange={(event) => onChange({ ...value, [direction]: { ...value[direction], count: event.target.value } })} /></label>
      </fieldset>)}
      <label className="field">Bottom mat layer closest to soil<select value={value.bottomLayer} onChange={(event) => onChange({ ...value, bottomLayer: event.target.value as Direction })}>
        {directions.map((direction) => <option key={direction} value={direction}>{directionLabels[direction]}</option>)}
      </select></label>
      <label className="field">Reinforcement development<select value={value.development} onChange={(event) => onChange({ ...value, development: event.target.value as LandingConcreteDraft["development"] })}>
        <option value="straight">Calculate full straight bar development</option><option value="documented">Use documented developed reinforcement detail</option>
      </select></label>
      {value.development === "documented" && <label className="field">Bar development design source<input required maxLength={400} value={value.developmentSource}
        onChange={(event) => onChange({ ...value, developmentSource: event.target.value })} /></label>}
      <label className="field">Concrete pedestal and reinforcement detail source<input required maxLength={400} value={value.source}
        onChange={(event) => onChange({ ...value, source: event.target.value })} /></label>
  </>;
}
