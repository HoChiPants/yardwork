import { useMemo, useState, type FormEvent } from "react";
import { ZodError } from "zod";
import { LengthInput } from "./LengthInput";
import { uid, type Project, type V3 } from "./model";
import {
  fittedDrainOutlet, gravityDrainSegmentLine, plumbingAnchor, plumbingServiceLabel, plumbingServices,
  previewPlumbingFixture, reviewPlumbingFixture,
} from "./plumbingRoughIn";
import type { DrainWaypoint, FixtureSupply, GravityDrain, PlumbingFixtureInput } from "./plumbingRoughInSchema";
import { waterPortKey } from "./waterFittings";
import { waterFittingPorts } from "./waterFittingSchema";
import { reviewAduUtilities } from "./aduUtilities";
import { fixtureCatalogReferences, fixtureMountingCheckLine, inspectFixtureMounting } from "./plumbingFixtureCatalog";
import { savedHomeDepotDrainPipe } from "./homeDepotDrainPipe";

type Preview = ReturnType<typeof previewPlumbingFixture>;
type Props = {
  project: Project;
  measurement: { a: V3 | null; b: V3 | null };
  anchorIds?: { a?: string; b?: string };
  onMeasure: () => void;
  onPreview: (preview: Preview | undefined) => void;
  onApply: (preview: Preview) => void;
  onPressure: (id: string) => void;
};
const axes = ["X", "Y", "Z"] as const;
const ends = ["start", "end"] as const;
const blankPoint = (): DrainWaypoint => ({ id: uid(), point: [NaN, NaN, NaN] });

