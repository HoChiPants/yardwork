import { StairMemberField } from "./DeckStairPanel";
import { DeckLandingSoilCaseFields, DeckLandingSoilFields, landingSoilCaseDefaults, landingSoilCaseInput, landingSoilDefaults, landingSoilInput,
  type LandingSoilCaseDraft, type LandingSoilDraft } from "./DeckLandingSoilFields";
import { landingLateralScope } from "./deckLandingLateralChecks";
import { landingFrameFaces, landingFrameLabels, type DeckLandingLateralInput, type LandingFrameFace } from "./deckLandingLateralSchema";
import { isSawnFramingStock } from "./floorJoistCuts";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

const frameMeasures = {
  stiffnessLbfPerIn: "Effective frame stiffness (lbf/in)", collectorLbf: "Diaphragm-to-frame shear allowable (lbf)",
  tensionLbf: "Brace and connections tension allowable (lbf)", compressionLbf: "Brace and connections compression allowable (lbf)",
  tailMomentLbfIn: "Controlling post-end moment allowable (lbf·in)",
};
const baseMeasures = {
  travelLbf: "Base and foundation shear allowable along travel (lbf)", crossLbf: "Base and foundation shear allowable across flight (lbf)",
  upliftLbf: "Base and foundation uplift allowable (lbf)", downwardLbf: "Base and foundation compression allowable (lbf)",
};
const actions = { travelLbf: "Force uphill (lbf, signed)", crossLbf: "Force left facing uphill (lbf, signed)", torqueLbfIn: "Plan torque from uphill toward left (lbf·in, signed)" };
type FrameMeasure = keyof typeof frameMeasures;
type BaseMeasure = keyof typeof baseMeasures;
type Action = keyof typeof actions;
type FrameDraft = Record<FrameMeasure, string> & { face: LandingFrameFace; braceId: string };
type BaseDraft = Record<BaseMeasure, string> & { source: string; interaction: "unknown" | "linear"; combinedCompressionConfirmed: boolean };
type LoadDraft = Record<Action, string> & { name: string; axial: Record<string, string>; soil: LandingSoilCaseDraft };
export type LandingLateralDraft = { frames: FrameDraft[]; cases: LoadDraft[]; bases: Record<string, BaseDraft>; source: string; driftLimitIn: string; soil?: LandingSoilDraft };
const emptyBase: BaseDraft = { travelLbf: "", crossLbf: "", upliftLbf: "", downwardLbf: "", source: "", interaction: "unknown", combinedCompressionConfirmed: false };
const emptyCase = (): LoadDraft => ({ name: "", travelLbf: "0", crossLbf: "0", torqueLbfIn: "0", axial: {}, soil: landingSoilCaseDefaults() });
const number = (value?: string) => value?.trim() ? Number(value) : undefined;
const textFields = <K extends string>(fields: Record<K, string>, values?: Partial<Record<NoInfer<K>, number>>) =>
  Object.fromEntries(Object.keys(fields).map((field) => [field, String(values?.[field as K] ?? "")])) as Record<K, string>;
const numbers = <K extends string>(fields: Record<K, string>, values: Record<NoInfer<K>, string>) =>
  Object.fromEntries(Object.keys(fields).map((field) => [field, number(values[field as K])]));

export function lateralFormDefaults(saved?: DeckLandingLateralInput): LandingLateralDraft {
  return { frames: landingFrameFaces.map((face) => {
    const row = saved?.frames.find((frame) => frame.face === face);
    return { face, braceId: row?.braceId ?? "", ...textFields(frameMeasures, row) };
  }), cases: saved?.cases.map((row) => ({ name: row.name, ...textFields(actions, row), axial: Object.fromEntries(row.axial
    .map(({ postId, downwardLbf }) => [postId, String(downwardLbf)])), soil: landingSoilCaseDefaults(row.soil) })) ?? [emptyCase()],
  bases: Object.fromEntries((saved?.bases ?? []).map((row) => [row.postId, { ...textFields(baseMeasures, row), source: row.source,
    interaction: row.interaction, combinedCompressionConfirmed: row.combinedCompressionConfirmed }])),
  source: saved?.source ?? "", driftLimitIn: String(saved?.driftLimitIn ?? ""), soil: landingSoilDefaults(saved?.soil) };
}

export function lateralFormInput(value: LandingLateralDraft, postIds: string[]) {
  return { source: value.source, driftLimitIn: number(value.driftLimitIn),
    soil: value.soil && landingSoilInput(value.soil, postIds),
    frames: value.frames.map((row) => ({ face: row.face, braceId: row.braceId, ...numbers(frameMeasures, row) })),
    bases: postIds.flatMap((postId) => {
      const row = value.bases[postId];
      return row ? [{ postId, ...numbers(baseMeasures, row), interaction: row.interaction,
        combinedCompressionConfirmed: row.combinedCompressionConfirmed, source: row.source }] : [];
    }), cases: value.cases.map((row) => ({ name: row.name, ...numbers(actions, row),
      soil: value.soil && landingSoilCaseInput(row.soil, postIds),
      axial: postIds.flatMap((postId) => {
        const downwardLbf = number(row.axial[postId]);
        return downwardLbf === undefined ? [] : [{ postId, downwardLbf }];
      }),
    })) };
}

