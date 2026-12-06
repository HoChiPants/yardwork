import { homeDepotReferenceKey } from "./homeDepotCatalogSchema";
import { duplexPlate, duplexReceptacle, electricalBoxReferenceIssue, electricalSavedBoxIssue, knownElectricalBox, wallCable, wallElectricalBoxes } from "./electricalProductEvidence";
import { wallProductMatches } from "./wallProductEvidence";
import { useMemo, useState } from "react";
import {
  addElectricalFieldReview, electricalDeviceAnchor, electricalMaterialOrders, electricalScope, previewElectricalLayout,
  readElectricalLayout, resolveElectricalDevice, reviewElectricalLayout,
} from "./electricalRoughIn";
import { electricalDeviceKinds, type ElectricalDevice, type ElectricalRoughIn, type ElectricalRoute } from "./electricalRoughInSchema";
import { formatMeasurement } from "./measurement";
import { uid, type Project, type V3, type WorkspaceDimensionAnchor } from "./model";
import { partLabel } from "./partLabels";

export type RoughInPointPick = (point: V3, anchor?: WorkspaceDimensionAnchor) => void;
export type ElectricalPreview = { source: Project; layout: ElectricalRoughIn };
export type ElectricalEntry = { placeOutlet?: boolean; routeId?: string };

function Coordinates({ label, point, onChange }: { label: string; point: V3; onChange: (point: V3) => void }) {
  return <div className="rough-in-coordinate">
    {(["X", "Y", "Z"] as const).map((axis, index) => <label key={axis}>{axis} (in)
      <input type="number" step="any" aria-label={`${label} ${axis}`}
        value={Number.isFinite(point[index]) ? +point[index].toFixed(5) : ""}
        onChange={(event) => {
          const next: V3 = [...point];
          next[index] = event.target.valueAsNumber;
          onChange(next);
        }} />
    </label>)}
  </div>;
}

function nextLabel(base: string, names: string[]) {
  let count = names.length + 1;
  while (names.some((name) => name.toLowerCase() === `${base} ${count}`.toLowerCase())) count++;
  return `${base} ${count}`;
}

