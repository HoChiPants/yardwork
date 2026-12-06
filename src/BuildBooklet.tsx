import { fastenerStepsByStage } from "./timelineFasteners";
import { guideReadingSteps } from "./guideReadingSteps";
import { GuideFastenerSchedule } from "./GuideFastenerSchedule";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Eye,
  MapPin,
  Play,
  Printer,
  X,
} from "lucide-react";
import {
  assemblyPartLabels,
  type AssemblyPartLabel,
} from "./assemblyPartLabels";
import type { ConnectionCoverage } from "./connectionCoverage";
import { paintGuideLines } from "./painting";
import { cutInstructions, cutInstructionsText } from "./cutInstructions";
import { inspectCutStock, pieceCutKerf } from "./cutStock";
import { joistCutHold } from "./floorJoistCuts";
import { floorOpeningHold, floorOpeningHoldIds, floorOpeningReviews } from "./floorOpeningFraming";
import { floorJoistCutReviews } from "./floorLoadPaths";
import { GuideConnectionSchedule } from "./GuideConnections";
import { formatPreciseInches } from "./measurement";
import { material, type Piece, type Project } from "./model";
import { StepStockPanel } from "./StepStockPanel";
import type { StepStockRow } from "./stepStockPreparation";
import { pieceThroughOpenings } from "./throughOpenings";
import "./BuildBooklet.css";
import { AssemblyManualOverview, AssemblyManualPanels, AssemblyPartsTable, IllustratedManualPrint, SourcedWallGuide } from "./AssemblyManual";
import { illustratedGuide } from "./illustratedGuide";
import { AssemblyDiagram } from "./AssemblyDiagram";

type BookletProps = {
  project: Project;
  open: boolean;
  onClose: () => void;
  stepId?: string;
  cutListStepId?: string;
  startAtCutList?: boolean;
  stockByStep?: ReadonlyMap<string, readonly StepStockRow[]>;
  coverage?: ConnectionCoverage;
  fieldChecks?: readonly string[];
  toolsByStep?: ReadonlyMap<string, readonly string[]>;
  onShowStep?: (stepId: string) => void;
  onLocatePart?: (part: AssemblyPartLabel) => void;
  onInspectStock?: (partId: string) => void;
  onToggleComplete?: (stepId: string) => void;
  onPlayStep?: (stepId: string, partId?: string) => void;
  onPrint?: () => void;
};

export function BuildBooklet({ open, stepId, startAtCutList, ...props }: BookletProps) {
  const [bookmark, setBookmark] = useState<{
    projectId: string;
    initialStepId?: string;
    pageId: string;
  }>();
  const bookmarkedPage =
    bookmark?.projectId === props.project.id &&
    bookmark.initialStepId === stepId
      ? bookmark.pageId
      : (stepId ?? "");
  return open
    ? createPortal(
        <BookletReader
          key={stepId}
          {...props}
          initialPageId={startAtCutList ? props.cutListStepId ?? bookmarkedPage : bookmarkedPage}
          onPageChange={(id) =>
            setBookmark({
              projectId: props.project.id,
              initialStepId: stepId,
              pageId: id,
            })
          }
        />,
        document.body,
      )
    : null;
}

function useBookletContent(project: Project) {
  const fastening = useMemo(() => fastenerStepsByStage(project), [project]);
  const { steps, redirects } = useMemo(() => guideReadingSteps(project, fastening), [project, fastening]);
  const illustrations = useMemo(() => illustratedGuide(project), [project]);
  const labels = useMemo(() => assemblyPartLabels(project), [project]);
  return { fastening, steps, redirects, illustrations, labels };
}

export function PrintableBuildBooklet({ project }: { project: Project }) {
  const { steps, illustrations, labels } = useBookletContent(project);
  return createPortal(
    <IllustratedManualPrint project={project} steps={steps} pages={illustrations} parts={labels} />,
    document.body,
  );
}

