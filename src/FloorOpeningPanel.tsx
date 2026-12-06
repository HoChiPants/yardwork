import { useMemo, useState } from "react";
import { floorOpeningCheckId, floorOpeningHold, floorOpeningReviews, floorOpeningScope, floorOpeningSource, floorOpeningStatus,
  type FloorOpeningReview } from "./floorOpeningFraming";
import { floorOpeningJointTransfers, floorOpeningLoadLines, floorOpeningLoadScope, type FloorOpeningTransfer } from "./floorOpeningLoads";
import { floorJoistLoadSource } from "./floorJoistLoads";
import { FloorServiceLoadForm } from "./FloorServiceLoadForm";
import { formatPreciseInches as dim } from "./measurement";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { floorOpeningAllowanceSchema, type FloorOpeningAllowance, type SubfloorJoistLoad } from "./subfloorSchema";

function OpeningAllowanceForm({ transfer, onSave }: {
  transfer: FloorOpeningTransfer;
  onSave: (allowance: FloorOpeningAllowance | null) => void;
}) {
  const [value, setValue] = useState(transfer.recorded?.detail.allowableLbf.toString() ?? "");
  const [basis, setBasis] = useState(transfer.recorded?.detail.basis ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const draft = floorOpeningAllowanceSchema.safeParse({ allowableLbf: Number(value), basis, confirmed });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (draft.success) onSave(draft.data);
  }}>
    <label className="field">Allowable downward load (lbf)
      <input required type="number" min={0.01} max={100000} step="any" value={value} onChange={(event) => {
        setValue(event.target.value);
        setConfirmed(false);
      }} />
    </label>
    <label className="field">Connection capacity source
      <input required maxLength={400} value={basis} placeholder="Dated design detail or applicable manufacturer table" onChange={(event) => {
        setBasis(event.target.value);
        setConfirmed(false);
      }} />
    </label>
    <label className="checkbox-field">
      <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      <span>The detail covers these members or plies, their backing and fasteners, and the normal-duration vertical load case.</span>
    </label>
    <button type="submit" className="button secondary" disabled={!draft.success}>Save joint allowance</button>
    {transfer.recorded && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove joint allowance</button>}
  </form>;
}

function OpeningAllowances({ review, onSave }: {
  review: FloorOpeningReview;
  onSave: (pair: string, joint: string, allowance: FloorOpeningAllowance | null) => void;
}) {
  const jointTransfers = floorOpeningJointTransfers(review.load).filter(({ force, recorded }) => force > 0 || recorded);
  const [selected, setSelected] = useState("");
  const transfer = jointTransfers.find(({ pairKey }) => pairKey === selected) ?? jointTransfers[0];
  if (!transfer?.pairKey || !transfer.jointKey) return null;
  const { pairKey, jointKey } = transfer;
  return <details className="field-section">
    <summary>Record opening joint allowance</summary>
    <p>Use a documented downward allowance for this joint. Confirm normal-duration occupancy loading in the saved load case to compare it.</p>
    <label className="field">Opening load-transfer joint
      <select value={pairKey} onChange={(event) => setSelected(event.target.value)}>
        {jointTransfers.map(({ pairKey, label }) => <option key={pairKey} value={pairKey}>{label}</option>)}
      </select>
    </label>
    <OpeningAllowanceForm key={JSON.stringify([jointKey, transfer.recorded])} transfer={transfer}
      onSave={(allowance) => onSave(pairKey, jointKey, allowance)} />
  </details>;
}

export function FloorOpeningComparison({ review, onPart, onPair }: {
  review: FloorOpeningReview;
  onPart?: (id: string) => void;
  onPair?: (ids: [string, string], title: string) => void;
}) {
  const priority = { conflict: 0, review: 1, matched: 2 };
  const checks = review.checks.filter(({ label, detail }) => !onPair ||
    !review.joints.some((joint) => joint.label === label && joint.detail === detail))
    .sort((a, b) => priority[a.state] - priority[b.state]);
  return <>
    {review.state !== "bay" && <p><strong>{floorOpeningHold}</strong></p>}
    <ul>
      {checks.map(({ label, detail, ids }, i) => <li key={i}>
        <strong>{label}.</strong> {detail}
        {onPart && ids.length === 1 ? <button type="button" className="text-button"
          onClick={() => onPart(ids[0])}>Inspect member</button> : null}
      </li>)}
    </ul>
    {!!review.joints.length && onPair && <ul aria-label="Opening framing connections">
      {review.joints.map(({ from, to, label, detail }, i) => <li key={i}>
        <button type="button" className="text-button" onClick={() => onPair([from, to], label)}>{label}</button>
        <p>{detail}</p>
      </li>)}
    </ul>}
  </>;
}

export function FloorOpeningPanel({ project, onPart, onPair, onLoad, onAllowance }: {
  project: Project;
  onPart?: (id: string) => void;
  onPair?: (ids: [string, string], title: string) => void;
  onLoad?: (review: FloorOpeningReview, load: SubfloorJoistLoad | null) => void;
  onAllowance?: (review: FloorOpeningReview, pair: string, joint: string, allowance: FloorOpeningAllowance | null) => void;
}) {
  const reviews = useMemo(() => floorOpeningReviews(project), [project]);
  if (!reviews.length) return null;
  return <section id="floor-opening-framing" className="workshop-overview" aria-label="Floor opening framing">
    <h2>Floor opening framing</h2>
    <p>{floorOpeningScope} <a href={floorOpeningSource}>R502.10 reference</a></p>
    {reviews.map((review) => <details key={review.id} id={floorOpeningCheckId(review.id)} className="workshop-check-card">
      <summary>{review.title} · {floorOpeningStatus[review.state]}</summary>
      {onPart && <button type="button" className="text-button" onClick={() => onPart(review.panelId)}>
        Inspect sheet {partLabel(project, review.panelId)}
      </button>}
      <FloorOpeningComparison review={review} onPart={onPart} onPair={onPair} />
      {(review.load.saved || review.load.membersKey) && <section className="field-section" aria-label="Opening load transfer">
        <h3>Opening load transfer</h3>
        <p>{floorOpeningLoadScope} <a href={floorJoistLoadSource}>Beam statics reference</a></p>
        {review.load.minimumWidth !== undefined && <p>Modeled tributary width up to {dim(review.load.minimumWidth)}. Confirm the actual loaded strips.</p>}
        {review.load.saved && <ul aria-label="Saved opening load results">
          {floorOpeningLoadLines(review.load).filter((line) => line !== floorOpeningLoadScope)
            .map((line, i) => <li key={i}>{line}</li>)}
        </ul>}
        {onLoad && review.load.membersKey && <FloorServiceLoadForm
          key={JSON.stringify([review.load.cutKey, review.load.membersKey, review.load.saved])}
          opening load={review.load.saved?.load ?? null} onSave={(load) => onLoad(review, load)} />}
        {onLoad && review.load.saved && <button type="button" className="text-button" onClick={() => onLoad(review, null)}>
          Remove opening load case
        </button>}
        {onAllowance && <OpeningAllowances review={review} onSave={(pair, joint, allowance) => onAllowance(review, pair, joint, allowance)} />}
      </section>}
    </details>)}
  </section>;
}
