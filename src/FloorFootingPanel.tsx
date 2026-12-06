import { useState } from "react";
import { floorFootingPressureSource, floorFootingReviewLines, floorFootingScope, floorFootingSource, reviewFloorFooting, saveFloorFootingEvidence } from "./floorFootingChecks";
import { floorFootingInputSchema, type FloorFootingEvidence, type FloorFootingInput, type FootingActions } from "./floorFootingSchema";
import type { FloorPostReview } from "./floorPostChecks";
import type { Project } from "./model";

const geometryFields = [
  { key: "widthIn", label: "Footing width (in)" },
  { key: "lengthIn", label: "Footing length (in)" },
  { key: "thicknessIn", label: "Footing thickness (in)" },
  { key: "contactWidthIn", label: "Centered bearing contact width (in)" },
  { key: "contactLengthIn", label: "Centered bearing contact length (in)" },
  { key: "concretePcf", label: "Concrete unit weight (lb/ft³)" },
  { key: "extraPermanentLbf", label: "Other permanent load on this footing (lbf)" },
  { key: "grossAllowablePsf", label: "Documented gross allowable soil pressure (psf)" },
] as const;
const depthFields = [
  { key: "belowUndisturbedIn", label: "Footing bottom below undisturbed ground (in)" },
  { key: "belowFinishedIn", label: "Footing bottom below finished grade (in)" },
  { key: "localFrostMinimumIn", label: "Local minimum depth below finished grade (in)" },
] as const;
const serviceCases = [{ key: "deadOnly", label: "Dead only" }, { key: "deadPlusLive", label: "Dead plus live" }] as const;
const actionFields = [
  { key: "axialLbf", label: "axial reaction (lbf)" },
  { key: "widthMomentLbfIn", label: "moment across width (lbf·in)" },
  { key: "lengthMomentLbfIn", label: "moment across length (lbf·in)" },
] as const;

