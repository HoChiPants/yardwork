import { useMemo, useState } from "react";
import { floorJoistRestraintChecks, floorJoistRestraintLine, floorJoistRestraintScope, floorJoistRestraintSource, type FloorJoistEndRestraint } from "./floorJoistRestraint";
import { floorJoistRestraintInputSchema, type FloorJoistRestraintInput } from "./floorJoistRestraintSchema";
import { floorReviewPanels } from "./floorLoadPaths";
import type { Project } from "./model";
import { subfloorJoistReviews } from "./subfloorJoists";

function RestraintInputs({ row, onSave }: { row: FloorJoistEndRestraint; onSave: (input: FloorJoistRestraintInput | null) => void }) {
  const [optionKey, setOptionKey] = useState(row.options.some(({ key }) => key === row.evidence?.optionKey)
    ? row.evidence!.optionKey : row.options[0]?.key ?? "");
  const [source, setSource] = useState(row.evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const input = floorJoistRestraintInputSchema.safeParse({ optionKey, source });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (confirmed && input.success && row.options.some(({ key }) => key === optionKey)) onSave(input.data);
  }}>
    {!!row.options.length && <>
      <label className="field">Restraint method
        <select value={optionKey} onChange={(e) => { setOptionKey(e.target.value); setConfirmed(false); }}>
          {row.options.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
        </select>
      </label>
      <label className="field">Restraint detail and fastening source
        <input required maxLength={400} value={source} onChange={(e) => { setSource(e.target.value); setConfirmed(false); }}
          placeholder="Detail reference and the exact attachments at this end" />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>The documented detail covers joist rotation restraint and the connections for this end.</span>
      </label>
      <button type="submit" className="button secondary" disabled={!confirmed || !input.success}>Save joist restraint detail</button>
    </>}
    {row.evidence && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove restraint detail</button>}
  </form>;
}

export function FloorJoistRestraintPanel({ project, panelId, initialKey, onSave }: {
  project: Project;
  panelId: string;
  initialKey?: string;
  onSave: (panelId: string, key: string, input: FloorJoistRestraintInput | null) => void;
}) {
  const rows = useMemo(() => floorJoistRestraintChecks(project, subfloorJoistReviews(project, undefined, floorReviewPanels(project))).get(panelId) ?? [],
    [project, panelId]);
  const [key, setKey] = useState(initialKey);
  const row = rows.find((item) => item.key === key) ?? rows.find(({ state }) => state !== "documented") ?? rows[0];
  if (!row) return null;
  return <details className="field-section" data-joist-restraint>
    <summary>Check joist-end rotation restraint</summary>
    <p>{floorJoistRestraintScope}</p>
    <label className="field">Joist end for restraint review
      <select value={row.key} onChange={(e) => setKey(e.target.value)}>
        {rows.map((item) => <option key={item.key} value={item.key}>{item.title}</option>)}
      </select>
    </label>
    <p role="status">{floorJoistRestraintLine(row)}</p>
    {(row.options.length > 0 || row.evidence) && <RestraintInputs key={`${row.key}/${JSON.stringify(row.evidence ?? null)}`}
      row={row} onSave={(input) => onSave(panelId, row.key, input)} />}
    <p><a href={floorJoistRestraintSource}>2021 R502.7 joist restraint reference</a></p>
  </details>;
}
