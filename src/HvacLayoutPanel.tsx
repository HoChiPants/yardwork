import { useState } from "react";
import { LengthInput } from "./LengthInput";
import { applyHvacLayout, hvacAnchorPose, hvacFieldReviews, hvacFittingLabel, hvacLayoutScope } from "./hvacLayout";
import { hvacAxes, hvacFittingKinds, hvacFittingSchema, type HvacFitting, type HvacLayout } from "./hvacLayoutSchema";
import { hvacConnectionId, hvacFittingGeometry } from "./hvacPorts";
import { hvacRoughInRecords, type HvacRoughInRecord } from "./hvacRoughInAdapter";
import { formatPreciseInches } from "./measurement";
import { uid, type Project, type V3 } from "./model";
import { partLabel } from "./partLabels";
import { ductTipKey, type RoundDuctTip } from "./roundDuctElbowSchema";
import { roundDuctAirflows, roundDuctDiameter, roundDuctDiameters, type RoundDuctEnd } from "./roundDuctSchema";

const coordinates = ["X", "Y", "Z"];
const makeFitting = (position: V3 | null): HvacFitting => ({
  id: uid(), kind: "collar", name: "", airflow: "supply", diameter: 6,
  position: position ?? [NaN, NaN, NaN], forward: "+X", up: "+Y",
  width: NaN, height: NaN, depth: NaN, face: "crimped",
});
type HvacPreview = { source: Project; records: HvacRoughInRecord[] };

