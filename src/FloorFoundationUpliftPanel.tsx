import { useState } from "react";
import { floorFootingSource } from "./floorFootingChecks";
import { floorFoundationUpliftLines, floorFoundationUpliftScope, reviewFloorFoundationUplift, saveFloorFoundationUplift } from "./floorFoundationUplift";
import { floorFoundationUpliftInputSchema } from "./floorFoundationUpliftSchema";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import type { Project } from "./model";

const weightFields = [
  ["widthIn", "Solid footing width (in)"],
  ["lengthIn", "Solid footing length (in)"],
  ["thicknessIn", "Solid footing thickness (in)"],
  ["effectivePcf", "Effective concrete unit weight (pcf)"],
  ["weightFactor", "Resisting weight factor"],
] as const;

export function FloorFoundationUpliftPanel({ project, reviewId, base, onChange }: {
  project: Project;
  reviewId: string;
  base: FloorPostConnectionReview;
  onChange?: (project: Project) => void;
}) {
  const review = reviewFloorFoundationUplift(project, base);
  return <details id={`floor-post-connection-${reviewId}/foundation`} className="field-section">
    <summary>Foundation uplift resistance</summary>
    <p>{floorFoundationUpliftScope}</p>
    <ul aria-label="Foundation uplift comparison">{floorFoundationUpliftLines(review).map((line) => <li key={line}>{line}</li>)}</ul>
    {onChange && (review.canRecord || review.evidence) &&
      <FoundationEvidenceForm key={JSON.stringify([base.signature, review.evidence])} project={project} base={base} review={review}
        onChange={onChange} />}
    <p><a href={floorFootingSource}>2021 IRC R401.2 foundation reference</a></p>
  </details>;
}

function FoundationEvidenceForm({ project, base, review, onChange }: {
  project: Project;
  base: FloorPostConnectionReview;
  review: ReturnType<typeof reviewFloorFoundationUplift>;
  onChange: (project: Project) => void;
}) {
  const { evidence, canRecord, weightHold } = review;
  const saved = evidence?.resistance;
  const pad = project.floorFootingEvidence?.find(({ postId }) => postId === base.postId);
  const [method, setMethod] = useState(saved?.method ?? (weightHold ? "documented-resistance" : "footing-weight"));
  const [source, setSource] = useState(evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [designDemand, setDesignDemand] = useState(evidence?.designDemandLbf ? String(evidence.designDemandLbf) : "");
  const [allowance, setAllowance] = useState(saved?.method === "documented-resistance" ? String(saved.allowableLbf) : "");
  const [weight, setWeight] = useState(() => Object.fromEntries(weightFields.map(([key]) => {
    const stored = saved?.method === "footing-weight" ? saved[key] : undefined;
    const dimension = key === "widthIn" || key === "lengthIn" || key === "thicknessIn" ? pad?.[key] : undefined;
    return [key, String(stored ?? dimension ?? "")];
  })));
  const usingWeight = method === "footing-weight";
  const input = floorFoundationUpliftInputSchema.safeParse({
    source, designDemandLbf: Number(designDemand),
    resistance: usingWeight ? { method, ...Object.fromEntries(weightFields.map(([key]) => [key, Number(weight[key])])) }
      : { method, allowableLbf: Number(allowance) },
  });
  const ready = canRecord && confirmed && input.success && !(usingWeight && weightHold);
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (ready && input.success) onChange(saveFloorFoundationUplift(project, base, input.data));
  }}>
    {canRecord && <>
      <label className="field">How does the foundation resist uplift?
        <select value={method} onChange={(event) => { setMethod(event.target.value as typeof method); setConfirmed(false); }}>
          <option value="footing-weight" disabled={!!weightHold}>Weight of a solid concrete footing</option>
          <option value="documented-resistance">Documented foundation system</option>
        </select>
      </label>
      {weightHold && <p>{weightHold}</p>}
      {usingWeight ? <>
        {weightFields.map(([key, label]) => <label key={key} className="field">{label}
          <input type="number" required step="any" min={0} max={key === "weightFactor" ? 1 : undefined} value={weight[key]}
            onChange={(event) => { setWeight({ ...weight, [key]: event.target.value }); setConfirmed(false); }} />
        </label>)}
        <p>Use the effective unit weight and the resisting fraction specified by the design source, including applicable groundwater and load combinations.</p>
      </> : <label className="field">Allowable foundation uplift resistance (lbf)
        <input type="number" required step="any" min={0} value={allowance}
          onChange={(event) => { setAllowance(event.target.value); setConfirmed(false); }} />
      </label>}
      <label className="field">Documented foundation uplift demand, if applicable (lbf)
        <input type="number" step="any" min={0} value={designDemand}
          onChange={(event) => { setDesignDemand(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="field">Foundation uplift design source
        <input required maxLength={400} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>{usingWeight
          ? "The source confirms centered axial uplift, a direct attachment to this isolated pad serving one post, and the effective weight for the applicable load cases."
          : "The source covers resistance through this foundation into the ground, including the applicable loads and any concurrent lateral force or moment."}</span>
      </label>
      <button type="submit" className="button secondary" disabled={!ready}>Save foundation uplift comparison</button>
    </>}
    {evidence && <button type="button" className="text-button" onClick={() =>
      onChange(saveFloorFoundationUplift(project, base, null))}>Remove foundation uplift record</button>}
  </form>;
}
