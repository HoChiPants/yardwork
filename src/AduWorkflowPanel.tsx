import { useId, type ReactNode } from "react";
import { aduGapStatusLabels, reviewAduGaps } from "./aduGaps";
import { aduStatusLabel, aduWorkflowScope, aduWorkflowTitle, reviewAduWorkflow } from "./aduWorkflow";
import { aduGapStatus, type AduGapProgress, type AduMilestoneId, type AduWorkflow } from "./aduWorkflowSchema";
import { aduUtilityScope } from "./aduUtilities";
import { AduUtilitySummary } from "./AduUtilitiesPanel";

type Review = NonNullable<ReturnType<typeof reviewAduWorkflow>>;

export type AduWorkflowView = "milestones" | "utilities" | "gaps";

export function AduWorkflowPanel({ workflow, review, view, onView, utilityPanel, onRevision, onRecord, onReopen, onChecks, onCode, onRoughIn, onSaveGap, onAddGap }: {
  workflow: AduWorkflow;
  review: Review;
  view: AduWorkflowView;
  onView: (view: AduWorkflowView) => void;
  utilityPanel: ReactNode;
  onRevision: (revision: string) => void;
  onRecord: (id: AduMilestoneId, reference: string, basis: string) => void;
  onReopen: (id: AduMilestoneId) => void;
  onChecks: () => void;
  onCode: () => void;
  onRoughIn: () => void;
  onSaveGap: (id: string, progress: AduGapProgress) => void;
  onAddGap: (title: string) => void;
}) {
  const heading = useId();
  const { rows, next, tradeCounts, clashes } = review;
  return <section className="workshop-overview" aria-labelledby={heading}>
    <div className="panel-intro">
      <button type="button" className="text-button" onClick={onChecks}>Back to Checks</button>
      <h2 id={heading}>{aduWorkflowTitle}</h2>
      <p>{aduWorkflowScope}</p>
    </div>
    <div className="project-library-actions" role="group" aria-label="ADU planning views">
      <button type="button" className="button secondary" aria-pressed={view === "milestones"} onClick={() => onView("milestones")}>Milestones</button>
      <button type="button" className="button secondary" aria-pressed={view === "utilities"} onClick={() => onView("utilities")}>Utility connections</button>
      <button type="button" className="button secondary" aria-pressed={view === "gaps"} onClick={() => onView("gaps")}>Missing inputs and materials</button>
    </div>
    {view === "utilities" ? utilityPanel : view === "gaps" ? <AduGapTracker workflow={workflow} workspaceGaps={review.gaps} onSave={onSaveGap} onAdd={onAddGap} /> : <>
    <div className="project-library-actions">
      <button type="button" className="button secondary" onClick={onCode}>Open project code references</button>
      <button type="button" className="button secondary" onClick={onRoughIn}>Open Rough-in</button>
    </div>
    <form key={workflow.drawingRevision} className="field-section" onSubmit={(event) => {
      event.preventDefault();
      onRevision(String(new FormData(event.currentTarget).get("revision")));
    }}>
      <label className="field">Drawing revision
        <input name="revision" defaultValue={workflow.drawingRevision} maxLength={160} placeholder="Plan set date or revision ID" />
      </label>
      <p className="small-note">Update this reference when the drawings change. A change to the drawing set or modeled design reopens affected approvals for review.</p>
      <button type="submit" className="button secondary">Save drawing revision</button>
    </form>
    <p role="status">{rows.filter(({ state }) => state === "recorded").length} of {rows.length} milestones recorded.
      {next && <> Next milestone · {next.title}.</>}</p>
    <ol className="code-review-list">
      {rows.map((row) => <li key={row.id}>
        <details className="field-section" open={next?.id === row.id || undefined}>
          <summary>{row.title} · {aduStatusLabel[row.state]}</summary>
          <p>{row.task}</p>
          {row.id === "utilities" && <button type="button" className="text-button" onClick={() => onView("utilities")}>Review the building connections</button>}
          {row.id === "coordination" && <p className="small-note">
            {tradeCounts.map(({ label, count }) => `${label} ${count}`).join(" · ")} modeled routes or markers with geometry.
            {clashes.length > 0 && <> {clashes.length} modeled findings to resolve in Rough-in.</>}
          </p>}
          <p className="small-note">{row.evidence}</p>
          {row.saved && <p className="small-note" style={{ overflowWrap: "anywhere" }}>
            {row.state === "recorded" ? "Recorded" : "Earlier record"} {row.saved.recordedAt.slice(0, 10)} · {row.saved.reference}
          </p>}
          {row.state === "recorded" && <button type="button" className="text-button" onClick={() => onReopen(row.id)}>Reopen milestone</button>}
          {next?.id === row.id && (row.blocker ? <p className="small-note">{row.blocker}</p> :
            <form key={row.basis} onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              onRecord(row.id, String(data.get("reference")), row.basis);
            }}>
              <label className="field">Evidence reference
                <textarea name="reference" rows={3} required maxLength={1000} placeholder="Document, result or permit reference" />
              </label>
              <button type="submit" className="button primary">Record evidence</button>
            </form>)}
        </details>
      </li>)}
    </ol>
    </>}
  </section>;
}