export function HvacLayoutPanel({ project, measurement, onPreview, onApply, onFocus }: {
  project: Project;
  measurement: V3 | null;
  onPreview: (records?: HvacRoughInRecord[], focus?: string) => void;
  onApply: (source: Project, layout: HvacLayout, note: string) => void;
  onFocus: (partId?: string) => void;
}) {
  const [draft, setDraft] = useState<HvacLayout>(() => project.hvacLayout ?? { fittings: [], connections: [] });
  const [fitting, setFitting] = useState<HvacFitting>();
  const [runTip, setRunTip] = useState("");
  const [targetPort, setTargetPort] = useState("");
  const [note, setNote] = useState("");
  const [issue, setIssue] = useState("");
  const [preview, setPreview] = useState<HvacPreview>();
  const current = preview?.source === project ? preview : undefined;
  const issues = new Map(current?.records.flatMap(({ findings }) => findings.map((item) => [item.id, item])));
  const usedTips = new Set([
    ...draft.connections.map(({ run }) => ductTipKey(run)),
    ...(project.roundDuctElbows ?? []).flatMap(({ input }) => [ductTipKey(input.first), ductTipKey(input.second)]),
  ]);
  const usedPorts = new Set(draft.connections.map(({ fittingId, port }) => `${fittingId}/${port}`));
  const tips = (project.roundDuctRuns ?? []).flatMap(({ id, input }) => (["start", "end"] as const).map((tip) => ({
    run: { runId: id, tip }, label: `${input.name} · ${tip} · ${roundDuctDiameter(input)} in`,
  })));
  const ports = draft.fittings.flatMap((item) => hvacFittingGeometry(item).ports.map((port) => ({
    ...port, fittingId: item.id, label: `${item.name} · ${port.name} · ${item.diameter} in`,
  })));
  const portKey = ({ fittingId, name }: typeof ports[number]) => `${fittingId}/${name}`;
  const labelForTip = (tip: RoundDuctTip) => tips.find(({ run }) => ductTipKey(run) === ductTipKey(tip))?.label ?? "Missing run";
  function invalidate() {
    setIssue("");
    setPreview(undefined);
    onPreview();
  }
  function update(next: HvacLayout) {
    setDraft(next);
    invalidate();
  }
  function addFitting() {
    const parsed = hvacFittingSchema.safeParse(fitting);
    if (!parsed.success) {
      setIssue(parsed.error.issues.some(({ code }) => code === "custom") ? parsed.error.issues.find(({ code }) => code === "custom")!.message :
        "Enter a fitting name, world position, and measured envelope dimensions.");
      return;
    }
    if (draft.fittings.length >= 36 && !draft.fittings.some(({ id }) => id === parsed.data.id)) {
      setIssue("This layout can hold up to 36 fittings.");
      return;
    }
    const exists = draft.fittings.some(({ id }) => id === parsed.data.id);
    const fittings = exists ? draft.fittings.map((item) => item.id === parsed.data.id ? parsed.data : item) :
      [...draft.fittings, parsed.data];
    update({ ...draft, fittings });
    setFitting(undefined);
  }
  function connect() {
    const tip = tips.find(({ run }) => ductTipKey(run) === runTip);
    const port = ports.find((item) => portKey(item) === targetPort);
    if (!tip || !port || usedTips.has(runTip) || usedPorts.has(targetPort)) return;
    update({ ...draft, connections: [...draft.connections, { run: tip.run, fittingId: port.fittingId, port: port.name }] });
    setRunTip("");
    setTargetPort("");
  }
  function check() {
    try {
      const records = hvacRoughInRecords(applyHvacLayout(project, draft, note));
      setPreview({ source: project, records });
      onPreview(records);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Review the fitting measurements.");
    }
  }
  return <div className="valley-plan">
    <h2 id="modal-title">HVAC duct layout</h2>
    <p className="small-note">{hvacLayoutScope} Plan straight runs with the round duct tool, then link each measured tip to a fitting port here.</p>
    {!!draft.fittings.length && <ul className="valley-results" aria-label="Draft HVAC fittings">
      {draft.fittings.map((item) => <li key={item.id}>
        <button type="button" className="text-button" onClick={() => { setFitting(item); invalidate(); }}>Edit {item.name}</button>
        {" · "}{hvacFittingLabel(item)} · {item.diameter} in
        <ul>{hvacFittingGeometry(item).ports.map((port) => <li key={port.name}>
          {port.name} · X/Y/Z {port.position.map(formatPreciseInches).join(" / ")} · {port.end}
        </li>)}</ul>
      </li>)}
    </ul>}
    {fitting ? <FittingFields fitting={fitting} project={project} measurement={measurement}
      onChange={(value) => { setFitting(value); invalidate(); }}
      onCancel={() => { setFitting(undefined); invalidate(); }}
      onRemove={draft.fittings.some(({ id }) => id === fitting.id) ? () => {
        update({ ...draft, fittings: draft.fittings.filter(({ id }) => id !== fitting.id) });
        setFitting(undefined);
      } : undefined}
      onSave={addFitting} /> : <button type="button" className="button secondary" onClick={() => {
      setFitting(makeFitting(measurement)); invalidate();
    }}>Add HVAC fitting</button>}
    {!!draft.connections.length && <ul aria-label="Draft HVAC connections">
      {draft.connections.map((connection) => {
        const key = hvacConnectionId(connection);
        const port = ports.find((item) => item.fittingId === connection.fittingId && item.name === connection.port);
        return <li key={key}>{labelForTip(connection.run)} ↔ {port?.label ?? "Missing fitting port"}{" "}
          <button className="text-button" type="button" onClick={() => update({
            ...draft, connections: draft.connections.filter((item) => hvacConnectionId(item) !== key),
          })}>Remove connection</button>
        </li>;
      })}
    </ul>}
    {!!tips.length && !!ports.length && <div className="valley-fields">
      <label className="field">Duct tip<select value={runTip} onChange={(event) => setRunTip(event.target.value)}>
        <option value="">Choose a saved run tip</option>
        {tips.filter(({ run }) => !usedTips.has(ductTipKey(run))).map(({ run, label }) =>
          <option key={ductTipKey(run)} value={ductTipKey(run)}>{label}</option>)}
      </select></label>
      <label className="field">Fitting port<select value={targetPort} onChange={(event) => setTargetPort(event.target.value)}>
        <option value="">Choose a measured fitting port</option>
        {ports.filter((item) => !usedPorts.has(portKey(item))).map((item) =>
          <option key={portKey(item)} value={portKey(item)}>{item.label}</option>)}
      </select></label>
      <button type="button" className="button secondary" disabled={!runTip || !targetPort} onClick={connect}>Link duct tip to fitting</button>
    </div>}
    {!!project.hvacLayout?.fieldReviews?.length && <ul aria-label="HVAC field observation history">
      {hvacFieldReviews(project).map(({ note: value, current: fresh }, index) =>
        <li key={index}>{fresh ? "Field observation" : "Earlier geometry"} · {value}</li>)}
    </ul>}
    <label className="field">New field observation (optional)<textarea value={note} maxLength={1500}
      onChange={(event) => { setNote(event.target.value); invalidate(); }} /></label>
    <div className="motion-actions">
      <button type="button" className="button secondary" disabled={!!fitting} onClick={check}>Preview HVAC layout</button>
      <button type="button" className="button primary" disabled={!!fitting || !current}
        onClick={() => current && onApply(current.source, draft, note)}>Apply HVAC layout</button>
    </div>
    {issue && <p role="alert">{issue}</p>}
    {current && <section className="valley-results" aria-label="HVAC preview findings">
      <p>{issues.size ? `${issues.size} findings to review` : "No unresolved modeled HVAC checks."}</p>
      {!!issues.size && <ul>{[...issues.values()].map(({ id, detail, recordIds, partIds }) =>
        <li key={id}><button type="button" className="text-button" onClick={() => {
          onPreview(current.records, recordIds[0]); onFocus(partIds[0]);
        }}>{detail}</button></li>)}</ul>}
    </section>}
  </div>;
}

