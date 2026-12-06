import { useMemo, useState } from "react";
import { floorBeamDeflectionSource } from "./floorBeamChecks";
import { floorJoistDesignLines, floorJoistDesignScope, floorJoistDesignSource, reviewFloorJoistDesigns, type FloorJoistDesignReview } from "./floorJoistDesign";
import { floorJoistDesignInputSchema, type FloorJoistDesignInput } from "./floorJoistDesignSchema";
import { floorJoistSeatConflicts } from "./floorJoistSeatChecks";
import type { Project } from "./model";
import { subfloorJoistReviews, type SubfloorJoistReview } from "./subfloorJoists";

const fields = [
  { key: "positiveBendingPsi", label: "Adjusted sagging bending allowable (psi)" },
  { key: "negativeBendingPsi", label: "Adjusted hogging bending allowable (psi)" },
  { key: "shearPsi", label: "Adjusted shear allowable (psi)" },
  { key: "modulusPsi", label: "Adjusted joist modulus E (psi)" },
] as const;

function JoistDesignForm({ review, onSave }: { review: FloorJoistDesignReview; onSave: (input: FloorJoistDesignInput | null) => void }) {
  const { evidence, canRecord } = review;
  const [stock, setStock] = useState(evidence?.stock ?? "");
  const [source, setSource] = useState(evidence?.source ?? "");
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(({ key }) => [key, String(evidence?.[key] ?? "")])));
  const [confirmed, setConfirmed] = useState(false);
  const parsed = floorJoistDesignInputSchema.safeParse({ stock, source,
    ...Object.fromEntries(fields.map(({ key }) => [key, Number(values[key])])) });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (canRecord && confirmed && parsed.success) onSave(parsed.data);
  }}>
    {canRecord && <>
      <label className="field">Joist grade stamp
        <input required maxLength={160} value={stock} onChange={(event) => { setStock(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="field">Joist design values and restraint source
        <input required maxLength={400} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} />
      </label>
      {fields.map(({ key, label }) => <label className="field" key={key}>{label}
        <input required type="number" min={0.01} step="any" value={values[key]} onChange={(event) => {
          setValues({ ...values, [key]: event.target.value });
          setConfirmed(false);
        }} />
      </label>)}
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>These adjusted values apply to this joist’s moisture, load duration and restraint for all checked patterns, including dead load alone and the applicable compression edges.</span>
      </label>
      <button type="submit" className="button secondary" disabled={!confirmed || !parsed.success}>Save joist design values</button>
    </>}
    {evidence && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove joist design values</button>}
  </form>;
}

export function FloorJoistDesignPanel({ project, review, initialId, onSave }: {
  project: Project; review: SubfloorJoistReview; initialId?: string;
  onSave: (panelId: string, joistId: string, input: FloorJoistDesignInput | null) => void;
}) {
  const conflicts = useMemo(() => floorJoistSeatConflicts((project.subfloorJoistPlans?.length ?? 0) > 1
    ? subfloorJoistReviews(project) : []), [project]);
  const designs = useMemo(() => reviewFloorJoistDesigns(project, review, conflicts), [project, review, conflicts]);
  const [selected, setSelected] = useState(initialId);
  const design = designs.find(({ joistId }) => joistId === selected) ?? designs.find(({ status }) => status === "exceeded")
    ?? designs.find(({ continuous }) => continuous) ?? designs[0];
  if (!design) return null;
  return <details className="field-section" data-joist-design>
    <summary>Check joist strength and deflection</summary>
    <p>{floorJoistDesignScope}</p>
    <label className="field">Joist to check
      <select value={design.joistId} onChange={(event) => setSelected(event.target.value)}>
        {designs.map(({ joistId, title }) => <option key={joistId} value={joistId}>{title}</option>)}
      </select>
    </label>
    <ul aria-label="Joist strength and deflection comparison">
      {floorJoistDesignLines(design).map((line) => <li key={line}>{line}</li>)}
    </ul>
    <JoistDesignForm review={design} key={`${design.joistId}/${JSON.stringify(design.evidence ?? null)}`}
      onSave={(input) => onSave(review.panelId, design.joistId, input)} />
    <p><a href={floorJoistDesignSource}>AWC joist stability reference</a>{" · "}
      <a href={floorBeamDeflectionSource}>2021 IRC floor deflection reference</a></p>
  </details>;
}
