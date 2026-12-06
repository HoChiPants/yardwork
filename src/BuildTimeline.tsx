import { PilotLocationTable } from "./GuideFastenerSchedule";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from "lucide-react";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildTimeline, placementCoordinates, placementStart, type BuildTimelineAction } from "./timelineModel";
import { reviewConnectionContact } from "./connectionContacts";
import { pieceCutKerf } from "./cutStock";
import { cutDiagram } from "./cutDiagram";
import { cutInstructions, cutInstructionsText } from "./cutInstructions";
import { joistCutHold, reviewJoistCuts } from "./floorJoistCuts";
import { floorOpeningHold, floorOpeningHoldIds, floorOpeningReviews } from "./floorOpeningFraming";
import { floorJoistCutContext } from "./floorLoadPaths";
import { formatPreciseInches, formatStockLength } from "./measurement";
import { material, type Piece, type Project } from "./model";
import { BuildPlacementScene } from "./Scene";
import { FastenerPlayback, fastenerPlaybackBounds } from "./FastenerPlayback";
import { PaintPass } from "./DesignTestEffects";
import { AssemblyDiagram } from "./AssemblyDiagram";
import type { ConnectionCoverage } from "./connectionCoverage";
import type { V3 } from "./model";
import "./BuildTimeline.css";

type BuildTimelineProps = {
  project: Project;
  open: boolean;
  onClose: () => void;
  initialStepId?: string;
  initialPartId?: string;
  coverage?: ConnectionCoverage;
};
type StockAction = Extract<BuildTimelineAction, { kind: "stock" }>;

function StockView({ visual, progress }: { visual: NonNullable<StockAction["visual"]>; progress: number }) {
  const scale = Math.min(552 / visual.length, 146 / visual.width);
  const across = Math.max(scale, 25 / visual.width);
  const length = visual.length * scale;
  const width = visual.width * across;
  const originX = (600 - length) / 2;
  const originY = (195 - width) / 2;
  const cut = visual.cut;
  const active = cut && {
    x: cut.input.y * scale, y: cut.input.x * across,
    width: cut.input.length * scale, height: cut.input.width * across,
  };
  const line = cut && active && (cut.axis === "length"
    ? { x1: active.x + cut.size * scale, y1: active.y, x2: active.x + cut.size * scale, y2: active.y + active.height }
    : { x1: active.x, y1: active.y + cut.size * across, x2: active.x + active.width, y2: active.y + cut.size * across });
  const focusOpacity = (cut ? 0.2 + progress * 0.72 : 0.83);
  return <figure className="timeline-stock">
    <svg viewBox="0 0 600 223" role="img" aria-label={line && !cut?.whole ? "Stock layout with the current cut line marked" : "Stock layout with retained blanks"}>
      <g transform={`translate(${originX} ${originY})`}>
        <rect className="timeline-stock-outline" width={length} height={width} rx="1" />
        {active && <rect className="timeline-stock-input" {...active} />}
        {visual.parts.map((part, index) => (
          <g key={index}>
            <rect x={part.y * scale} y={part.x * across} width={part.length * scale} height={part.width * across}
              className={part.active ? "timeline-stock-active" : part.offcut ? "timeline-stock-remnant" : "timeline-stock-part"}
              style={part.active ? { fillOpacity: focusOpacity } : undefined} />
            {part.label && part.length * scale >= 31 && part.width * across >= 16 && <text
              x={(part.y + part.length / 2) * scale}
              y={(part.x + part.width / 2) * across}
              dominantBaseline="central" textAnchor="middle">{part.label}</text>}
          </g>
        ))}
        {line && cut && !cut.whole && <>
          <line className="timeline-stock-cut-guide" {...line} />
          <line className="timeline-stock-cut-active" x1={line.x1} y1={line.y1}
            x2={line.x1 + (line.x2 - line.x1) * progress} y2={line.y1 + (line.y2 - line.y1) * progress} />
          <circle cx={line.x1 + (line.x2 - line.x1) * progress} cy={line.y1 + (line.y2 - line.y1) * progress} r="3.5" />
          {active && cut.axis === "length" && cut.size * scale >= 44 && <>
            <path className="timeline-stock-dimension"
              d={`M ${active.x} ${active.y - 5} v -9 m 0 4 H ${line.x1} m 0 -4 v 9`} />
            <text x={(active.x + line.x1) / 2} y={active.y - 16} textAnchor="middle">{formatStockLength(cut.size)}</text>
          </>}
        </>}
      </g>
      <text x="300" y="202" textAnchor="middle">{formatStockLength(visual.length)} long · {formatStockLength(visual.width)} wide</text>
    </svg>
    <figcaption>
      <span><i className="timeline-key timeline-key-target" /> Retained blank</span>
      {line && !cut?.whole && <span><i className="timeline-key timeline-key-cut" /> Current cut</span>}
      {visual.parts.some(({ offcut }) => offcut) && <span><i className="timeline-key timeline-key-remnant" /> Remnant</span>}
    </figcaption>
    {across !== scale && <small>Stock width is enlarged in the diagram.</small>}
    {cut && <p className="timeline-cut-measure">
      {cut.whole ? "Use the remaining stock" : "Measure from the current " + (cut.axis === "length" ? "end" : "edge")}
      <strong>{formatStockLength(cut.size)}</strong>
      {!cut.whole && cut.kerf > 0 && <span>Modeled cutting loss {formatStockLength(cut.kerf)}</span>}
    </p>}
  </figure>;
}