function FittingFields({ fitting, project, measurement, onChange, onCancel, onSave, onRemove }: {
  fitting: HvacFitting;
  project: Project;
  measurement: V3 | null;
  onChange: (value: HvacFitting) => void;
  onCancel: () => void;
  onSave: () => void;
  onRemove?: () => void;
}) {
  const { kind, anchor } = fitting;
  const position = kind === "tee" ? "Tee axis intersection" : "Collar face";
  return <fieldset className="valley-results">
    <legend>Fitting measurements</legend>
    <div className="valley-fields">
      <label className="field">Fitting type<select value={kind} onChange={(event) => {
        const next = event.target.value as HvacFitting["kind"];
        const face = kind === "tee" ? fitting.inlet : fitting.face;
        const common = {
          id: fitting.id, name: fitting.name, airflow: fitting.airflow, diameter: fitting.diameter,
          position: fitting.position, forward: fitting.forward, up: fitting.up, width: fitting.width,
          height: fitting.height, depth: fitting.depth, anchor,
        };
        onChange(next === "tee" ? { ...common, kind: next, length: NaN, inlet: face, outlet: face, branch: face } :
          { ...common, kind: next, face });
      }}>
        {hvacFittingKinds.map((value) => <option key={value} value={value}>{
          value === "collar" ? "Equipment collar" : value === "tee" ? "Round tee" : "Boot / register or grille"
        }</option>)}
      </select></label>
      <label className="field">Fitting name<input value={fitting.name} maxLength={100}
        onChange={(event) => onChange({ ...fitting, name: event.target.value })} /></label>
      <label className="field">Fitting service<select value={fitting.airflow}
        onChange={(event) => onChange({ ...fitting, airflow: event.target.value as HvacFitting["airflow"] })}>
        {roundDuctAirflows.map((airflow) => <option key={airflow} value={airflow}>{airflow}</option>)}
      </select></label>
      <label className="field">Fitting diameter<select value={fitting.diameter}
        onChange={(event) => onChange({ ...fitting, diameter: Number(event.target.value) as HvacFitting["diameter"] })}>
        {roundDuctDiameters.map((diameter) => <option key={diameter} value={diameter}>{diameter} in</option>)}
      </select></label>
    </div>
    <div className="number-row">{coordinates.map((axis, index) => <LengthInput key={axis} label={`${position} ${axis}`}
      value={fitting.position[index]} min={-12000} max={12000} onChange={(value) => {
        const changed: V3 = [...fitting.position];
        changed[index] = value;
        onChange({ ...fitting, position: changed });
      }} />)}</div>
    {!!measurement && <button type="button" className="text-button"
      onClick={() => onChange({ ...fitting, position: measurement })}>Use Canvas measurement A</button>}
    <div className="valley-fields">
      {(["forward", "up"] as const).map((key) => <label className="field" key={key}>
        {key === "forward" ? kind === "tee" ? "Outlet direction" : "Collar direction" : kind === "tee" ? "Branch direction" : "Height direction"}
        <select value={fitting[key]} onChange={(event) => onChange({ ...fitting, [key]: event.target.value as HvacFitting[typeof key] })}>
          {hvacAxes.map((axis) => <option key={axis}>{axis}</option>)}
        </select>
      </label>)}
      <LengthInput label="Envelope width" value={fitting.width} max={120} onChange={(width) => onChange({ ...fitting, width })} />
      <LengthInput label={kind === "tee" ? "Main envelope height" : "Envelope height"} value={fitting.height}
        max={120} onChange={(height) => onChange({ ...fitting, height })} />
      <LengthInput label={kind === "tee" ? "Branch setback to tip" : "Envelope depth behind face"} value={fitting.depth}
        max={120} onChange={(depth) => onChange({ ...fitting, depth })} />
      {kind === "tee" && <LengthInput label="Main tip-to-tip length" value={fitting.length} max={120}
        onChange={(length) => onChange({ ...fitting, length })} />}
      {kind === "tee" ? (["inlet", "outlet", "branch"] as const).map((port) => <label className="field" key={port}>{port} fitting end
        <select value={fitting[port]} onChange={(event) => onChange({ ...fitting, [port]: event.target.value as RoundDuctEnd })}>
          <option value="plain">Plain</option><option value="crimped">Crimped</option>
        </select>
      </label>) : <label className="field">Collar end<select value={fitting.face}
        onChange={(event) => onChange({ ...fitting, face: event.target.value as typeof fitting.face })}>
        <option value="plain">Plain</option><option value="crimped">Crimped</option>
      </select></label>}
      <label className="field">Mounting reference<select value={anchor?.partId ?? ""} onChange={(event) => {
        const selected = project.pieces.find(({ id, offcut }) => id === event.target.value && !offcut);
        onChange({ ...fitting, anchor: selected && hvacAnchorPose(selected) });
      }}>
        <option value="">World coordinates</option>
        {anchor && !project.pieces.some(({ id, offcut }) => id === anchor.partId && !offcut) &&
          <option value={anchor.partId}>Missing mounting reference</option>}
        {project.pieces.filter(({ offcut }) => !offcut).map(({ id, name }) => <option key={id} value={id}>
          {partLabel(project, id)} · {name}</option>)}
      </select></label>
      {anchor && project.pieces.some(({ id, offcut }) => id === anchor.partId && !offcut) &&
        <button type="button" className="text-button" onClick={() => {
          const part = project.pieces.find(({ id }) => id === anchor.partId);
          if (part) onChange({ ...fitting, anchor: hvacAnchorPose(part) });
        }}>Refresh measured mounting reference</button>}
    </div>
    <div className="motion-actions">
      <button type="button" className="button secondary" onClick={onSave}>Keep fitting in draft</button>
      <button type="button" className="text-button" onClick={onCancel}>Cancel fitting edit</button>
      {onRemove && <button type="button" className="text-button" onClick={onRemove}>Remove fitting from draft</button>}
    </div>
  </fieldset>;
}
