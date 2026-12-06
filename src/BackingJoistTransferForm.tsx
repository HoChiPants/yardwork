import { useMemo, useState } from "react";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { savedBackingBlockLoad, type PartitionBackingRecord } from "./partitionBackingLoads";
import { backingJoistTransferInputSchema, sharedBackingRestraintInputSchema, type BackingJoistTransferInput } from "./partitionBackingLoadsSchema";
import { backingFloorCases, backingTransferId, backingTransferLines, backingTransferScope, evaluateBackingTransfer,
  saveBackingTransfer, saveSharedBackingRestraint, type SharedBackingRestraint } from "./partitionBackingTransfer";

type Category = BackingJoistTransferInput["uniformKind"];

function SharedRestraintForm({ project, group, onChange }: {
  project: Project; group: SharedBackingRestraint; onChange: (next: Project) => void;
}) {
  const [clockwise, setClockwise] = useState(String(group.evidence?.clockwiseLbfIn ?? ""));
  const [counterclockwise, setCounterclockwise] = useState(String(group.evidence?.counterclockwiseLbfIn ?? ""));
  const [basis, setBasis] = useState(group.evidence?.basis ?? "");
  const draft = sharedBackingRestraintInputSchema.safeParse({
    clockwiseLbfIn: clockwise.trim() ? Number(clockwise) : undefined,
    counterclockwiseLbfIn: counterclockwise.trim() ? Number(counterclockwise) : undefined,
    basis,
  });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (draft.success) onChange(saveSharedBackingRestraint(project, group.id, draft.data));
  }}>
    <fieldset>
      <legend>Shared restraint on {partLabel(project, group.joistId)}</legend>
      <p>View both directions from the joist start looking toward its far end. Enter the adjusted limits for the complete shared detail.</p>
      <label className="field">Clockwise allowable (lbf·in)
        <input type="number" min="0" step="any" value={clockwise} onChange={(event) => setClockwise(event.target.value)} />
      </label>
      <label className="field">Counterclockwise allowable (lbf·in)
        <input type="number" min="0" step="any" value={counterclockwise} onChange={(event) => setCounterclockwise(event.target.value)} />
      </label>
      <label className="field">Shared restraint detail and basis
        <input maxLength={500} value={basis} onChange={(event) => setBasis(event.target.value)} />
      </label>
      <button className="button secondary" disabled={!draft.success}>Save shared restraint</button>
      {project.sharedBackingRestraints?.some(({ groupId }) => groupId === group.id) &&
        <button className="text-button" type="button" onClick={() => onChange(saveSharedBackingRestraint(project, group.id, null))}>
          Clear shared restraint
        </button>}
    </fieldset>
  </form>;
}

