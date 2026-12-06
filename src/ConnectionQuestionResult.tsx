import type {
  answerConnectionQuestion,
  ConnectionAnswerPair,
} from "./connectionQuestions";
import { formatPreciseInches } from "./measurement";
import { SdwsPlacementResult } from "./SdwsPlacementResult";
import { sdwsPlacementLabels } from "./sdwsPlacement";

export type ConnectionQuestionAction =
  | { kind: "inspect"; firstId: string; secondId?: string }
  | { kind: "compare"; firstId: string; secondId: string }
  | { kind: "floor-methods"; firstId: string; secondId: string; sectionId: string }
  | { kind: "row"; firstId: string; secondId: string; pattern: "single" | "staggered" | "compare" }
  | { kind: "open-plan"; firstId: string; secondId: string; planId: string };

const contactStatus = {
  "face-contact": "Wood faces meet",
  "near-face": "Wood faces are close",
  interference: "Parts overlap",
  "outside-search": "Faces are apart",
  "no-facing-contact": "No facing wood surfaces found",
  unsupported: "Surface review unavailable",
} satisfies Record<ConnectionAnswerPair["contact"]["state"], string>;

export function ConnectionQuestionResult({
  answer,
  onAction,
  preview = false,
}: {
  answer: ReturnType<typeof answerConnectionQuestion>;
  onAction: (action: ConnectionQuestionAction) => void;
  preview?: boolean;
}) {
  return (
    <section className="proposal workspace-question" aria-label="Workspace joint review">
      <h3>Workspace joint review</h3>
      {"message" in answer ? (
        <p role="status">
          {answer.message}
          {!!answer.choices.length && <> Available labels {answer.choices.join(", ")}.</>}
        </p>
      ) : (
        <>
          {!answer.pairs.length && (
            <>
              <p>No facing wood surfaces found near {answer.anchor.label} · {answer.anchor.name}. Check its placement or specify the other part.</p>
              <button type="button" className="button secondary" onClick={() =>
                onAction({ kind: "inspect", firstId: answer.anchor.id })}>
                Inspect {answer.anchor.label}
              </button>
            </>
          )}
          {answer.pairs.map(({ first, second, contact, plans, trimSeam, placementMode, compareLayouts, woodTearOutOpen, beamShearOpen, woodSplitting, upperScrewLayoutsOpen, methods }) => {
            const memberIds = { firstId: first.id, secondId: second.id };
            return (
              <article key={second.id}>
                <strong>{first.label} · {first.name} → {second.label} · {second.name}</strong>
                <p>
                  {contactStatus[contact.state]}
                  {contact.gap !== null && <> · {formatPreciseInches(contact.gap)} gap</>}.
                </p>
                {methods && <section aria-label="Connection methods" className="field-section">
                  <h4>Connection methods</h4>
                  <ul>{methods.rows.map(({ id, title, lines }) => <li key={id}>
                    <strong>{title}</strong>
                    {lines.map((line, index) => <p key={index}>{line}</p>)}
                  </li>)}</ul>
                  {methods.sources.length > 0 && <ul aria-label="Connection references">
                    {methods.sources.map(({ label, url }) => <li key={url}>
                      <a href={url} target="_blank" rel="noreferrer">{label}</a>
                    </li>)}
                  </ul>}
                  {!preview && methods.floorBaseId && <button className="button secondary" type="button" onClick={() =>
                    onAction({ kind: "floor-methods", ...memberIds, sectionId: methods.floorBaseId! })}>
                    Open joist-end connection review
                  </button>}
                </section>}
                {trimSeam && <p>{trimSeam}</p>}
                {woodTearOutOpen && <p>Record the lateral load, adjusted lumber values and effective shear depth for a wood tear-out check on the SDWS screw plan.</p>}
                {beamShearOpen && <p>On the SDWS screw plan, record the induced beam shear, adjusted lumber shear value and vertical load direction. Mark suspended loads to check transfer below beam mid-depth.</p>}
                {woodSplitting && <p>The suspended-load check flags screw centers below a horizontal beam’s mid-depth. Splitting review also needs the actual load path and any cross-grain reinforcement.</p>}
                {upperScrewLayoutsOpen && <p>Save an SDWS screw plan with the suspended beam load case to compare upper layouts for this joint.</p>}
                {plans.map(({ id, label, upperLayout }) => upperLayout && <section key={id} aria-label={`Upper screw layout comparison for ${label}`}>
                  {upperLayout.issue && <p>{upperLayout.issue}</p>}
                  {upperLayout.results && <>
                    <p>{upperLayout.count} screw locations checked against every saved case
                      {upperLayout.minimumHeight !== undefined && <> above Y {formatPreciseInches(upperLayout.minimumHeight)}</>}.</p>
                    <ul>{upperLayout.results.map(({ name, fitted, issue }) => <li key={name}>
                      <strong>{name}</strong> · {fitted ? "Fits the modeled limits." : issue ?? "The saved cases need review for this layout."}
                    </li>)}</ul>
                    {!preview && <p>Open the screw plan and choose Above suspended beam mid-depth in the saved-load comparison to preview a revision.</p>}
                  </>}
                </section>)}
                {placementMode && plans.map(({ id, label, placement }) => placement
                  ? <SdwsPlacementResult key={id} result={placement} scope={`${label} · ${sdwsPlacementLabels[placementMode]}`} />
                  : <p key={id}>{label} needs a product-specific spacing comparison.</p>)}
                {plans.map(({ id, label, strength }) => strength && <ul key={id} aria-label={`Screw strength for ${label}`}>
                  {strength.state === "within" && <li>Recorded loads are within the adjusted screw allowables.</li>}
                  {[...strength.lines, ...strength.issues].map((line, index) => <li key={index}>{line}</li>)}
                </ul>)}
                <div className="button-row">
                  {preview && plans.length > 0 && <p>Recorded screw plans {plans.map(({ label }) => label).join(", ")}.</p>}
                  {!preview && !trimSeam && plans.map(({ id, label }) => (
                    <button key={id} type="button" className="button secondary" onClick={() =>
                      onAction({ kind: "open-plan", ...memberIds, planId: id })}>
                      Open screw plan {label}
                    </button>
                  ))}
                  {!preview && !trimSeam && !plans.length && contact.state === "face-contact" && (
                    (compareLayouts ? <button type="button" className="button secondary" onClick={() =>
                      onAction({ kind: "row", ...memberIds, pattern: "compare" })}>Compare screw layouts</button> : <>
                      <button type="button" className="button secondary" onClick={() =>
                        onAction({ kind: "compare", ...memberIds })}>
                        Compare screw entry sides
                      </button>
                      <button type="button" className="button secondary" onClick={() =>
                        onAction({ kind: "row", ...memberIds, pattern: "single" })}>
                        Lay out screw row
                      </button>
                      <button type="button" className="button secondary" onClick={() =>
                        onAction({ kind: "row", ...memberIds, pattern: "staggered" })}>
                        Lay out staggered rows
                      </button>
                    </>)
                  )}
                  <button type="button" className="text-button" onClick={() =>
                    onAction({ kind: "inspect", ...memberIds })}>
                    {preview ? "Select joint parts" : "Inspect joint"}
                  </button>
                </div>
              </article>
            );
          })}
          {answer.more && (
            <button type="button" className="text-button" onClick={() =>
              onAction({ kind: "inspect", firstId: answer.anchor.id })}>
              Review more faces near {answer.anchor.label}
            </button>
          )}
        </>
      )}
    </section>
  );
}
