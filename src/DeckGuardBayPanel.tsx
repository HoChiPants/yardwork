import { useMemo, useState } from "react";
import { deckGuardParts } from "./deckGuardChecks";
import { equalGuardSpacing, guardBayMembers, guardDimension, suggestedGuardBay } from "./deckGuardBayGeometry";
import { guardBayInputSchema, type GuardBayInput } from "./deckGuardBaySchema";
import { deckGuardBuildingPlanning, evaluateGuardBay, guardBayReviewLines, guardBayScope, reviewGuardBay } from "./deckGuardBayReview";
import type { Piece, Project } from "./model";
import { partLabel } from "./partLabels";

export function DeckGuardBayPanel({ project, initial, focused, onSave }: {
  project: Project;
  initial?: string;
  focused: boolean;
  onSave?: (topId: string, input: GuardBayInput | null) => void;
}) {
  const parts = useMemo(() => deckGuardParts(project), [project]);
  const [topId, selectTop] = useState(initial ?? project.deckGuardBays?.[0]?.topId ?? "");
  const review = topId ? reviewGuardBay(project, topId) : undefined;
  if (!focused && !project.deckGuardBays?.length && (parts.posts.length < 2 || parts.framing.length < 2)) return null;
  return <details id="deck-guard-bay-review" className="field-section" open={focused || undefined}>
    <summary>Check deck guard rail and infill</summary>
    <p>{guardBayScope}</p>
    <MemberField label="Top rail" project={project} options={parts.framing} value={topId} onChange={selectTop} />
    {review && <ul aria-label="Saved guard bay review">{guardBayReviewLines(review).map((line, index) => <li key={index}>{line}</li>)}</ul>}
    {topId && onSave && parts.framing.some(({ id }) => id === topId) && <BayForm key={JSON.stringify([topId, review?.evidence, review?.status])}
      project={project} parts={parts} topId={topId} saved={review?.evidence} onSave={(input) => onSave(topId, input)} />}
    {review?.evidence && onSave && <button type="button" className="text-button" onClick={() => onSave(topId, null)}>Remove guard bay record</button>}
    <p><a href={deckGuardBuildingPlanning}>2021 IRC Table R301.5 and R312</a></p>
  </details>;
}

function MemberField({ project, label, options, value, onChange }: {
  project: Project; label: string; options: Piece[]; value: string; onChange: (id: string) => void;
}) {
  return <label className="field">{label}<select value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">Choose a modeled member</option>
    {value && !options.some(({ id }) => id === value) && <option value={value}>{partLabel(project, value)} · restore or replace member</option>}
    {options.map(({ id, name }) => <option key={id} value={id}>{partLabel(project, id)} · {name}</option>)}
  </select></label>;
}

const capacityFields = {
  maxSpanIn: "Maximum documented clear span (in)",
  outwardLbf: "Documented rail outward allowable (lbf)",
  downwardLbf: "Documented rail downward allowable (lbf)",
  infillLbf: "Documented normal infill allowable over 1 ft² (lbf)",
};
type CapacityField = keyof typeof capacityFields;

