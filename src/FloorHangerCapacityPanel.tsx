import { useMemo, useState } from "react";
import type { floorBaseConnections } from "./floorBaseConnections";
import {
  floorHangerCapacityText, floorHangerEndKey, floorHangerOptionLine, floorHangerReportIssue, floorHangerScheduleOptions, reviewFloorHangerPlan,
} from "./floorHangerPlans";
import { floorHangerDownloadReference, floorHangerInstallation, floorHangerSchedule, floorHangers } from "./floorHangerReference";
import {
  floorHangerCapacityInputSchema, type FloorHangerCapacityInput, type FloorHangerPlan,
} from "./floorHangerSchema";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { subfloorHangerLoadChecks, subfloorJoistReviews } from "./subfloorJoists";

type ReviewedEnd = ReturnType<typeof reviewFloorHangerPlan>[number];
type SaveCapacity = (pair: string, detail: FloorHangerCapacityInput | null) => void;

function CapacityForm({ row, plan, onSave }: {
  row: ReviewedEnd;
  plan: FloorHangerPlan;
  onSave: (detail: FloorHangerCapacityInput | null) => void;
}) {
  const saved = row.end.capacity?.detail;
  const reportIssue = row.joint ? floorHangerReportIssue(row.joint) : "Review the modeled joist and header.";
  const [source, setSource] = useState<FloorHangerCapacityInput["source"]>(saved?.source ?? "project-detail");
  const [basis, setBasis] = useState(saved?.basis ?? "");
  const [allowable, setAllowable] = useState(saved?.source === "project-detail" ? String(saved.allowableLbf) : "");
  const [confirmed, setConfirmed] = useState(false);
  const selected = floorHangers[plan.productId];
  const schedule = floorHangerSchedule(plan.productId, plan.headerFastener);
  const draft = floorHangerCapacityInputSchema.safeParse(source === "project-detail"
    ? { source, basis, confirmed, allowableLbf: Number(allowable) } : { source, basis, confirmed });
  const canSave = !row.issue && draft.success && !(source === "esr-3096-table-20" && reportIssue);
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (canSave) onSave(draft.data);
  }}>
    <p className="small-note">{floorHangerCapacityText(row.capacity)}</p>
    {row.issue ? <p className="small-note">Restore the modeled fit to record a new capacity.</p> : <>
      <label className="field">Capacity source
        <select value={source} onChange={(event) => {
          setSource(event.target.value as FloorHangerCapacityInput["source"]);
          setConfirmed(false);
        }}>
          <option value="project-detail">Manufacturer or project design detail</option>
          <option value="esr-3096-table-20" disabled={!!reportIssue}>ESR-3096 Table 20 · normal duration</option>
        </select>
      </label>
      {reportIssue && <p className="small-note">{reportIssue}</p>}
      {source === "project-detail" ? <label className="field">Allowable downward load (lbf)
        <input type="number" required min="0.01" max="100000" step="any" value={allowable}
          onChange={(event) => { setAllowable(event.target.value); setConfirmed(false); }} />
      </label> : <p className="small-note">Table 20 uses {schedule.allowableLbf} lbf for {selected.model} with {schedule.header.model} header screws under the applicable normal-duration load case.
        Confirm dry, untreated sawn wood with specific gravity at least 0.50, moisture at most 19%, and sustained temperature at most 100°F.</p>}
      <label className="field">Capacity basis
        <input required maxLength={400} value={basis} onChange={(event) => { setBasis(event.target.value); setConfirmed(false); }}
          placeholder="Dated report or design detail and applicable wood and backing conditions" />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>The source covers this {selected.model}, this wood and backing, and the planned {schedule.rimScrews} {schedule.header.model} header screws and {schedule.joistScrews} SD9212 screws driven at 45° through the joist into the header for normal-duration gravity loading.</span>
      </label>
      <button type="submit" className="button secondary" disabled={!canSave}>Save hanger capacity</button>
    </>}
    {saved && <button className="text-button" type="button" onClick={() => onSave(null)}>Remove capacity evidence</button>}
  </form>;
}

export function FloorHangerCapacityPanel({ project, base, plan, onSave, focusPair }: {
  project: Project;
  base: ReturnType<typeof floorBaseConnections>[number];
  plan: FloorHangerPlan;
  onSave: SaveCapacity;
  focusPair?: readonly [string, string];
}) {
  const rows = useMemo(() => reviewFloorHangerPlan(base, plan), [base, plan]);
  const focused = plan.ends.find(({ joistId, rimId }) => focusPair?.includes(joistId) && focusPair.includes(rimId));
  const [pair, setPair] = useState(floorHangerEndKey(focused ?? plan.ends[0]));
  const loadRows = useMemo(() => project.subfloorJoistPlans?.some(({ load }) => load)
    ? subfloorJoistReviews(project).flatMap((review) =>
      subfloorHangerLoadChecks(review).map((check) => ({ ...check, panelId: review.panelId })))
    : [], [project]);
  const chosen = rows.find(({ end }) => floorHangerEndKey(end) === pair) ?? rows[0];
  const key = floorHangerEndKey(chosen.end);
  const comparisons = loadRows.filter((row) => floorHangerEndKey(row) === key);
  const normal = comparisons.filter(({ tableComparable }) => tableComparable);
  const options = chosen.joint ? floorHangerScheduleOptions(base, chosen.joint, plan) : [];
  return <details className="field-section" open={!!focused || undefined}>
    <summary>Check hanger capacity</summary>
    <p className="small-note">Compare the reaction for a saved joist load case with the allowance for the exact planned end. Review joist strength, header strength and the load path below separately.</p>
    <label className="field">Saved hanger end
      <select value={key} onChange={(event) => setPair(event.target.value)}>
        {rows.map(({ end, joint }) => <option key={floorHangerEndKey(end)} value={floorHangerEndKey(end)}>
          {partLabel(project, end.joistId)} to {partLabel(project, end.rimId)}{joint ? ` · ${joint.side} rim` : ""}
        </option>)}
      </select>
    </label>
    {!!options.length && <>
      <ul aria-label="Listed hanger screw schedules">{options.map((option) => <li key={option.headerFastener}>
        {option.headerFastener === (plan.headerFastener ?? "SD9112") && "Planned schedule · "}
        {floorHangerOptionLine(option, normal.length ? Math.max(...normal.map(({ force }) => force)) : undefined)}
      </li>)}</ul>
      <p className="small-note">Change the header screw schedule under Plan face-mount hangers. Confirm the capacity again after changing it.</p>
    </>}
    <CapacityForm key={JSON.stringify([key, plan.productId, plan.headerFastener, plan.flangeReach, chosen.end.capacity])}
      row={chosen} plan={plan} onSave={(detail) => onSave(key, detail)} />
    {comparisons.length ? <ul aria-label="Hanger load comparisons">{comparisons.map((check) => <li key={check.panelId}>
      {partLabel(project, check.panelId)} load case · {Number(check.force.toFixed(2))} lbf downward. {check.detail}
    </li>)}</ul> : <p className="small-note">Save a joist load case under Subfloor support to calculate the reaction for this end.</p>}
    <p className="small-note"><a href={floorHangerDownloadReference.page} target="_blank" rel="noreferrer">ESR-3096 Table 20</a>{" · "}
      <a href={floorHangerInstallation} target="_blank" rel="noreferrer">Simpson LUS installation</a></p>
  </details>;
}
