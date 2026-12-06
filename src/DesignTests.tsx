import { ChevronRight, CloudRain, Droplets, PaintRoller, Pause, Play, RotateCcw, Thermometer, Wind, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import { Box3 } from "three";
import { DesignParticles, HeatFaces, PaintPass, RainRunoff, TestClock, TestRoutes, TestTarget } from "./DesignTestEffects";
import { Scene } from "./Scene";
import { PreviewBoundary } from "./PreviewBoundary";
import { heatTransfer, testGeometry, ventilationHeatTransfer, type RunoffTrace, type TestFace } from "./designTestGeometry";
import { ductTrace, heatPaths, isOutdoorBuild, modeledRoutes, routeEffect, testFlow } from "./designTestScenarios";
import { defaultDesignTestSettings, type DesignTestSettings, type TestMode } from "./designTestSettings";
import { outdoorAirflowMax, savedFanAirflowRatings } from "./fanAirflowCatalog";
import { savedRoomAirCleanerRatings } from "./roomAirCleanerCatalog";
import { RoomAirCleanerEstimate } from "./RoomAirCleanerEstimate";
import { savedInsulationRatings } from "./insulationCatalog";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { motionDirectionLimit, reviewMotion } from "./mechanismMotion";
import { paintFaces, type PaintFace } from "./paintPlanSchema";
import { passesWindowOutlet, windowRainOutlets, type WindowDrainageTrace } from "./windowRainDrainage";
import { canMeasurePaintFaces, paintReviews } from "./painting";
import "./DesignTests.css";

const modes = [
  { id: "rain", label: "Rain", icon: CloudRain },
  { id: "air", label: "Airflow", icon: Wind },
  { id: "heat", label: "Heat exchange", icon: Thermometer },
  { id: "water", label: "Water splash", icon: Droplets },
  { id: "paint", label: "Painting", icon: PaintRoller },
] as const;
const extras = [
  { id: "tornado", label: "Tornado", caption: "A dust funnel takes a lap through the shop." },
  { id: "hurricane", label: "Hurricane", caption: "Spiraling wind and slanted rain sweep over the model." },
  { id: "earthquake", label: "Earthquake", caption: "The workbench got the hiccups." },
] as const;
const directions = [["0", "Front"], ["45", "Front right"], ["90", "Right"], ["135", "Back right"],
  ["180", "Back"], ["225", "Back left"], ["270", "Left"], ["315", "Front left"]];
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const ignore = () => {};
const emptyParts: Project["pieces"] = [];
const emptyFaces: TestFace[] = [];

function RunoffSummary({ traces, project }: { traces: RunoffTrace[]; project: Project }) {
  const landings = new Map<string, { piece: TestFace["piece"]; count: number }>();
  let ground = 0;
  for (const { destination } of traces) {
    if (destination.kind === "ground") {
      ground++;
      continue;
    }
    const { piece } = destination;
    const landing = landings.get(piece.id) ?? { piece, count: 0 };
    landing.count++;
    landings.set(piece.id, landing);
  }
  const parts = [...landings.values()].sort((a, b) => b.count - a.count || a.piece.name.localeCompare(b.piece.name));
  return <section className="design-tests-runoff" aria-label="Runoff destinations">
    <h3>Runoff destinations</h3>
    {traces.length === 0 ? <p>No sampled paths reach an edge and drain.</p> : <ul className="design-tests-hits">
      <li><span><i className="runoff-ground" /> Ground</span><strong>{ground}</strong></li>
      {parts.map(({ piece, count }) => <li key={piece.id}>
        <span><i className="runoff-part" /> {partLabel(project, piece.id)} · {piece.name}</span><strong>{count}</strong>
      </li>)}
    </ul>}
    <details>
      <summary>Runoff assumptions</summary>
      <p>Counts show the first landing of each sampled runoff path. A subset of paths is drawn so you can see the landings while paused. The ground is modeled as a flat plane. Window sill drainage follows one more leg where current saved flashing applies. Standing water needs a separate check.</p>
    </details>
  </section>;
}

function WindowDrainageSummary({ traces, unavailable }: { traces: WindowDrainageTrace[]; unavailable: number }) {
  const groups = new Map<string, WindowDrainageTrace[]>();
  for (const trace of traces) {
    const group = groups.get(trace.sill.id) ?? [];
    group.push(trace);
    groups.set(trace.sill.id, group);
  }
  return <section className="design-tests-runoff" aria-label="Window sill drainage">
    <h3>Window sill drainage</h3>
    {unavailable > 0 && <p>Review {unavailable} saved window flashing {unavailable === 1 ? "record" : "records"} against the current framing.</p>}
    {!traces.length && <p>No runoff samples land inside a current modeled window pan.</p>}
    {[...groups].map(([id, group]) => {
      const results = new Map<string, { label: string; count: number; open: boolean }>();
      for (const trace of group) {
        const { outcome } = trace;
        const open = passesWindowOutlet(trace);
        const key = "piece" in outcome ? `${outcome.kind}/${outcome.piece.id}` : outcome.kind;
        const label = outcome.kind === "blocked" ? `Blocked by ${outcome.piece.name}`
          : outcome.kind === "part" ? `Discharges to ${outcome.piece.name}`
          : outcome.kind === "ground" ? "Discharges to ground" : "Stops between saved outlet gaps";
        const entry = results.get(key) ?? { label, count: 0, open };
        entry.count++;
        results.set(key, entry);
      }
      return <div key={id}>
        {groups.size > 1 && <h4>{group[0].sill.name}</h4>}
        <p>{group.filter(passesWindowOutlet).length} of {group.length} sill samples have a modeled outlet</p>
        <ul className="design-tests-hits">
          {[...results].map(([key, { label, count, open }]) => <li key={key}>
            <span><i className={open ? "runoff-window-open" : "runoff-window-blocked"} /> {label}</span><strong>{count}</strong>
          </li>)}
        </ul>
      </div>;
    })}
    <details>
      <summary>Window drainage assumptions</summary>
      <p>A probe starts each runoff sample above its sill landing and moves straight toward the saved exterior face.
        It checks for a saved outlet gap at that position and for solid obstructions up to ¼ in beyond the face.
        An open path drops to the next modeled surface or ground. Lateral flow, ponding, and drain capacity need separate checks.</p>
    </details>
  </section>;
}

function RedrawOnSeek({ time }: { time: number }) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => { invalidate(); }, [invalidate, time]);
  return null;
}