function ProfileView({ project, piece, validatedSource, progress }: {
  project: Project; piece: Piece; validatedSource: boolean; progress: number;
}) {
  const [face, setFace] = useState<"width" | "thickness">("width");
  const diagram = useMemo(() => cutDiagram(project, piece.id, project, face), [project, piece.id, face]);
  const instruction = useMemo(() => cutInstructionsText(cutInstructions(piece, validatedSource
    ? { lineageStatus: "validated", kerf: pieceCutKerf(piece) }
    : undefined)), [piece, validatedSource]);
  const cutReview = useMemo(() => {
    const context = floorJoistCutContext(project, piece.id);
    return context && reviewJoistCuts(piece, context);
  }, [project, piece]);
  const openingHold = useMemo(() => floorOpeningHoldIds(floorOpeningReviews(project)).has(piece.id), [project, piece.id]);
  const scale = Math.min(540 / diagram.length, 146 / diagram.width);
  const across = Math.max(scale, 20 / diagram.width);
  const polygon = (points: readonly [number, number][]) =>
    points.map(([width, length]) => `${length * scale},${width * across}`).join(" ");
  return <>
    <div className="timeline-visual-tools" aria-label="Stock face view">
      <button type="button" aria-pressed={face === "width"} onClick={() => setFace("width")}>Wide face</button>
      <button type="button" aria-pressed={face === "thickness"} onClick={() => setFace("thickness")}>Thin face</button>
    </div>
    <figure className="timeline-stock timeline-profile">
      <svg viewBox="0 0 600 205" role="img" aria-label="Saved cut profile and openings on the selected stock face">
        <g transform={`translate(${(600 - diagram.length * scale) / 2} ${(195 - diagram.width * across) / 2})`}>
          <rect className="timeline-stock-outline" width={diagram.length * scale} height={diagram.width * across} />
          <g opacity={0.25 + 0.75 * progress}>
            <polygon className="timeline-stock-active" points={polygon(diagram.retained)} />
            {diagram.openings?.map(({ center, diameter }, i) => <ellipse key={i} className="timeline-profile-opening"
              cx={center[1] * scale} cy={center[0] * across} rx={diameter * scale / 2} ry={diameter * across / 2} />)}
            {diagram.rectangles?.map(({ center, size }, i) => <rect key={i} className="timeline-profile-opening"
              x={(center[1] - size[1] / 2) * scale} y={(center[0] - size[0] / 2) * across}
              width={size[1] * scale} height={size[0] * across} />)}
          </g>
        </g>
      </svg>
      <figcaption>
        <span><i className="timeline-key timeline-key-target" /> Retained profile</span>
        <span><i className="timeline-key timeline-key-remnant" /> Starting blank</span>
      </figcaption>
      {across !== scale && <small>Stock width is enlarged in the diagram.</small>}
    </figure>
    <div className="timeline-profile-notes">
      {cutReview && cutReview.state !== "within" && <p><strong>{joistCutHold}</strong> {cutReview.details[0]}</p>}
      {openingHold && <p><strong>{floorOpeningHold}</strong></p>}
      {instruction.split("\n").map((line) => <p key={line}>{line}</p>)}
    </div>
  </>;
}

class TimelineSceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function PlacementView({
  project, placed, piece, label, labelById, progress, path, needsConnection, bench,
}: {
  project: Project; placed: readonly Piece[]; piece: Piece; label: string; labelById: ReadonlyMap<string, string>; progress: number;
  path?: Extract<BuildTimelineAction, { kind: "place" }>["path"];
  needsConnection: boolean;
  bench: boolean;
}) {
  const [view, setView] = useState({ preset: "iso", nonce: 0 });
  const [focus, setFocus] = useState(false);
  const [showTarget, setShowTarget] = useState(false);
  const start = useMemo(() => path?.start ?? placementStart(piece), [path, piece]);
  const obstruction = path?.obstruction;
  const showingTarget = showTarget && progress === 1;
  const shownProgress = showingTarget ? 1 : progress * (obstruction?.progress ?? 1);
  const blockerId = obstruction?.partId;
  const coordinates = useMemo(() => placementCoordinates(piece), [piece]);
  const nearby = useMemo(() => {
    if (!material(piece.material).wood) return [];
    const radius = Math.hypot(...piece.size) / 2;
    return placed
      .filter((item) => material(item.material).wood &&
        Math.hypot(...item.position.map((coordinate, axis) => coordinate - piece.position[axis])) <=
          radius + Math.hypot(...item.size) / 2 + 0.125)
      .flatMap((item) => {
        const contact = reviewConnectionContact(piece, item);
        return contact.state === "face-contact" || contact.state === "near-face" ? [{
          id: item.id, title: `${labelById.get(item.id)} · ${item.name}`, gap: contact.gap ?? 0,
        }] : [];
      })
      .sort((a, b) => a.gap - b.gap);
  }, [placed, piece, labelById]);
  const nearbyIds = new Set(nearby.slice(0, 4).map(({ id }) => id));
  const picture = <div className="timeline-picture">
    <AssemblyDiagram parts={[
      ...placed.filter(({ id }) => id === blockerId || !focus && nearbyIds.has(id)).map((item) => ({
        piece: item, label: labelById.get(item.id) ?? item.name, context: item.id !== blockerId, obstruction: item.id === blockerId,
      })),
      ...(shownProgress < 1 ? [{ piece, label: `${label} target`, context: true }] : []),
      { piece: { ...piece, position: piece.position.map((target, axis) =>
        start[axis] + (target - start[axis]) * shownProgress) as V3 }, label },
    ]} />
    <p>Placement illustration · 3D is unavailable</p>
  </div>;
  return <>
    <div className="timeline-visual-tools" aria-label="Placement camera">
      {([["iso", "Orbit"], ["front", "Front"], ["top", "Top"]] as const).map(([preset, text]) =>
        <button type="button" key={preset} aria-pressed={view.preset === preset}
          onClick={() => setView((current) => ({ preset, nonce: current.nonce + 1 }))}>{text}</button>)}
      <button type="button" aria-pressed={focus} onClick={() => setFocus(!focus)}>{focus ? "Show assembly" : "Focus part"}</button>
      {path?.obstruction && <button type="button" aria-pressed={showingTarget} disabled={progress < 1}
        onClick={() => setShowTarget(!showTarget)}>Show final position</button>}
    </div>
    {obstruction && <p className="timeline-obstruction" role="status">
      {showingTarget ? "Final position preview." : progress === 1 ? "Placement stopped." : "Obstructed approach."} Blocked by {obstruction.label}.
    </p>}
    {bench && <p className="timeline-note">Drawer box bench view. Assemble the box before fitting it into the cabinet.</p>}
    <div className="timeline-3d" aria-label={`3D placement of ${label}`} role="img" data-placement-part={piece.id}
      data-placement-progress={shownProgress.toFixed(3)} data-placement-target={JSON.stringify(piece.position)}
      data-placement-blocker={blockerId}>
      <TimelineSceneBoundary fallback={picture}>
        <BuildPlacementScene project={project} placed={placed}
          active={{ piece, start, progress: shownProgress }} view={view} focus={focus} blockerId={blockerId} fallback={picture} />
      </TimelineSceneBoundary>
      <span className="timeline-placement-marker" aria-hidden="true">
        {label}{showingTarget ? " · target" : obstruction && progress === 1 ? " · stopped" : shownProgress < 1 ? " · target" : " · placed"}
      </span>
    </div>
    <p className="timeline-placement-legend">
      <span><i className="timeline-key timeline-key-target" /> Final location</span>
      <span><i className="timeline-key timeline-key-moving" /> This part</span>
      {obstruction && <span><i className="timeline-key timeline-key-blocker" /> Obstructing part</span>}
      <span>{placed.length} already shown in assembly</span>
    </p>
    <dl className="timeline-dimensions">
      <div><dt>Target center · X, Y, Z</dt><dd>{coordinates.position}</dd></div>
      <div><dt>Bottom relative to floor</dt><dd>{coordinates.height}</dd></div>
      <div><dt>Rotation · X, Y, Z</dt><dd>{coordinates.rotation}</dd></div>
    </dl>
    {nearby.length > 0 && <details className="timeline-contacts" open={nearby.length < 5}>
      <summary>Nearby installed wood faces ({nearby.length})</summary>
      <ul>{nearby.map(({ id, title, gap }) => <li key={id}>{title} · {gap === 0 ? "faces meet" : `${formatPreciseInches(gap)} gap`}</li>)}</ul>
    </details>}
    <p className="timeline-note">The animation points out the final position. Check the physical insertion path, supports, and fixing access before assembly.</p>
    {needsConnection && <p className="timeline-note">This part still needs a fastening plan. Check the connection before assembly.</p>}
  </>;
}

