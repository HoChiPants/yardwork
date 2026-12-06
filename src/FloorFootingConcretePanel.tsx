import { useState } from "react";
import { ConcretePadFields, concreteFormDefaults, concreteFormInput } from "./DeckLandingConcreteFields";
import { floorFootingConcreteLines, floorFootingConcreteScope, floorFootingConcreteSource, reviewFloorFootingConcrete,
  saveFloorFootingConcrete } from "./floorFootingConcrete";
import { floorFootingConcreteInputSchema, type FloorFootingConcreteInput } from "./floorFootingSchema";
import type { FloorPostReview } from "./floorPostChecks";
import type { Project } from "./model";

const directionLabels = { travel: "Along footing width", across: "Along footing length" };
const pedestalLabels = { pedestalTravelIn: "Concrete pedestal dimension along footing width (in)",
  pedestalAcrossIn: "Concrete pedestal dimension along footing length (in)" };

export function FloorFootingConcreteForm({ review, onSave, initialInput, preview, submitLabel = "Save concrete footing comparison", allowRemove = true }: {
  review: ReturnType<typeof reviewFloorFootingConcrete>;
  onSave: (input: FloorFootingConcreteInput | null) => void;
  initialInput?: FloorFootingConcreteInput;
  preview?: (input: FloorFootingConcreteInput) => string[];
  submitLabel?: string;
  allowRemove?: boolean;
}) {
  const { evidence, signature } = review;
  const [draft, setDraft] = useState(() => concreteFormDefaults(initialInput ?? evidence));
  const [confirmed, setConfirmed] = useState(false);
  const parsed = floorFootingConcreteInputSchema.safeParse({ ...concreteFormInput(draft), confirmed: true });
  const previewLines = signature && parsed.success ? preview?.(parsed.data) : undefined;
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (signature && confirmed && parsed.success) onSave(parsed.data);
  }}>
    {signature && <>
      <ConcretePadFields value={draft} directionLabels={directionLabels} pedestalLabels={pedestalLabels}
        onChange={(value) => { setDraft(value); setConfirmed(false); }} />
      {previewLines && <ul aria-label="Trial reinforced concrete comparison">
        {previewLines.map((line) => <li key={line}>{line}</li>)}
      </ul>}
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>This normalweight square pad serves one centered pedestal that supports the full bearing footprint. The detail uses uncoated Grade 60 bottom bars with 3 in cover. The reactions are service dead and ordinary floor live load, with other permanent load centered.</span>
      </label>
      <button type="submit" className="button secondary" disabled={!confirmed || !parsed.success}>{submitLabel}</button>
    </>}
    {allowRemove && evidence && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove concrete footing comparison</button>}
  </form>;
}

export function FloorFootingConcretePanel({ project, post, onChange }: {
  project: Project;
  post: FloorPostReview;
  onChange?: (project: Project) => void;
}) {
  const review = reviewFloorFootingConcrete(project, post);
  return <details id={`floor-post-connection-${post.id}/footing-concrete`} className="field-section">
    <summary>Check reinforced concrete footing</summary>
    <p>{floorFootingConcreteScope}</p>
    <ul aria-label="Concrete footing comparison">
      {floorFootingConcreteLines(review).map((line) => <li key={line}>{line}</li>)}
    </ul>
    {onChange && (review.signature || review.evidence) && <FloorFootingConcreteForm key={JSON.stringify([review.signature, review.evidence])}
      review={review} onSave={(input) => onChange(saveFloorFootingConcrete(project, post, input))} />}
    <p><a href={floorFootingConcreteSource}>ACI 318-19 structural concrete reference</a></p>
  </details>;
}