export function BackingJoistTransferForm({ project, record, onChange }: {
  project: Project; record: PartitionBackingRecord; onChange?: (next: Project) => void;
}) {
  const hasLoad = !!(record.load || record.transfer);
  const cases = useMemo<ReturnType<typeof backingFloorCases>>(() => hasLoad ? backingFloorCases(project) : new Map(), [project, hasLoad]);
  const current = record.transfer?.input;
  const [caseKey, setCaseKey] = useState(current?.caseKey ?? "");
  const [basis, setBasis] = useState(current?.basis ?? "");
  const [uniformKind, setUniformKind] = useState<Category | "">(current?.uniformKind ?? "");
  const [pointKinds, setPointKinds] = useState<(Category | "")[]>(current?.pointKinds ?? []);
  const [restraint, setRestraint] = useState(() => Object.fromEntries(record.joistIds.map((joistId) => {
    const row = current?.restraint.find((item) => item.joistId === joistId);
    return [joistId, { allowable: String(row?.allowableLbfIn ?? ""), basis: row?.basis ?? "" }];
  })));
  const review = useMemo(() => evaluateBackingTransfer(project, record, cases), [project, record, cases]);
  const shared = review?.ends.flatMap(({ shared: group }) => group ? [group] : []) ?? [];
  if (!record.load && !record.transfer) return null;
  const available = [...cases].filter(([, { joists }]) => record.joistIds.every((id) => joists.has(id)));
  const currentLoad = savedBackingBlockLoad(project, record)?.current;
  const points = record.load?.input.points ?? [];
  const distributed = record.load?.input.uniformLbf ?? 0;
  const draft = backingJoistTransferInputSchema.safeParse({ caseKey, basis, uniformKind: distributed > 0 ? uniformKind : "dead",
    pointKinds: points.map((_, i) => pointKinds[i] ?? ""),
    restraint: record.joistIds.flatMap((joistId) => {
      const entry = restraint[joistId];
      return entry?.allowable.trim() || entry?.basis.trim() ? [{ joistId, allowableLbfIn: Number(entry.allowable), basis: entry.basis }] : [];
    }) });

  return <details id={backingTransferId(record.blockId)}>
    <summary>Transfer backing loads to the joists</summary>
    <p>{backingTransferScope}</p>
    {review && <ul aria-label="Backing load transfer review">
      {backingTransferLines(project, review).map((line) => <li key={line}>{line}</li>)}
    </ul>}
    {!available.length && <p>Save a matching floor service load case on sheets carried by both joists.</p>}
    {record.load && !currentLoad && <p>Reconfirm the saved block load case before changing this transfer.</p>}
    {onChange && !!available.length && record.load && currentLoad && <form onSubmit={(event) => {
      event.preventDefault();
      if (draft.success) onChange(saveBackingTransfer(project, record.blockId, draft.data));
    }}>
      <label className="field">Receiving floor service case
        <select value={caseKey} onChange={(event) => setCaseKey(event.target.value)}>
          <option value="">Choose a floor case</option>
          {available.map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="field">Basis for adding these loads to the floor case
        <input maxLength={500} value={basis} onChange={(event) => setBasis(event.target.value)} />
      </label>
      {distributed > 0 && <label className="field">Distributed {distributed} lbf
        <select value={uniformKind} onChange={(event) => setUniformKind(event.target.value as Category | "")}>
          <option value="">Classify this load</option><option value="dead">Dead</option><option value="live">Live</option>
        </select>
      </label>}
      {points.map(({ forceLbf, direction, stationIn }, index) => <label key={index} className="field">
        Point load {index + 1} · {forceLbf} lbf {direction === "up" ? "upward" : "downward"} at {stationIn} in
        <select value={pointKinds[index] ?? ""} onChange={(event) => setPointKinds(points.map((_, i) =>
          i === index ? event.target.value as Category : pointKinds[i] ?? ""))}>
          <option value="">Classify this load</option><option value="dead">Dead</option><option value="live">Live</option>
        </select>
      </label>)}
      {record.joistIds.filter((id) => caseKey !== current?.caseKey || shared.every(({ joistId }) => joistId !== id)).map((joistId) => <fieldset key={joistId}>
        <legend>{partLabel(project, joistId)} torsional restraint</legend>
        <label className="field">Adjusted torsional allowable (lbf·in)
          <input type="number" step="any" value={restraint[joistId]?.allowable ?? ""}
            onChange={(event) => setRestraint({ ...restraint, [joistId]: { ...restraint[joistId], allowable: event.target.value } })} />
        </label>
        <label className="field">Torsional restraint detail and basis
          <input maxLength={500} value={restraint[joistId]?.basis ?? ""}
            onChange={(event) => setRestraint({ ...restraint, [joistId]: { ...restraint[joistId], basis: event.target.value } })} />
        </label>
      </fieldset>)}
      <button className="button secondary" disabled={!draft.success || !available.some(([key]) => key === caseKey)}>Save backing load transfer</button>
    </form>}
    {onChange && shared.map((group) => <SharedRestraintForm key={JSON.stringify([group.id, group.signature, group.evidence])}
      group={group} project={project} onChange={onChange} />)}
    {onChange && current && <button className="text-button" type="button" onClick={() => onChange(saveBackingTransfer(project, record.blockId, null))}>Clear floor case link</button>}
  </details>;
}
