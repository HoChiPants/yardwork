import { useState } from "react";
import { aba44Standoff, cpt44Standoff } from "./concretePostBaseReference";
import { floorConcreteBaseGravityLines, floorConcreteBaseGravityScope, reviewFloorConcreteBaseGravity,
  saveFloorConcreteBaseGravity } from "./floorConcreteBaseGravity";
import { floorConcreteBaseGravityInputSchema, type FloorConcreteBaseGravityInput } from "./floorConcreteBaseGravitySchema";
import type { FloorPostReview } from "./floorPostChecks";
import type { Project } from "./model";

const numberFields = [
  { key: "specificGravity", label: "Post specific gravity" },
  { key: "moisturePercent", label: "Highest post moisture content (%)" },
  { key: "temperatureF", label: "Highest sustained post temperature (°F)" },
  { key: "concreteAllowableLbf", label: "Documented concrete compression allowance (lbf)" },
] as const;
const postAllowance = { key: "postAllowableLbf", label: "Documented wood compression allowance at the connection (lbf)" } as const;

function ConcreteBaseGravityForm({ review, onSave }: {
  review: NonNullable<ReturnType<typeof reviewFloorConcreteBaseGravity>>;
  onSave: (input: FloorConcreteBaseGravityInput | null) => void;
}) {
  const { evidence, signature, reference } = review;
  const concealed = reference?.model === "CPT44Z";
  const fields = concealed ? [...numberFields, postAllowance] : numberFields;
  const previous = (evidence?.model ?? "ABA44") === reference?.model ? evidence : undefined;
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...Object.fromEntries(numberFields.map(({ key }) => [key, String(previous?.[key] ?? "")])),
    postAllowableLbf: previous?.model === "CPT44Z" ? String(previous.postAllowableLbf) : "" }));
  const [source, setSource] = useState(previous?.source ?? "");
  const [duration, setDuration] = useState(String(previous?.durationFactor ?? ""));
  const [confirmed, setConfirmed] = useState(false);
  const parsed = floorConcreteBaseGravityInputSchema.safeParse({ source, durationFactor: concealed ? 1 : Number(duration),
    ...(concealed && { model: "CPT44Z" }), dryServiceAndScheduleConfirmed: confirmed,
    ...Object.fromEntries(fields.map(({ key }) => [key, values[key] === "" ? undefined : Number(values[key])])) });

  return <form onSubmit={(event) => {
    event.preventDefault();
    if (signature && parsed.success) onSave(parsed.data);
  }}>
    {signature && <>
      {fields.map(({ key, label }) => <label className="field" key={key}>{label}
        <input required type="number" step="any" value={values[key]} onChange={(event) => {
          setValues({ ...values, [key]: event.target.value });
          setConfirmed(false);
        }} />
      </label>)}
      {concealed ? <p>Use the unadjusted connector limit at Cᴅ = 1.0. Document the wood allowance at the installed knife plate and dowel holes and the concrete transfer allowance for the same load case.</p>
        : <label className="field">Documented gravity load duration factor
        <select required value={duration} onChange={(event) => { setDuration(event.target.value); setConfirmed(false); }}>
          <option value="">Select applicable Cᴅ</option>
          {[1, 1.15, 1.25].map((factor) => <option key={factor} value={factor}>{factor.toFixed(2)}</option>)}
        </select>
      </label>}
      <label className="field">Concrete transfer and load case source
        <input required maxLength={400} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>{concealed
          ? "This is a centered compression-only ASD case. The post is top-supported and laterally braced. The cited wood and concrete design covers the fully seated CPT44Z with the specified dry-service fasteners, anchors and washers."
          : "This is a centered compression-only ASD case. The concrete design covers transfer from the fully seated ABA44, and the dry-service installation uses six SD9112 screws and the specified ½ in anchor and plate washer."}</span>
      </label>
      <button type="submit" className="button secondary" disabled={!parsed.success}>Save concrete compression comparison</button>
    </>}
    {evidence && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove concrete compression comparison</button>}
  </form>;
}

export function FloorConcreteBaseGravityPanel({ project, post, onChange }: {
  project: Project;
  post: FloorPostReview;
  onChange?: (project: Project) => void;
}) {
  const review = reviewFloorConcreteBaseGravity(project, post);
  if (!review) return null;
  const concealed = review.reference?.model === "CPT44Z";
  return <details id={`floor-post-connection-${post.id}/base-gravity`} className="field-section">
    <summary>Check concrete post base compression</summary>
    <p>{floorConcreteBaseGravityScope}</p>
    <ul aria-label="Concrete post base compression comparison">
      {floorConcreteBaseGravityLines(review).map((line) => <li key={line}>{line}</li>)}
    </ul>
    {onChange && (review.signature || review.evidence) && <ConcreteBaseGravityForm key={JSON.stringify([review.signature, review.evidence])}
      review={review} onSave={(input) => onChange(saveFloorConcreteBaseGravity(project, post, input))} />}
    <p>{concealed ? <a href={cpt44Standoff.evaluationReport}>ICC-ES {cpt44Standoff.compressionReport}</a>
      : <a href={aba44Standoff.source}>ICC-ES ESR-3096, Table 16</a>}</p>
  </details>;
}
