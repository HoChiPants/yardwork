import { floorJoistCutScope, floorJoistCutSource, joistCutHold, joistCutStatusLabel, type JoistCutReview } from "./floorJoistCuts";

export function JoistCutSummary({ result, draft = false }: { result: JoistCutReview; draft?: boolean }) {
  return (
    <section className="field-section joist-cut-review" aria-label={draft ? "Proposed joist cut review" : "Modeled joist cut review"}>
      <h4>{draft ? "Proposed joist cut" : "Joist holes and notches"}</h4>
      <p className={result.state === "outside" ? "form-error" : "small-note"} aria-live={draft ? "polite" : undefined}>
        <strong>{joistCutStatusLabel[result.state]}</strong>{result.state !== "within" && `. ${joistCutHold}`}
      </p>
      <ul className="small-note">{result.details.map((detail, index) => <li key={index}>{detail}</li>)}</ul>
      <p className="small-note">{floorJoistCutScope} <a href={floorJoistCutSource}>R502.8 reference</a></p>
    </section>
  );
}