function BayForm({ project, parts, topId, saved, onSave }: {
  project: Project; parts: ReturnType<typeof deckGuardParts>; topId: string; saved?: GuardBayInput; onSave: (input: GuardBayInput) => void;
}) {
  const suggestion = useMemo(() => suggestedGuardBay(project, topId), [project, topId]);
  const initial = saved ?? suggestion;
  const [bottomId, setBottom] = useState(initial?.bottomId ?? "");
  const [deckingId, setDecking] = useState(initial?.deckingId ?? "");
  const [postIds, setPosts] = useState<[string, string]>(initial?.postIds ?? ["", ""]);
  const [balusterIds, setBalusters] = useState(saved?.balusterIds ?? []);
  const [designWidth, setDesignWidth] = useState("");
  const [recordCapacity, setRecordCapacity] = useState(Boolean(saved?.capacity));
  const [confirmed, setConfirmed] = useState(false);
  const [source, setSource] = useState(saved?.capacity?.source ?? "");
  const [detail, setDetail] = useState(saved?.capacity?.detail ?? "");
  const [allowables, setAllowables] = useState<Partial<Record<CapacityField, string>>>(() => Object.fromEntries(
    Object.keys(capacityFields).map((field) => [field, saved?.capacity ? String(saved.capacity[field as CapacityField]) : ""]),
  ));
  const layout = { topId, bottomId, deckingId, postIds };
  const members = useMemo(() => guardBayMembers(project, { topId, bottomId, deckingId, postIds }), [project, topId, bottomId, deckingId, postIds]);
  const geometryInput = guardBayInputSchema.safeParse({ ...layout, balusterIds });
  const capacity = { source, detail, ...Object.fromEntries(Object.entries(allowables).map(([field, value]) => [field, value.trim() ? Number(value) : undefined])) };
  const checked = guardBayInputSchema.safeParse({ ...layout, balusterIds, ...(recordCapacity && { capacity }) });
  const preview = geometryInput.success ? evaluateGuardBay(project, checked.success ? checked.data : geometryInput.data) : undefined;
  const geometry = preview?.geometry;
  const width = designWidth ? Number(designWidth) : geometry?.commonBalusterWidthIn;
  const spacing = width && geometry?.spanIn ? equalGuardSpacing(geometry.spanIn, width) : undefined;
  const selectBalusters = (ids: string[]) => { setBalusters(ids); setConfirmed(false); };

  return <form onChange={() => setConfirmed(false)} onSubmit={(event) => {
    event.preventDefault();
    if (checked.success && (!recordCapacity || confirmed)) {
      onSave(checked.data);
      setConfirmed(false);
    }
  }}>
    {!saved && suggestion && <p>The rail contacts suggest these members. Confirm the bay and its finished walking surface.</p>}
    <MemberField label="Lower rail" project={project} options={parts.framing.filter(({ id }) => id !== topId)} value={bottomId} onChange={setBottom} />
    <MemberField label="Finished walking surface" project={project} options={parts.level.filter(({ id }) => id !== topId && id !== bottomId)} value={deckingId} onChange={setDecking} />
    <MemberField label="First guard post" project={project} options={parts.posts} value={postIds[0]} onChange={(id) => setPosts([id, postIds[1]])} />
    <MemberField label="Second guard post" project={project} options={parts.posts.filter(({ id }) => id !== postIds[0])} value={postIds[1]} onChange={(id) => setPosts([postIds[0], id])} />
    {"error" in members && <p>{members.error}</p>}
    {members.candidates.length > 0 && <fieldset>
      <legend>Balusters used to limit the opening</legend>
      <button type="button" className="text-button" disabled={members.candidates.length > 160}
        onClick={() => selectBalusters(members.candidates.map(({ piece }) => piece.id))}>Use all modeled balusters</button>
      {members.candidates.map(({ piece }) => <label className="check-label" key={piece.id}>
        <input type="checkbox" checked={balusterIds.includes(piece.id)} onChange={(event) => selectBalusters(event.target.checked
          ? [...balusterIds, piece.id] : balusterIds.filter((id) => id !== piece.id))} /> {partLabel(project, piece.id)} · {piece.name}
      </label>)}
    </fieldset>}
    {balusterIds.filter((id) => !members.candidates.some(({ piece }) => piece.id === id)).map((id) => <p key={id}>
      {partLabel(project, id)} needs a replacement or repositioning. <button type="button" className="text-button"
        onClick={() => selectBalusters(balusterIds.filter((existing) => existing !== id))}>Remove from this comparison</button>
    </p>)}
    {geometry?.spanIn !== undefined && <>
      <label className="field">Baluster width for spacing layout (in)
        <input type="number" min="0.01" step="any" value={designWidth} placeholder={width?.toString()} onChange={(event) => setDesignWidth(event.target.value)} />
      </label>
      {spacing && <p aria-label="Equal baluster spacing">{spacing.count} balusters at {guardDimension(geometry.balusterCutLengthIn)} in cut length leave {guardDimension(spacing.gapIn)} in equal clear gaps at a 3¾ in layout target.
        {spacing.centersIn.length > 0 && <> Mark centers {spacing.centersIn.map(guardDimension).join(", ")} in from the first post face.</>}</p>}
    </>}
    <label className="check-label"><input type="checkbox" checked={recordCapacity} onChange={(event) => setRecordCapacity(event.target.checked)} /> Record documented rail and infill capacities</label>
    {recordCapacity && <fieldset>
      <legend>Assembly load evidence</legend>
      <p>Use a detail that covers the modeled wood, rail-to-post and infill fasteners, post spacing and load directions.</p>
      {(Object.keys(capacityFields) as CapacityField[]).map((field) => <label key={field} className="field">{capacityFields[field]}
        <input type="number" min="0.01" step="any" required value={allowables[field] ?? ""}
          onChange={(event) => setAllowables({ ...allowables, [field]: event.target.value })} />
      </label>)}
      <label className="field">Fastening detail<input required maxLength={400} value={detail} onChange={(event) => setDetail(event.target.value)} /></label>
      <label className="field">Assembly source and revision<input required maxLength={400} value={source} onChange={(event) => setSource(event.target.value)} /></label>
      <label className="check-label"><input type="checkbox" checked={confirmed} onChange={(event) => { event.stopPropagation(); setConfirmed(event.target.checked); }} />
        The documented assembly matches these parts, their fastening, and the specified load application.
      </label>
    </fieldset>}
    {preview && <ul aria-label="Guard bay preview">
      {[...preview.comparisons, ...preview.issues, ...preview.missing].map((line, index) => <li key={index}>{line}</li>)}
    </ul>}
    <button type="submit" className="button secondary" disabled={!checked.success || (recordCapacity && !confirmed)}>Save guard bay review</button>
  </form>;
}