function PaintView({ project, action, progress }: {
  project: Project; action: Extract<BuildTimelineAction, { kind: "paint" }>; progress: number;
}) {
  const [view, setView] = useState({ preset: "iso", nonce: 0 });
  const pieces = useMemo(() => project.pieces.filter(({ id }) => action.partIds.includes(id)), [project, action.partIds]);
  const fallback = <p className="timeline-visual-empty">The paint preview requires WebGL. Planned local faces are listed below.</p>;
  return <>
    <div className="timeline-visual-tools" aria-label="Paint preview camera">
      {[["iso", "Orbit"], ["front", "Front"], ["top", "Top"], ["bottom", "Bottom"]].map(([preset, title]) =>
        <button type="button" key={preset} aria-pressed={view.preset === preset}
          onClick={() => setView({ preset, nonce: view.nonce + 1 })}>{title}</button>)}
    </div>
    <div className="timeline-3d" role="img" aria-label="Paint pass across saved faces" data-paint-progress={progress.toFixed(3)}>
      <TimelineSceneBoundary fallback={fallback}>
        <BuildPlacementScene project={project} placed={pieces} view={view} focus={false} fallback={fallback}
          layers={<PaintPass pieces={pieces} faces={action.faces} color={action.color} coats={action.coats} progress={progress} />} />
      </TimelineSceneBoundary>
    </div>
    <p className="timeline-note">Local faces {action.faces.join(", ")} · Playback uses an illustrative paint color and compresses drying time.</p>
  </>;
}