export function ElectricalRoughInEditor({
  project, entry, preview, picking, onPreview, onApply, onPick, onFocus,
}: {
  project: Project;
  entry?: ElectricalEntry;
  preview?: ElectricalPreview;
  picking: boolean;
  onPreview: (preview?: ElectricalPreview) => void;
  onApply: (preview: ElectricalPreview) => void;
  onPick: (pick?: RoughInPointPick) => void;
  onFocus: (id: string) => void;
}) {
  const references = project.homeDepotReferences ?? [];
  const revision = JSON.stringify(project.electricalRoughIn ?? null);
  const [outlet] = useState<ElectricalDevice | undefined>(() => entry?.placeOutlet ? {
    id: uid(), kind: "receptacle", label: nextLabel("Receptacle", (project.electricalRoughIn?.devices ?? []).map(({ label }) => label)), position: [0, 0, 0],
  } : undefined);
  const [edited, setEdited] = useState(() => ({
    revision,
    layout: outlet ? { ...readElectricalLayout(project), devices: [...readElectricalLayout(project).devices, outlet] } : undefined,
  }));
  const layout = (revision === edited.revision && edited.layout) || readElectricalLayout(project);
  const [unplaced, setUnplaced] = useState(() => new Set(outlet ? [outlet.id] : []));
  const [deviceId, setDeviceId] = useState(outlet?.id ?? "");
  const [circuitId, setCircuitId] = useState("");
  const [routeId, setRouteId] = useState(entry?.routeId ?? "");
  const [pickLabel, setPickLabel] = useState("");
  const [observation, setObservation] = useState({ note: "", confirmed: false });
  const [error, setError] = useState("");
  const device = layout.devices.find(({ id }) => id === deviceId);
  const circuit = layout.circuits.find(({ id }) => id === circuitId);
  const route = layout.routes.find(({ id }) => id === routeId);
  const verified = preview?.source === project ? preview : undefined;
  const currentReview = useMemo(() => verified && reviewElectricalLayout(project, verified.layout), [project, verified]);
  const shownRouteId = route?.id;

  function act(operation: () => void) {
    try {
      operation();
      setError("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Review the draft values.");
    }
  }

  function edit(next: ElectricalRoughIn) {
    setEdited({ revision, layout: next });
    onPreview();
    if (picking) onPick();
    setError("");
  }

  function editDevice(next: ElectricalDevice) {
    edit({ ...layout, devices: layout.devices.map((item) => item.id === next.id ? next : item) });
  }

  function editRoute(next: ElectricalRoute) {
    edit({ ...layout, routes: layout.routes.map((item) => item.id === next.id ? next : item) });
  }

  function place(next: ElectricalDevice, point: V3, anchor?: { kind: "part" | "section"; id: string }) {
    editDevice({
      ...next, position: point,
      anchor: anchor && point.every(Number.isFinite)
        ? electricalDeviceAnchor(project, anchor.kind, anchor.id, point) : undefined,
    });
    if (point.every(Number.isFinite)) setUnplaced((previous) => {
      const placed = new Set(previous);
      placed.delete(next.id);
      return placed;
    });
  }

  function pick(label: string, select: RoughInPointPick) {
    setPickLabel(label);
    onPick((point, anchor) => act(() => select(point, anchor)));
  }

  function addDevice() {
    const next: ElectricalDevice = {
      id: uid(), label: nextLabel("Device", layout.devices.map(({ label }) => label)), kind: "receptacle", position: [0, 0, 0],
    };
    edit({ ...layout, devices: [...layout.devices, next] });
    setUnplaced((previous) => new Set([...previous, next.id]));
    setDeviceId(next.id);
  }

  function addCircuit() {
    const next = { id: uid(), name: nextLabel("Circuit", layout.circuits.map(({ name }) => name)) };
    edit({ ...layout, circuits: [...layout.circuits, next] });
    setCircuitId(next.id);
  }

  function addRoute() {
    const next: ElectricalRoute = {
      id: uid(), label: nextLabel("Cable route", layout.routes.map(({ label }) => label)),
      circuitId: circuit?.id ?? layout.circuits[0].id, cable: "", allowance: 0, waypoints: [],
      endpoints: layout.devices.slice(0, 2).map((device) => ({
        deviceId: device.id, position: resolveElectricalDevice(project, device).point,
      })) as ElectricalRoute["endpoints"],
    };
    edit({ ...layout, routes: [...layout.routes, next] });
    setRouteId(next.id);
    setObservation({ note: "", confirmed: false });
  }

  function previewDraft() {
    if (picking) onPick();
    const waiting = layout.devices.find(({ id }) => unplaced.has(id));
    if (waiting) throw Error(`Choose a position for ${waiting.label || "the new device"}.`);
    const checked = previewElectricalLayout(project, layout);
    onPreview({ source: project, layout: checked });
    if (shownRouteId) onFocus(shownRouteId);
  }

  return <section aria-label="Electrical layout" className="field-section rough-in-editor">
    <h3>Electrical layout</h3>
    <p>{electricalScope} Coordinates are X, Y, Z in inches.</p>
    {picking && <p role="status">Pick {pickLabel} on the canvas. <button type="button" className="text-button" onClick={() => onPick()}>Cancel pick</button></p>}
    <fieldset>
      <legend>Device markers</legend>
      <label>Device marker
        <select value={device?.id ?? ""} onChange={(event) => {
          if (picking) onPick();
          setDeviceId(event.target.value);
        }}>
          <option value="">Choose a device</option>
          {layout.devices.map(({ id, label }) => <option key={id} value={id}>{label || "Unnamed device"}</option>)}
        </select>
      </label>
      <button type="button" className="button secondary" disabled={layout.devices.length >= 100} onClick={addDevice}>Add device</button>
      {device && (() => {
        const point = device.position.every(Number.isFinite) ? resolveElectricalDevice(project, device).point : device.position;
        const activeParts = project.pieces.filter(({ offcut }) => !offcut);
        const activeSections = project.sections.filter(({ pieceIds }) => activeParts.some(({ id }) => pieceIds.includes(id)));
        const selectedAnchor = device.anchor ? `${device.anchor.kind}:${device.anchor.id}` : "";
        const missing = device.anchor && !(device.anchor.kind === "part"
          ? activeParts.some(({ id }) => id === device.anchor?.id)
          : activeSections.some(({ id }) => id === device.anchor?.id));
        return <>
          <label>Device name<input value={device.label} maxLength={80} onChange={(event) => editDevice({ ...device, label: event.target.value })} /></label>
          <label>Device type<select value={device.kind} onChange={(event) => editDevice({ ...device, products: undefined, kind: event.target.value as ElectricalDevice["kind"] })}>
            {Object.entries(electricalDeviceKinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
          </select></label>
          <label>Device anchor<select value={selectedAnchor} onChange={(event) => act(() => {
            const value = event.target.value;
            const kind = value.startsWith("part:") ? "part" : "section";
            place(device, point, value ? { kind, id: value.slice(kind.length + 1) } : undefined);
          })}>
            <option value="">Fixed workspace point</option>
            {missing && <option value={selectedAnchor}>Missing saved anchor</option>}
            <optgroup label="Parts">{activeParts.map(({ id, name }) => <option key={id} value={`part:${id}`}>{partLabel(project, id)} · {name}</option>)}</optgroup>
            <optgroup label="Sections">{activeSections.map(({ id, name }) => <option key={id} value={`section:${id}`}>{name}</option>)}</optgroup>
          </select></label>
          {device.kind === "receptacle" && <>
            <label>Sourced outlet box<select value={device.products?.box.id ?? ""} onChange={(event) => {
              const selected = wallElectricalBoxes.find(({ product }) => product.id === event.target.value);
              editDevice({ ...device, products: selected ? { box: selected.product, device: duplexReceptacle,
                plate: duplexPlate, face: device.products?.face ?? "front" } : undefined });
            }}>
              <option value="">Marker only</option>
              {wallElectricalBoxes.map((box) => <option key={box.product.id} value={box.product.id} disabled={!!electricalSavedBoxIssue(references, box)}>
                {box.product.name} · {box.size[2]} in deep · {box.packCount} per purchase unit
              </option>)}
              {device.products && !knownElectricalBox(device.products.box) && <option value={device.products.box.id}>Unreviewed saved box</option>}
            </select></label>
            {device.products && <>
              <label>Outlet wall face<select value={device.products.face}
                onChange={(event) => editDevice({ ...device, products: { ...device.products!, face: event.target.value as "front" | "back" } })}>
                <option value="front">Front</option><option value="back">Back</option>
              </select></label>
              <p className="small-note">
                One-gang duplex fit · <a href={device.products.device.listing?.url}>{device.products.device.model} receptacle</a>
                {" · "}<a href={device.products.plate.listing?.url}>{device.products.plate.model} plate</a>.
                Select the framed wall under Device anchor for model clearance.
              </p>
            </>}
            <details><summary>Compare reviewed outlet box dimensions</summary>
              <ul>{wallElectricalBoxes.map(({ product, size, packCount }) => <li key={product.id}>{product.name} ·
                {" "}{size.join(" × ")} in · {packCount} per purchase unit · <a href={product.listing?.url}>Listing</a>
                {" · "}<a href={product.facts[0].url}>Manufacturer specification</a></li>)}</ul>
              {references.flatMap((reference) => {
                const box = "internetNumber" in reference
                  ? wallElectricalBoxes.find(({ product }) => product.listing?.internetNumber === reference.internetNumber)
                  : undefined;
                if (!box && !/electrical.*box|outlet box/i.test(reference.name)) return [];
                const issue = box ? electricalBoxReferenceIssue(reference, box) : "Reference only · verify box type and dimensions";
                return [<p key={homeDepotReferenceKey(reference)}>{reference.name} · {issue ?? "Reviewed new-work fit"}</p>];
              })}
            </details>
          </>}
          {unplaced.has(device.id) && <p>Pick a canvas point or enter the marker coordinates.</p>}
          <Coordinates label="Device position" point={point} onChange={(next) => act(() => place(device, next, missing ? undefined : device.anchor))} />
          <div className="rough-in-actions">
            <button type="button" className="button secondary" onClick={() => pick("device position", (point, anchor) =>
              place(device, point, anchor ? { kind: "part", id: anchor.pieceId } : undefined))}>Pick device on canvas</button>
            {device.anchor && !missing && <button type="button" className="text-button" onClick={() => act(() => place(device, point, device.anchor))}>Re-anchor here</button>}
            <button type="button" className="text-button" onClick={() => edit({
              ...layout, devices: layout.devices.filter(({ id }) => id !== device.id),
              routes: layout.routes.map((route) => ({
                ...route, endpoints: route.endpoints.map((endpoint) =>
                  endpoint.deviceId === device.id && point.every(Number.isFinite) ? { ...endpoint, position: point } : endpoint) as ElectricalRoute["endpoints"],
              })),
            })}>Remove device</button>
          </div>
        </>;
      })()}
    </fieldset>
    <fieldset>
      <legend>Named circuits</legend>
      <label>Circuit<select value={circuit?.id ?? ""} onChange={(event) => setCircuitId(event.target.value)}>
        <option value="">Choose a circuit</option>
        {layout.circuits.map(({ id, name }) => <option key={id} value={id}>{name || "Unnamed circuit"}</option>)}
      </select></label>
      <button type="button" className="button secondary" disabled={layout.circuits.length >= 100} onClick={addCircuit}>Add circuit</button>
      {circuit && <>
        <label>Circuit name<input value={circuit.name} maxLength={80} onChange={(event) => edit({
          ...layout, circuits: layout.circuits.map((item) => item.id === circuit.id ? { ...item, name: event.target.value } : item),
        })} /></label>
        <button type="button" className="text-button" onClick={() => edit({
          ...layout, circuits: layout.circuits.filter(({ id }) => id !== circuit.id),
        })}>Remove circuit</button>
      </>}
    </fieldset>
    <fieldset>
      <legend>Cable routes</legend>
      <label>Cable route<select value={route?.id ?? ""} onChange={(event) => {
        if (picking) onPick();
        const id = event.target.value;
        setRouteId(id);
        setObservation({ note: "", confirmed: false });
        if (id) onFocus(id);
      }}>
        <option value="">Choose a route</option>
        {layout.routes.map(({ id, label }) => <option key={id} value={id}>{label || "Unnamed route"}</option>)}
      </select></label>
      <button type="button" className="button secondary" onClick={addRoute}
        disabled={layout.devices.length < 2 || !layout.circuits.length || layout.routes.length >= 100}>Add cable route</button>
      {(layout.devices.length < 2 || !layout.circuits.length) && <p>Add two device markers and a named circuit to draw a route.</p>}
      {route && <>
        <label>Route name<input value={route.label} maxLength={80} onChange={(event) => editRoute({ ...route, label: event.target.value })} /></label>
        <label>Route circuit<select value={route.circuitId} onChange={(event) => editRoute({ ...route, circuitId: event.target.value })}>
          {!layout.circuits.some(({ id }) => id === route.circuitId) && <option value={route.circuitId}>Missing circuit</option>}
          {layout.circuits.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        {route.endpoints.map(({ deviceId }, index) => <label key={index}>{index ? "Finish device" : "Start device"}
          <select value={deviceId} onChange={(event) => {
            const selected = layout.devices.find(({ id }) => id === event.target.value);
            if (!selected) return;
            const endpoints: ElectricalRoute["endpoints"] = [...route.endpoints];
            endpoints[index] = { deviceId: selected.id, position: resolveElectricalDevice(project, selected).point };
            editRoute({ ...route, endpoints });
          }}>
            {!layout.devices.some(({ id }) => id === deviceId) && <option value={deviceId}>Missing device</option>}
            {layout.devices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>)}
        <label>Cable designation<input value={route.cable} maxLength={80} onChange={(event) => editRoute({ ...route, cable: event.target.value, stock: undefined })} /></label>
        <label>Sourced cable stock<select value={wallProductMatches(route.stock, wallCable) ? wallCable.id : ""} onChange={(event) =>
          editRoute({ ...route, stock: event.target.value ? wallCable : undefined,
            cable: event.target.value ? "14/2 NM-B with ground" : route.cable })}>
          <option value="">Enter a cable designation</option>
          <option value={wallCable.id}>{wallCable.name}</option>
        </select></label>
        {route.stock && <p className="small-note">Stock length is sourced. Measure the jacket for clearance. Have an electrician verify circuit sizing and suitability.</p>}
        <label>Length allowance (in)<input type="number" min={0} step="any" value={Number.isFinite(route.allowance) ? route.allowance : ""}
          onChange={(event) => editRoute({ ...route, allowance: event.target.valueAsNumber })} /></label>
        <label>Measured maximum outside cable width (in)<input type="number" min={0.01} step="any" value={route.diameter ?? ""}
          onChange={(event) => editRoute({ ...route, diameter: event.target.value === "" ? undefined : event.target.valueAsNumber })} /></label>
        {route.waypoints.map((point, index) => <fieldset key={index}>
          <legend>Waypoint {index + 1}</legend>
          <Coordinates label={`Waypoint ${index + 1}`} point={point} onChange={(next) =>
            editRoute({ ...route, waypoints: route.waypoints.map((value, slot) => slot === index ? next : value) })} />
          <div className="rough-in-actions">
            <button type="button" className="text-button" onClick={() => pick(`waypoint ${index + 1}`, (point) =>
              editRoute({ ...route, waypoints: route.waypoints.map((value, slot) => slot === index ? point : value) }))}>Pick waypoint {index + 1}</button>
            <button type="button" className="text-button" onClick={() =>
              editRoute({ ...route, waypoints: route.waypoints.filter((_, slot) => slot !== index) })}>Remove waypoint {index + 1}</button>
          </div>
        </fieldset>)}
        <div className="rough-in-actions">
          <button type="button" className="button secondary" disabled={route.waypoints.length >= 64}
            onClick={() => pick("next route waypoint", (point) =>
              editRoute({ ...route, waypoints: [...route.waypoints, point] }))}>Pick next waypoint on canvas</button>
          <button type="button" className="text-button" disabled={route.waypoints.length >= 64}
            onClick={() => editRoute({ ...route, waypoints: [...route.waypoints, [0, 0, 0]] })}>Enter waypoint</button>
          <button type="button" className="text-button" onClick={() => edit({
            ...layout, routes: layout.routes.filter(({ id }) => id !== route.id),
          })}>Remove route</button>
        </div>
      </>}
    </fieldset>
    {error && <p className="placement-warning" role="alert">{error}</p>}
    <div className="rough-in-actions">
      <button type="button" className="button secondary" onClick={() => act(previewDraft)}>Preview electrical layout</button>
      <button type="button" className="button" disabled={!verified} onClick={() => act(() => {
        if (!verified) return;
        onApply(verified);
        setEdited({ revision, layout: undefined });
      })}>Apply electrical layout</button>
      {edited.layout && revision === edited.revision && <button type="button" className="text-button"
        onClick={() => {
          edit(readElectricalLayout(project));
          setEdited({ revision, layout: undefined });
          if (picking) onPick();
        }}>Discard draft</button>}
    </div>
    {verified && currentReview && <div role="status">
      <strong>Electrical preview</strong>
      {electricalMaterialOrders(project, verified.layout, currentReview).map(({ product, required, basis, issue }) =>
        <p key={product.id}>{product.name} · {issue ?? `${required} purchase unit(s) · ${basis}`}</p>)}
      <p>{verified.layout.devices.length} device markers · {currentReview.routes.length} cable routes · {formatMeasurement(currentReview.routes.reduce((sum, row) => sum + row.length, 0))} drawn</p>
      {currentReview.routes.map(({ route, length, record }) => <p key={route.id}>
        {route.label} · {formatMeasurement(length)} drawn + {formatMeasurement(route.allowance)} allowance · {record.findings.filter(({ severity }) => severity === "conflict").length} modeled conflicts
      </p>)}
    </div>}
    {route && verified && <fieldset>
      <legend>Pre-concealment field review</legend>
      <label>Field observation<textarea maxLength={600} value={observation.note}
        onChange={(event) => setObservation({ ...observation, note: event.target.value })} /></label>
      <label className="rough-in-checkbox"><input type="checkbox" checked={observation.confirmed}
        onChange={(event) => setObservation({ ...observation, confirmed: event.target.checked })} /> I reviewed these endpoints, route and actual site conditions.</label>
      <button type="button" className="text-button" disabled={!observation.confirmed && !observation.note.trim()}
        onClick={() => act(() => {
          const next = addElectricalFieldReview(project, verified.layout, route.id, observation.note, observation.confirmed);
          setEdited({ revision, layout: next });
          onPreview({ source: project, layout: next });
          setObservation({ note: "", confirmed: false });
        })}>Add field review to preview</button>
    </fieldset>}
    {layout.fieldReviews.length > 0 && <details className="field-section">
      <summary>Field review history · {layout.fieldReviews.length}</summary>
      {layout.fieldReviews.map((review) => <p key={review.id}>
        {review.routeLabel} · {review.at.slice(0, 10)} · {formatMeasurement(review.length)} recorded
        {review.note ? ` · ${review.note}` : ""}
      </p>)}
    </details>}
  </section>;
}
