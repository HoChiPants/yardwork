import { useMemo, useState } from "react";
import type { WoodSeatBearingInput } from "./floorBeamSchema";
import { floorHangerDownloadReference } from "./floorHangerReference";
import { floorJoistCaseMemberKey, floorJoistSeatConflicts, floorJoistSeatReviewLines, floorJoistSeatScope, floorJoistSeatSource, reviewFloorJoistSeats } from "./floorJoistSeatChecks";
import { floorJoistUpliftInputSchema, type FloorJoistUpliftInput } from "./floorJoistSeatSchema";
import { floorJoistHangerUpliftScope, floorJoistUpliftLines, floorJoistUpliftScope, type FloorJoistUpliftReview } from "./floorJoistUplift";
import { floorServiceCaseKey } from "./floorReceiverLoads";
import type { Project } from "./model";
import { subfloorJoistReviews, type SubfloorJoistReview } from "./subfloorJoists";
import { WoodSeatEvidenceForm } from "./WoodSeatEvidenceForm";

function UpliftTieForm({ tie, onSave, conflict }: {
  tie: FloorJoistUpliftReview; onSave: (input: FloorJoistUpliftInput | null) => void; conflict: boolean;
}) {
  const [allowable, setAllowable] = useState(String(tie.evidence?.allowableLbf ?? ""));
  const [downward, setDownward] = useState(String(tie.evidence?.hangerDownwardLbf ?? ""));
  const [source, setSource] = useState(tie.evidence?.source ?? "");
  const [engagesAtSeat, setEngagesAtSeat] = useState(!!tie.evidence && tie.state !== "stale");
  const needsDownward = tie.hanger && tie.hanger.downwardDemandLbf > 0.00001;
  const draft = floorJoistUpliftInputSchema.safeParse({ allowableLbf: Number(allowable), source, engagesAtSeat,
    ...(needsDownward && { hangerDownwardLbf: Number(downward) }) });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (tie.signature && draft.success && !conflict) onSave(draft.data);
  }}>
    <fieldset>
      <legend>{tie.hanger ? "Hanger load reversal" : "Joist uplift tie"}</legend>
      <p>{tie.hanger ? floorJoistHangerUpliftScope : floorJoistUpliftScope}</p>
      {tie.hanger && <p><a href={floorHangerDownloadReference.page}>ICC-ES ESR-3096 Table 20</a> lists LUS uplift ratings
        for C<sub>D</sub> = 1.6. Use a documented allowance for the modeled load duration.</p>}
      <ul aria-label="Joist uplift comparison">{floorJoistUpliftLines(tie).map((line) => <li key={line}>{line}</li>)}</ul>
      {tie.signature && <>
        <label className="field">Adjusted uplift allowable (lbf)
          <input type="number" min="0" step="any" value={allowable}
            onChange={(event) => { setAllowable(event.target.value); setEngagesAtSeat(false); }} />
        </label>
        {needsDownward && <label className="field">Adjusted downward allowable (lbf)
          <input type="number" min="0" step="any" value={downward}
            onChange={(event) => { setDownward(event.target.value); setEngagesAtSeat(false); }} />
        </label>}
        <label className="field">{tie.hanger ? "Hanger attachment and allowable source" : "Tie detail and allowable source"}
          <input maxLength={500} value={source} onChange={(event) => { setSource(event.target.value); setEngagesAtSeat(false); }} />
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={engagesAtSeat} onChange={(event) => setEngagesAtSeat(event.target.checked)} />
          {tie.hanger ? "The source covers each loaded direction, actual load duration, and the complete installed hanger and wood. The hanger restrains uplift with negligible movement."
            : "The documented tie resists uplift at this seat with negligible movement."}
        </label>
        <button className="button secondary" disabled={!draft.success || conflict}>{tie.hanger ? "Save hanger reversal check" : "Save joist uplift tie"}</button>
      </>}
      {tie.evidence && <button className="text-button" type="button" onClick={() => onSave(null)}>
        {tie.hanger ? "Clear hanger reversal evidence" : "Clear joist uplift tie"}
      </button>}
    </fieldset>
  </form>;
}

export function FloorJoistSeatPanel({ project, review, initialKey, onSave, onSaveUplift }: {
  project: Project;
  review: SubfloorJoistReview;
  initialKey?: string;
  onSave: (panelId: string, key: string, input: WoodSeatBearingInput | null) => void;
  onSaveUplift: (panelId: string, key: string, input: FloorJoistUpliftInput | null) => void;
}) {
  const conflicts = useMemo(() => floorJoistSeatConflicts((project.subfloorJoistPlans?.length ?? 0) > 1
    ? subfloorJoistReviews(project) : []), [project]);
  const seats = useMemo(() => reviewFloorJoistSeats(project, review, conflicts), [project, review, conflicts]);
  const ties = review.rows.flatMap(({ uplift }) => uplift ?? []);
  const hangerEnds = ties.filter(({ hanger }) => hanger);
  const hangerKeys = new Set(hangerEnds.map(({ key }) => key));
  const options = [...seats.filter(({ key }) => !hangerKeys.has(key)), ...hangerEnds];
  const [key, setKey] = useState(initialKey);
  const chosen = options.find((row) => row.key === key) ?? seats.find((row) => row.state === "exceeded" || row.short) ?? options[0];
  if (!chosen) return null;
  const seat = seats.find((row) => row.key === chosen.key);
  const tie = ties.find((row) => row.key === chosen.key);
  const [title, ...lines] = seat ? floorJoistSeatReviewLines(seat) : [];
  const conflictingWidth = review.load && conflicts.has(floorJoistCaseMemberKey(floorServiceCaseKey(review.load), chosen.joistId));
  const within = seats.filter(({ state, short }) => state === "within" && !short).length;
  return <details className="field-section" data-joist-seats>
    <summary>{hangerEnds.length ? "Check joist supports and uplift" : "Check direct joist seats"}</summary>
    {seat && <p>{floorJoistSeatScope} {within} of {seats.length} modeled seats within the recorded comparisons.</p>}
    <label className="field">{hangerEnds.length ? "Joist support end" : "Direct joist seat"}
      <select value={chosen.key} onChange={(e) => setKey(e.target.value)}>
        {options.map((row) => <option key={row.key} value={row.key}>{row.title}</option>)}
      </select>
    </label>
    {seat && <ul aria-label="Joist seat bearing comparison">{lines.map((line) => <li key={line}>{line}</li>)}</ul>}
    {seat && (seat.signature || seat.evidence) && <WoodSeatEvidenceForm key={`${title}/${JSON.stringify(seat.evidence ?? null)}`}
      member="Joist" canRecord={!!seat.signature} evidence={seat.evidence} grain={seat.grain}
      onSave={(input) => onSave(review.panelId, seat.key, input)} />}
    {tie && <UpliftTieForm key={JSON.stringify([tie.key, tie.signature, tie.evidence])}
      tie={tie} conflict={!!conflictingWidth} onSave={(input) => onSaveUplift(review.panelId, chosen.key, input)} />}
    {conflictingWidth && !seat && <p>Saved sheets disagree about the tributary width. Reconcile them before recording a hanger comparison.</p>}
    {seat && <p><a href={floorJoistSeatSource}>AWC joist bearing calculation reference</a></p>}
  </details>;
}