function Range({ label, value, min, max, suffix = "", onChange }: {
  label: string; value: number; min: number; max: number; suffix?: string; onChange: (value: number) => void;
}) {
  return <label className="test-range">
    <span>{label}<output>{value}{suffix}</output></span>
    <input aria-label={label} type="range" min={min} max={max} value={value}
      onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
  </label>;
}

export function DesignTests({ project, selection, onKeepSettings, onClose, onTimeline }: {
  project: Project;
  selection?: string | null;
  onKeepSettings: (settings: DesignTestSettings) => void;
  onClose: () => void;
  onTimeline: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const playhead = useRef(0);
  const [settings, setSettings] = useState(() => project.designTestSettings ??
    defaultDesignTestSettings(isOutdoorBuild(project) ? "rain" : "air", selection ?? ""));
  const {
    mode, angle, wind, intensity, routeId, reverse, openingId, openingPercent, offsetX, offsetZ,
    inside, outside, rValue, comparison, insulationKey, heatSource, manualCfm, fanRatingKey,
    recovery, heatRouteId, paintColor, planId, face, chosenPart,
  } = settings;
  const [settingsError, setSettingsError] = useState<string>();
  const [playing, setPlaying] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [seekRevision, setSeekRevision] = useState(0);
  const [view, setView] = useState({ preset: "iso", nonce: 0 });
  const [xray, setXray] = useState(false);
  const parts = useMemo(() => project.pieces.filter(({ offcut }) => !offcut), [project]);
  const airExchange = mode === "heat" && heatSource === "air";
  const trade = mode === "air" || airExchange ? "hvac" : mode === "water" ? "plumbing" : null;
  const routes = useMemo(() => trade ? modeledRoutes(project, trade) : [], [project, trade]);
  const route = !airExchange ? routes.find(({ id }) => id === routeId) : undefined;
  const heatRoute = airExchange ? routes.find(({ id }) => id === heatRouteId) ?? routes[0] : undefined;
  const missingRoute = airExchange ? !!heatRouteId && heatRoute?.id !== heatRouteId : !!trade && !!routeId && !route;
  const routeSpeed = Math.max(10, wind);
  const baseModel = useMemo(() => testGeometry(project), [project]);
  const openings = useMemo(() => (project.motionPlans ?? []).filter(({ mechanism }) => mechanism.kind === "hinge"), [project]);
  const opening = !route && (mode === "rain" || mode === "air") ? openings.find(({ id }) => id === openingId) : undefined;
  const openingReview = useMemo(() => {
    if (opening) try {
      const review = reviewMotion(project, opening);
      const stop = motionDirectionLimit(review, "opening");
      return { review, travel: stop.travel, limited: stop.inspectAt !== undefined };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Review the saved opening in the workshop." };
    }
    return null;
  }, [opening, project]);
  const openingBounds = useMemo(() => openingReview?.review?.preview(0).bounds, [openingReview]);
  const posedProject = useMemo(() => {
    if (!openingReview?.review || !openingPercent) return project;
    const { pieces, finishedFixedPieces } = openingReview.review.preview(openingReview.travel * openingPercent / 100);
    const moved = new Map([...(finishedFixedPieces ?? []), ...pieces].map((piece) => [piece.id, piece]));
    return { ...project, pieces: project.pieces.map((piece) => moved.get(piece.id) ?? piece) };
  }, [project, openingReview, openingPercent]);
  const model = useMemo(() => posedProject === project ? baseModel : testGeometry(posedProject), [posedProject, project, baseModel]);
  const active = parts.find(({ id }) => id === chosenPart) ?? parts[0];
  const paintPart = active && canMeasurePaintFaces(active) ? active : parts.find(canMeasurePaintFaces);
  const selectedPiece = mode === "paint" ? paintPart : active;
  const selectedId = selectedPiece?.id ?? "";
  const activeFaces = model.facesByPart.get(selectedId) ?? emptyFaces;
  const onFace = useMemo(() => activeFaces.filter((surface) => surface.face === face), [activeFaces, face]);
  const heatArea = onFace.reduce((sum, surface) => sum + surface.area, 0);
  const fanRatings = useMemo(() => savedFanAirflowRatings(project.homeDepotReferences), [project.homeDepotReferences]);
  const airCleanerRatings = useMemo(() => savedRoomAirCleanerRatings(project.homeDepotReferences), [project.homeDepotReferences]);
  const insulationRatings = useMemo(() => savedInsulationRatings(project.homeDepotReferences), [project.homeDepotReferences]);
  const comparisonInsulation = insulationRatings.find(({ key }) => key === insulationKey);
  const comparisonR = comparisonInsulation?.rValue ?? comparison;
  const fanRating = fanRatings.find(({ key }) => key === fanRatingKey);
  const cfm = fanRating?.cfm ?? manualCfm;
  const previews = useMemo(() => mode === "paint" ? paintReviews(project)
    .flatMap(({ plan, issue }) => !issue && plan.surface.kind === "modeled" ? [{ ...plan, surface: plan.surface }] : []) : [], [project, mode]);
  const plannedPaint = previews.find(({ id }) => id === planId);
  const paintParts = useMemo(() => plannedPaint ? parts.filter(({ id }) => plannedPaint.surface.partIds.includes(id))
    : paintPart ? [paintPart] : emptyParts, [plannedPaint, paintPart, parts]);
  const previewFace = useMemo(() => plannedPaint?.surface.faces ?? [face], [plannedPaint, face]);
  const settingsToKeep = useMemo(() => ({
    ...settings,
    routeId: trade && !airExchange ? route?.id ?? "" : settings.routeId,
    heatRouteId: airExchange ? heatRoute?.id ?? "" : settings.heatRouteId,
    openingId: mode === "rain" || mode === "air" && !route ? opening?.id ?? "" : settings.openingId,
    chosenPart: mode === "water" && !route || mode === "heat" && !airExchange || mode === "paint" && !plannedPaint
      ? selectedId : settings.chosenPart,
    planId: mode === "paint" ? plannedPaint?.id ?? "" : settings.planId,
    fanRatingKey: airExchange ? fanRating?.key ?? "" : settings.fanRatingKey,
    insulationKey: mode === "heat" && !airExchange ? comparisonInsulation?.key ?? "" : settings.insulationKey,
  }), [settings, trade, airExchange, route, heatRoute, mode, opening, selectedId, plannedPaint, fanRating, comparisonInsulation]);
  const settingsKept = JSON.stringify(project.designTestSettings) === JSON.stringify(settingsToKeep);
  const source = useMemo(() => ({
    angle: (angle + 180) % 360, wind, intensity, targetId: mode === "water" ? selectedId : "", offsetX, offsetZ,
  }), [mode, angle, wind, intensity, selectedId, offsetX, offsetZ]);
  const windowOutlets = useMemo(() => mode === "rain" ? windowRainOutlets(posedProject) : undefined, [mode, posedProject]);
  const { effect, ranked, strikes, samples, drips, runoffTraces, windowTraces, aim } = useMemo(() =>
    testFlow(model, route ? "heat" : mode, source, baseModel, windowOutlets?.bySill),
    [model, mode, route, source, baseModel, windowOutlets]);
  const closedStrikes = useMemo(() => openingReview?.review ? testFlow(baseModel, mode, source).strikes : null,
    [openingReview, baseModel, mode, source]);
  const visibleEffect = useMemo(() => route ? { ...effect, paths: routeEffect(route, reverse, mode === "water", 0.65 + routeSpeed / 65) }
    : airExchange ? { ...effect, paths: heatRoute && inside !== outside && cfm > 0
      ? routeEffect(heatRoute, false, false, 0.6 + cfm / 150).map((path) => ({
        ...path, color: inside > outside ? "#e17828" : "#40a6da",
      })) : [] }
    : mode === "heat" ? { ...effect, paths: heatPaths(onFace, inside - outside, rValue, model.reach) }
    : effect, [effect, route, reverse, mode, routeSpeed, onFace, inside, outside, rValue, model.reach, airExchange, heatRoute, cfm]);
  const guideRoute = route ?? heatRoute;
  const trace = useMemo(() => guideRoute && ductTrace(guideRoute, !!route && reverse), [guideRoute, route, reverse]);
  const routeBounds = useMemo(() => {
    if (!guideRoute) return undefined;
    const box = new Box3().setFromPoints(guideRoute.paths.flat()).expandByScalar(2);
    return { min: box.min.toArray(), max: box.max.toArray() };
  }, [guideRoute]);
  const routeGuides = useMemo(() => guideRoute ? guideRoute.paths.map((points) => ({
    points, duration: 1, color: trace?.cannotEnter ? "#6b726e" : mode === "water" ? "#368cae" : "#267c73",
  })) : [], [guideRoute, mode, trace]);
  const extra = extras.find(({ id }) => id === mode);
  const wetWeather = mode === "rain" || mode === "hurricane";
  const coveredPaths = strikes > 0 ? `${strikes} of ${samples} sampled paths hit the model.` : `All ${samples} sampled paths clear the model.`;
  const previewUnavailable = <p className="design-tests-empty">3D playback requires WebGL. Scenario readings remain available.</p>;

  useEffect(() => { dialog.current?.showModal(); }, []);

  function goTo(time: number) {
    playhead.current = time;
    if (slider.current) slider.current.value = String(time);
    setSeekRevision((count) => count + 1);
  }
  function update<T extends keyof DesignTestSettings>(key: T, value: DesignTestSettings[T]) {
    setSettingsError(undefined);
    setSettings((previous) => ({ ...previous, [key]: value }));
  }
  function choose(next: TestMode) {
    if (next === mode) return;
    goTo(0);
    setSettingsError(undefined);
    setSettings((previous) => ({ ...previous, mode: next, routeId: "", reverse: false }));
  }
  function keepSettings() {
    try {
      onKeepSettings(settingsToKeep);
      setSettings(settingsToKeep);
      setSettingsError(undefined);
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : "Could not keep the scenario settings.");
    }
  }


  return <dialog ref={dialog} className="design-tests" aria-labelledby="design-tests-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header className="design-tests-header">
      <div><h2 id="design-tests-title">Design Tests</h2><p>{project.name}</p></div>
      <button className="design-tests-build" type="button" onClick={onTimeline}>Build timeline <ChevronRight size={15} /></button>
      <button className="icon-button" type="button" aria-label="Close design tests" onClick={onClose} autoFocus><X size={20} /></button>
    </header>
    {!parts.length ? <>
      {airCleanerRatings.length > 0 && <aside className="design-tests-settings" aria-label="Scenario settings">
        <RoomAirCleanerEstimate ratings={airCleanerRatings} initiallyOpen />
      </aside>}
      <p className="design-tests-empty">Place a part to try airflow, water, heat, or a paint finish on your model.</p>
    </> : <>
      <nav className="design-tests-scenarios" aria-label="Design test scenarios">
        {modes.map(({ id, label, icon: Icon }) => <button type="button" aria-pressed={id === mode} key={id} onClick={() => choose(id)}>
          <Icon size={17} aria-hidden="true" /> {label}
        </button>)}
      </nav>
      <div className="design-tests-layout">
        <div className="design-tests-stage" data-scenario={mode}>
          <div className="design-tests-camera" role="group" aria-label="Preview view">
            {[["iso", "Orbit"], ["front", "Front"], ["top", "Top"], ["bottom", "Bottom"]].map(([preset, label]) =>
              <button key={preset} type="button" aria-pressed={view.preset === preset}
                onClick={() => setView(({ nonce }) => ({ preset, nonce: nonce + 1 }))}>{label}</button>)}
            <button type="button" aria-pressed={xray} onClick={() => setXray(!xray)}>X-ray</button>
          </div>
          <PreviewBoundary fallback={previewUnavailable}>
            <Scene project={posedProject} selected={null} selectedSectionId={null}
              mode="rotate" readOnly snap={false} explode={false} xray={false} previewXray={xray}
              previewUnderside stage={null} view={view} fitToView motionBounds={routeBounds ?? openingBounds}
              onSelect={ignore} onMove={ignore} onSectionMove={ignore} onCamera={ignore}
              previewTone={extra && mode !== "earthquake" ? "storm" : wetWeather ? "rain" : undefined}
              previewShake={mode === "earthquake" ? { playhead, reach: model.reach } : undefined}
              previewFallback={previewUnavailable}
              previewLayers={<>
                <TestClock playing={playing} playhead={playhead} slider={slider} finite={mode === "paint"}
                  onFinish={() => setPlaying(false)} />
                <RedrawOnSeek time={seekRevision} />
                <DesignParticles effect={visibleEffect} playhead={playhead} />
                {mode === "rain" && <RainRunoff traces={runoffTraces} windows={windowTraces} />}
                {guideRoute && <TestRoutes paths={routeGuides} stopped={trace?.cannotEnter}
                  markers={trace?.markers} markerColor={trace?.problemColor} />}
                {!route && mode === "water" && <TestTarget faces={activeFaces} />}
                {mode === "heat" && !airExchange && <HeatFaces faces={onFace} warming={inside >= outside} />}
                {mode === "paint" && <PaintPass pieces={paintParts} faces={previewFace} color={paintColor}
                  coats={plannedPaint?.topcoat.coats ?? 1} playhead={playhead} />}
              </>} />
          </PreviewBoundary>
        </div>
        <aside className="design-tests-settings" aria-label="Scenario settings">
          <div className="design-tests-keep">
            <button type="button" disabled={settingsKept} onClick={keepSettings}>Keep settings</button>
            {settingsKept && <small role="status">Kept in this project. Save project to update the library.</small>}
            {settingsError && <small role="alert">{settingsError}</small>}
          </div>
          {missingRoute && <p role="status">The saved route is unavailable. Choose another flow source or keep the current preview.</p>}
          {extra ? <>
            <h3>{extra.label}</h3><p>{extra.caption}</p><p>Just for fun. Parts return to their original pose when you switch tests.</p>
          </> : <>
            {mode === "heat" && <label>Heat transfer
              <select value={heatSource} onChange={(event) => update("heatSource", event.currentTarget.value === "air" ? "air" : "face")}>
                <option value="face">Through a part face</option>
                <option value="air">Ventilation and heat recovery</option>
              </select>
            </label>}
            {trade && !airExchange && routes.length > 0 && <label>Flow source
              <select value={route?.id ?? ""} onChange={(event) => { update("routeId", event.currentTarget.value); goTo(0); }}>
                <option value="">{mode === "air" ? "Across the model" : "Pour from above"}</option>
                {routes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>}
            {route ? <>
              <label className="design-test-check"><input type="checkbox" checked={reverse}
                onChange={(event) => update("reverse", event.currentTarget.checked)} /> Reverse display direction</label>
              <Range label="Playback flow speed" value={routeSpeed} min={10} max={100} suffix="%" onChange={(value) => update("wind", value)} />
              <p className="design-tests-reading">{route.label}</p>
              {trace && <div className="design-tests-route-result" role="status">
                <strong>{trace.connected ? "Duct connected" : "Duct disconnected"}</strong>
                <p>{trace.detail}</p>
              </div>}
              <p>{route.issues ? `${route.issues} saved layout ${route.issues === 1 ? "finding" : "findings"}. Review the route in the workshop.` : "Showing the saved centerline."} Display direction is adjustable.</p>
              <details>
                <summary>Route assumptions</summary>
                <p>Centerline tracer showing route geometry. Pressure, flow rate, and capacity require a separate analysis.</p>
                {trace && <p>Continuity uses the saved HVAC links, measured tip alignment, and the path to an equipment collar.
                  Orange markers identify open or invalid duct tips.</p>}
              </details>
            </> : <>
              {(mode === "rain" || mode === "air") && <>
                {mode === "air" && routes.length === 0 && <p>Airflow passes across the model. Add a duct or vent to trace a saved route.</p>}
                <label>{mode === "rain" ? "Rain from" : "Air from"}
                  <select value={angle} onChange={(event) => update("angle", Number(event.currentTarget.value))}>
                    {directions.map(([id, label]) => <option value={id} key={id}>{label}</option>)}
                  </select>
                </label>
                {mode === "rain" && <Range label="Rain intensity" value={intensity} min={5} max={100} suffix="%" onChange={(value) => update("intensity", value)} />}
                <Range label={mode === "rain" ? "Crosswind" : "Tracer speed"} value={mode === "rain" ? wind : Math.max(10, wind)}
                  min={mode === "rain" ? 0 : 10} max={100} suffix="%" onChange={(value) => update("wind", value)} />
                {openings.length > 0 && <label>Test an opening
                  <select value={opening?.id ?? ""} onChange={(event) => update("openingId", event.currentTarget.value)}>
                    <option value="">Saved position</option>
                    {openings.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </label>}
                {openingReview?.error && <p role="status">{openingReview.error}</p>}
                {openingReview?.review && <>
                  <Range label="Opening travel" value={openingPercent} min={0} max={100} suffix="%" onChange={(value) => update("openingPercent", value)} />
                  <p>{number.format(openingReview.travel * openingPercent / 100)}° open · {number.format(openingReview.travel)}°
                    {openingReview.limited ? " modeled limit" : " saved travel"}</p>
                </>}
              </>}
              {(mode === "water" || mode === "heat" && !airExchange || mode === "paint") && <>
                {mode === "paint" && previews.length > 0 && <label>Paint coverage
                  <select value={plannedPaint?.id ?? ""} onChange={(event) => { update("planId", event.currentTarget.value); goTo(0); }}>
                    <option value="">Try a face</option>
                    {previews.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>}
                {!plannedPaint && <label>{mode === "water" ? "Aim at part" : "Part"}
                  <select value={selectedId} onChange={(event) => { update("chosenPart", event.currentTarget.value); goTo(0); }}>
                    {!selectedId && <option value="">No paintable part</option>}
                    {parts.filter((piece) => mode !== "paint" || canMeasurePaintFaces(piece)).map(({ id, name }) =>
                      <option key={id} value={id}>{partLabel(project, id)} · {name}</option>)}
                  </select>
                </label>}
                {!plannedPaint && mode !== "water" && <label>{mode === "heat" ? "Face toward outside" : "Local face"}
                  <select value={face} onChange={(event) => { update("face", event.currentTarget.value as PaintFace); goTo(0); }}>
                    {paintFaces.map((label) => <option key={label} value={label}>{label}</option>)}
                  </select>
                </label>}
              </>}
              {mode === "water" && <>
                <Range label="Aim left / right (X)" value={offsetX} min={-100} max={100} suffix="%" onChange={(value) => update("offsetX", value)} />
                <Range label="Aim back / front (Z)" value={offsetZ} min={-100} max={100} suffix="%" onChange={(value) => update("offsetZ", value)} />
                <p className="design-tests-reading">Center of pour hits {aim ? partLabel(project, aim.id) + " · " + aim.name : "the ground"}.</p>
              </>}
              {(mode === "water" || mode === "rain" || mode === "air") && <>
                <p className="design-tests-reading">{coveredPaths}</p>
                {closedStrikes !== null && <p>Saved position · {closedStrikes} of {samples} paths hit.</p>}
                {ranked.length > 0 && <ul className="design-tests-hits" aria-label="Most exposed parts">
                  {ranked.slice(0, 4).map(({ piece, count }) =>
                    <li key={piece.id}><span>{partLabel(project, piece.id)} · {piece.name}</span><strong>{count}</strong></li>)}
                </ul>}
                {mode === "rain" && <RunoffSummary traces={runoffTraces} project={project} />}
                {windowOutlets && (windowOutlets.bySill.size > 0 || windowOutlets.unavailable > 0) &&
                  <WindowDrainageSummary traces={windowTraces} unavailable={windowOutlets.unavailable} />}
                {mode === "water" && drips > 0 && <p>{drips} sampled {drips === 1 ? "path runs" : "paths run"} off an edge.</p>}
                <p>{mode === "air"
                  ? "Straight tracers show exposed faces and clear paths. Air mixing and pressure require a flow analysis."
                  : "Blue marks show sampled impact points. Sloped faces shed water downhill. Flat faces show splash and wetting."}</p>
                {mode !== "air" && <p>Surface preview based on modeled geometry. Seals, absorption, and ponding depth require separate checks.</p>}
              </>}
              {mode === "air" && <RoomAirCleanerEstimate ratings={airCleanerRatings} />}
              {mode === "heat" && <>
                <Range label="Inside temperature" value={inside} min={-20} max={220} suffix=" °F" onChange={(value) => update("inside", value)} />
                <Range label="Outside temperature" value={outside} min={-40} max={145} suffix=" °F" onChange={(value) => update("outside", value)} />
                {airExchange ? <>
                  {heatRoute && <label>Trace a saved air route
                    <select value={heatRoute.id} onChange={(event) => update("heatRouteId", event.currentTarget.value)}>
                      {routes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                    </select>
                  </label>}
                  {trace && <p>{trace.detail}</p>}
                  {fanRatings.length > 0 && <label>Airflow source
                    <select value={fanRating?.key ?? ""} onChange={(event) => update("fanRatingKey", event.currentTarget.value)}>
                      <option value="">Manual airflow</option>
                      {fanRatings.map(({ key, fan, condition, cfm }) =>
                        <option key={key} value={key}>{fan} · {cfm} CFM · {condition}</option>)}
                    </select>
                  </label>}
                  {fanRating ? <p>Published fan airflow · <strong>{cfm} CFM</strong><br />
                    {fanRating.condition} · <a href={fanRating.source.url} target="_blank" rel="noreferrer">EPA certification data</a>
                  </p> : <Range label="Outdoor air exchange" value={manualCfm} min={0} max={outdoorAirflowMax}
                    suffix=" CFM" onChange={(value) => update("manualCfm", value)} />}
                  <Range label="Sensible heat recovery" value={recovery} min={0} max={100} suffix="%" onChange={(value) => update("recovery", value)} />
                  <dl className="design-tests-metrics">
                    <div><dt>Without recovery</dt><dd>{number.format(Math.abs(ventilationHeatTransfer(cfm, inside, outside, 0)))} BTU/hr</dd></div>
                    <div><dt>With recovery</dt><dd>{number.format(Math.abs(ventilationHeatTransfer(cfm, inside, outside, recovery)))} BTU/hr</dd></div>
                  </dl>
                  <p>Sensible {inside >= outside ? "heat loss" : "heat gain"} from outdoor air exchange. Uses standard-density dry air and your airflow input.</p>
                  {!heatRoute && <p>Add a duct centerline or sauna vent to trace this exchange on the model.</p>}
                </> : <>
                  <Range label="Baseline R-value" value={rValue} min={1} max={80} onChange={(value) => update("rValue", value)} />
                  {insulationRatings.length > 0 && <label>Insulation comparison source
                    <select value={comparisonInsulation?.key ?? ""} onChange={(event) => update("insulationKey", event.currentTarget.value)}>
                      <option value="">Manual R-value</option>
                      {insulationRatings.map(({ key, name, rValue, thickness }) =>
                        <option key={key} value={key}>{name} · R-{rValue} at {thickness} in</option>)}
                    </select>
                  </label>}
                  {comparisonInsulation ? <p>Rated insulation layer · <strong>R-{comparisonR} at {comparisonInsulation.thickness} in</strong> · <a
                    href={comparisonInsulation.source.url} target="_blank" rel="noreferrer">Product specifications</a></p>
                    : <Range label="Compare R-value" value={comparison} min={1} max={80} onChange={(value) => update("comparison", value)} />}
                  {heatArea > 0 ? <dl className="design-tests-metrics">
                  <div><dt>Selected face area</dt><dd>{number.format(heatArea / 144)} ft²</dd></div>
                  <div><dt>Heat {inside >= outside ? "loss" : "gain"} · R-{rValue}</dt>
                    <dd>{number.format(Math.abs(heatTransfer(heatArea, inside, outside, rValue)))} BTU/hr</dd></div>
                  <div><dt>Heat {inside >= outside ? "loss" : "gain"} · R-{comparisonR}</dt>
                    <dd>{number.format(Math.abs(heatTransfer(heatArea, inside, outside, comparisonR)))} BTU/hr</dd></div>
                  </dl> : <p>This part has no modeled face of that type.</p>}
                  <p>Steady-state heat transfer through the selected face using your R-values. Tracers show the baseline direction and relative heat flow.</p>
                </>}
              </>}
              {mode === "paint" && <>
                <label className="design-test-color">Preview paint color
                  <input type="color" value={paintColor} onChange={(event) => update("paintColor", event.currentTarget.value)} />
                </label>
                {plannedPaint ? <p className="design-tests-reading">{plannedPaint.topcoat.product} · {plannedPaint.topcoat.coats} topcoat {plannedPaint.topcoat.coats === 1 ? "pass" : "passes"}{plannedPaint.primer ? " after primer" : ""}.</p>
                  : <p>Scrub the paint pass to inspect coverage. Through-openings and cut edges follow the modeled part.</p>}
                {paintParts.length > 0 && !plannedPaint && onFace.length === 0 && <p>This part has no modeled face of that type.</p>}
              </>}
              {model.envelopeCount > 0 && (mode === "air" || mode === "rain" || mode === "water") &&
                <p>Specialty stock uses its modeled envelope for impact checks.</p>}
            </>}
          </>}
          <details className="design-tests-extras" open={extra ? true : undefined}>
            <summary>Surprise me</summary>
            <div>{extras.map(({ id, label }) => <button key={id} type="button" aria-pressed={mode === id}
              onClick={() => choose(id)}>{label}</button>)}</div>
          </details>
        </aside>
      </div>
      <footer className="design-tests-playback">
        <button type="button" aria-label={playing ? "Pause preview" : "Play preview"} onClick={() => {
          if (!playing && playhead.current >= 8) goTo(0);
          setPlaying(!playing);
        }}>{playing ? <Pause size={16} /> : <Play size={16} />} {playing ? "Pause" : "Play"}</button>
        <button type="button" aria-label="Restart preview" onClick={() => { setPlaying(false); goTo(0); }}><RotateCcw size={16} /></button>
        <input ref={slider} aria-label="Preview time" type="range" min={0} max={8} step={0.05} defaultValue={0}
          onChange={(event) => { setPlaying(false); goTo(event.currentTarget.valueAsNumber); }} />
      </footer>
    </>}
  </dialog>;
}
