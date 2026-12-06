import { useState } from "react";
import { floorFoundationSoilCases, floorFoundationSoilLines, floorFoundationSoilScope,
  floorFoundationSoilSource, saveFloorFoundationSoil } from "./floorFoundationSoil";
import { floorFoundationSoilInputSchema, type FloorFoundationSoilInput } from "./floorFoundationSoilSchema";
import type { FloorPostReview } from "./floorPostChecks";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import type { Project } from "./model";

const fields = [
  { key: "padAngleDeg", label: "Pad width angle from post width toward post depth (degrees)", initial: 0 },
  { key: "shearHeightIn", label: "Shear transfer height above soil contact (in)" },
  { key: "concurrentDownwardLbf", label: "Simultaneous post compression before uplift (lbf)" },
  { key: "otherDownwardLbf", label: "Other simultaneous downward load on pad (lbf)" },
  { key: "widthMomentLbfIn", label: "Additional moment increasing pressure toward pad +width (lbf·in)", initial: 0 },
  { key: "lengthMomentLbfIn", label: "Additional moment increasing pressure toward pad +length (lbf·in)", initial: 0 },
  { key: "padWeightFactor", label: "Effective pad weight factor", initial: 1 },
  { key: "bearingAllowablePsf", label: "Documented concurrent peak bearing allowance (psf)" },
] as const;
type Case = ReturnType<typeof floorFoundationSoilCases>[number];
const numeric = (value: string) => value.trim() === "" ? undefined : Number(value);

function SoilCaseForm({ project, post, soilCase, onSave }: {
  project: Project;
  post: FloorPostReview;
  soilCase: Case;
  onSave: (input: FloorFoundationSoilInput | null) => void;
}) {
  const { signature, evidence } = soilCase;
  const pad = project.floorFootingEvidence?.find(({ postId }) => postId === post.postId);
  const defaults = { bearingAllowablePsf: pad?.grossAllowablePsf, otherDownwardLbf: pad?.extraPermanentLbf === 0 ? 0 : undefined };
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((field) => [field.key, String(evidence?.[field.key] ??
    (field.key in defaults ? defaults[field.key as keyof typeof defaults] : "initial" in field ? field.initial : undefined) ?? "")])));
  const [method, setMethod] = useState<FloorFoundationSoilInput["sliding"]["method"]>(evidence?.sliding.method ?? "friction");
  const [coefficient, setCoefficient] = useState(evidence?.sliding.method === "friction" ? String(evidence.sliding.coefficient) : "");
  const [deadLoad, setDeadLoad] = useState(evidence?.sliding.method === "friction" ? String(evidence.sliding.deadDownwardLbf) : "");
  const [allowable, setAllowable] = useState(evidence?.sliding.method === "documented" ? String(evidence.sliding.allowableLbf) : "");
  const [source, setSource] = useState(evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const parsed = floorFoundationSoilInputSchema.safeParse({ source,
    ...Object.fromEntries(fields.map(({ key }) => [key, numeric(values[key])])),
    sliding: method === "friction" ? { method, coefficient: numeric(coefficient), deadDownwardLbf: numeric(deadLoad) }
      : { method, allowableLbf: numeric(allowable) },
  });
  return <form onSubmit={(event) => { event.preventDefault(); if (signature && confirmed && parsed.success) onSave(parsed.data); }}>
    {signature && <>
      <p>Yardwork deducts uplift from the recorded base case and adds effective pad weight. Enter all other downward load and supplemental moments, including any bearing offset. The shear times its transfer height is already included.</p>
      {fields.map(({ key, label }) => <label className="field" key={key}>{label}
        <input required type="number" step="any" value={values[key]} onChange={(event) => {
          setValues({ ...values, [key]: event.target.value }); setConfirmed(false);
        }} />
      </label>)}
      <label className="field">Sliding resistance basis
        <select value={method} onChange={(event) => { setMethod(event.target.value as typeof method); setConfirmed(false); }}>
          <option value="friction">Documented base friction coefficient</option>
          <option value="documented">Documented total sliding allowance</option>
        </select>
      </label>
      {method === "friction" ? <>
        <label className="field">Documented friction coefficient
          <input required type="number" step="any" value={coefficient} onChange={(event) => { setCoefficient(event.target.value); setConfirmed(false); }} />
        </label>
        <label className="field">Eligible dead load before pad weight and uplift (lbf)
          <input required type="number" step="any" value={deadLoad} onChange={(event) => { setDeadLoad(event.target.value); setConfirmed(false); }} />
        </label>
      </> : <label className="field">Documented total sliding allowance (lbf)
        <input required type="number" step="any" value={allowable} onChange={(event) => { setAllowable(event.target.value); setConfirmed(false); }} />
      </label>}
      <label className="field">Soil-plane load case and resistance source
        <input required maxLength={400} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>The source covers this isolated level pad, the simultaneous service reactions, the orientation and the applicable soil resistance.</span>
      </label>
      <button type="submit" className="button secondary" disabled={!confirmed || !parsed.success}>Save foundation lateral comparison</button>
    </>}
    {evidence && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove soil-plane comparison</button>}
  </form>;
}

export function FloorFoundationSoilPanel({ project, post, base, onChange }: {
  project: Project;
  post: FloorPostReview;
  base: FloorPostConnectionReview;
  onChange?: (project: Project) => void;
}) {
  const cases = floorFoundationSoilCases(project, post, base);
  return <details id={`floor-post-connection-${post.id}/foundation-soil`} className="field-section">
    <summary>Foundation sliding and lateral bearing</summary>
    <p>{floorFoundationSoilScope}</p>
    {cases.length === 0 && <p>Record a lateral design action in the post base comparison.</p>}
    {cases.map((soilCase) => <fieldset key={soilCase.name} data-load-case={soilCase.name} className="field-section">
      <legend>{soilCase.name}</legend>
      <ul aria-label="Foundation lateral comparison">{floorFoundationSoilLines(soilCase).map((line) => <li key={line}>{line}</li>)}</ul>
      {onChange && (soilCase.signature || soilCase.evidence) && <SoilCaseForm key={JSON.stringify([soilCase.signature, soilCase.evidence])}
        project={project} post={post} soilCase={soilCase} onSave={(input) => onChange(saveFloorFoundationSoil(project, post, base, soilCase.name, input))} />}
    </fieldset>)}
    <p><a href={floorFoundationSoilSource}>2021 IBC lateral soil resistance reference</a></p>
  </details>;
}
