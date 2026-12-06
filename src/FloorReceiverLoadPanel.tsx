import { useMemo, useState } from "react";
import { FloorPostPanel } from "./FloorPostPanel";
import type { FloorPostWindDraftEditor } from "./floorPostWindDraft";
import type { Cpt44AnchorTrialEditor } from "./cpt44AnchorTrial";
import type { FloorFootingTrialEditor } from "./FloorFootingTrialPanel";
import { FloorBeamRollPanel } from "./FloorBeamRollPanel";
import { FloorRollBackingPanel } from "./FloorRollBackingPanel";
import { DeckLedgerPanel } from "./DeckLedgerPanel";
import { DeckLateralPanel } from "./DeckLateralPanel";
import { InteriorLedgerPanel } from "./InteriorLedgerPanel";
import { detachedInteriorLedgerEvidence, removeInteriorLedgerEvidence } from "./interiorLedgerChecks";
import { partLabel } from "./partLabels";
import { FloorLoadPathPanel } from "./FloorLoadPathPanel";
import { floorLoadPathAnalyses } from "./floorLoadPaths";
import type { BuildQuestionAction } from "./buildQuestions";
import {
  floorBeamCheckScope, floorBeamDeflectionSource, floorBeamDesignSource, floorBeamReviewLines, reviewFloorBeam, saveFloorBeamEvidence,
} from "./floorBeamChecks";
import {
  floorBeamEvidenceInputSchema, type FloorBeamEvidence, type FloorBeamEvidenceInput,
} from "./floorBeamSchema";
import { floorSeatCheckScope, floorSeatDesignSource, floorSeatReviewLines, reviewFloorSeats, saveFloorSeatEvidence } from "./floorSeatChecks";
import { floorJoistLoadSource } from "./floorJoistLoads";
import {
  floorReceiverBearingSource, floorReceiverLoadLines, floorReceiverLoadScope,
} from "./floorReceiverLoads";
import type { Project } from "./model";
import { WoodSeatEvidenceForm } from "./WoodSeatEvidenceForm";
import type { WoodSupportReview } from "./woodSupport";

const designFields = [
  { key: "bendingPsi", label: "Adjusted allowable bending stress (psi)" },
  { key: "shearPsi", label: "Adjusted allowable shear stress (psi)" },
  { key: "modulusPsi", label: "Applicable modulus of elasticity E (psi)" },
  { key: "weightPlf", label: "Beam self-weight (lbf/ft)" },
] as const;

function BeamEvidenceForm({ saved, canRecord, onSave }: {
  saved?: FloorBeamEvidence;
  canRecord?: true;
  onSave: (input: FloorBeamEvidenceInput | null) => void;
}) {
  const [stock, setStock] = useState(saved?.stock ?? "");
  const [source, setSource] = useState(saved?.source ?? "");
  const [values, setValues] = useState(() => Object.fromEntries(designFields.map(({ key }) => [key, String(saved?.[key] ?? "")])));
  const [confirmed, setConfirmed] = useState(false);
  const evidence = floorBeamEvidenceInputSchema.safeParse({
    stock, source, ...Object.fromEntries(designFields.map(({ key }) => [key, Number(values[key])])),
  });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (canRecord && confirmed && evidence.success) onSave(evidence.data);
  }}>
    {canRecord && <>
      <label className="field">Grade stamp or product designation
        <input required maxLength={160} value={stock} onChange={(e) => { setStock(e.target.value); setConfirmed(false); }} />
      </label>
      {designFields.map(({ key, label }) => <label className="field" key={key}>{label}
        <input required type="number" step="any" value={values[key]} onChange={(e) => {
          setValues({ ...values, [key]: e.target.value });
          setConfirmed(false);
        }} />
      </label>)}
      <label className="field">Beam design source and applicable conditions
        <input required maxLength={400} value={source} onChange={(e) => { setSource(e.target.value); setConfirmed(false); }}
          placeholder="Design detail or reference, including use and adjustment conditions" />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>The inputs apply to this single solid rectangular member, its orientation, bracing, service conditions and this load case.</span>
      </label>
      <button type="submit" className="button secondary" disabled={!confirmed || !evidence.success}>Save beam design values</button>
    </>}
    {saved && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove beam design values</button>}
  </form>;
}