export function PlumbingRoughInPanel({ project, measurement, anchorIds, onMeasure, onPreview, onApply, onPressure }: Props) {
  const saved = project.plumbingFixture;
  const [draft, setDraft] = useState<PlumbingFixtureInput>(() => saved ? {
    name: saved.name, hot: saved.hot, cold: saved.cold, sinkDrainId: saved.sinkDrainId, gravity: saved.gravity,
    catalog: saved.catalog,
  } : { name: "Kitchen sink", hot: {}, cold: {}, sinkDrainId: project.sinkDrains?.[0]?.id });
  const [fieldIds, setFieldIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ basis: Project; value: Preview }>();
  const [savedPipeId, setSavedPipeId] = useState("");
  const current = useMemo(() => saved && reviewPlumbingFixture(project, saved), [project, saved]);
  const active = preview?.basis === project ? preview.value : undefined;
  const review = active?.review ?? current;
  const catalogOptions = fixtureCatalogReferences(project.homeDepotReferences);
  const catalog = inspectFixtureMounting(project.homeDepotReferences, draft.catalog);
  const selectedCatalog = draft.catalog;
  const gravity = draft.gravity;
  const drainPipes = (project.homeDepotReferences ?? []).map(savedHomeDepotDrainPipe).filter((pipe) => pipe !== undefined);
  const selectedPipe = drainPipes.find(({ internetNumber }) => internetNumber === savedPipeId);
  const outlets = useMemo(() => {
    const taken = new Set((project.waterFittings ?? []).flatMap(waterFittingPorts).map(waterPortKey));
    for (const stop of project.waterStops ?? []) taken.add(waterPortKey(stop.port));
    return (project.waterRuns ?? []).flatMap((run) => ends.map((end) => {
      const port = { runId: run.id, end };
      return { port, value: waterPortKey(port), label: `${run.name} · ${end}` };
    })).filter(({ value }) => !taken.has(value));
  }, [project]);
  const fittedDrain = project.sinkDrains?.find((drain) => drain.id === draft.sinkDrainId);
  const fittedPart = project.pieces.find(({ id }) => id === (gravity?.start === "trap-outlet" ? fittedDrain?.bodyId : fittedDrain?.tubeId));
  const fittedOutlet = useMemo(() => fittedDrainOutlet(project, draft.sinkDrainId, gravity?.start), [project, draft.sinkDrainId, gravity?.start]);

  function clearPreview() {
    setPreview(undefined);
    setError("");
    onPreview(undefined);
  }
  function update(next: Partial<PlumbingFixtureInput>) {
    setDraft((value) => ({ ...value, ...next }));
    clearPreview();
  }
  function updateGravity(next: Partial<GravityDrain>) {
    if (gravity) update({ gravity: { ...gravity, ...next } });
  }
  function updateWaypoint(index: number, change: Partial<DrainWaypoint>) {
    if (!gravity) return;
    if (change.point || "anchor" in change) setFieldIds((ids) => ids.filter((id) => id !== gravity.waypoints[index].id));
    updateGravity({ waypoints: gravity.waypoints.map((row, i) => i === index ? { ...row, ...change } : row) });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const value = previewPlumbingFixture(project, draft, gravity ? { measuredIds: fieldIds, notes } : undefined);
      setPreview({ basis: project, value });
      setError("");
      onPreview(value);
    } catch (issue) {
      onPreview(undefined);
      setPreview(undefined);
      setError(issue instanceof ZodError
        ? `Check the entered route and field measurements. ${issue.issues[0]?.message ?? ""}`
        : issue instanceof Error ? issue.message : "Check the entered route.");
    }
  }
  function setService(service: typeof plumbingServices[number], change: Partial<FixtureSupply>) {
    update({ [service]: { ...draft[service], ...change } });
  }

  return <>
    <h2 id="modal-title">Fixture rough-in</h2>
    {project.aduWorkflow?.utilities && <details className="field-section">
      <summary>ADU building connections</summary>
      <ul>{reviewAduUtilities(project.aduWorkflow.utilities).rows.filter(({ id }) => id !== "power").map(({ id, description, location }) =>
        <li key={id}>{description} · {location}</li>)}</ul>
      <p className="small-note">The sewer reference is the inside-bottom elevation. The fixture route uses pipe centerline elevations.</p>
    </details>}
    <form onSubmit={submit}>
      <label className="field">Fixture name
        <input required maxLength={80} value={draft.name} onChange={(e) => update({ name: e.target.value })} />
      </label>
      {(catalogOptions.length > 0 || selectedCatalog) && <fieldset className="field-section">
        <legend>Fixture product</legend>
        <label className="field">Saved Home Depot fixture
          <select value={catalog.reference?.internetNumber ?? (selectedCatalog ? "missing" : "")} onChange={(e) => {
            const chosen = catalogOptions.find(({ internetNumber }) => internetNumber === e.target.value);
            update({ catalog: chosen && { internetNumber: chosen.internetNumber, model: chosen.product?.model } });
          }}>
            <option value="">Select a saved fixture</option>
            {selectedCatalog && !catalog.reference && <option value="missing">Review the saved link for #{selectedCatalog.internetNumber}</option>}
            {catalogOptions.map(({ internetNumber, name }) => <option key={internetNumber} value={internetNumber}>{name}</option>)}
          </select>
        </label>
        {selectedCatalog && catalog.mounting && <>
          <p><a href={catalog.mounting.documentUrl} target="_blank" rel="noreferrer">Manufacturer mounting drawing</a>
            {" · "}{catalog.mounting.supplyConnection}</p>
          <LengthInput label="Measured deck thickness" value={selectedCatalog.deckThickness ?? NaN} min={0.01} max={24}
            onChange={(value) => update({ catalog: { ...selectedCatalog, deckThickness: Number.isFinite(value) ? value : undefined } })} />
          <LengthInput label="Smallest mounting hole diameter" value={selectedCatalog.holeDiameter ?? NaN} min={0.01} max={24}
            onChange={(value) => update({ catalog: { ...selectedCatalog, holeDiameter: Number.isFinite(value) ? value : undefined } })} />
          <label className="field">Existing mounting hole count
            <input type="number" min={1} max={12} step={1} value={selectedCatalog.holeCount ?? ""} onChange={(e) => {
              const value = e.currentTarget.valueAsNumber;
              update({ catalog: { ...selectedCatalog, holeCount: Number.isFinite(value) ? value : undefined } });
            }} />
          </label>
        </>}
      </fieldset>}
      {plumbingServices.map((service) => {
        const label = plumbingServiceLabel[service];
        const { fixtureEnd, source } = draft[service];
        const stop = fixtureEnd?.kind === "stop" ? fixtureEnd.stopId : undefined;
        const stub = fixtureEnd?.kind === "stub" ? waterPortKey(fixtureEnd.port) : undefined;
        const endValue = stop ? `stop/${stop}` : stub ?? "";
        const sourceValue = source ? waterPortKey(source) : "";
        return <fieldset className="field-section" key={service}>
          <legend>{label} supply</legend>
          <label className="field">{label} fixture end
            <select value={endValue} onChange={(e) => {
              const value = e.target.value;
              const port = outlets.find((row) => row.value === value)?.port;
              setService(service, { fixtureEnd: value.startsWith("stop/") ? { kind: "stop", stopId: value.slice(5) }
                : port ? { kind: "stub", port } : undefined });
            }}>
              <option value="">Choose shutoff or open stub</option>
              {stop && !project.waterStops?.some(({ id }) => id === stop) && <option value={endValue}>Missing saved shutoff</option>}
              {stub && !outlets.some(({ value }) => value === stub) && <option value={stub}>Unavailable saved stub</option>}
              {project.waterStops?.map(({ id, name }) => <option value={`stop/${id}`} key={id}>{name}</option>)}
              {outlets.map(({ label, value }) => <option key={value} value={value}>{label} · open stub</option>)}
            </select>
          </label>
          <label className="field">{label} field source boundary
            <select value={sourceValue} onChange={(e) =>
              setService(service, { source: outlets.find(({ value }) => value === e.target.value)?.port })}>
              <option value="">Choose supply inlet</option>
              {sourceValue && !outlets.some(({ value }) => value === sourceValue) &&
                <option value={sourceValue}>Unavailable saved inlet</option>}
              {outlets.map(({ label, value }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </fieldset>;
      })}
      <label className="field">Existing fitted sink drain
        <select value={draft.sinkDrainId ?? ""} onChange={(e) => update({ sinkDrainId: e.target.value || undefined })}>
          <option value="">Choose a fitted drain if modeled</option>
          {draft.sinkDrainId && !project.sinkDrains?.some(({ id }) => id === draft.sinkDrainId) &&
            <option value={draft.sinkDrainId}>Missing saved sink drain</option>}
          {project.sinkDrains?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="checkbox-field"><input type="checkbox" checked={!!gravity} onChange={(e) => {
        setFieldIds([]);
        setSavedPipeId("");
        update({ gravity: e.target.checked ? saved?.gravity ?? {
          start: "wall-stub", size: "", outsideDiameter: NaN, designSlope: NaN, waypoints: [blankPoint(), blankPoint()],
        } : undefined });
      }} /> Lay out a downstream gravity drain</label>
      {gravity && <fieldset className="field-section">
        <legend>Downstream gravity drain</legend>
        <p className="small-note">Use world inches with Y as elevation. Enter centerline points from the fixture toward the stack. Mark every change in direction and the vent takeoff.</p>
        <label className="field">Drain starts at
          <select value={gravity.start} onChange={(e) => updateGravity({ start: e.target.value === "wall-stub" ? "wall-stub" : "trap-outlet" })}>
            <option value="wall-stub">Wall stub</option><option value="trap-outlet">Trap outlet</option>
          </select>
        </label>
        {drainPipes.length > 0 && <label className="field">Use saved Home Depot drain pipe
          <select value={selectedPipe?.internetNumber ?? ""} onChange={(e) => {
            const pipe = drainPipes.find(({ internetNumber }) => internetNumber === e.target.value);
            setSavedPipeId(pipe?.internetNumber ?? "");
            if (pipe) updateGravity({ size: pipe.size, outsideDiameter: pipe.outsideDiameter });
          }}>
            <option value="">Enter pipe dimensions</option>
            {drainPipes.map((pipe) => <option key={pipe.internetNumber} value={pipe.internetNumber}>{pipe.name}</option>)}
          </select>
        </label>}
        {selectedPipe && <p className="small-note">Outside diameter {selectedPipe.outsideDiameter} in. · <a href={selectedPipe.url}
          target="_blank" rel="noreferrer">Home Depot listing {selectedPipe.internetNumber}</a></p>}
        <label className="field">Drain pipe size and material
          <input required maxLength={80} value={gravity.size} onChange={(e) => {
            setSavedPipeId("");
            updateGravity({ size: e.target.value });
          }} />
        </label>
        <LengthInput label="Drain outside diameter" required value={gravity.outsideDiameter} min={0.01} max={24}
          onChange={(outsideDiameter) => {
            setSavedPipeId("");
            updateGravity({ outsideDiameter });
          }} />
        <label className="field">Design fall per horizontal foot (in/ft)
          <input required type="number" min={0.0001} max={12} step="any"
            value={Number.isFinite(gravity.designSlope) ? gravity.designSlope : ""}
            onChange={(e) => updateGravity({ designSlope: e.currentTarget.valueAsNumber })} />
        </label>
        <button type="button" className="button secondary" onClick={onMeasure}>Measure on canvas</button>
        {gravity.waypoints.map((row, i) => {
          const last = i === gravity.waypoints.length - 1;
          const label = i === 0 ? "Drain start" : last ? "Drain or stack connection" : `Waypoint ${i}`;
          return <fieldset key={row.id} className="field-section">
            <legend>{label}</legend>
            {i === 0 && fittedOutlet &&
              <button type="button" className="text-button" onClick={() => updateWaypoint(i, { point: fittedOutlet, anchor: fittedPart ? plumbingAnchor(fittedPart) : undefined })}>
                {gravity.start === "wall-stub" ? "Use fitted wall tube outlet" : "Use fitted trap outlet"}
              </button>}
            <div className="inline">
              {(["a", "b"] as const).map((end) => {
                const point = measurement[end];
                const anchor = project.pieces.find(({ id }) => id === anchorIds?.[end]);
                return point && <button key={end} type="button" className="text-button" onClick={() =>
                  updateWaypoint(i, { point, anchor: anchor ? plumbingAnchor(anchor) : undefined })}>
                  Use measurement {end.toUpperCase()}
                </button>;
              })}
            </div>
            <div className="water-measurement-fields">
              {axes.map((axis, j) => <LengthInput key={axis} label={`${label} ${axis}`} required value={row.point[j]} min={-12000} max={12000}
                onChange={(value) => {
                  const point: V3 = [...row.point];
                  point[j] = value;
                  updateWaypoint(i, { point });
                }} />)}
            </div>
            <label className="field">Reference part for {label.toLowerCase()}
              <select value={row.anchor?.pieceId ?? ""} onChange={(e) => {
                const piece = project.pieces.find(({ id }) => id === e.target.value);
                updateWaypoint(i, { anchor: piece ? plumbingAnchor(piece) : undefined });
              }}>
                <option value="">Fixed world datum</option>
                {row.anchor && !project.pieces.some(({ id }) => id === row.anchor?.pieceId) && <option value={row.anchor.pieceId}>Missing reference</option>}
                {project.pieces.filter(({ offcut }) => !offcut).map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
              </select>
            </label>
            {row.anchor && <button className="text-button" type="button" onClick={() => {
              const piece = project.pieces.find(({ id, offcut }) => !offcut && id === row.anchor?.pieceId);
              if (piece) updateWaypoint(i, { anchor: plumbingAnchor(piece) });
            }}>Confirm reference at current geometry</button>}
            <label className="field">Specified fitting at {label.toLowerCase()}
              <input maxLength={80} value={row.fitting ?? ""} onChange={(e) => updateWaypoint(i, { fitting: e.target.value || undefined })} />
            </label>
            <label className="checkbox-field"><input type="checkbox" checked={!!row.vent}
              onChange={(e) => updateWaypoint(i, { vent: e.target.checked || undefined })} /> Vent takeoff at this point</label>
            <label className="checkbox-field"><input type="checkbox" checked={fieldIds.includes(row.id)} onChange={(e) => {
              setFieldIds((ids) => e.target.checked ? [...ids, row.id] : ids.filter((id) => id !== row.id));
              clearPreview();
            }} /> Record this point as field measured</label>
            {i > 0 && !last && <button type="button" className="text-button" onClick={() => {
              setFieldIds((ids) => ids.filter((id) => id !== row.id));
              updateGravity({ waypoints: gravity.waypoints.filter(({ id }) => id !== row.id) });
            }}>Remove waypoint</button>}
          </fieldset>;
        })}
        <button type="button" className="button secondary" disabled={gravity.waypoints.length >= 16} onClick={() =>
          updateGravity({ waypoints: [...gravity.waypoints.slice(0, -1), blankPoint(), gravity.waypoints.at(-1)!] })}>Add waypoint before stack</button>
        {!!fieldIds.length && <label className="field">Field measurement notes
          <textarea maxLength={500} value={notes} onChange={(e) => { setNotes(e.target.value); clearPreview(); }} />
        </label>}
      </fieldset>}
      <button type="submit" className="button secondary">Preview fixture rough-in</button>
    </form>
    {error && <p role="alert" className="form-error">{error}</p>}
    {review && <section className="field-section" aria-label={active ? "Fixture rough-in preview" : "Saved fixture rough-in"}>
      <h3>{active ? "Preview" : "Saved fixture review"}</h3>
      {plumbingServices.map((service) => {
        const { fixtureLabel, path, pressure, sourceLabel } = review[service];
        return <div key={service}>
          <p><strong>{plumbingServiceLabel[service]}</strong> · {[fixtureLabel, ...path, sourceLabel].filter(Boolean).join(" → ") || "Awaiting connections"}</p>
          {pressure.map(({ test, review }) => <button key={test.id} type="button" className="text-button"
            onClick={() => onPressure(test.id)}>{test.name} · {review.stale ? "Earlier layout" : "Current model scope"}</button>)}
        </div>;
      })}
      {review.gravity && <ul>{review.gravity.segments.map((segment, i) => <li key={segment.id}>{gravityDrainSegmentLine(segment, i)}</li>)}</ul>}
      {!!review.catalog.checks.length && <ul aria-label="Fixture mounting checks">
        {review.catalog.checks.map((check) => <li key={check.name}>{fixtureMountingCheckLine(check)}</li>)}
      </ul>}
      {review.findings.some(({ id }) => id !== "catalog-mounting") && <ul>{review.findings.filter(({ id }) => id !== "catalog-mounting").map(({ id, title, detail }) =>
        <li key={id}><strong>{title}</strong> · {detail}</li>)}</ul>}
      {!!saved?.observations?.length && <details>
        <summary>Saved field observations</summary>
        <ul>{saved.observations.map(({ id, basis, measuredIds, notes }) => <li key={id}>
          {basis.waypoints.filter((row) => measuredIds.includes(row.id)).map(({ point }) => `(${point.join(", ")}) in`).join(" to ")}
          {notes && ` · ${notes}`}
        </li>)}</ul>
      </details>}
      {active && <button type="button" className="button primary" onClick={() => onApply(active)}>Apply fixture rough-in</button>}
    </section>}
  </>;
}