function FastenerView({ project, action, progress, labels }: {
  project: Project; action: Extract<BuildTimelineAction, { kind: "fastener" }>;
  progress: number; labels: ReadonlyMap<string, string>;
}) {
  const [view, setView] = useState({ preset: "iso", nonce: 0 });
  const visual = action.visual!;
  const drilling = action.operation === "drill";
  const focusBounds = useMemo(() => visual.tip ? fastenerPlaybackBounds(visual.entry, visual.tip) : undefined, [visual]);
  const fallback = <p className="timeline-visual-empty">See the labeled drawing for the saved entrance and path.</p>;
  return <figure className="timeline-fastener" data-screw-progress={!drilling && visual.tip ? progress.toFixed(3) : undefined}>
    {visual.tip && <>
      <div className="timeline-visual-tools" aria-label="Fastener preview camera">
        {[["iso", "Orbit"], ["front", "Front"], ["top", "Top"], ["bottom", "Bottom"]].map(([preset, title]) =>
          <button type="button" key={preset} aria-pressed={view.preset === preset}
            onClick={() => setView({ preset, nonce: view.nonce + 1 })}>{title}</button>)}
      </div>
      <div className="timeline-3d" role="img" aria-label={drilling ? "3D pilot drilling" : "3D screw drive"}
        data-tool-progress={progress.toFixed(3)}>
        <TimelineSceneBoundary fallback={fallback}>
          <BuildPlacementScene project={project} placed={visual.parts} view={view} focus={false} focusBounds={focusBounds}
            fallback={fallback} layers={<FastenerPlayback entry={visual.entry} tip={visual.tip} diameter={visual.diameter}
              progress={progress} drilling={drilling} />} />
        </TimelineSceneBoundary>
      </div>
    </>}
    {!drilling && <AssemblyDiagram parts={visual.parts.map((piece) => ({ piece, label: labels.get(piece.id) ?? piece.name }))}
      fastener={{ ...visual, progress }} />}
    <figcaption>{drilling ? "First saved pilot shown. Use the worksheet for the other marks."
      : visual.tip ? "Screw path shown through the wood" : "Dot shows the saved screw entrance"}</figcaption>
  </figure>;
}

const actionLabels = { stock: "Stock prep", profile: "Shape", place: "Place", instruction: "Instructions", fastener: "Fastening", paint: "Painting" };
const actionDurations = { stock: 2000, profile: 2400, place: 2350, instruction: 2700, fastener: 2350, paint: 4600 };
const canReplay = (action: BuildTimelineAction) => action.kind === "place" || action.kind === "profile" || action.kind === "paint" ||
  action.kind === "stock" && !!action.visual || action.kind === "fastener" && !!action.visual?.tip;
type PlayMode = "single" | "timeline" | null;

