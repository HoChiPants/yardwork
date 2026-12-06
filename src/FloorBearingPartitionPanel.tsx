import { useMemo, useState } from "react";
import { bearingPartitionScope, bearingPartitionSource, floorBearingPartitionLines, floorBearingPartitionReviews, type FloorBearingPartitionReview } from "./floorBearingPartitions";
import { floorBearingPartitionLoadsSchema, type FloorBearingPartitionLoads } from "./floorBearingPartitionSchema";
import { canReviewSeparatedPair } from "./floorParallelWallSupports";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

function ReactionsForm({ project, review, onSave }: {
  project: Project;
  review: FloorBearingPartitionReview;
  onSave: (input: FloorBearingPartitionLoads | "mark" | null) => void;
}) {
  const [source, setSource] = useState(review.evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const parallel = review.orientation === "parallel";
  const evidence = review.evidence;
  const line = evidence && "lineLoad" in evidence ? evidence.lineLoad : undefined;
  const pointRows = evidence && "reactions" in evidence ? evidence.reactions : [];
  const [values, setValues] = useState(() => Object.fromEntries(review.crossings.map(({ joistId }) => {
    const saved = pointRows.find((row) => row.joistId === joistId);
    return [joistId, { deadLbf: saved?.deadLbf.toString() ?? "", liveLbf: saved?.liveLbf.toString() ?? "" }];
  })));
  const [deadPlf, setDeadPlf] = useState(line?.deadPlf.toString() ?? "");
  const [livePlf, setLivePlf] = useState(line?.livePlf.toString() ?? "");
  const [shares, setShares] = useState(() => Object.fromEntries(review.parallelRuns.map((run) => [run.key,
    Object.fromEntries(run.members.map(({ joistId }) => {
      const saved = line?.runs.find(({ key }) => key === run.key)?.shares.find((row) => row.joistId === joistId);
      return [joistId, saved?.percent.toString() ?? (run.members.length === 1 ? "100" : "")];
    }))])));
  const [separated, setSeparated] = useState(() => new Set(line?.runs.filter(({ separatedForServices }) => separatedForServices).map(({ key }) => key)));
  const numeric = (value?: string) => value ? Number(value) : undefined;
  const reactions = review.crossings.map(({ joistId }) => ({ joistId,
    deadLbf: numeric(values[joistId]?.deadLbf), liveLbf: numeric(values[joistId]?.liveLbf),
  }));
  const runs = review.parallelRuns.map(({ key, members }) => ({ key,
    ...(separated.has(key) && { separatedForServices: true }),
    shares: members.map(({ joistId }) => ({ joistId, percent: numeric(shares[key]?.[joistId]) })),
  }));
  const parsed = floorBearingPartitionLoadsSchema.safeParse(parallel
    ? { source, lineLoad: { deadPlf: numeric(deadPlf), livePlf: numeric(livePlf), runs } } : { source, reactions });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (review.signature && confirmed && parsed.success) onSave(parsed.data);
  }}>
    {!review.marked && <button type="button" className="button secondary" onClick={() => onSave("mark")}>Mark as a bearing wall</button>}
    {review.marked && review.signature && <>
      <p>{parallel
        ? "Enter the additional uniform wall load per foot, including its weight and loads from above. Allocate 100% in each run using the documented transfer detail. Enter zero for an unused joist."
        : "Enter the additional service reactions for this wall. Include the wall weight and the load transferred from above. Enter zero where the documented detail has no reaction."}</p>
      <label className="field">Wall reaction and distribution source
        <input required maxLength={400} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} />
      </label>
      {parallel && <>
        <label className="field">Uniform dead wall load (lbf/ft)
          <input required type="number" step="any" min={0} value={deadPlf} onChange={(event) => { setDeadPlf(event.target.value); setConfirmed(false); }} />
        </label>
        <label className="field">Uniform live wall load (lbf/ft)
          <input required type="number" step="any" min={0} value={livePlf} onChange={(event) => { setLivePlf(event.target.value); setConfirmed(false); }} />
        </label>
        {review.parallelRuns.map((run) => <fieldset key={run.key} className="field-section">
          <legend>{Number(run.from.toFixed(2))} to {Number(run.to.toFixed(2))} in along the wall</legend>
          {run.members.map(({ joistId }) => <label className="field" key={joistId}>{partLabel(project, joistId)} share (%)
            <input required type="number" step="any" min={0} max={100} value={shares[run.key]?.[joistId] ?? ""} onChange={(event) => {
              setShares({ ...shares, [run.key]: { ...shares[run.key], [joistId]: event.target.value } });
              setConfirmed(false);
            }} />
          </label>)}
          {canReviewSeparatedPair(run) && <label className="checkbox-field">
            <input type="checkbox" checked={separated.has(run.key)} onChange={(event) => {
              setSeparated(event.target.checked ? new Set([...separated, run.key]) : new Set([...separated].filter((key) => key !== run.key)));
              setConfirmed(false);
            }} />
            <span>This joist pair is separated for piping or vents.</span>
          </label>}
        </fieldset>)}
      </>}
      {review.crossings.map(({ joistId }) => <fieldset key={joistId} className="field-section">
        <legend>{partLabel(project, joistId)} crossing</legend>
        {([{ key: "deadLbf", label: "Dead reaction (lbf)" }, { key: "liveLbf", label: "Live reaction (lbf)" }] as const).map(({ key, label }) =>
          <label className="field" key={key}>{label}
            <input required type="number" step="any" min={0} value={values[joistId]?.[key] ?? ""} onChange={(event) => {
              setValues({ ...values, [joistId]: { ...values[joistId], [key]: event.target.value } });
              setConfirmed(false);
            }} />
          </label>)}
      </fieldset>)}
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>{parallel
          ? "The source covers these shares, bearing through the floor, transfer connections and concurrent wall live loads. Joists are checked individually under their recorded shares. The floor loads entered elsewhere exclude these wall loads."
          : "The source covers load distribution to these joists, bearing through the floor and concurrent wall live loads. The floor loads entered elsewhere exclude these wall reactions."}</span>
      </label>
      <button type="submit" className="button secondary" disabled={!parsed.success || !confirmed}>{parallel ? "Save bearing wall line load" : "Save bearing wall reactions"}</button>
    </>}
    {review.marked && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove bearing wall designation</button>}
  </form>;
}

