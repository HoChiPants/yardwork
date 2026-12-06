import { useState } from "react";
import { floorPostTensionInputSchema, type FloorPostTensionInput } from "./floorPostConnectionSchema";
import { floorPostUpliftLines, floorPostUpliftScope, type FloorPostUpliftReview } from "./floorPostUplift";
import { woodNetTensionSource } from "./woodNetTension";

function PostTensionEvidenceForm({ review, onSave }: {
  review: FloorPostUpliftReview; onSave: (input: FloorPostTensionInput | null) => void;
}) {
  const { evidence, grossArea } = review;
  const canRecord = "signature" in review && !!review.signature;
  const [netArea, setNetArea] = useState(evidence?.netAreaIn2.toString() ?? "");
  const [tension, setTension] = useState(evidence?.adjustedFtPsi.toString() ?? "");
  const [source, setSource] = useState(evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(!!evidence && review.status !== "stale");
  const input = floorPostTensionInputSchema.safeParse({
    netAreaIn2: Number(netArea), adjustedFtPsi: Number(tension), source, centeredAndRestrained: confirmed,
  });
  const valid = input.success && !!grossArea && input.data.netAreaIn2 <= grossArea;
  return <form onSubmit={(event) => {
      event.preventDefault();
      if (canRecord && valid && input.success) onSave(input.data);
    }}>
      {canRecord && <>
        <label className="field">Least net post area (in²)
          <input required type="number" step="any" min="0" max={grossArea} value={netArea}
            onChange={(event) => { setNetArea(event.target.value); setConfirmed(false); }} />
        </label>
        <p>Gross modeled area is {Number(grossArea?.toFixed(3))} in². Account for fastener bores and other section losses.</p>
        <label className="field">Adjusted tension parallel to grain (psi)
          <input required type="number" step="any" min="0" value={tension}
            onChange={(event) => { setTension(event.target.value); setConfirmed(false); }} />
        </label>
        <label className="field">Post tension design source
          <input maxLength={500} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} />
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          The documented net section and adjusted value apply to the installed post. The connected load path holds the modeled seats with negligible movement.
        </label>
        <button className="button secondary" disabled={!valid}>Save post tension comparison</button>
      </>}
      {evidence && <button className="text-button" type="button" onClick={() => onSave(null)}>Remove post tension record</button>}
  </form>;
}

export function FloorPostUpliftPanel({ review, reviewId, onSave }: {
  review: FloorPostUpliftReview; reviewId: string; onSave?: (input: FloorPostTensionInput | null) => void;
}) {
  const signature = "signature" in review ? review.signature : undefined;
  return <details id={`floor-post-connection-${reviewId}/tension`} className="field-section">
    <summary>Check post tension and uplift path</summary>
    <p>{floorPostUpliftScope}</p>
    <ul aria-label="Post tension comparison">
      {floorPostUpliftLines(review).map((line) => <li key={line}>{line}</li>)}
    </ul>
    {onSave && (signature || review.evidence) && <PostTensionEvidenceForm key={JSON.stringify([signature, review.evidence])}
      review={review} onSave={onSave} />}
    <p><a href={woodNetTensionSource}>AWC wood tension design reference</a></p>
  </details>;
}