function AduGapTracker({ workflow, workspaceGaps, onSave, onAdd }: {
  workflow: AduWorkflow;
  workspaceGaps: readonly string[];
  onSave: (id: string, progress: AduGapProgress) => void;
  onAdd: (title: string) => void;
}) {
  const groups = reviewAduGaps(workflow);
  const outstanding = (item: { progress: AduGapProgress }) => item.progress.status === "open" || item.progress.status === "in-progress";
  return <section aria-label="ADU tracking list">
    <p role="status">{groups.flatMap(({ items }) => items).filter(outstanding).length} items to resolve.</p>
    <p className="small-note">Record what is missing, who owns it, or where to find the current specification. Quantities should come from the reviewed drawings and supplier schedules.</p>
    {workspaceGaps.length > 0 && <details className="field-section" open>
      <summary>Workspace gaps · {workspaceGaps.length}</summary>
      <ul>{workspaceGaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
    </details>}
    {groups.map(({ title, items }) => <details key={title} className="field-section">
      <summary>{title} · {items.filter(outstanding).length} outstanding</summary>
      {items.map(({ id, label, detail, progress }) => <details className="field-section" key={id}>
        <summary>{label} · {aduGapStatusLabels[progress.status]}</summary>
        {detail && <p className="small-note">{detail}</p>}
        <form key={JSON.stringify(progress)} onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          onSave(id, { status: aduGapStatus.parse(data.get("status")), note: String(data.get("note")) });
        }}>
          <label className="field">Status
            <select name="status" defaultValue={progress.status}>
              {aduGapStatus.options.map((status) => <option key={status} value={status}>{aduGapStatusLabels[status]}</option>)}
            </select>
          </label>
          <label className="field">Notes or source
            <textarea name="note" rows={3} maxLength={1000} defaultValue={progress.note} placeholder="Add a next action, owner or source. Closed items need a source or reason." />
          </label>
          <button type="submit" className="button secondary">Save tracking item</button>
        </form>
      </details>)}
    </details>)}
    <form key={workflow.customGaps?.length ?? 0} className="field-section" onSubmit={(event) => {
      event.preventDefault();
      onAdd(String(new FormData(event.currentTarget).get("title")));
    }}>
      <label className="field">Project-specific item
        <input name="title" maxLength={140} required />
      </label>
      <button type="submit" className="button secondary">Add tracking item</button>
    </form>
  </section>;
}

export function AduWorkflowPrint({ workflow, review }: { workflow: AduWorkflow; review: Review }) {
  return <section>
    <h2>{aduWorkflowTitle}</h2>
    <p>{aduWorkflowScope}</p>
    <p>Drawing revision · {workflow.drawingRevision || "Unrecorded"}</p>
    <ol>{review.rows.map((row) => <li key={row.id}>
      <strong>{row.title} · {aduStatusLabel[row.state]}</strong>
      <p>{row.task} {row.evidence}</p>
      {row.blocker && <p>{row.blocker}</p>}
      {row.saved && <p style={{ overflowWrap: "anywhere" }}>{row.state === "recorded" ? "Recorded" : "Earlier record"} {row.saved.recordedAt.slice(0, 10)} · {row.saved.reference}</p>}
    </li>)}</ol>
    <h2>ADU utility connections</h2>
    <p>{aduUtilityScope}</p>
    <AduUtilitySummary review={review.utilities} />
    <h2>ADU missing inputs and materials</h2>
    {review.gaps.length > 0 && <ul>{review.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>}
    {reviewAduGaps(workflow).filter(({ items }) => items.length).map(({ title, items }) => <section key={title}>
      <h3>{title}</h3>
      <ul>{items.map(({ id, label, detail, progress }) => <li key={id} style={{ overflowWrap: "anywhere" }}>
        <strong>{label} · {aduGapStatusLabels[progress.status]}</strong> {detail} {progress.note}
      </li>)}</ul>
    </section>)}
  </section>;
}
