import { useMemo, useRef, useState, type MouseEvent } from "react";
import { Download, Maximize, Minus, Plus, Printer, Ruler } from "lucide-react";
import type { Point2 } from "./convexHull";
import type { Project } from "./model";
import { formatPreciseInches } from "./measurement";
import { blueprintProjection, blueprintShapes, blueprintViews } from "./blueprintProjection";
import {
  blueprintDimensionLength, snapBlueprintPoint,
  type BlueprintDimension, type BlueprintDimensionDirection, type BlueprintView,
} from "./blueprintDimensions";
import { blueprintExportSheet, downloadBlueprint, drawingHeight as frameHeight, drawingOrigin as paperCenter,
  drawingWidth as frameWidth, printBlueprint } from "./blueprintExport";
import "./BlueprintSheet.css";

const overview: readonly BlueprintView[] = ["front", "top", "left", "right"];
const choices: readonly ("overview" | BlueprintView)[] = ["overview", ...overview, "back", "bottom"];
const zoomLevels = [1, 1.25, 1.5, 2, 3] as const;

type Draft = { view: BlueprintView; a: Point2; b?: Point2; id?: string };
type Mark = Pick<BlueprintDimension, "a" | "b" | "direction" | "name">;

function dimensionText(mark: Mark) {
  const length = formatPreciseInches(blueprintDimensionLength(mark));
  return mark.name ? `${mark.name} · ${length}` : length;
}

function DimensionLine({ mark, screen, preview, lane = 0, highlighted = false }: {
  mark: Mark;
  screen: (point: Point2) => Point2;
  preview?: boolean;
  lane?: number;
  highlighted?: boolean;
}) {
  const [ax, ay] = screen(mark.a), [bx, by] = screen(mark.b);
  const [left, right] = [Math.min(ax, bx), Math.max(ax, bx)];
  const [top, bottom] = [Math.min(ay, by), Math.max(ay, by)];
  const horizontal = mark.direction === "horizontal";
  const vertical = mark.direction === "vertical";
  const gap = 10 + lane * 9;
  const offsetX = right + gap <= frameWidth - 12 ? right + gap : left - gap;
  const offsetY = bottom + gap <= frameHeight - 25 ? bottom + gap : top - gap;
  const line = horizontal ? `M${ax} ${offsetY}H${bx}`
    : vertical ? `M${offsetX} ${ay}V${by}` : `M${ax} ${ay}L${bx} ${by}`;
  const extension = horizontal ? `M${ax} ${ay}V${offsetY}M${bx} ${by}V${offsetY}`
    : vertical ? `M${ax} ${ay}H${offsetX}M${bx} ${by}H${offsetX}` : null;
  const shortName = mark.name && mark.name.length > 23 ? `${mark.name.slice(0, 22)}…` : mark.name;
  const text = preview ? formatPreciseInches(blueprintDimensionLength(mark)) : dimensionText({ ...mark, name: shortName });
  const textMargin = Math.min(frameWidth / 2, text.length * 2.9 + 5);
  const textOnRight = offsetX + 7 + 2 * textMargin < frameWidth;
  const textX = vertical ? offsetX + (textOnRight ? 7 : -7)
    : Math.max(textMargin, Math.min(frameWidth - textMargin, (ax + bx) / 2));
  const textY = Math.max(12, Math.min(frameHeight - 6, horizontal ? offsetY + 12 : (ay + by) / 2 - 8));

  return <g className="blueprint-measurement" data-preview={preview || undefined}
    data-highlighted={highlighted || undefined} pointerEvents="none">
    {!preview && <title>{dimensionText(mark)}</title>}
    {extension && <path className="blueprint-extension" d={extension} vectorEffect="non-scaling-stroke" />}
    <path d={line} vectorEffect="non-scaling-stroke" />
    <circle cx={ax} cy={ay} r={2.5} />
    <circle cx={bx} cy={by} r={2.5} />
    <text x={textX} y={textY} textAnchor={vertical ? (textOnRight ? "start" : "end") : "middle"}>{text}</text>
  </g>;
}

type DrawingBounds = { left: number; right: number; top: number; bottom: number };