function BookletReader({
  project,
  onClose,
  initialPageId,
  cutListStepId,
  onPageChange,
  stockByStep,
  coverage,
  fieldChecks,
  toolsByStep,
  onShowStep,
  onLocatePart,
  onInspectStock,
  onToggleComplete,
  onPlayStep,
  onPrint,
}: Omit<BookletProps, "open" | "stepId" | "startAtCutList"> & {
  initialPageId: string;
  onPageChange: (id: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [pageId, setPageId] = useState(initialPageId);
  const titleId = useId();
  const { fastening, steps, redirects, illustrations, labels } = useBookletContent(project);
  const stepIndex = steps.findIndex((step) => step.id === (redirects.get(pageId) ?? pageId));
  const step = steps[stepIndex];
  const panels = step && illustrations.get(step.id);
  const blocked = panels?.find((panel) => panel.kind === "placement" && panel.blocked);
  const tools = step && toolsByStep?.get(step.id);
  const completed = steps.filter((item) => item.complete).length;
  const pendingDrilling = [...fastening.values()].flat().filter(({ hold }) => hold).length;
  const pieces = useMemo(
    () => new Map(project.pieces.map((piece) => [piece.id, piece])),
    [project.pieces],
  );
  const verifiedStock = useMemo(
    () => inspectCutStock(project).valid,
    [project],
  );
  const cutHolds = useMemo(() => new Map(floorJoistCutReviews(project).filter(({ state }) => state !== "within")
    .map(({ id, details }) => [id, details[0]])), [project]);
  const openingHolds = useMemo(() => floorOpeningHoldIds(floorOpeningReviews(project)), [project]);
  const stepParts = step
    ? labels.filter((part) => part.stepId === step.id)
    : [];
  const cutParts = step && step.id === cutListStepId
    ? labels.filter(({ pieceId }) => material(pieces.get(pieceId)!.material).cuttable)
    : [];
  const cutListHeadingId = useId();
  const nextStep = step && steps[stepIndex + 1];
  const pictureParts = stepParts.length ? stepParts : nextStep ? labels.filter((part) => part.stepId === nextStep.id) : [];
  const missingConnections = stepParts.filter(({ pieceId }) => coverage?.parts.some((part) =>
    part.pieceId === pieceId && part.state === "missing")).length;
  const history = step
    ? project.history.filter((operation) => operation.stepId === step.id)
    : [];

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function close() {
    dialogRef.current?.close();
    onClose();
  }

  function changePage(id: string) {
    setPageId(id);
    onPageChange(id);
    pageRef.current?.scrollTo({ top: 0 });
  }

  return (<>
    <dialog
      className="build-booklet"
      aria-labelledby={titleId}
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="booklet-layout">
        <header className="booklet-header">
          <BookOpen size={19} aria-hidden="true" />
          <h2 id={titleId}>Build booklet</h2>
          {onPrint && (
            <button type="button" className="booklet-print" onClick={onPrint}>
              <Printer size={16} /> <span>Print / save PDF</span>
            </button>
          )}
          <button
            type="button"
            className="booklet-close"
            aria-label="Close booklet"
            onClick={close}
            autoFocus
          >
            <X size={20} />
          </button>
        </header>
        <nav className="booklet-contents" aria-label="Booklet contents">
          <div className="booklet-progress">
            <span>
              {completed} of {steps.length} complete
            </span>
            <progress
              aria-label="Completed steps"
              value={completed}
              max={steps.length}
            />
          </div>
          <div className="booklet-desktop-chapters">
            <button
              type="button"
              className="booklet-chapter"
              aria-current={!step ? "page" : undefined}
              onClick={() => changePage("")}
            >
              <BookOpen size={15} /> Overview
            </button>
            <ol>
              {steps.map((item, index) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="booklet-chapter"
                    aria-current={item.id === step?.id ? "page" : undefined}
                    onClick={() => changePage(item.id)}
                  >
                    <span className="booklet-chapter-number" aria-hidden="true">
                      {item.complete ? <Check size={14} /> : index + 1}
                    </span>
                    <span>
                      {item.title}
                      {item.complete && (
                        <span className="booklet-visually-hidden">
                          , complete
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <select
            className="booklet-mobile-chapters"
            aria-label="Booklet page"
            value={step?.id ?? ""}
            onChange={(event) => changePage(event.currentTarget.value)}
          >
            <option value="">Overview</option>
            {steps.map((item, index) => (
              <option key={item.id} value={item.id}>
                {index + 1}. {item.title}
              </option>
            ))}
          </select>
        </nav>
        <div className="booklet-scroll" ref={pageRef}>
          <article className="booklet-page">
            <header className="booklet-page-heading" aria-live="polite">
              {step && (
                <p className="booklet-page-meta">
                  Step {stepIndex + 1} of {steps.length} ·{" "}
                  {project.name}
                </p>
              )}
              <h3>{step?.title ?? project.name}</h3>
            </header>
            {step ? (
              <>
                {cutParts.length > 0 && <section className="booklet-cut-list" aria-labelledby={cutListHeadingId}>
                  <h4 id={cutListHeadingId}>Cut list</h4>
                  <p>Modeled part sizes. Check your measurements, stock and open build findings before cutting.</p>
                  <AssemblyPartsTable parts={cutParts} />
                </section>}
                {(onPlayStep || onShowStep) && (
                  <div className="booklet-step-actions">
                    {onPlayStep && (
                      <button
                        type="button"
                        className="button primary small"
                        onClick={() => {
                          close();
                          onPlayStep(step.id);
                        }}
                      >
                        <Play size={15} /> Play this step
                      </button>
                    )}
                    {onPlayStep && blocked?.kind === "placement" && <button type="button" className="button secondary small"
                      onClick={() => {
                        close();
                        onPlayStep(step.id, blocked.member.piece.id);
                      }}>Inspect blocked placement</button>}
                    {onShowStep && (
                      <button
                        type="button"
                        className="button secondary small"
                        onClick={() => {
                          close();
                          onShowStep(step.id);
                        }}
                      >
                        <Eye size={16} /> Show in workspace
                      </button>
                    )}
                  </div>
                )}
                {stepIndex === 0 && !!fieldChecks?.length && <section>
                  <h4>Storage bin fit and support</h4>
                  <ul>{fieldChecks.map((line, index) => <li key={index}>{line}</li>)}</ul>
                </section>}
                {!!(panels?.length || pictureParts.length) && <section className="booklet-step-picture">
                  <h4>{panels?.length || stepParts.length ? "What goes where" : "Next step preview"}</h4>
                  {panels?.length ? <AssemblyManualPanels panels={panels} /> :
                    <AssemblyDiagram parts={pictureParts.flatMap(({ pieceId, label }) => {
                      const piece = pieces.get(pieceId);
                      return piece ? [{ piece, label }] : [];
                    })} />}
                  {missingConnections > 0 && <p className="booklet-connection-note">
                    {missingConnections === 1 ? "One part still needs a fastening plan." : `${missingConnections} parts still need fastening plans.`}
                    {" "}Check these connections before assembly.
                  </p>}
                </section>}
                <section>
                  <h4>Instructions</h4>
                  <p className="booklet-instructions">
                    {step.notes.trim() ||
                      "No instructions recorded for this step."}
                  </p>
                </section>
                {step.generated?.kind === "painting" && <section>
                  <h4>Painting schedule</h4>
                  <ul>{paintGuideLines(project).map((line, index) => <li key={index}>{line}</li>)}</ul>
                </section>}
                {!!tools?.length && <section>
                  <h4>Tools for this step</h4>
                  <details>
                    <summary>Show tool list</summary>
                    <ul>{tools.map((name) => <li key={name}>{name}</li>)}</ul>
                  </details>
                </section>}
                <StepStockPanel
                  rows={stockByStep?.get(step.id)}
                  onInspect={
                    onInspectStock &&
                    ((id) => {
                      close();
                      onInspectStock(id);
                    })
                  }
                />
                {stepParts.length > 0 && (
                  <section>
                    <h4>Parts to fit</h4>
                    <ul className="booklet-parts">
                      {stepParts.map((row) => (
                        <BookletPart
                          key={row.pieceId}
                          row={row}
                          piece={pieces.get(row.pieceId)!}
                          verifiedStock={verifiedStock}
                          cutHold={cutHolds.get(row.pieceId)}
                          openingHold={openingHolds.has(row.pieceId)}
                          onLocate={
                            onLocatePart &&
                            (() => {
                              close();
                              onLocatePart(row);
                            })
                          }
                        />
                      ))}
                    </ul>
                  </section>
                )}
                {panels?.some((panel) => panel.kind !== "placement") && fastening.get(step.id)?.length ? (
                  <details>
                    <summary>Full fastening schedule</summary>
                    <GuideFastenerSchedule actions={fastening.get(step.id)} />
                  </details>
                ) : <GuideFastenerSchedule actions={fastening.get(step.id)} />}
                <GuideConnectionSchedule
                  project={project}
                  stepId={step.id}
                  coverage={coverage}
                />
                {history.length > 0 && (
                  <details className="booklet-history">
                    <summary>Recorded operations ({history.length})</summary>
                    <ol>
                      {history.map((operation) => (
                        <li key={operation.id}>
                          {operation.offcutCut?.releasedAt && (
                            <strong>Released · </strong>
                          )}
                          {operation.message}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </>
            ) : (
              <>
                <p className="booklet-overview-count">
                  {steps.length} steps · {labels.length} parts
                </p>
                <AssemblyManualOverview pages={illustrations} />
                <SourcedWallGuide project={project} />
                {pendingDrilling > 0 && <p className="guide-operation-hold">
                  <strong>Before drilling</strong> · {pendingDrilling} screw {pendingDrilling === 1 ? "plan needs" : "plans need"} a setup or access check.
                  Open each assembly step for its pilot marks and checks.
                </p>}
                {project.notes.trim() && (
                  <section>
                    <h4>Project notes</h4>
                    <p className="booklet-instructions">{project.notes}</p>
                  </section>
                )}
                {!!fieldChecks?.length && <section>
                  <h4>Storage bin fit and support</h4>
                  <ul>{fieldChecks.map((line, index) => <li key={index}>{line}</li>)}</ul>
                </section>}
                <section>
                  <h4>Assembly sequence</h4>
                  <ol className="booklet-overview-list">
                    {steps.map((item, index) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => changePage(item.id)}
                        >
                          <span
                            className="booklet-chapter-number"
                            aria-hidden="true"
                          >
                            {item.complete ? <Check size={14} /> : index + 1}
                          </span>
                          <span>
                            {item.title}
                            {item.complete && (
                              <span className="booklet-visually-hidden">
                                , complete
                              </span>
                            )}
                          </span>
                          <ArrowRight size={16} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ol>
                </section>
              </>
            )}
          </article>
        </div>
        <footer className="booklet-footer">
          <button
            type="button"
            className="button secondary small"
            disabled={!step}
            onClick={() => changePage(steps[stepIndex - 1]?.id ?? "")}
          >
            <ArrowLeft size={15} /> {stepIndex === 0 ? "Overview" : "Previous"}
          </button>
          {step && onToggleComplete && (
            <button
              type="button"
              className="booklet-complete"
              aria-pressed={step.complete}
              onClick={() => onToggleComplete(step.id)}
            >
              <Check size={16} />{" "}
              {step.complete ? "Step complete" : "Mark complete"}
            </button>
          )}
          <button
            type="button"
            className="button secondary small"
            disabled={!steps[stepIndex + 1]}
            onClick={() => changePage(steps[stepIndex + 1].id)}
          >
            {step ? "Next" : "Start reading"} <ArrowRight size={15} />
          </button>
        </footer>
      </div>
    </dialog>
    {onPrint && <IllustratedManualPrint project={project} steps={steps} pages={illustrations} parts={labels} />}
  </>);
}

function BookletPart({
  row,
  piece,
  verifiedStock,
  cutHold,
  openingHold,
  onLocate,
}: {
  row: AssemblyPartLabel;
  piece: Piece;
  verifiedStock: ReadonlySet<string>;
  cutHold?: string;
  openingHold: boolean;
  onLocate?: () => void;
}) {
  const hasOpenings = pieceThroughOpenings(piece).length > 0;
  const hasCuts =
    hasOpenings ||
    (material(piece.material).cuttable &&
      (piece.cutPlanes.length > 0 || !!piece.cutStock));
  return (
    <li>
      <div className="booklet-part-heading">
        <span className="booklet-part-label">{row.label}</span>
        <strong>{row.name}</strong>
        {onLocate && (
          <button
            type="button"
            className="booklet-locate"
            aria-label={`Locate ${row.label} in workspace`}
            onClick={onLocate}
          >
            <MapPin size={16} /> Locate
          </button>
        )}
      </div>
      <p>
        {row.stock} · {row.caption && `${row.caption} `}
        {row.dimensions}
      </p>
      <p className="booklet-part-position">
        Blank center in model (X, Y, Z) ·{" "}
        {piece.position.map(formatPreciseInches).join(", ")}
      </p>
      {cutHold && <p><strong>{joistCutHold}</strong> {cutHold}</p>}
      {openingHold && <p><strong>{floorOpeningHold}</strong></p>}
      {hasCuts && (
        <details className="booklet-cut-details">
          <summary>Cut details</summary>
          <p className="booklet-instructions">
            {cutInstructionsText(
              cutInstructions(piece, {
                kerf: pieceCutKerf(piece),
                lineageStatus:
                  piece.cutStock && verifiedStock.has(piece.cutStock.id)
                    ? "validated"
                    : "unverified",
              }),
            )}
          </p>
        </details>
      )}
    </li>
  );
}
