import type { BuildQuestionAction } from "./buildQuestions";
import { floorLoadPathMethods, floorLoadPathScope, floorLoadPathSummary, floorPathStageId, floorPathStatusLabel, type FloorLoadPath } from "./floorLoadPaths";
import { floorJoistReference } from "./floorJoistReference";

export function FloorLoadPathPanel({ paths, onReview }: {
  paths: FloorLoadPath[];
  onReview?: (action: BuildQuestionAction) => void;
}) {
  if (!paths.length) return null;
  return <section className="workshop-overview" id="floor-load-path" aria-label="Floor load path">
    <h2>Floor load path</h2>
    <p>{floorLoadPathScope}</p>
    {paths.map((path) => <details id={`floor-load-path-${path.panelId}`} className="workshop-check-card" key={path.panelId}>
      <summary>{path.title}</summary>
      <p>{floorLoadPathSummary(path)}</p>
      <ol aria-label="Floor load path checks">
        {path.stages.map((stage) => <li key={stage.id} id={floorPathStageId(path.panelId, stage.id)} tabIndex={-1}>
          <strong>{stage.title} · {floorPathStatusLabel[stage.status]}</strong>
          <p>{stage.detail}</p>
          {onReview && <button type="button" className="text-button" onClick={() => onReview(stage.link.action)}>{stage.link.label}</button>}
        </li>)}
      </ol>
    </details>)}
    <details className="field-section">
      <summary>Compare joist support methods</summary>
      <p>{floorLoadPathMethods}</p>
      <p><a href={floorJoistReference.code}>2021 IRC floor framing and bearing reference</a></p>
    </details>
  </section>;
}