export function DeckLandingLateralFields({ project, postIds, value, onChange }: {
  project: Project; postIds: string[]; value: LandingLateralDraft; onChange: (next: LandingLateralDraft) => void;
}) {
  const eligible = postIds.length === 4 && postIds.every(Boolean) && new Set(postIds).size === 4;
  const bracing = project.pieces.filter(({ offcut, material, id }) => !offcut && isSawnFramingStock(material) && !postIds.includes(id));
  const editCase = (index: number, patch: Partial<LoadDraft>) => onChange({ ...value, cases: value.cases.map((row, i) => i === index ? { ...row, ...patch } : row) });
  return <fieldset>
    <legend>Landing lateral bracing and sway</legend>
    <p>{landingLateralScope}</p>
    <p>Use a design that covers diaphragm transfer, brace buckling, side-mount eccentricity, post-end bending, and simultaneous actions at each foundation.</p>
    {!eligible && <p>Choose four distinct bearing posts to configure the perimeter frames.</p>}
    {eligible && <>
      <label className="field">Lateral load, bracing stiffness and connection source<input required maxLength={400} value={value.source}
        onChange={(event) => onChange({ ...value, source: event.target.value })} /></label>
      <label className="field">Documented resultant corner displacement limit (in)<input type="number" min="0.01" step="any" required value={value.driftLimitIn}
        onChange={(event) => onChange({ ...value, driftLimitIn: event.target.value })} /></label>
      {value.frames.map((row, index) => <fieldset key={row.face}>
        <legend>{landingFrameLabels[row.face]}</legend>
        <StairMemberField project={project} label="Modeled diagonal" options={bracing} value={row.braceId}
          onChange={(braceId) => onChange({ ...value, frames: value.frames.map((frame, i) => i === index ? { ...frame, braceId } : frame) })} />
        {(Object.keys(frameMeasures) as FrameMeasure[]).map((field) => <label className="field" key={field}>{frameMeasures[field]}
          <input type="number" min={field === "tailMomentLbfIn" ? 0 : 0.01} step="any" required value={row[field]}
            onChange={(event) => onChange({ ...value, frames: value.frames.map((frame, i) => i === index ? { ...frame, [field]: event.target.value } : frame) })} />
        </label>)}
      </fieldset>)}
      <DeckLandingSoilFields project={project} postIds={postIds} value={value.soil} onChange={(soil) => onChange({ ...value, soil })} />
      {value.cases.map((row, index) => <fieldset key={index}>
        <legend>Lateral load case {index + 1}</legend>
        <label className="field">Load case name<input required maxLength={100} value={row.name} onChange={(event) => editCase(index, { name: event.target.value })} /></label>
        {(Object.keys(actions) as Action[]).map((field) => <label className="field" key={field}>{actions[field]}
          <input type="number" step="any" required value={row[field]} onChange={(event) => editCase(index, { [field]: event.target.value })} />
        </label>)}
        {postIds.map((id) => <label className="field" key={id}>{partLabel(project, id)} concurrent axial force, positive downward (lbf)
          <input type="number" step="any" value={row.axial[id] ?? ""} onChange={(event) => editCase(index, { axial: { ...row.axial, [id]: event.target.value } })} />
        </label>)}
        {value.soil && <DeckLandingSoilCaseFields project={project} postIds={postIds} value={row.soil} onChange={(soil) => editCase(index, { soil })} />}
        {value.cases.length < 12 && <button type="button" className="text-button" onClick={() => onChange({ ...value, cases: [...value.cases,
          { ...row, name: `${row.name || `Case ${index + 1}`} reversed`, travelLbf: String(-Number(row.travelLbf)), crossLbf: String(-Number(row.crossLbf)), torqueLbfIn: String(-Number(row.torqueLbfIn)), axial: {}, soil: landingSoilCaseDefaults() }],
        })}>Add reversed lateral directions</button>}
        {value.cases.length > 1 && <button type="button" className="text-button" onClick={() => onChange({ ...value, cases: value.cases.filter((_, i) => i !== index) })}>Remove load case</button>}
      </fieldset>)}
      {value.cases.length < 12 && <button type="button" className="text-button" onClick={() => onChange({ ...value, cases: [...value.cases, emptyCase()] })}>Add lateral load case</button>}
      {postIds.map((postId) => {
        const row = value.bases[postId];
        const edit = (patch: Partial<BaseDraft>) => onChange({ ...value, bases: { ...value.bases, [postId]: { ...row, ...patch } } });
        return <fieldset key={postId}>
          <legend>Combined base actions at {partLabel(project, postId)}</legend>
          {!row ? <button type="button" className="text-button" onClick={() => onChange({ ...value, bases: { ...value.bases, [postId]: emptyBase } })}>Record base and foundation allowance</button> : <>
            {(Object.keys(baseMeasures) as BaseMeasure[]).map((field) => <label className="field" key={field}>{baseMeasures[field]}
              <input type="number" min="0.01" step="any" required value={row[field]} onChange={(event) => edit({ [field]: event.target.value })} />
            </label>)}
            <label className="field">Uplift and shear interaction<select value={row.interaction} onChange={(event) => edit({ interaction: event.target.value as BaseDraft["interaction"] })}>
              <option value="unknown">Interaction needs verification</option><option value="linear">Source specifies linear interaction</option>
            </select></label>
            <label className="check-label"><input type="checkbox" checked={row.combinedCompressionConfirmed}
              onChange={(event) => edit({ combinedCompressionConfirmed: event.target.checked })} /> Source covers concurrent compression and shear</label>
            <label className="field">Base connector and foundation source<input required maxLength={400} value={row.source} onChange={(event) => edit({ source: event.target.value })} /></label>
            <button type="button" className="text-button" onClick={() => onChange({ ...value,
              bases: Object.fromEntries(Object.entries(value.bases).filter(([id]) => id !== postId)),
            })}>Remove base allowance</button>
          </>}
        </fieldset>;
      })}
    </>}
  </fieldset>;
}
