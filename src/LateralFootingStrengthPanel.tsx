import { useState } from "react";
import { floorFootingConcreteSource } from "./floorFootingConcrete";
import { lateralFootingStrengthChecks, lateralFootingStrengthInputSchema, type LateralFootingStrengthInput } from "./floorFootingSchema";
import type { FloorPostReview } from "./floorPostChecks";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { lateralFootingStrengthLines, lateralFootingStrengthReviews, lateralFootingStrengthScope,
  saveLateralFootingStrength, type LateralFootingStrengthReview } from "./lateralFootingStrength";
import type { Project } from "./model";

function StrengthForm({ review, onSave }: {
  review: LateralFootingStrengthReview;
  onSave: (input: LateralFootingStrengthInput | null) => void;
}) {
  const { evidence, signature } = review;
  const current = evidence?.signature === signature ? evidence : undefined;
  const [source, setSource] = useState(current?.source ?? "");
  const [ratios, setRatios] = useState(() => Object.fromEntries(lateralFootingStrengthChecks.map(([key]) => [key, String(current?.[key] ?? "")])));
  const [confirmed, setConfirmed] = useState(false);
  const input = lateralFootingStrengthInputSchema.safeParse({ source, confirmed,
    ...Object.fromEntries(lateralFootingStrengthChecks.map(([key]) => [key, ratios[key] ? Number(ratios[key]) : undefined])) });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (signature && input.success) onSave(input.data);
  }}>
    {signature && <>
      {lateralFootingStrengthChecks.map(([key, label]) => <label className="field" key={key}>{label} demand-to-capacity ratio
        <input required type="number" min={0} step="any" value={ratios[key]} onChange={(event) => {
          setRatios({ ...ratios, [key]: event.target.value }); setConfirmed(false);
        }} />
      </label>)}
      <label className="field">Factored concrete design source
        <input required maxLength={400} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }}
          placeholder="Calculation, revision and factored load combination" />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>The cited design covers the current concrete, pedestal, reinforcement and bar development for this case, including simultaneous loads, moments and soil reaction.</span>
      </label>
      <button className="button secondary" type="submit" disabled={!input.success}>Save factored footing design</button>
    </>}
    {evidence && <button className="text-button" type="button" onClick={() => onSave(null)}>Remove factored footing design</button>}
  </form>;
}

export function LateralFootingStrengthPanel({ project, post, base, onChange }: {
  project: Project;
  post: FloorPostReview;
  base: FloorPostConnectionReview;
  onChange?: (project: Project) => void;
}) {
  const cases = lateralFootingStrengthReviews(project, post, base);
  if (!cases.length) return null;
  return <details id={`floor-post-connection-${post.id}/lateral-footing-strength`} className="field-section">
    <summary>Concrete footing strength for lateral cases</summary>
    <p>{lateralFootingStrengthScope}</p>
    <p>Enter 0.80 for 80%. Use zero where the cited calculation shows zero demand.</p>
    {cases.map((review) => <fieldset key={review.name} data-load-case={review.name} className="field-section">
      <legend>{review.name}</legend>
      <ul aria-label="Factored footing design comparison">{lateralFootingStrengthLines(review).map((line) => <li key={line}>{line}</li>)}</ul>
      {onChange && (review.signature || review.evidence) && <StrengthForm key={JSON.stringify([review.signature, review.evidence])}
        review={review} onSave={(input) => onChange(saveLateralFootingStrength(project, post, base, review.name, review.signature, input))} />}
    </fieldset>)}
    <p><a href={floorFootingConcreteSource}>ACI 318-19 concrete footing reference</a></p>
  </details>;
}
