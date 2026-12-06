import { useState, type FormEvent } from "react";
import { LengthInput } from "./LengthInput";
import { hvacFittingGeometry } from "./hvacPorts";
import { formatStockLength } from "./measurement";
import type { Project, V3 } from "./model";
import { previewRoundDuct, roundDuctTakeoff } from "./roundDuct";
import { roundDuctMatingInstruction } from "./roundDuctMating";
import { roundDuctStock } from "./roundDuctReference";
import { hasReviewedRoundDuctStock, roundDuctAirflows, roundDuctDiameter, roundDuctDiameters, roundDuctSlotKey, type RoundDuctInput } from "./roundDuctSchema";

const axes = ["X", "Y", "Z"] as const;
const fields = [
  ["stockLength", "Usable stock length", 1, 60],
  ["startEngagement", "Start collar engagement", 0, 60],
  ["endEngagement", "End collar engagement", 0, 60],
  ["jointOverlap", "Overlap between pipes", 0, 60],
  ["cutLoss", "Cutting loss per trimmed pipe", 0, 60],
] as const;

export function RoundDuctPanel({ project, initialId, measurement, onPreview, onSave, onRemove, onShow }: {
  project: Project;
  initialId?: string;
  measurement: { a: V3 | null; b: V3 | null };
  onPreview: (preview?: ReturnType<typeof previewRoundDuct>) => void;
  onSave: (input: RoundDuctInput, id?: string) => void;
  onRemove: (id: string) => void;
  onShow: (id: string) => void;
}) {
  const [id, setId] = useState(initialId ?? "");
  const records = project.roundDuctRuns ?? [];
  const active = records.find((record) => record.id === id);
  return <>
    <h2 id="modal-title">Plan round duct run</h2>
    {!!records.length && <label className="field">Saved duct run
      <select value={id} onChange={(event) => { onPreview(); setId(event.target.value); }}>
        <option value="">New duct run</option>
        {records.map((record) => <option key={record.id} value={record.id}>{record.input.name}</option>)}
      </select>
    </label>}
    {active && <div className="motion-actions">
      <button className="button secondary" type="button" onClick={() => onShow(active.id)}>Show saved duct run in 3D</button>
      <button className="text-button" type="button" onClick={() => { onRemove(active.id); onPreview(); setId(""); }}>Remove duct run</button>
    </div>}
    <RoundDuctMeasurements key={id} project={project} existing={active} measurement={measurement}
      onPreview={onPreview} onSave={(input) => onSave(input, active?.id)} />
    <p className="small-note"><a href={roundDuctStock.listing} target="_blank" rel="noreferrer">Master Flow pipe reference</a>{" · "}
      <a href={roundDuctStock.sealing} target="_blank" rel="noreferrer">PNNL metal duct sealing</a></p>
  </>;
}

