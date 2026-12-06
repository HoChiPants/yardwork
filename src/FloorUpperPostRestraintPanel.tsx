import { useState } from "react";
import type { FloorPostReview } from "./floorPostChecks";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { floorPostLateralReviews } from "./floorPostLateral";
import { upperPostRestraintInputSchema, type UpperPostRestraintInput } from "./floorPostLateralSchema";
import { floorPostCapSource } from "./floorPostCaps";
import { reviewUpperPostRestraint, saveUpperPostRestraint, upperPostRestraintLines, upperPostRestraintScope,
  type UpperPostReactionDraft } from "./floorUpperPostRestraint";
import type { Project } from "./model";

function UpperRestraintForm({ review, reviewId, onDraft, onSave }: {
  review: NonNullable<ReturnType<typeof reviewUpperPostRestraint>>;
  reviewId: string;
  onDraft: (draft: UpperPostReactionDraft) => void;
  onSave: (basis: string | undefined, input: UpperPostRestraintInput | null) => void;
}) {
  const { options, evidence } = review;
  const [beamId, setBeamId] = useState(evidence?.beamId ?? (options.length === 1 ? options[0].beamId : ""));
  const initialBeam = options.find(({ beamId: id }) => id === beamId);
  const [caseName, setCaseName] = useState(evidence?.caseName ?? (initialBeam?.cases.length === 1 ? initialBeam.cases[0].name : ""));
  const [source, setSource] = useState(evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const beam = options.find(({ beamId: id }) => id === beamId);
  const selected = beam?.cases.find(({ name }) => name === caseName);
  const parsed = upperPostRestraintInputSchema.safeParse({ beamId, caseName, source, coversSameLoadCase: confirmed });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (selected && parsed.success) onSave(selected.basis, parsed.data);
  }}>
    {options.length > 0 && <>
      <label className="field">Upper receiving beam
        <select required value={beamId} onChange={(event) => { setBeamId(event.target.value); setCaseName(""); setConfirmed(false); }}>
          <option value="">Choose receiving beam</option>
          {options.map((beam) => <option key={beam.beamId} value={beam.beamId}>{beam.title}</option>)}
        </select>
      </label>
      {beam && <button className="text-button" type="button" onClick={() => {
        const joint = document.getElementById(`floor-post-connection-${reviewId}/${beam.jointKey}`);
        if (joint instanceof HTMLDetailsElement) { joint.open = true; joint.scrollIntoView({ block: "start" }); }
      }}>Open receiving beam connection</button>}
      {beam?.reactionDraft && <button className="button secondary" type="button" onClick={() => onDraft(beam.reactionDraft!)}>
        Draft calculated reaction at this joint
      </button>}
      {beam && !beam.cases.length && beam.draftHold && <p>{beam.draftHold}</p>}
      {!!beam?.cases.length && <>
        <label className="field">Saved receiving beam load case
          <select required value={caseName} onChange={(event) => { setCaseName(event.target.value); setConfirmed(false); }}>
            <option value="">Choose matching connection case</option>
            {beam.cases.map(({ name }) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="field">Upper restraint design source
          <input required maxLength={400} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }}
            placeholder="Drawing or calculation connecting the post and beam for this case" />
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          <span>The source ties the saved joint to the post’s upper pinned restraint and covers these simultaneous forces, including applicable vertical actions.</span>
        </label>
        <button className="button secondary" type="submit" disabled={!selected || !parsed.success}>Link upper restraint case</button>
      </>}
    </>}
    {evidence && <button className="text-button" type="button" onClick={() => onSave(undefined, null)}>Remove upper restraint link</button>}
  </form>;
}

export function FloorUpperPostRestraintPanel({ project, post, base, connections, onChange, onDraft }: {
  project: Project;
  post: FloorPostReview;
  base: FloorPostConnectionReview;
  connections: FloorPostConnectionReview[];
  onChange?: (project: Project) => void;
  onDraft: (draft: UpperPostReactionDraft) => void;
}) {
  const cases = floorPostLateralReviews(project, post, base).flatMap((member) => {
    const review = reviewUpperPostRestraint(project, post, member, connections);
    return review ? [review] : [];
  });
  if (!cases.length) return null;
  return <details id={`floor-post-connection-${post.id}/upper-post-restraint`} className="field-section">
    <summary>Upper post restraint and receiving beam</summary>
    <p>{upperPostRestraintScope}</p>
    {cases.map((review) => <fieldset key={review.name} data-load-case={review.name} className="field-section">
      <legend>{review.name}</legend>
      <ul aria-label="Upper restraint comparison">{upperPostRestraintLines(project, review).map((line) => <li key={line}>{line}</li>)}</ul>
      {onChange && (review.options.length > 0 || review.evidence) && <UpperRestraintForm review={review} reviewId={post.id} onDraft={onDraft}
        key={JSON.stringify([review.evidence, review.options])}
        onSave={(basis, input) => onChange(saveUpperPostRestraint(project, post, base, connections, review.name, basis, input))} />}
    </fieldset>)}
    <p><a href={floorPostCapSource}>ICC-ES ESR-3096, Table 15 post-cap reference</a></p>
  </details>;
}
