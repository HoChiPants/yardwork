import { useState } from "react";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { backingBlockLoadId, backingBlockLoadLines, backingBlockLoadScope, backingBlockLoadSource, backingBlockLoadStale,
  backingPlateMarks, evaluateBackingBlockLoad, saveBackingBlockLoad, savedBackingBlockLoad, type PartitionBackingRecord } from "./partitionBackingLoads";
import { backingBlockLoadSchema, type BackingBlockLoad } from "./partitionBackingLoadsSchema";

type Point = Omit<BackingBlockLoad["points"][number], "stationIn" | "forceLbf"> & { stationIn: string; forceLbf: string };
const newPoint = (): Point => ({ from: "block-end", stationIn: "", forceLbf: "", direction: "down" });
const numeric = (value: string) => value.trim() ? Number(value) : NaN;

export function BackingBlockLoadForm({ project, record, onChange }: {
  project: Project; record: PartitionBackingRecord; onChange?: (next: Project) => void;
}) {
  const saved = savedBackingBlockLoad(project, record);
  const previous = saved?.input;
  const [name, setName] = useState(previous?.name ?? "");
  const [basis, setBasis] = useState(previous?.basis ?? "");
  const [uniform, setUniform] = useState(String(previous?.uniformLbf ?? 0));
  const [points, setPoints] = useState<Point[]>(previous?.points.map((point) => ({ ...point, stationIn: String(point.stationIn), forceLbf: String(point.forceLbf) })) ?? [newPoint()]);
  const [sectionCheck, setSectionCheck] = useState(!!previous?.section);
  const [bending, setBending] = useState(String(previous?.section?.bendingPsi ?? ""));
  const [shear, setShear] = useState(String(previous?.section?.shearPsi ?? ""));
  const [sectionBasis, setSectionBasis] = useState(previous?.section?.basis ?? "");
  const [showPreview, setShowPreview] = useState(false);
  const values = { name, basis, uniformLbf: numeric(uniform),
    points: points.map((point) => ({ ...point, stationIn: numeric(point.stationIn), forceLbf: numeric(point.forceLbf) })),
    ...(sectionCheck && { section: { bendingPsi: numeric(bending), shearPsi: numeric(shear), basis: sectionBasis } }) };
  const input = backingBlockLoadSchema.safeParse(values);
  const trial = backingBlockLoadSchema.safeParse({ ...values, name: name.trim() || "Trial load case", basis: basis.trim() || "Trial loads",
    ...(values.section && { section: { ...values.section, basis: sectionBasis.trim() || "Trial section values" } }) });
  const preview = showPreview && trial.success ? evaluateBackingBlockLoad(project, record, trial.data) : undefined;
  const { marks } = backingPlateMarks(project, record);
  const patchPoint = (index: number, patch: Partial<Point>) => setPoints(points.map((point, i) => i === index ? { ...point, ...patch } : point));

  return <details id={backingBlockLoadId(record.blockId)}>
    <summary>Block loads and joist reactions · {partLabel(project, record.blockId)}</summary>
    <p>{backingBlockLoadScope} <a href={backingBlockLoadSource}>AWC simple beam formulas</a></p>
    {saved && <ul aria-label="Saved backing block load case">
      {(saved.current ? backingBlockLoadLines(project, saved.input, saved.result) : [backingBlockLoadStale]).map((line) => <li key={line}>{line}</li>)}
    </ul>}
    <form onSubmit={(event) => { event.preventDefault(); setShowPreview(true); }}>
      <label className="field">Block load case name<input maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label className="field">Concurrent block load basis<input maxLength={500} value={basis} onChange={(event) => setBasis(event.target.value)} /></label>
      <label className="field">Distributed downward load including block weight (lbf)
        <input type="number" step="any" value={uniform} onChange={(event) => setUniform(event.target.value)} />
      </label>
      {points.map((point, index) => <fieldset key={index}>
        <legend>Point load {index + 1}</legend>
        <label className="field">Load location
          <select value={point.from} onChange={(event) => patchPoint(index, { from: event.target.value as Point["from"], stationIn: "" })}>
            <option value="block-end">Measure from {partLabel(project, record.joistIds[0])} joist face</option>
            {(marks.length > 0 || point.from === "plate-mark") && <option value="plate-mark">Current plate nail mark</option>}
          </select>
        </label>
        {point.from === "plate-mark" ? <label className="field">Plate nail station
          <select value={point.stationIn} onChange={(event) => patchPoint(index, { stationIn: event.target.value })}>
            <option value="">Choose a current mark</option>
            {marks.map(({ plateIn, blockIn }) => <option key={plateIn} value={plateIn}>{Number(plateIn.toFixed(5))} in along plate · {Number(blockIn.toFixed(5))} in along block</option>)}
          </select>
        </label> : <label className="field">Distance from first joist face (in)
          <input type="number" step="any" value={point.stationIn} onChange={(event) => patchPoint(index, { stationIn: event.target.value })} />
        </label>}
        <label className="field">Force direction<select value={point.direction} onChange={(event) => patchPoint(index, { direction: event.target.value as Point["direction"] })}>
          <option value="down">Downward</option><option value="up">Upward</option>
        </select></label>
        <label className="field">Point force (lbf)<input type="number" step="any" value={point.forceLbf} onChange={(event) => patchPoint(index, { forceLbf: event.target.value })} /></label>
        <button type="button" className="text-button" onClick={() => setPoints(points.filter((_, i) => i !== index))}>Remove point load</button>
      </fieldset>)}
      <button type="button" className="text-button" disabled={points.length >= 40} onClick={() => setPoints([...points, newPoint()])}>Add point load</button>
      <label className="code-trade-choice"><input type="checkbox" checked={sectionCheck} onChange={(event) => setSectionCheck(event.target.checked)} /> Compare block bending and shear limits</label>
      {sectionCheck && <>
        <label className="field">Adjusted bending allowable (psi)<input type="number" step="any" value={bending} onChange={(event) => setBending(event.target.value)} /></label>
        <label className="field">Adjusted shear allowable (psi)<input type="number" step="any" value={shear} onChange={(event) => setShear(event.target.value)} /></label>
        <label className="field">Adjusted lumber design basis<input maxLength={500} value={sectionBasis} onChange={(event) => setSectionBasis(event.target.value)} /></label>
      </>}
      <button className="button secondary" disabled={!trial.success}>Calculate block reactions</button>
    </form>
    {trial.success && preview && <ul aria-label="Backing block reaction preview">
      {backingBlockLoadLines(project, trial.data, preview).map((line) => <li key={line}>{line}</li>)}
    </ul>}
    {input.success && preview?.signature && onChange && <button className="button secondary" type="button"
      onClick={() => onChange(saveBackingBlockLoad(project, record.blockId, input.data))}>Save block load case</button>}
    {saved && onChange && <button className="text-button" type="button" onClick={() => onChange(saveBackingBlockLoad(project, record.blockId, null))}>Clear block load case</button>}
  </details>;
}