function Drawing({ view, drawing, frame, scale, showHidden, selected, labels, showLabels,
  marks, draft, direction, highlighted, onPick, onSelect }: {
  view: BlueprintView;
  drawing: ReturnType<typeof blueprintProjection>;
  frame: DrawingBounds;
  scale: number;
  showHidden: boolean;
  selected: readonly string[];
  labels: ReadonlyMap<string, string>;
  showLabels: boolean;
  marks: readonly BlueprintDimension[];
  draft?: Draft;
  direction: BlueprintDimensionDirection;
  highlighted?: string;
  onPick?: (point: Point2) => void;
  onSelect?: (id: string, extend: boolean) => void;
}) {
  const { label, dimensions } = blueprintViews[view];
  const { left, right, top, bottom } = drawing;
  const centerX = (frame.left + frame.right) / 2;
  const centerY = (frame.top + frame.bottom) / 2;
  const x = (value: number) => paperCenter[0] + (value - centerX) * scale;
  const y = (value: number) => paperCenter[1] + (value - centerY) * scale;
  const screen = ([u, v]: Point2): Point2 => [x(u), y(v)];
  const [hover, setHover] = useState<Point2>();
  const edges = useMemo(() => drawing.parts.flatMap(({ visible, hidden }) =>
    showHidden ? [...visible, ...hidden] : visible), [drawing, showHidden]);
  function pickPoint(event: MouseEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix?.a) return;
    const pointer = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    if (pointer.x < 0 || pointer.x > frameWidth || pointer.y < 0 || pointer.y > frameHeight) return;
    return snapBlueprintPoint(
      [(pointer.x - paperCenter[0]) / scale + centerX, (pointer.y - paperCenter[1]) / scale + centerY],
      edges, 8 / (Math.abs(matrix.a) * scale),
    );
  }

  const paths = useMemo(() => {
    const path = (edges: readonly [Point2, Point2][]) => edges.map(([a, b]) =>
      `M${x(a[0]).toFixed(3)} ${y(a[1]).toFixed(3)}L${x(b[0]).toFixed(3)} ${y(b[1]).toFixed(3)}`).join("");
    return drawing.parts.map(({ id, visible, hidden }) => ({
      id, visible: path(visible), hidden: showHidden ? path(hidden) : "",
    }));
  }, [drawing, centerX, centerY, scale, showHidden]);
  const tags = useMemo(() => {
    if (!showLabels) return [];
    const used: Point2[] = [];
    const rightDimension = x(right) + 14;
    const lowerDimension = y(bottom) + 14;
    const isClear = ([px, py]: Point2) =>
      !(px + 16 >= rightDimension - 2 && px - 16 <= rightDimension + 20 &&
        py >= y(top) - 4 && py <= y(bottom) + 4) &&
      !(py + 4 >= lowerDimension - 3 && py - 9 <= lowerDimension + 18 &&
        px + 16 >= x(left) && px - 16 <= x(right));
    const prioritized = drawing.parts.slice().sort((a, b) => Number(selected.includes(b.id)) - Number(selected.includes(a.id)));
    return prioritized.flatMap(({ id, visible }) => {
      const label = labels.get(id);
      if (!label || !visible.length || used.length >= 28) return [];
      const [a, b] = visible.reduce((longest, edge) =>
        Math.hypot(edge[0][0] - edge[1][0], edge[0][1] - edge[1][1]) >
        Math.hypot(longest[0][0] - longest[1][0], longest[0][1] - longest[1][1]) ? edge : longest);
      const anchor = screen([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      const box = ([dx, dy]: Point2): Point2 => [
        Math.max(23, Math.min(frameWidth - 23, anchor[0] + dx)),
        Math.max(12, Math.min(frameHeight - 20, anchor[1] + dy)),
      ];
      const place = ([[12, -10], [-12, -10], [12, 14], [-12, 14], [35, -10], [-35, 14]] as Point2[])
        .map(box).filter(isClear)
        .find(([px, py]) => used.every(([ux, uy]) => Math.abs(px - ux) >= 33 || Math.abs(py - uy) >= 16));
      if (!place) return [];
      used.push(place);
      return [{ id, label, anchor, place }];
    });
  }, [drawing, labels, selected, showLabels, centerX, centerY, scale]);
  const x0 = x(left), x1 = x(right), y0 = y(top), y1 = y(bottom);
  const horizontal = formatPreciseInches(right - left);
  const vertical = formatPreciseInches(bottom - top);
  const dimensionY = y1 + 14, dimensionX = x1 + 14;
  const pointB = draft?.b ?? (onPick && hover);
  const plan = view === "top" || view === "bottom";

  return <figure className="blueprint-drawing" data-view={view}>
    <figcaption>
      <strong>{label}</strong>
      <span>{plan ? "Plan" : "Elevation"}</span>
      <small>{horizontal} × {vertical}</small>
    </figcaption>
    <svg role="img" aria-label={`${label} ${plan ? "plan" : "elevation"}`}
      aria-description={`${dimensions[0]} ${horizontal}, ${dimensions[1]} ${vertical}`}
      data-view={view} data-scale={scale}
      data-picking={!!onPick || undefined}
      onClick={onPick && ((event) => {
        const point = pickPoint(event);
        if (point) {
          setHover(undefined);
          onPick(point);
        }
      })}
      onPointerMove={onPick && ((event) => {
        if (event.pointerType !== "touch") setHover(pickPoint(event));
      })}
      onPointerLeave={() => setHover(undefined)}
      viewBox={`0 0 ${frameWidth} ${frameHeight}`}>
      {showHidden && paths.map(({ id, hidden }) => hidden && (
        <path key={id} className="blueprint-hidden-lines" d={hidden} vectorEffect="non-scaling-stroke" />
      ))}
      {paths.map(({ id, visible }) => visible && (
        <path key={id} className="blueprint-object-lines" data-part-id={id} data-selected={selected.includes(id) || undefined}
          d={visible} vectorEffect="non-scaling-stroke" />
      ))}
      {onSelect && paths.map(({ id, visible }) => visible && <path key={id} className="blueprint-part-hit"
        d={visible} vectorEffect="non-scaling-stroke" onClick={(event) => onSelect(id, event.shiftKey)} />)}
      <g className="blueprint-dimensions">
        <path d={`M${x0} ${y1 + 4}V${dimensionY + 4}M${x1} ${y1 + 4}V${dimensionY + 4}
          M${x0 - 3} ${dimensionY}H${x1 + 3}
          M${x1 + 4} ${y0}H${dimensionX + 4}M${x1 + 4} ${y1}H${dimensionX + 4}
          M${dimensionX} ${y0 - 3}V${y1 + 3}
          M${x0 - 3} ${dimensionY + 3}l6 -6M${x1 - 3} ${dimensionY + 3}l6 -6
          M${dimensionX - 3} ${y0 + 3}l6 -6M${dimensionX - 3} ${y1 + 3}l6 -6`} vectorEffect="non-scaling-stroke" />
        <text x={(x0 + x1) / 2} y={dimensionY + 15}>{horizontal}</text>
        <text transform={`translate(${dimensionX + 13} ${(y0 + y1) / 2}) rotate(-90)`}>{vertical}</text>
      </g>
      {marks.map((mark, index) => mark.id !== draft?.id && <DimensionLine key={mark.id}
        mark={mark} lane={index % 3} screen={screen} highlighted={highlighted === mark.id} />)}
      {tags.map(({ id, label, anchor: [ax, ay], place: [px, py] }) => <g className="blueprint-part-tag" key={id}
        data-selected={selected.includes(id) || undefined} pointerEvents="none">
        <path d={`M${ax} ${ay}L${px} ${py - 3}`} vectorEffect="non-scaling-stroke" />
        <circle cx={ax} cy={ay} r={1.7} />
        <text x={px} y={py} textAnchor="middle">{label}</text>
      </g>)}
      {draft && pointB && <DimensionLine mark={{ a: draft.a, b: pointB, direction }} screen={screen} preview />}
      {draft && !pointB && <circle className="blueprint-pick-point" cx={x(draft.a[0])} cy={y(draft.a[1])} r={3} />}
      {onPick && hover && !draft && <circle className="blueprint-pick-point" cx={x(hover[0])} cy={y(hover[1])} r={3} />}
    </svg>
  </figure>;
}

export function BlueprintSheet({ project, selection, proposal, onSelect, onChangeDimensions }: {
  project: Project;
  selection: readonly string[];
  proposal: boolean;
  onSelect: (id: string, extend: boolean) => void;
  onChangeDimensions: (update: (marks: readonly BlueprintDimension[]) => BlueprintDimension[]) => void;
}) {
  const { pieces, name: title } = project;
  const marks = project.blueprintDimensions ?? [];
  const [view, setView] = useState<(typeof choices)[number]>("overview");
  const [showHidden, setShowHidden] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [isolated, setIsolated] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [measuring, setMeasuring] = useState(false);
  const [highlighted, setHighlighted] = useState<string>();
  const [draft, setDraft] = useState<Draft>();
  const [direction, setDirection] = useState<BlueprintDimensionDirection>("distance");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const drawingsArea = useRef<HTMLDivElement>(null);
  const exportMenu = useRef<HTMLDetailsElement>(null);
  const dimensionMenu = useRef<HTMLDetailsElement>(null);
  const labels = useMemo(() => new Map(project.partLabels.map(({ partId, label }) => [partId, label])), [project.partLabels]);
  const liveParts = useMemo(() => pieces.filter((piece) => !piece.offcut), [pieces]);
  const activeSelection = selection.filter((id) => liveParts.some((piece) => piece.id === id));
  const allShapes = useMemo(() => blueprintShapes(liveParts), [liveParts]);
  const isolatedShapes = useMemo(() => allShapes.filter(({ id }) => selection.includes(id)), [allShapes, selection]);
  const scoped = isolated && isolatedShapes.length > 0;
  const shapes = scoped ? isolatedShapes : allShapes;
  const drawings = useMemo(() => shapes.length
    ? (view === "overview" ? overview : [view]).map((view) => ({
      view,
      drawing: blueprintProjection(shapes, view),
    }))
    : [], [shapes, view]);
  const framed = drawings.map(({ view, drawing }) => {
    const viewMarks = scoped ? [] : marks.filter((mark) => mark.view === view);
    const points = viewMarks.flatMap(({ a, b }) => [a, b]);
    const frame = {
      left: Math.min(drawing.left, ...points.map(([x]) => x)),
      right: Math.max(drawing.right, ...points.map(([x]) => x)),
      top: Math.min(drawing.top, ...points.map(([, y]) => y)),
      bottom: Math.max(drawing.bottom, ...points.map(([, y]) => y)),
    };
    return { view, drawing, frame, viewMarks };
  });
  if (view === "overview" && framed.length) {
    const principal = framed.filter(({ view }) => view === "front" || view === "top");
    const left = Math.min(...principal.map(({ frame }) => frame.left));
    const right = Math.max(...principal.map(({ frame }) => frame.right));
    for (const { frame } of principal) Object.assign(frame, { left, right });
    const elevations = framed.filter(({ view }) => view !== "top");
    const top = Math.min(...elevations.map(({ frame }) => frame.top));
    const bottom = Math.max(...elevations.map(({ frame }) => frame.bottom));
    for (const { frame } of elevations) Object.assign(frame, { top, bottom });
  }
  const scale = framed.length ? Math.min(...framed.map(({ frame }) =>
    Math.min(238 / (frame.right - frame.left), 142 / (frame.bottom - frame.top)))) : 1;
  const finished = draft?.b ? { ...draft, b: draft.b, direction, name: name.trim() || undefined } : undefined;
  const distance = finished && blueprintDimensionLength(finished);
  const scope = scoped ? `Selected parts · ${shapes.length}` : `Assembly · ${shapes.length} ${shapes.length === 1 ? "part" : "parts"}`;

  function chooseView(next: (typeof choices)[number]) {
    setView(next);
    setZoom(0);
    setHighlighted(undefined);
    if (draft && next !== "overview" && next !== draft.view) clearPoints();
    drawingsArea.current?.scrollTo({ top: 0, left: 0 });
  }
  function clearPoints() {
    setDraft(undefined);
    setName("");
    setError("");
  }
  function pickPoint(view: BlueprintView, point: Point2) {
    setError("");
    if (!draft || draft.view !== view) setDraft({ view, a: point });
    else setDraft({ ...draft, b: point });
  }
  function updateDimensions(update: (marks: readonly BlueprintDimension[]) => BlueprintDimension[]) {
    try {
      onChangeDimensions(update);
      setError("");
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save blueprint dimensions.");
      return false;
    }
  }
  function exportDrawing(print: boolean) {
    try {
      const drawings = drawingsArea.current?.querySelectorAll<SVGSVGElement>(".blueprint-drawing > svg");
      const sheet = blueprintExportSheet(Array.from(drawings ?? []), { title, proposal, scope, hiddenEdges: showHidden });
      if (print) printBlueprint(sheet, title);
      else downloadBlueprint(sheet, title);
      if (exportMenu.current) exportMenu.current.open = false;
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not export the blueprint.");
    }
  }

  return <section className="blueprint-sheet" aria-label="Blueprint drawings" onKeyDown={(event) => {
    if (event.key !== "Escape" || !measuring) return;
    event.preventDefault();
    if (draft) clearPoints();
    else setMeasuring(false);
  }}>
    <div className="blueprint-heading">
      <div><h2>Blueprint</h2><p title={title}>{title}</p></div>
      {!!drawings.length && <details className="blueprint-export" ref={exportMenu}>
        <summary><Download size={14} aria-hidden="true" /> Export drawing</summary>
        <div>
          <button type="button" disabled={!!draft?.id} onClick={() => exportDrawing(false)}>
            <Download size={15} aria-hidden="true" /> Download SVG
          </button>
          <button type="button" disabled={!!draft?.id} onClick={() => exportDrawing(true)}>
            <Printer size={15} aria-hidden="true" /> Print / Save PDF
          </button>
          <p>{view === "overview" ? "Overview sheet" : blueprintViews[view].label} · Letter landscape</p>
        </div>
      </details>}
    </div>
    <header className="blueprint-sheet-controls">
      <div className="blueprint-view-tabs" role="group" aria-label="Blueprint views">
        {choices.map((option) => (
          <button key={option} type="button" disabled={!drawings.length} aria-pressed={view === option}
            onClick={() => chooseView(option)}>{option === "overview" ? "Overview" : blueprintViews[option].label}</button>
        ))}
      </div>
      <div className="blueprint-tool-row">
        <div className="blueprint-zoom" role="group" aria-label="Drawing zoom">
          <button type="button" aria-label="Zoom out" disabled={!zoom}
            onClick={() => setZoom(zoom - 1)}><Minus size={15} aria-hidden="true" /></button>
          <button type="button" aria-label="Fit drawing" title="Fit drawing" disabled={!drawings.length}
            onClick={() => { setZoom(0); drawingsArea.current?.scrollTo({ left: 0, top: 0 }); }}>
            {zoom ? `${zoomLevels[zoom] * 100}%` : <><Maximize size={13} aria-hidden="true" /> Fit</>}
          </button>
          <button type="button" aria-label="Zoom in" disabled={!drawings.length || zoom === zoomLevels.length - 1}
            onClick={() => setZoom(zoom + 1)}><Plus size={15} aria-hidden="true" /></button>
        </div>
      <label>
        <input type="checkbox" checked={showHidden} disabled={!drawings.length}
          onChange={(event) => setShowHidden(event.target.checked)} />
        Hidden edges
      </label>
      <label>
        <input type="checkbox" checked={showLabels} disabled={!drawings.length}
          onChange={(event) => setShowLabels(event.currentTarget.checked)} /> Part labels
      </label>
      <button className="blueprint-draw-toggle" type="button" aria-pressed={measuring} disabled={!drawings.length} onClick={() => {
        setMeasuring(!measuring);
        clearPoints();
        setHighlighted(undefined);
        setIsolated(false);
      }}><Ruler size={15} aria-hidden="true" /> Draw dimension</button>
      {marks.length > 0 && <details className="blueprint-saved-dimensions" ref={dimensionMenu}>
        <summary>Saved dimensions ({marks.length})</summary>
        <ul>
          {marks.map((mark) => <li key={mark.id}>
            <button type="button" onClick={() => {
              setIsolated(false);
              chooseView(mark.view);
              setHighlighted(mark.id);
              if (dimensionMenu.current) dimensionMenu.current.open = false;
            }}>
              {blueprintViews[mark.view].label} · {dimensionText(mark)}
            </button>
            <button type="button" aria-label={`Edit ${mark.name ?? dimensionText(mark)}`}
              onClick={() => {
                setIsolated(false);
                chooseView(mark.view);
                setMeasuring(true);
                setDraft(mark);
                setDirection(mark.direction);
                setName(mark.name ?? "");
                if (dimensionMenu.current) dimensionMenu.current.open = false;
              }}>Edit</button>
            <button type="button" aria-label={`Remove ${mark.name ?? dimensionText(mark)} from ${blueprintViews[mark.view].label}`}
              onClick={() => updateDimensions((marks) => marks.filter(({ id }) => id !== mark.id))}>Remove</button>
          </li>)}
        </ul>
      </details>}
      {proposal && <span className="blueprint-proposal" role="status">Proposal preview</span>}
      </div>
      {liveParts.length > 0 && <div className="blueprint-part-controls">
        <select aria-label="Locate part" value={activeSelection.length === 1 ? activeSelection[0] : ""}
          onChange={(event) => onSelect(event.currentTarget.value, false)}>
          <option value="" disabled>{activeSelection.length > 1 ? `${activeSelection.length} parts selected` : "Locate a part…"}</option>
          {liveParts.map(({ id, name }) => <option key={id} value={id}>
            {labels.get(id) ? `${labels.get(id)} · ` : ""}{name}
          </option>)}
        </select>
        {activeSelection.length > 0 && <button type="button" aria-pressed={scoped} disabled={measuring}
          onClick={() => setIsolated(!scoped)}>Isolate selection</button>}
      </div>}
    </header>
    {measuring && drawings.length > 0 && <div className="blueprint-measure-tools">
      <label>Direction
        <select aria-label="Direction" value={direction}
          onChange={(event) => setDirection(event.target.value as BlueprintDimensionDirection)}>
          <option value="distance">Point to point</option>
          <option value="horizontal">Horizontal</option>
          <option value="vertical">Vertical</option>
        </select>
      </label>
      {finished ? <form onSubmit={(event) => {
        event.preventDefault();
        if (distance === undefined || distance <= 1e-6) return;
        const { id, ...values } = finished;
        if (updateDimensions((marks) => id
          ? marks.map((mark) => mark.id === id ? { ...values, id } : mark)
          : [...marks, { ...values, id: crypto.randomUUID() }])) clearPoints();
      }}>
        <output aria-label="Measured distance">{formatPreciseInches(distance ?? 0)}</output>
        <label>Label
          <input value={name} maxLength={80} placeholder="Optional" onChange={(event) => setName(event.target.value)} />
        </label>
        <button className="blueprint-save-dimension" type="submit" disabled={distance === undefined || distance <= 1e-6}>
          {draft?.id ? "Update dimension" : "Save dimension"}
        </button>
      </form> : <span aria-live="polite">
        {draft ? `Pick the end point in ${blueprintViews[draft.view].label}.` : "Pick a start point. Nearby corners and edges snap."}
      </span>}
      {draft && <button type="button" onClick={clearPoints}>{draft.id ? "Cancel edit" : "Clear points"}</button>}
    </div>}
    {error && <p className="blueprint-measure-error" role="alert">{error}</p>}
    <div className="blueprint-sheet-scroll" ref={drawingsArea} tabIndex={0} aria-label="Drawing sheet">
      {framed.length ? <div className="blueprint-drawings" data-single={view !== "overview"} data-zoomed={zoom > 0 || undefined}
        style={zoom ? { width: `${zoomLevels[zoom] * 100}%`, height: `${zoomLevels[zoom] * 100}%` } : undefined}>
        {framed.map(({ view, drawing, frame, viewMarks }) => <Drawing key={view} view={view} drawing={drawing} frame={frame}
          scale={scale} showHidden={showHidden} selected={selection} marks={viewMarks} direction={direction}
          labels={labels} showLabels={showLabels} highlighted={highlighted}
          draft={measuring && draft?.view === view ? draft : undefined}
          onSelect={!measuring ? onSelect : undefined}
          onPick={measuring && !finished && (!draft || draft.view === view) ? (point) => pickPoint(view, point) : undefined} />)}
      </div> : <p className="blueprint-sheet-empty">Add parts to see their drawings.</p>}
    </div>
    {!!drawings.length && <footer className="blueprint-footer">
      <span>{scope}</span><span>Inches</span><span>{view === "overview" ? "Shared scale" : "Orthographic"}</span>
    </footer>}
  </section>;
}