export function FloorReceiverLoadPanel({ project, wood, footingTrial, anchorTrial, windDrafts, onPart, onChange, onReview, onFastenerPlan }: {
  project: Project;
  wood?: WoodSupportReview;
  footingTrial?: FloorFootingTrialEditor;
  anchorTrial?: Cpt44AnchorTrialEditor;
  windDrafts?: FloorPostWindDraftEditor[];
  onPart?: (id: string) => void;
  onChange?: (project: Project) => void;
  onReview?: (action: BuildQuestionAction) => void;
  onFastenerPlan?: (id: string) => void;
}) {
  const { paths, receivers: reviews, posts, postConnections, postUplift, restrainedBeams, rolls, rollBacking, interiorLedgers } =
    useMemo(() => floorLoadPathAnalyses(project, wood), [project, wood]);
  const detachedLedgers = detachedInteriorLedgerEvidence(project, reviews);
  if (!paths.length && !rollBacking.length && !detachedLedgers.length) return null;
  return <>
    <FloorLoadPathPanel paths={paths} onReview={onReview} />
    {!!detachedLedgers.length && <details id="interior-ledger-history" className="workshop-check-card">
      <summary>Previous interior ledger comparisons</summary>
      <p>These saved cases no longer transfer reactions to their ledger.</p>
      <ul>{detachedLedgers.map(({ ledgerId, caseKey, source }) => <li key={JSON.stringify([ledgerId, caseKey])}>
        <p>{partLabel(project, ledgerId)} · {source}</p>
        {onChange && <button type="button" className="text-button" onClick={() =>
          onChange(removeInteriorLedgerEvidence(project, ledgerId, caseKey))}>Remove previous comparison</button>}
      </li>)}</ul>
    </details>}
    {!!reviews.length && <section id="floor-receiver-loads" className="workshop-overview" aria-label="Loads on receiving members">
    <h2>Loads on receiving members</h2>
    <p>{floorReceiverLoadScope}</p>
    {reviews.map((review) => {
      const restrained = restrainedBeams.has(review.id);
      const [title, summary, ...lines] = floorReceiverLoadLines(project, review, restrained);
      const beam = reviewFloorBeam(project, review, restrained);
      const roll = rolls.get(review.id);
      const interiorLedger = interiorLedgers.get(review.id);
      return <details id={`floor-receiver-${review.id}`} key={`${review.pieceId}/${review.caseKey}`} className="workshop-check-card">
        <summary>{title}</summary>
        <p>{interiorLedger?.detail ?? summary}</p>
        {!interiorLedger && !!lines.length && <ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul>}
        {interiorLedger ? <InteriorLedgerPanel project={project} receiver={review} review={interiorLedger} onChange={onChange} onFastenerPlan={onFastenerPlan} />
          : <DeckLedgerPanel project={project} receiver={review} onChange={onChange} />}
        <DeckLateralPanel project={project} receiver={review} onChange={onChange} />
        {(beam.canRecord || beam.evidence) && <details className="field-section floor-beam-check">
          <summary>Check beam strength and deflection</summary>
          <p>{floorBeamCheckScope}</p>
          {review.solution?.section.middle !== undefined &&
            <p>Use the lower adjusted bending stress allowance if the sagging and hogging regions have different bracing conditions.</p>}
          <ul aria-label="Beam design comparisons">{floorBeamReviewLines(beam).map((line) => <li key={line}>{line}</li>)}</ul>
          {onChange && <BeamEvidenceForm key={JSON.stringify(beam.evidence ?? null)} saved={beam.evidence}
            canRecord={beam.canRecord} onSave={(input) => onChange(saveFloorBeamEvidence(project, review, input))} />}
        </details>}
        {roll && <FloorBeamRollPanel project={project} receiver={review} review={roll} onChange={onChange}
          onInspectBlock={onReview ? (blockId) => onReview({ kind: "seat-restraint-connections", blockId }) : undefined} />}
        {reviewFloorSeats(project, review, beam, restrained).map((seat) => {
          const [heading, ...bearingLines] = floorSeatReviewLines(seat);
          return <details id={`floor-seat-${review.id}/${seat.supportId}`} key={seat.supportId} className="field-section">
            <summary>{heading}</summary>
            <p>{floorSeatCheckScope}</p>
            <ul aria-label="Wood bearing comparison">{bearingLines.map((line) => <li key={line}>{line}</li>)}</ul>
            {onChange && (seat.canRecord || seat.evidence) && <WoodSeatEvidenceForm key={JSON.stringify(seat.evidence ?? null)}
              member="Beam" canRecord={seat.canRecord} grain={seat.grain}
              evidence={seat.evidence && { loadedPsi: seat.evidence.beamPsi, supportPsi: seat.evidence.supportPsi, source: seat.evidence.source }}
              onSave={(input) => onChange(saveFloorSeatEvidence(project, review, seat.supportId,
                input && { beamPsi: input.loadedPsi, supportPsi: input.supportPsi, source: input.source }))} />}
          </details>;
        })}
        {onPart && <button type="button" className="button secondary" onClick={() => onPart(review.pieceId)}>Inspect receiving member</button>}
      </details>;
    })}
    <p><a href={floorReceiverBearingSource}>2021 R502.6 bearing reference</a>{" · "}
      <a href={floorJoistLoadSource}>Beam statics reference</a>{" · "}<a href={floorBeamDesignSource}>AWC wood design values</a>{" · "}
      <a href={floorBeamDeflectionSource}>2021 IRC floor deflection reference</a>{" · "}
      <a href={floorSeatDesignSource}>AWC wood bearing provisions</a></p>
  </section>}
    <FloorPostPanel project={project} reviews={posts} postConnections={postConnections} postUplift={postUplift}
      footingTrial={footingTrial} anchorTrial={anchorTrial} windDrafts={windDrafts} onPart={onPart} onChange={onChange} />
    <FloorRollBackingPanel project={project} reviews={rollBacking} onChange={onChange} />
  </>;
}
