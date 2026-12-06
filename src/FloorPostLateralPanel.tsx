import { useState } from "react";
import type { FloorPostReview } from "./floorPostChecks";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { floorPostLateralLines, floorPostLateralReviews, floorPostLateralScope, floorPostLateralSource, saveFloorPostLateral,
  type FloorPostLateralReview } from "./floorPostLateral";
import { floorPostLateralInputSchema, type FloorPostLateralInput, type FloorPostMomentPattern } from "./floorPostLateralSchema";
import { floorPostMomentEffects, floorPostMomentPatternLines, floorPostMomentPatternScope, floorPostMomentPatternSource } from "./floorPostMomentPattern";
import type { Project } from "./model";

const fields = [
  ["axialCompressionLbf", "Concurrent centered compression including self-weight (lbf)", 0],
  ["widthMomentLbfIn", "First-order bending moment toward post width (lbf·in)", 0],
  ["depthMomentLbfIn", "First-order bending moment toward post depth (lbf·in)", 0],
  ["compressionPsi", "Adjusted compression before column stability (psi)"],
  ["stabilityPsi", "Adjusted stability modulus E′min (psi)"],
  ["widthBendingPsi", "Adjusted bending toward post width (psi)", null],
  ["depthBendingPsi", "Adjusted bending toward post depth (psi)", null],
  ["effectiveWidthIn", "Effective column length for width buckling (in)"],
  ["effectiveDepthIn", "Effective column length for depth buckling (in)"],
  ["effectiveBendingIn", "Effective edgewise bending length for biaxial stability (in)", null],
] as const;

function LateralMemberForm({ review, onSave }: {
  review: FloorPostLateralReview;
  onSave: (input: FloorPostLateralInput | null) => void;
}) {
  const { evidence, basis, patternContext } = review;
  const current = review.result ? evidence : undefined;
  const previous = current?.momentPattern;
  const [method, setMethod] = useState<FloorPostMomentPattern["distribution"] | "documented">(previous?.distribution ?? "documented");
  const [span, setSpan] = useState(previous ? String(previous.spanIn) : "");
  const [height, setHeight] = useState(previous?.distribution === "point" ? String(previous.heightIn) : "");
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(([key, , empty]) => [key, String(current?.[key] ?? empty ?? "")])));
  const [source, setSource] = useState(current?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const pattern: FloorPostMomentPattern | undefined = method === "point" ? { distribution: method, spanIn: Number(span), heightIn: Number(height) }
    : method === "uniform" ? { distribution: method, spanIn: Number(span) } : undefined;
  const effects = pattern && patternContext && floorPostMomentEffects(patternContext, pattern);
  const modelFields = effects && !("problem" in effects) ? { widthMomentLbfIn: effects.widthMomentLbfIn, depthMomentLbfIn: effects.depthMomentLbfIn,
    effectiveWidthIn: effects.effectiveWidthIn, effectiveDepthIn: effects.effectiveDepthIn } : undefined;
  const parsed = floorPostLateralInputSchema.safeParse({ source, confirmed,
    ...Object.fromEntries(fields.map(([key, , empty]) => [key, values[key].trim() ? Number(values[key]) : empty === null ? null : undefined])),
    ...modelFields, momentPattern: pattern });
  const ready = parsed.success && (!pattern || !!modelFields);
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (basis && ready) onSave(parsed.data);
  }}>
    {basis && <>
      <label className="field">First-order post moment basis
        <select value={method} onChange={(event) => { setMethod(event.target.value as typeof method); setConfirmed(false); }}>
          <option value="documented">Documented member moments</option>
          <option value="uniform">Pinned post · uniform lateral load</option>
          <option value="point">Pinned post · point load</option>
        </select>
      </label>
      {pattern && patternContext && <>
        <p>{floorPostMomentPatternScope}</p>
        <p>Modeled post height · {patternContext.heightIn} in. The supported span sets both effective column lengths for this model.</p>
        <label className="field">Upper restraint height above the post base (in)
          <input required type="number" step="any" value={span} onChange={(event) => { setSpan(event.target.value); setConfirmed(false); }} />
        </label>
        {method === "point" && <label className="field">Point load height above the post base (in)
          <input required type="number" step="any" value={height} onChange={(event) => { setHeight(event.target.value); setConfirmed(false); }} />
        </label>}
        {effects && span && (method !== "point" || height) && <ul aria-label="Pinned post load calculation">
          {floorPostMomentPatternLines(pattern, effects).map((line) => <li key={line}>{line}</li>)}
        </ul>}
        <p><a href={floorPostMomentPatternSource}>University of Colorado simply supported beam equations</a></p>
      </>}
      {fields.map(([key, label, empty]) => {
        const calculated = !!pattern && (key === "widthMomentLbfIn" || key === "depthMomentLbfIn" || key === "effectiveWidthIn" || key === "effectiveDepthIn");
        const value = calculated ? String(modelFields?.[key] ?? "") : values[key];
        return <label key={key} className="field">{label}
          <input type="number" step="any" required={empty !== null && !calculated} readOnly={calculated} value={value} onChange={(event) => {
            setValues({ ...values, [key]: event.target.value }); setConfirmed(false);
          }} />
        </label>;
      })}
      <label className="field">Post member load and design source
        <input required maxLength={400} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }}
          placeholder="Frame analysis, wood grade and restraint detail for this case" />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>{pattern
          ? "The source covers the same lateral case. It confirms centered compression, the loaded span and load pattern, both lateral restraints with free rotation, and the adjusted wood values."
          : "The source covers the same lateral case. It verifies centered compression, the side-load moments at the governing section and the actual restraints and adjusted wood values."}</span>
      </label>
      <button className="button secondary" type="submit" disabled={!ready}>Save lateral post member check</button>
    </>}
    {evidence && <button className="text-button" type="button" onClick={() => onSave(null)}>Remove lateral post member check</button>}
  </form>;
}

export function FloorPostLateralPanel({ project, post, base, onChange }: {
  project: Project;
  post: FloorPostReview;
  base: FloorPostConnectionReview;
  onChange?: (project: Project) => void;
}) {
  const cases = floorPostLateralReviews(project, post, base);
  if (!cases.length) return null;
  return <details id={`floor-post-connection-${post.id}/lateral-post`} className="field-section">
    <summary>Post compression and bending for lateral cases</summary>
    <p>{floorPostLateralScope}</p>
    <p>Enter bending values for the loaded axes and the effective bending length when both axes bend. For a square post, use the longer applicable edgewise bending length.</p>
    {cases.map((review) => <fieldset key={review.name} data-load-case={review.name} className="field-section">
      <legend>{review.name}</legend>
      <ul aria-label="Post member comparison">{floorPostLateralLines(review).map((line) => <li key={line}>{line}</li>)}</ul>
      {onChange && (review.basis || review.evidence) && <LateralMemberForm key={JSON.stringify([review.basis, review.evidence])} review={review}
        onSave={(input) => onChange(saveFloorPostLateral(project, post, base, review.name, review.basis, input))} />}
    </fieldset>)}
    <p><a href={floorPostLateralSource}>AWC 2018 NDS beam-column reference</a></p>
  </details>;
}
