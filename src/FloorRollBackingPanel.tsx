import { useState } from "react";
import { floorRollBackingAxes, floorRollBackingLines, floorRollBackingScope, floorRollBackingSource,
  saveFloorRollBacking, type FloorRollBackingReview } from "./floorRollBacking";
import { floorRollBackingInputSchema, type FloorRollBackingInput } from "./floorRollBackingSchema";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

const vector = (values: readonly number[]) => values.map((value) => Number(value.toPrecision(5))).join(", ");

function FloorRollBackingForm({ review, onSave }: {
  review: FloorRollBackingReview;
  onSave: (input: FloorRollBackingInput | null) => void;
}) {
  const { evidence } = review;
  const demand = "demand" in review ? review.demand : undefined;
  const [values, setValues] = useState(() => floorRollBackingAxes.map((_, i) => evidence?.allowables[i]?.toString() ?? ""));
  const [interaction, setInteraction] = useState(evidence?.interaction ?? "unverified");
  const [source, setSource] = useState(evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const draft = floorRollBackingInputSchema.safeParse({ source, interaction, confirmed,
    allowables: values.map((value) => value.trim() ? Number(value) : null) });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (demand && draft.success) onSave(draft.data);
  }}>
    {demand && <>
      {demand.loadDirections.map(({ i }) => {
        const [label, unit] = floorRollBackingAxes[i];
        return <label className="field" key={i}>{label} allowable ({unit})
          <input type="number" step="any" min="0" value={values[i]} onChange={(event) => {
            setValues(values.map((value, j) => j === i ? event.target.value : value));
            setConfirmed(false);
          }} />
        </label>;
      })}
      {demand.loadDirections.length > 1 && <label className="field">Concurrent force and moment interaction
        <select value={interaction} onChange={(event) => {
          setInteraction(event.target.value as FloorRollBackingInput["interaction"]);
          setConfirmed(false);
        }}>
          <option value="unverified">Needs a documented interaction</option>
          <option value="linear">Linear interaction confirmed by the source</option>
        </select>
      </label>}
      <label className="field">Backing member and onward attachment source
        <input maxLength={500} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        The source covers the original load locations, applicable directions, combined loads and the continuing attachment path.
      </label>
      <button className="button secondary" disabled={!draft.success}>Save roll backing comparison</button>
    </>}
    {evidence && <button className="text-button" type="button" onClick={() => onSave(null)}>Remove roll backing comparison</button>}
  </form>;
}

export function FloorRollBackingPanel({ project, reviews, onChange }: {
  project: Project;
  reviews: FloorRollBackingReview[];
  onChange?: (project: Project) => void;
}) {
  if (!reviews.length) return null;
  return <section className="workshop-overview" aria-label="Roll backing members">
    <h2>Roll backing members</h2>
    <p>{floorRollBackingScope}</p>
    {reviews.map((review) => <details id={`floor-roll-backing-${review.id}`} key={review.id} className="workshop-check-card">
      <summary>{review.title}</summary>
      <ul aria-label="Roll backing comparison">
        {floorRollBackingLines(project, review).map((line) => <li key={line}>{line}</li>)}
      </ul>
      {!!review.routes.length && <details className="field-section">
        <summary>Linked application points</summary>
        <table>
          <thead><tr><th>Block and roll direction</th><th>Offset from backing center (in)</th><th>Force (lbf)</th><th>Couple (lbf·in)</th></tr></thead>
          <tbody>{review.routes.map(({ blockId, seatId, beamId, direction, point, force, moment }, i) => <tr key={`${beamId}/${seatId}/${blockId}/${direction}/${i}`}>
            <td>{partLabel(project, blockId)} · {direction}</td>
            <td>{vector(point.map((value, axis) => value - (review.datum?.[axis] ?? 0)))}</td>
            <td>{vector(force)}</td>
            <td>{vector(moment)}</td>
          </tr>)}</tbody>
        </table>
      </details>}
      {onChange && <FloorRollBackingForm review={review}
        key={JSON.stringify([review.evidence, "signature" in review ? review.signature : null])}
        onSave={(input) => onChange(saveFloorRollBacking(project, review, input))} />}
    </details>)}
    <p><a href={floorRollBackingSource}>Force and moment resultants</a></p>
  </section>;
}