function RoundDuctMeasurements({ project, existing, measurement, onPreview, onSave }: {
  project: Project;
  existing?: NonNullable<Project["roundDuctRuns"]>[number];
  measurement: { a: V3 | null; b: V3 | null };
  onPreview: (preview?: ReturnType<typeof previewRoundDuct>) => void;
  onSave: (input: RoundDuctInput) => void;
}) {
  const [input, setInput] = useState<RoundDuctInput>(() => existing?.input ?? {
    name: "Supply branch", start: measurement.a ?? [NaN, NaN, NaN], end: measurement.b ?? [NaN, NaN, NaN],
    envelopeWidth: NaN, stockLength: roundDuctStock.length, startEngagement: NaN, endEngagement: NaN, jointOverlap: NaN, cutLoss: 0,
  });
  const reviewedStock = hasReviewedRoundDuctStock(input);
  const sizing = { diameter: roundDuctDiameter(input), exact: reviewedStock };
  const ports = (project.hvacLayout?.fittings ?? []).flatMap((fitting) =>
    hvacFittingGeometry(fitting).ports.map((port) => ({ ...port, id: `${fitting.id}/${port.name}`, fitting })));
  const measuredInput = reviewedStock ? input : {
    ...input, stockLength: roundDuctStock.length, startEngagement: 0, endEngagement: 0, jointOverlap: 0, cutLoss: 0,
    factoryCrimpLength: undefined,
  };
  const [preview, setPreview] = useState<ReturnType<typeof previewRoundDuct> & { source: Project }>();
  const [editing, setEditing] = useState(true);
  const checked = preview?.source === project ? preview : undefined;
  const stock = checked?.cuts && existing ? roundDuctTakeoff({
    ...project, roundDuctRuns: project.roundDuctRuns?.map((run) => run.id === existing.id ? { ...run, input } : run),
  }) : undefined;
  const schedule = existing && stock?.endSchedules.get(existing.id);
  function update(patch: Partial<RoundDuctInput>) {
    setInput((current) => ({ ...current, ...patch }));
    setPreview(undefined);
    onPreview();
  }
  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = previewRoundDuct(project, measuredInput, existing?.id);
    setPreview({ ...next, source: project });
    onPreview(next);
    if (next.geometry) setEditing(false);
  }
  return <form className="valley-plan" noValidate onSubmit={check}>
    {editing ? <>
      <p className="small-note">Mark both collar tips. Include insulation and working clearance in the envelope width.</p>
      <label className="field">Run name<input value={input.name} maxLength={100} onChange={(event) => update({ name: event.target.value })} /></label>
      <div className="valley-fields">
        <label className="field">Duct diameter<select value={sizing.diameter} onChange={(event) => {
          const diameter = Number(event.target.value) as RoundDuctInput["diameter"];
          update({ diameter: diameter === roundDuctStock.diameter ? undefined : diameter });
        }}>
          {roundDuctDiameters.map((diameter) => <option key={diameter} value={diameter}>{diameter} in</option>)}
        </select></label>
        <label className="field">Duct service<select value={input.airflow ?? ""} onChange={(event) =>
          update({ airflow: (event.target.value || undefined) as RoundDuctInput["airflow"] })}>
          <option value="">Standalone measured run</option>
          {roundDuctAirflows.map((airflow) => <option key={airflow} value={airflow}>{airflow}</option>)}
        </select></label>
      </div>
      {(["start", "end"] as const).map((end) => <div key={end}>
        {!!ports.length && <label className="field">Copy {end} coordinates from fitting port<select value="" onChange={(event) => {
          const port = ports.find(({ id }) => id === event.target.value);
          if (port) update({ [end]: port.position });
        }}>
          <option value="">Choose a fitting port</option>
          {ports.map(({ id, fitting, name }) => <option value={id} key={id}>{fitting.name} · {name}</option>)}
        </select></label>}
        <div className="number-row">
        {axes.map((axis, index) => <LengthInput key={axis} label={`${end === "start" ? "Start" : "End"} ${axis}`}
          value={input[end][index]} min={-12000} max={12000} onChange={(value) => {
            const point: V3 = [...input[end]];
            point[index] = value;
            update({ [end]: point });
          }} />)}
        </div>
      </div>)}
      <LengthInput label="Clearance envelope width" value={input.envelopeWidth} min={sizing.diameter} max={48}
        onChange={(envelopeWidth) => update({ envelopeWidth })} />
      {sizing.exact && <><div className="valley-fields">
        {fields.map(([key, label, min, max]) => <LengthInput key={key} label={label} value={input[key]} min={min} max={max}
          onChange={(value) => update({ [key]: value })} />)}
      </div>
      <details>
        <summary>Factory crimp measurement</summary>
        <LengthInput label="Measured factory crimp length" value={input.factoryCrimpLength ?? NaN} min={0.125} max={60}
          onChange={(value) => update({ factoryCrimpLength: Number.isFinite(value) ? value : undefined })} />
        <p className="small-note">Enter the distance from the crimped tip to fully round stock if the cut needs to remove the crimp.</p>
      </details></>}
      <button type="submit" className="button secondary">{reviewedStock ? "Check route and cuts" : "Check measured route"}</button>
    </> : <button type="button" className="button secondary" onClick={() => {
      setEditing(true); setPreview(undefined); onPreview();
    }}>Edit duct measurements</button>}
    {checked && <section className="valley-results" aria-label="Duct route and cuts">
      {checked.issues.length > 0 && <p role="alert">{checked.issues.join(" ")}</p>}
      {checked.geometry && <p>{formatStockLength(checked.geometry.length)} between collar tips.</p>}
      {!checked.issues.length && checked.geometry && !reviewedStock && <>
        <p>Measured route length for the materials list. Field-measure stock and joint allowances before cutting.</p>
        <button type="button" className="button primary" onClick={() => onSave(measuredInput)}>Save measured duct run</button>
      </>}
      {!checked.issues.length && checked.cuts && <>
        <p>{stock ? `${checked.cuts.length} pipe sections` : `${checked.cuts.length} × ${roundDuctStock.model}`} · {checked.jointCount} joints to seal.</p>
        {schedule?.issue && <p role="status">{schedule.issue}</p>}
        <ol>
          {checked.cuts.map(({ length, whole, tail }, index) => {
            const key = existing && roundDuctSlotKey(existing.id, index);
            const reservation = key && stock?.assigned.get(key);
            const completed = key && stock?.completedUses.get(key);
            const onHand = key && stock?.credits.has(key);
            const mating = schedule?.cuts[index];
            return <li key={index}>
              {completed ? `Supplied by ${completed.offcut.label} at` : reservation ? `Use ${reservation.offcut.label} at` :
                onHand ? "Already cut to" : whole ? "Keep whole" : "Cut to"} {formatStockLength(length)}.
              {reservation && reservation.fit.remnant && ` Estimated remnant ${formatStockLength(reservation.fit.remnant.length)}.`}
              {!reservation && !onHand && tail > 1e-7 && ` Estimated tail ${formatStockLength(tail)}.`}
              {mating && ` ${roundDuctMatingInstruction(mating)}`}
            </li>;
          })}
        </ol>
        {!!stock?.stale.size && <p className="small-note">Review changed duct reservations in the Cut pool.</p>}
        <p className="small-note">Dry-fit and fasten the joints, then seal them before insulating. See the build guide for the cut-end checks.</p>
        <button type="button" className="button primary" onClick={() => onSave(input)}>Save duct run and cut list</button>
      </>}
    </section>}
  </form>;
}