export function FloorBearingPartitionPanel({ project, initial, onSave, onPair }: {
  project: Project; initial?: string;
  onSave?: (sectionId: string, input: FloorBearingPartitionLoads | "mark" | null) => void;
  onPair?: (ids: [string, string], title: string) => void;
}) {
  const walls = project.sections.filter(({ generator }) => generator?.type === "wall");
  const [selected, setSelected] = useState(initial);
  const sectionId = walls.find(({ id }) => id === selected)?.id ?? project.floorBearingPartitions?.[0]?.sectionId ?? walls[0]?.id;
  const review = useMemo(() => sectionId ? floorBearingPartitionReviews(project, sectionId)[0] : undefined, [project, sectionId]);
  if (!walls.length) return null;
  return <section className="workshop-overview" id="floor-bearing-partitions" aria-label="Bearing wall floor support">
    <h2>Bearing wall floor support</h2>
    <p>{bearingPartitionScope}</p>
    <label className="field">Wood wall to review
      <select value={sectionId ?? ""} onChange={(event) => setSelected(event.target.value)}>
        {walls.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    {review && <>
      <ul aria-label={review.orientation === "parallel" ? "Bearing wall supporting runs" : "Bearing wall crossings"}>
        {floorBearingPartitionLines(project, review).map((line) => <li key={line}>{line}</li>)}</ul>
      {onPair && review.serviceBlocking?.some(({ ids }) => ids.length) && <details className="field-section">
        <summary>Review blocking connections</summary>
        <ul>{review.serviceBlocking.flatMap(({ ids, joistIds }) => ids.flatMap((block) => joistIds.map((joist) => {
          const title = `${partLabel(project, block)} to ${partLabel(project, joist)}`;
          return <li key={`${block}/${joist}`}><button type="button" className="text-button" onClick={() => onPair([block, joist], `Wall blocking · ${title}`)}>
            {title}
          </button></li>;
        })))}</ul>
      </details>}
      {onSave && <ReactionsForm key={JSON.stringify([review.sectionId, review.signature, review.marked, review.evidence])}
        project={project} review={review} onSave={(input) => onSave(review.sectionId, input)} />}
    </>}
    <p><a href={bearingPartitionSource}>2021 IRC R502.4 floor framing reference</a></p>
  </section>;
}