function TimelineDialog({ project, onClose, initialStepId, initialPartId, coverage }: Omit<BuildTimelineProps, "open">) {
  const dialog = useRef<HTMLDialogElement>(null);
  const timeline = useMemo(() => {
    try {
      return { result: buildTimeline(project) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "The build timeline could not be prepared." };
    }
  }, [project]);
  const [index, setIndex] = useState(() => {
    const result = timeline.result;
    const stepId = initialStepId ? result?.stepRedirects.get(initialStepId) ?? initialStepId : undefined;
    const placement = initialPartId ? result?.actions.findIndex((action) =>
      action.kind === "place" && action.piece.id === initialPartId) ?? -1 : -1;
    return placement >= 0 ? placement : result?.stages.find(({ id }) => id === stepId)?.first ?? 0;
  });
  const playOnOpen = !!initialStepId && !initialPartId;
  const [progress, setProgress] = useState(playOnOpen ? 0 : 1);
  const progressRef = useRef(progress);
  const setPhase = (next: number) => {
    progressRef.current = next;
    setProgress(next);
  };
  const [playing, setPlaying] = useState<PlayMode>(playOnOpen ? "timeline" : null);
  const [replay, setReplay] = useState(0);
  const [speed, setSpeed] = useState(1);
  const result = timeline.result;
  const count = result?.actions.length ?? 0;
  const position = Math.min(index, Math.max(0, count - 1));
  const action = result?.actions[position];
  const stage = result?.stages.find(({ id }) => id === action?.stageId);
  const first = initialStepId && stage ? stage.first : 0;
  const last = initialStepId && stage ? stage.first + stage.count - 1 : count - 1;
  const blocked = action?.kind === "place" ? action.path.obstruction : undefined;
  const firstObstruction = initialStepId
    ? result?.actions.findIndex((item, index) => index >= first && index <= last && item.kind === "place" && !!item.path.obstruction) ?? -1
    : result?.firstObstruction ?? -1;
  const installed = action?.installedCount ?? 0;
  const alreadyPlaced = useMemo(() => result?.placed.slice(0, installed) ?? [], [result, installed]);
  const [reducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const seek = (next: number, phase = 1) => {
    setPlaying(null);
    setIndex(Math.max(0, Math.min(count - 1, next)));
    setPhase(phase);
  };
  const togglePlay = () => {
    if (playing) {
      setPlaying(null);
      return;
    }
    if (progressRef.current >= 1) {
      if (position === last && !blocked) setIndex(first);
      setPhase(0);
    }
    setPlaying("timeline");
  };
  const playAction = () => {
    setPhase(0);
    setPlaying("single");
    if (playing === "single") setReplay((last) => last + 1);
  };
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!playing || !action) return;
    const duration = actionDurations[action.kind] * (blocked ? Math.max(0.15, blocked.progress) : 1) / speed;
    let elapsed = progressRef.current * duration;
    let previousTime = performance.now();
    let frame = 0;
    function draw(now: number) {
      // A delayed frame should still show the approach or tool motion before the action finishes.
      elapsed += Math.min(250, Math.max(0, now - previousTime));
      previousTime = now;
      const next = Math.min(1, elapsed / duration);
      progressRef.current = next;
      setProgress(next);
      if (next < 1 || (!blocked && playing === "timeline" && elapsed < duration + 450 / speed)) {
        frame = requestAnimationFrame(draw);
        return;
      }
      if (blocked || playing === "single" || position >= last) setPlaying(null);
      else {
        progressRef.current = 0;
        setProgress(0);
        setIndex(position + 1);
      }
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [playing, action, blocked, position, last, replay, speed]);
  const visibleProgress = reducedMotion && (playing || progress > 0) ? 1 : progress;

  return <dialog className="timeline-player" ref={dialog} aria-labelledby="build-timeline-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onKeyDown={(event) => {
      if (!action || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.target instanceof HTMLElement && event.target.closest("button, input, select, textarea, a, summary, [contenteditable]")) return;
      if (event.key === " ") togglePlay();
      else if (event.key === "ArrowLeft") seek(Math.max(first, position - 1));
      else if (event.key === "ArrowRight") seek(Math.min(last, position + 1));
      else if (event.key === "Home") seek(first, 0);
      else return;
      event.preventDefault();
      event.stopPropagation();
    }}>
    <header className="timeline-header">
      <div><h2 id="build-timeline-title">Build timeline</h2><p>{project.name}</p></div>
      <button className="icon-button timeline-close" type="button" onClick={onClose} aria-label="Close build timeline" autoFocus><X size={20} /></button>
    </header>
    {timeline.error && <p className="timeline-empty" role="alert">{timeline.error}</p>}
    {!timeline.error && (result && action && stage ? <>
      <div className="timeline-controls" aria-label="Timeline playback">
        <button type="button" className="timeline-play" onClick={togglePlay}>
          {playing ? <Pause size={16} /> : <Play size={16} />}{playing ? "Pause" : initialStepId ? "Play step" : "Play timeline"}
        </button>
        <div className="timeline-arrows">
          <button type="button" aria-label="Previous build action" onClick={() => seek(position - 1)} disabled={position === first}><ChevronLeft size={19} /></button>
          <button type="button" aria-label="Next build action" onClick={() => seek(position + 1)} disabled={position >= last}><ChevronRight size={19} /></button>
          <button type="button" aria-label="Reset timeline" onClick={() => seek(first, 0)}><RotateCcw size={16} /></button>
        </div>
        <label className="timeline-seek">
          <span>Action {position - first + 1} of {last - first + 1}</span>
          <input aria-label="Timeline position" type="range" min={1} max={last - first + 1} value={position - first + 1}
            disabled={last === first} onChange={(event) => seek(first + event.currentTarget.valueAsNumber - 1)} />
        </label>
        <label className="timeline-speed">
          Speed
          <select value={speed} onChange={(event) => setSpeed(Number(event.currentTarget.value))}>
            <option value={0.5}>½×</option><option value={1}>1×</option><option value={2}>2×</option>
          </select>
        </label>
      </div>
      <div className="timeline-layout">
        <aside className="timeline-navigator">
          <label className="timeline-stage-select">
            Guide step
            <select value={stage.id} onChange={(event) => {
              const first = result.stages.find(({ id }) => id === event.currentTarget.value)?.first;
              if (first !== undefined) seek(first);
            }}>
              {result.stages.map(({ id, title }, i) => <option key={id} value={id}>{i + 1}. {title}</option>)}
            </select>
          </label>
          {firstObstruction >= 0 && <button type="button" className="timeline-obstruction-link"
            onClick={() => seek(firstObstruction)}>First blocked placement</button>}
          <ol aria-label="Actions in this guide step">
            {result.actions.slice(stage.first, stage.first + stage.count).map((item, offset) => (
              <li key={offset}>
                <button type="button" aria-current={position === stage.first + offset ? "step" : undefined}
                  onClick={() => seek(stage.first + offset)}>
                  <span>{actionLabels[item.kind]}{item.kind === "place" && item.path.obstruction ? " · Blocked" : ""}</span>
                  {item.title}
                </button>
              </li>
            ))}
          </ol>
        </aside>
        <section className="timeline-content" aria-label="Current build action" data-action-kind={action.kind}>
          <header className="timeline-action-heading">
            <div>
              <span className="timeline-action-kind">{actionLabels[action.kind]}</span>
              <h3>{action.title}</h3>
              {action.detail && <p>{action.detail}</p>}
            </div>
            {canReplay(action) && <button className="timeline-replay" type="button" onClick={playAction}><RotateCcw size={16} /> Replay action</button>}
          </header>
          {action.kind === "stock" && action.visual && <StockView visual={action.visual} progress={visibleProgress} />}
          {action.kind === "profile" && <ProfileView key={action.piece.id} project={project} piece={action.piece}
            validatedSource={action.validatedSource} progress={visibleProgress} />}
          {action.kind === "place" && <PlacementView key={action.piece.id} project={project}
            placed={action.benchPartIds ? alreadyPlaced.filter(({ id }) => action.benchPartIds!.includes(id)) : alreadyPlaced}
            piece={action.piece} label={result.labels.get(action.piece.id) ?? action.piece.name}
            labelById={result.labels} progress={visibleProgress} path={action.path}
            bench={!!action.benchPartIds}
            needsConnection={coverage?.parts.find(({ pieceId }) => pieceId === action.piece.id)?.state === "missing"} />}
          {action.kind === "paint" && <PaintView key={position} project={project} action={action} progress={visibleProgress} />}
          {action.kind === "fastener" && action.visual && <FastenerView
            project={project} action={action} progress={visibleProgress} labels={result.labels} />}
          {action.kind === "fastener" && action.hold && (
            <p className="guide-operation-hold"><strong>Before drilling</strong> · {action.hold}</p>
          )}
          {!!action.notes?.length && <ul className="timeline-action-notes">{action.notes.map((note, i) => <li key={i}>{note}</li>)}</ul>}
          {action.kind === "fastener" && action.worksheet && <PilotLocationTable worksheet={action.worksheet} />}
          {stage.notes && (action.kind !== "instruction" || action.detail !== stage.notes) && <details className="timeline-stage-notes">
            <summary>Guide step instructions</summary><p>{stage.notes}</p>
          </details>}
        </section>
      </div>
    </> : <p className="timeline-empty">Add parts or guide steps to build a timeline.</p>)}
  </dialog>;
}

export function BuildTimeline({ open, ...props }: BuildTimelineProps) {
  return open ? <TimelineDialog key={JSON.stringify([props.project.id, props.project.updatedAt, props.initialStepId, props.initialPartId])} {...props} /> : null;
}
