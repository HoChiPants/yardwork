import { DeckLandingConcreteFields, concreteFormDefaults, concreteFormInput, type LandingConcreteDraft } from "./DeckLandingConcreteFields";
import type { DeckStairLandingInput } from "./deckStairLandingSchema";
import { floorFootingSource } from "./floorFootingChecks";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

type Capacity = NonNullable<DeckStairLandingInput["capacity"]>;
type Footings = NonNullable<Capacity["footings"]>;
type PadDraft = Record<Exclude<keyof Footings["pads"][number], "postId">, string>;
export type LandingFootingDraft = {
  soilAllowable: string; concretePcf: string; soilSource: string;
  frostMethod: Footings["frost"]["method"]; frostDepth: string; frostSource: string;
  pads: Record<string, PadDraft>;
  concrete?: LandingConcreteDraft;
};
const emptyPad: PadDraft = { widthIn: "", lengthIn: "", thicknessIn: "", belowUndisturbedIn: "", belowFinishedIn: "", extraPermanentLbf: "", postAllowableLbf: "" };
const number = (value?: string) => value?.trim() ? Number(value) : undefined;

export function footingFormDefaults(saved?: Footings): LandingFootingDraft {
  return { soilAllowable: String(saved?.grossAllowablePsf ?? ""), concretePcf: String(saved?.concretePcf ?? 150), soilSource: saved?.soilSource ?? "",
    frostMethod: saved?.frost.method ?? "below-frost", frostDepth: saved?.frost.method === "below-frost" ? String(saved.frost.localFrostIn) : "",
    frostSource: saved?.frost.source ?? "", concrete: saved?.concrete && concreteFormDefaults(saved.concrete), pads: Object.fromEntries((saved?.pads ?? []).map(({ postId, ...pad }) => [postId,
      Object.fromEntries(Object.keys(emptyPad).map((key) => [key, String(pad[key as keyof PadDraft] ?? "")])) as PadDraft])) };
}

export function footingFormInput(draft: LandingFootingDraft, postIds: readonly string[]) {
  const { soilAllowable, concretePcf, soilSource, frostMethod, frostDepth, frostSource, pads } = draft;
  return {
    grossAllowablePsf: number(soilAllowable), concretePcf: number(concretePcf), soilSource,
    concrete: draft.concrete && concreteFormInput(draft.concrete),
    frost: frostMethod === "below-frost" ? { method: frostMethod, localFrostIn: number(frostDepth), source: frostSource }
      : { method: frostMethod, source: frostSource },
    pads: postIds.map((postId) => ({ postId, ...Object.fromEntries(Object.keys(emptyPad).map((key) => [key,
      number(pads[postId]?.[key as keyof PadDraft])])) })),
  };
}

const columns: Array<{ field: keyof PadDraft; label: string; minimum: number }> = [
  { field: "widthIn", label: "Pad dimension along stair travel (in)", minimum: 0.01 },
  { field: "lengthIn", label: "Pad dimension across stair travel (in)", minimum: 0.01 },
  { field: "thicknessIn", label: "Concrete pad thickness (in)", minimum: 0.01 },
  { field: "belowUndisturbedIn", label: "Bottom below undisturbed ground (in)", minimum: 0 },
  { field: "belowFinishedIn", label: "Bottom below finished grade (in)", minimum: 0 },
  { field: "extraPermanentLbf", label: "Other permanent weight through this post (lbf)", minimum: 0 },
  { field: "postAllowableLbf", label: "Documented post and connector gravity allowable (lbf)", minimum: 0.01 },
];

export function DeckStairLandingFootingFields({ project, postIds, value, onChange }: {
  project: Project; postIds: string[]; value: LandingFootingDraft; onChange: (next: LandingFootingDraft) => void;
}) {
  const eligible = postIds.length === 4 && postIds.every(Boolean) && new Set(postIds).size === 4;
  return <fieldset>
    <legend>Centered landing footings</legend>
    <p>Enter measured or designed pads centered under the four modeled posts. Use the documented gross soil allowance and the site's frost protection basis.</p>
    <p><a href={floorFootingSource}>2021 IRC foundations and soil bearing</a></p>
    {!eligible && <p>Choose four distinct posts in two transverse bearing rows before entering pad data.</p>}
    {eligible && <>
      <label className="field">Site gross soil allowable (psf)<input type="number" min="0.01" step="any" required
        value={value.soilAllowable} onChange={(event) => onChange({ ...value, soilAllowable: event.target.value })} /></label>
      <label className="field">Pad concrete unit weight (pcf)<input type="number" min="0.01" step="any" required
        value={value.concretePcf} onChange={(event) => onChange({ ...value, concretePcf: event.target.value })} /></label>
      <label className="field">Soil bearing source<input maxLength={400} required value={value.soilSource}
        onChange={(event) => onChange({ ...value, soilSource: event.target.value })} /></label>
      <label className="field">Frost protection basis<select value={value.frostMethod}
        onChange={(event) => onChange({ ...value, frostMethod: event.target.value as LandingFootingDraft["frostMethod"] })}>
        <option value="below-frost">Depth below local frost line</option><option value="approved-alternative">Documented permitted alternative</option>
      </select></label>
      {value.frostMethod === "below-frost" && <label className="field">Local required frost depth (in)<input type="number" min="0" step="any" required
        value={value.frostDepth} onChange={(event) => onChange({ ...value, frostDepth: event.target.value })} /></label>}
      <label className="field">Frost depth or permitted alternative source<input maxLength={400} required value={value.frostSource}
        onChange={(event) => onChange({ ...value, frostSource: event.target.value })} /></label>
      {postIds.map((postId) => <fieldset key={postId}>
        <legend>Footing under {partLabel(project, postId)}</legend>
        {columns.filter(({ field }) => field !== "belowFinishedIn" || value.frostMethod === "below-frost").map(({ field, label, minimum }) =>
          <label className="field" key={field}>{label}<input type="number" min={minimum} step="any" required
            value={value.pads[postId]?.[field] ?? ""} onChange={(event) => onChange({ ...value, pads: { ...value.pads,
              [postId]: { ...emptyPad, ...value.pads[postId], [field]: event.target.value },
            } })} /></label>)}
      </fieldset>)}
      <DeckLandingConcreteFields value={value.concrete} onChange={(concrete) => onChange({ ...value, concrete })} />
    </>}
  </fieldset>;
}
