import { useEffect, useMemo, useState } from "react";
import type { Project } from "./model";
import { fitPartitionFloorNails, floorNailPlanLines, partitionFloorFasteningId, partitionFloorScope, savePartitionFloorNails } from "./partitionFloorFastening";
import { partitionFloorNails, trialFloorNailLayout, type FloorNailLayout } from "./partitionFloorFasteningSchema";
import { partitionIrcSource, type PartitionReview } from "./partitionFraming";

const nailIds = Object.keys(partitionFloorNails) as FloorNailLayout["nail"][];
const settings = [
  ["offsetIn", "Row offset from plate center (in)"], ["edgeIn", "Minimum edge distance (in)"],
  ["endIn", "Maximum setback at either end (in)"], ["minimumSpacingIn", "Minimum nail spacing (in)"],
  ["penetrationIn", "Minimum reach into floor framing (in)"], ["clearanceIn", "Clear height above plate (in)"],
] as const;

export function PartitionFloorFasteningForm({ project, review, onChange, onPreviewBacking }: {
  project: Project; review: PartitionReview; onChange?: (next: Project) => void;
  onPreviewBacking?: (sectionId: string, layout: FloorNailLayout) => void;
}) {
  const saved = review.section.partitionFloorFastening;
  const [draft, setDraft] = useState<FloorNailLayout>(saved?.input ?? trialFloorNailLayout);
  const [basis, setBasis] = useState(saved?.input.basis ?? "");
  useEffect(() => {
    setDraft(saved?.input ?? trialFloorNailLayout);
    setBasis(saved?.input.basis ?? "");
  }, [saved]);
  const [compare, setCompare] = useState(false);
  const selected = useMemo(() => saved && fitPartitionFloorNails(project, review, saved.input), [project, review, saved]);
  const results = useMemo(() => compare ? nailIds.map((nail) => ({ nail, result: fitPartitionFloorNails(project, review, { ...draft, nail }) })) : [],
    [project, review, draft, compare]);
  const fit = results.find(({ nail }) => nail === draft.nail)?.result;
  return <details id={partitionFloorFasteningId(review.section.id)}>
    <summary>Bottom plate to floor fastening</summary>
    <p>{partitionFloorScope} <a href={partitionIrcSource}>Read the fastening schedule</a></p>
    {saved && <ul aria-label="Saved bottom plate fastening plan">
      {selected?.signature === saved.signature ? [...floorNailPlanLines(project, selected, saved.input), `Applicability and access · ${saved.input.basis}`]
        .map((line) => <li key={line}>{line}</li>) : <li>Recheck the saved fastening plan against the current floor and framing.</li>}
    </ul>}
    <form onSubmit={(event) => { event.preventDefault(); setCompare(true); }}>
      <label className="field">Driving sequence
        <select value={draft.sequence} onChange={(event) => setDraft({ ...draft, sequence: event.target.value as FloorNailLayout["sequence"] })}>
          <option value="standing">Wall standing</option>
          <option value="plate-first">Bottom plate before studs</option>
        </select>
      </label>
      <p>Use the entered dimensions to test the row. Replace the trial values with the requirements for your detail before saving.</p>
      {settings.map(([key, label]) => <label className="field" key={key}>{label}
        <input type="number" step="any" value={Number.isNaN(draft[key]) ? "" : draft[key]}
          onChange={(event) => setDraft({ ...draft, [key]: event.target.valueAsNumber })} />
      </label>)}
      <button className="button secondary">Compare floor nail layouts</button>
    </form>
    {!!results.length && <>
      <ul aria-label="Bottom plate nail comparison">{results.map(({ nail, result }) => <li key={nail}>
        <strong>{partitionFloorNails[nail].name} · {partitionFloorNails[nail].spacing} in on center.</strong> {result.detail}
      </li>)}</ul>
      <label className="field">Nail layout to inspect
        <select value={draft.nail} onChange={(event) => setDraft({ ...draft, nail: event.target.value as FloorNailLayout["nail"] })}>
          {nailIds.map((nail) => <option key={nail} value={nail}>{partitionFloorNails[nail].name}</option>)}
        </select>
      </label>
      {fit?.marks && <ul aria-label="Backed bottom plate marks">{floorNailPlanLines(project, fit, draft).map((line) => <li key={line}>{line}</li>)}</ul>}
      {fit?.rowStart && !fit.marks && onPreviewBacking && <button className="button secondary" type="button"
        onClick={() => onPreviewBacking(review.section.id, draft)}>Preview backing blocks</button>}
      {onChange && <label className="field">Floor fastening applicability and access
        <input value={basis} maxLength={500} onChange={(event) => setBasis(event.target.value)} />
      </label>}
      {onChange && <button className="button secondary" type="button" disabled={!fit?.signature || !basis.trim()}
        onClick={() => onChange(savePartitionFloorNails(project, review, { ...draft, basis }))}>Save bottom plate fastening plan</button>}
    </>}
    {onChange && saved && <button className="text-button" type="button" onClick={() => onChange(savePartitionFloorNails(project, review, null))}>Clear bottom plate fastening plan</button>}
  </details>;
}
