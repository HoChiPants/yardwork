import { landingSoilScope } from "./deckLandingSoilChecks";
import type { DeckLandingLateralInput, LandingSoilPadActions, LandingSoilPost } from "./deckLandingLateralSchema";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

type PostDraft = { shearHeightIn: string; method: LandingSoilPost["sliding"]["method"]; resistance: string };
export type LandingSoilDraft = { source: string; posts: Record<string, PostDraft> };
const padActions = {
  extraDownwardLbf: "Additional centered downward action (lbf, signed)",
  travelMomentLbfIn: "Additional uphill shift moment (lbf·in, signed)",
  crossMomentLbfIn: "Additional leftward shift moment (lbf·in, signed)",
};
type PadAction = keyof typeof padActions;
type PadActionsDraft = Record<PadAction, string>;
export type LandingSoilCaseDraft = { padWeightFactor: string; padActions: Record<string, PadActionsDraft> };
const emptyPost: PostDraft = { shearHeightIn: "", method: "friction", resistance: "" };
const emptyActions: PadActionsDraft = { extraDownwardLbf: "", travelMomentLbfIn: "", crossMomentLbfIn: "" };
const number = (value: string) => value.trim() ? Number(value) : undefined;
const actionKeys = Object.keys(padActions) as PadAction[];

export function landingSoilDefaults(saved: DeckLandingLateralInput["soil"]): LandingSoilDraft | undefined {
  if (!saved) return;
  return { source: saved.source, posts: Object.fromEntries(saved.posts.map(({ postId, shearHeightIn, sliding }) => [postId, {
    shearHeightIn: String(shearHeightIn), method: sliding.method, resistance: String(sliding.method === "friction" ? sliding.coefficient : sliding.allowableLbf),
  }])) };
}

export function landingSoilCaseDefaults(saved?: DeckLandingLateralInput["cases"][number]["soil"]): LandingSoilCaseDraft {
  return { padWeightFactor: String(saved?.padWeightFactor ?? ""), padActions: Object.fromEntries((saved?.padActions ?? []).map((row) => [row.postId, {
    extraDownwardLbf: String(row.extraDownwardLbf ?? ""), travelMomentLbfIn: String(row.travelMomentLbfIn), crossMomentLbfIn: String(row.crossMomentLbfIn),
  }])) };
}

export function landingSoilInput(value: LandingSoilDraft, postIds: string[]) {
  return { source: value.source, posts: postIds.flatMap((postId) => {
    const row = value.posts[postId];
    if (!row) return [];
    const resistance = number(row.resistance);
    const sliding = row.method === "friction" ? { method: row.method, coefficient: resistance } : { method: row.method, allowableLbf: resistance };
    return [{ postId, sliding, shearHeightIn: number(row.shearHeightIn) }];
  }) };
}

export function landingSoilCaseInput(value: LandingSoilCaseDraft, postIds: string[]) {
  const padWeightFactor = number(value.padWeightFactor);
  const actions = postIds.flatMap((postId): LandingSoilPadActions[] => {
    const row = value.padActions[postId];
    if (!row || actionKeys.every((key) => !row[key].trim())) return [];
    return [{ postId, extraDownwardLbf: number(row.extraDownwardLbf),
      travelMomentLbfIn: number(row.travelMomentLbfIn) ?? 0, crossMomentLbfIn: number(row.crossMomentLbfIn) ?? 0 }];
  });
  if (padWeightFactor === undefined && actions.length === 0) return;
  return { padWeightFactor, padActions: actions };
}

export function DeckLandingSoilFields({ project, postIds, value, onChange }: {
  project: Project; postIds: string[]; value?: LandingSoilDraft; onChange: (next?: LandingSoilDraft) => void;
}) {
  return <fieldset>
    <legend>Soil bearing and sliding under lateral load</legend>
    <label className="check-label"><input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked ? { source: "", posts: {} } : undefined)} /> Compare soil contact and sliding</label>
    {value && <>
      <p>{landingSoilScope} Record the pad dimensions and site bearing allowable in the footing section.</p>
      <label className="field">Soil-plane transfer and sliding source<input required maxLength={400} value={value.source}
        onChange={(event) => onChange({ ...value, source: event.target.value })} /></label>
      {postIds.map((postId) => {
        const row = value.posts[postId];
        const edit = (patch: Partial<PostDraft>) => onChange({ ...value, posts: { ...value.posts, [postId]: { ...(row ?? emptyPost), ...patch } } });
        return <fieldset key={postId}>
          <legend>Soil transfer at {partLabel(project, postId)}</legend>
          {!row ? <button type="button" className="text-button" onClick={() => edit({})}>Record soil transfer</button> : <>
            <label className="field">Height from modeled post base to soil bearing plane (in)<input type="number" min="0" max="240" step="any" required value={row.shearHeightIn}
              onChange={(event) => edit({ shearHeightIn: event.target.value })} /></label>
            <label className="field">Sliding resistance basis<select value={row.method} onChange={(event) => edit({ method: event.target.value as PostDraft["method"], resistance: "" })}>
              <option value="friction">Documented allowable base friction</option><option value="documented">Documented resultant sliding allowable</option>
            </select></label>
            <label className="field">{row.method === "friction" ? "Allowable friction coefficient" : "Resultant sliding allowable for the recorded directions and load cases (lbf)"}
              <input type="number" min={row.method === "friction" ? "0" : "0.01"} max={row.method === "friction" ? "2" : "1000000"} step="any" required value={row.resistance}
                onChange={(event) => edit({ resistance: event.target.value })} /></label>
            <button type="button" className="text-button" onClick={() => onChange({ ...value, posts: Object.fromEntries(Object.entries(value.posts).filter(([id]) => id !== postId)) })}>Remove soil transfer</button>
          </>}
        </fieldset>;
      })}
    </>}
  </fieldset>;
}

export function DeckLandingSoilCaseFields({ project, postIds, value, onChange }: {
  project: Project; postIds: string[]; value: LandingSoilCaseDraft; onChange: (next: LandingSoilCaseDraft) => void;
}) {
  return <fieldset>
    <legend>Concurrent soil-plane actions</legend>
    <p>Enter axial force through each post above and the fraction of pad self-weight this case credits. Positive shift moments move the compression resultant uphill or left facing uphill.</p>
    <label className="field">Effective footing self-weight factor (0–1)<input type="number" min="0" max="1" step="any" value={value.padWeightFactor}
      onChange={(event) => onChange({ ...value, padWeightFactor: event.target.value })} /></label>
    <details>
      <summary>Supplementary pad actions</summary>
      <p>Include simultaneous below-post loads such as backfill weight, plus any documented couples about the pad center. Where the gravity footing record includes other permanent weight, enter its contribution to this case explicitly, including zero when excluded. The recorded post shear and its transfer height already contribute to the moments.</p>
      {postIds.map((postId) => <fieldset key={postId}>
        <legend>Supplementary pad actions at {partLabel(project, postId)}</legend>
        {actionKeys.map((field) => <label className="field" key={field}>{padActions[field]}
          <input type="number" step="any" value={value.padActions[postId]?.[field] ?? ""} onChange={(event) => onChange({ ...value, padActions: {
            ...value.padActions, [postId]: { ...(value.padActions[postId] ?? emptyActions), [field]: event.target.value },
          } })} />
        </label>)}
      </fieldset>)}
    </details>
  </fieldset>;
}