export function FootingForm({ evidence, actions, requiresActions, canRecord, onSave,
  submitLabel = "Save footing and soil inputs", allowRemove = true }: {
  evidence?: FloorFootingEvidence;
  actions?: FootingActions;
  requiresActions: boolean;
  canRecord: boolean;
  onSave: (input: FloorFootingInput | null) => void;
  submitLabel?: string;
  allowRemove?: boolean;
}) {
  const [values, setValues] = useState(() => Object.fromEntries(geometryFields.map(({ key }) =>
    [key, String(evidence?.[key] ?? (key === "extraPermanentLbf" ? 0 : ""))])));
  const [siteSource, setSiteSource] = useState(evidence?.siteSource ?? "");
  const [depthType, setDepthType] = useState<FloorFootingInput["depth"]["type"] | "">(evidence?.depth.type ?? "");
  const [depthSource, setDepthSource] = useState(evidence?.depth.type !== "interior" ? evidence?.depth.source ?? "" : "");
  const [depthValues, setDepthValues] = useState(() => {
    const depth = evidence?.depth;
    return Object.fromEntries(depthFields.map(({ key }) => [
      key, String(depth && key in depth ? (depth as Partial<Record<typeof key, number>>)[key] : ""),
    ]));
  });
  const [includeActions, setIncludeActions] = useState(requiresActions);
  const [actionSource, setActionSource] = useState(actions?.source ?? "");
  const [offset, setOffset] = useState({ widthIn: String(evidence?.bearingOffset?.widthIn ?? ""),
    lengthIn: String(evidence?.bearingOffset?.lengthIn ?? "") });
  const [actionValues, setActionValues] = useState(() => Object.fromEntries(serviceCases.flatMap(({ key }) =>
    actionFields.map((field) => [`${key}.${field.key}`, String(actions?.[key][field.key] ?? "")]))));
  const [confirmed, setConfirmed] = useState(false);
  const number = (value: string) => value === "" ? undefined : Number(value);
  const parsed = floorFootingInputSchema.safeParse({
    ...Object.fromEntries(geometryFields.map(({ key }) => [key, number(values[key])])),
    siteSource,
    depth: depthType === "interior" ? { type: depthType } : {
      type: depthType,
      source: depthSource,
      ...Object.fromEntries(depthFields.slice(0, depthType === "exterior-below-frost" ? 3 : 1).map(({ key }) =>
        [key, number(depthValues[key])])),
    },
    ...(includeActions && {
      bearingOffset: { widthIn: number(offset.widthIn), lengthIn: number(offset.lengthIn) },
      actions: { source: actionSource, ...Object.fromEntries(serviceCases.map(({ key }) => [key,
        Object.fromEntries(actionFields.map((field) => [field.key, number(actionValues[`${key}.${field.key}`])])),
      ])) },
    }),
  });
  return <form onSubmit={(e) => {
    e.preventDefault();
    if (canRecord && confirmed && parsed.success) onSave(parsed.data);
  }}>
    {canRecord && <>
      {geometryFields.map(({ key, label }) => <label className="field" key={key}>{includeActions ? label.replace("Centered bearing", "Bearing") : label}
        <input required type="number" step="any" value={values[key]} onChange={(e) => {
          setValues({ ...values, [key]: e.target.value });
          setConfirmed(false);
        }} />
      </label>)}
      <label className="field">Footing and soil source
        <input required maxLength={400} value={siteSource} onChange={(e) => { setSiteSource(e.target.value); setConfirmed(false); }}
          placeholder="Footing detail and site soil report or confirmed local allowance" />
      </label>
      <label className="field">Footing location and depth method
        <select required value={depthType} onChange={(e) => {
          setDepthType(e.target.value as typeof depthType);
          setConfirmed(false);
        }}>
          <option value="">Select location and depth method</option>
          <option value="interior">Interior</option>
          <option value="exterior-below-frost">Exterior, below the local frost depth</option>
          <option value="exterior-alternative">Exterior, separately documented frost method</option>
        </select>
      </label>
      {depthType.startsWith("exterior") && <>
        {depthFields.slice(0, depthType === "exterior-below-frost" ? 3 : 1).map(({ key, label }) =>
          <label className="field" key={key}>{label}
            <input required type="number" step="any" value={depthValues[key]} onChange={(e) => {
              setDepthValues({ ...depthValues, [key]: e.target.value });
              setConfirmed(false);
            }} />
          </label>)}
        <label className="field">Local depth or alternate frost method source
          <input required maxLength={400} value={depthSource} onChange={(e) => { setDepthSource(e.target.value); setConfirmed(false); }} />
        </label>
      </>}
      {!requiresActions && <label className="checkbox-field">
        <input type="checkbox" checked={includeActions} onChange={(e) => { setIncludeActions(e.target.checked); setConfirmed(false); }} />
        <span>Use documented eccentric footing reactions</span>
      </label>}
      {includeActions && <fieldset className="field-section">
        <legend>Documented service reactions at the soil bearing plane</legend>
        <p>Use reactions from the footing transfer detail about the center of the underside of the pad. Include post self-weight in each axial reaction. Yardwork adds the pad self-weight and other centered permanent load from the fields above. Use positive moments for pressure increasing toward the positive edge of each named dimension. Enter zero for any confirmed zero moment or centered contact offset.</p>
        <label className="field">Footing reaction and transfer source
          <input required maxLength={400} value={actionSource} onChange={(e) => { setActionSource(e.target.value); setConfirmed(false); }}
            placeholder="Detail or calculation covering both service cases" />
        </label>
        {([{ key: "widthIn", label: "Bearing contact offset along width (in)" },
          { key: "lengthIn", label: "Bearing contact offset along length (in)" }] as const).map(({ key, label }) =>
          <label className="field" key={key}>{label}
            <input required type="number" step="any" value={offset[key]} onChange={(e) => {
              setOffset({ ...offset, [key]: e.target.value });
              setConfirmed(false);
            }} />
          </label>)}
        {serviceCases.flatMap(({ key, label }) => actionFields.map((field) => {
          const id = `${key}.${field.key}`;
          return <label className="field" key={id}>{label} {field.label}
            <input required type="number" step="any" value={actionValues[id]} onChange={(e) => {
              setActionValues({ ...actionValues, [id]: e.target.value });
              setConfirmed(false);
            }} />
          </label>;
        }))}
      </fieldset>}
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>{includeActions
          ? "This is a level isolated footing. The documented service reactions, bearing offset, centered permanent weights and gross soil allowance apply to this footing."
          : "This is a centered, level isolated footing for this post. The gross soil allowance applies at this location and depth, and the inputs include the other permanent load on the footing."}</span>
      </label>
      <button type="submit" className="button secondary" disabled={!confirmed || !parsed.success}>{submitLabel}</button>
    </>}
    {allowRemove && evidence && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove footing inputs</button>}
  </form>;
}

export function FloorFootingPanel({ project, post, onChange }: {
  project: Project;
  post: FloorPostReview;
  onChange?: (project: Project) => void;
}) {
  const footing = reviewFloorFooting(project, post);
  return <details id={`floor-footing-${post.id}`} className="field-section">
    <summary>Check isolated footing and soil bearing</summary>
    <p>{floorFootingScope}</p>
    <ul aria-label="Footing and soil comparison">
      {floorFootingReviewLines(footing).map((line) => <li key={line}>{line}</li>)}
    </ul>
    {onChange && (footing.canRecord || footing.evidence) && <FootingForm key={JSON.stringify([post.caseKey, footing.requiresActions, footing.evidence])}
      evidence={footing.evidence} actions={footing.actions} requiresActions={!!footing.requiresActions} canRecord={footing.canRecord}
      onSave={(input) => onChange(saveFloorFootingEvidence(project, post, input))} />}
    <p><a href={floorFootingSource}>2021 IRC soil and footing references</a>{" · "}
      <a href={floorFootingPressureSource}>Rigid-footing soil pressure model</a></p>
  </details>;
}
