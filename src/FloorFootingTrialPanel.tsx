import { useState } from "react";
import { FootingForm } from "./FloorFootingPanel";
import { FloorFootingConcreteForm } from "./FloorFootingConcretePanel";
import { floorFootingReviewLines, reviewFloorFooting, saveFloorFootingEvidence } from "./floorFootingChecks";
import { reviewFloorFootingAnchorage, trialCpt44PadScope } from "./floorFootingAnchorage";
import { currentConcreteBaseFooting } from "./floorPostBases";
import { floorFootingConcreteLines, reviewFloorFootingConcrete, saveFloorFootingConcrete } from "./floorFootingConcrete";
import { floorFoundationSoilCases, floorFoundationSoilLines, trialFoundationSoilCases, trialFoundationSoilScope } from "./floorFoundationSoil";
import { floorFoundationUpliftLines, reviewFloorFoundationUplift, trialFloorFoundationUplift, trialFoundationUpliftScope } from "./floorFoundationUplift";
import { lateralFootingStrengthLines, lateralFootingStrengthReviews, trialLateralFootingStrength } from "./lateralFootingStrength";
import type { FloorFootingConcreteInput, FloorFootingInput } from "./floorFootingSchema";
import { prepareFloorFootingTrial, type FloorFootingTrial } from "./floorFootingTrial";
import type { FloorPostReview } from "./floorPostChecks";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import type { Project } from "./model";

export type FloorFootingTrialEditor = {
  nonce: string;
  trial: FloorFootingTrial;
  onSave: (footing: FloorFootingInput, concrete: FloorFootingConcreteInput) => void;
  onClose: () => void;
};

export function FloorFootingTrialPanel({ project, post, base, editor }: {
  project: Project;
  post: FloorPostReview;
  base?: FloorPostConnectionReview;
  editor: FloorFootingTrialEditor;
}) {
  const [footing, setFooting] = useState<FloorFootingInput>();
  const [reviewRebar, setReviewRebar] = useState(false);
  const prepared = prepareFloorFootingTrial(project, post, editor.trial);
  const draftProject = prepared && reviewRebar && footing ? saveFloorFootingEvidence(project, post, footing) : undefined;
  const draftSoil = draftProject && reviewFloorFooting(draftProject, post);
  const draftConcrete = draftProject && reviewFloorFootingConcrete(draftProject, post, draftSoil);
  const savedPad = project.floorFootingEvidence?.find(({ postId }) => postId === post.postId);
  const draftLateral = base && savedPad && draftSoil?.evidence
    ? trialFoundationSoilCases(savedPad, draftSoil.evidence, floorFoundationSoilCases(project, post, base)) : [];
  const lateralStrength = prepared && base ? lateralFootingStrengthReviews(project, post, base).map(trialLateralFootingStrength) : [];
  const savedUplift = base && reviewFloorFoundationUplift(project, base);
  const trialPad = footing ?? prepared?.footing;
  const uplift = prepared && savedPad && trialPad && savedUplift && (savedUplift.demand > 0 || savedUplift.evidence)
    ? trialFloorFoundationUplift(savedUplift, savedPad, trialPad) : undefined;
  const anchor = prepared ? reviewFloorFootingAnchorage(base,
    base && currentConcreteBaseFooting(project, base) ? footing ?? prepared.footing : undefined, true) : undefined;

  return <details id={`floor-post-connection-${post.id}/footing-trial`} className="field-section" open>
    <summary>Review footing trial</summary>
    {anchor && <>
      <p>{trialCpt44PadScope}</p>
      <ul aria-label="Trial CPT44Z anchor geometry">{anchor.lines.map((line) => <li key={line}>{line}</li>)}</ul>
    </>}
    {uplift && <>
      <p>{trialFoundationUpliftScope}</p>
      <ul aria-label="Trial foundation uplift">{floorFoundationUpliftLines(uplift).map((line) => <li key={line}>{line}</li>)}</ul>
    </>}
    {lateralStrength.map((review) => <ul key={review.name} aria-label={`Trial factored footing strength · ${review.name}`}>
      {lateralFootingStrengthLines(review).map((line) => <li key={line}>{line}</li>)}
    </ul>)}
    {!prepared ? <p role="alert">The saved footing or load case changed. Run the comparison again to review a current trial.</p>
      : footing && draftProject && draftSoil && draftConcrete ? <>
        <ul aria-label="Trial footing and soil comparison">
          {floorFootingReviewLines(draftSoil).map((line) => <li key={line}>{line}</li>)}
        </ul>
        {draftLateral.length > 0 && <>
          <p>{trialFoundationSoilScope}</p>
          {draftLateral.map((soil) => <ul key={soil.name} aria-label={`Trial lateral case ${soil.name}`}>
            {floorFoundationSoilLines(soil).map((line) => <li key={line}>{line}</li>)}
          </ul>)}
        </>}
        {draftConcrete.signature ? <>
          <p>Confirm the reinforcement and source for this trial footing. Enter the developed bar detail if the design uses hooks or another anchorage method.</p>
          <FloorFootingConcreteForm review={draftConcrete} initialInput={prepared.concrete} allowRemove={false}
            submitLabel="Save footing and reinforcement" preview={(input) => floorFootingConcreteLines(
              reviewFloorFootingConcrete(saveFloorFootingConcrete(draftProject, post, input), post))}
            onSave={(input) => { if (input) editor.onSave(footing, input); }} />
        </> : <p role="alert">{draftConcrete.detail}</p>}
        <button type="button" className="text-button" onClick={() => setReviewRebar(false)}>Back to trial dimensions</button>
      </> : <>
        <p>Review the trial dimensions and confirm that the soil allowance applies at this location and depth.</p>
        <FootingForm evidence={{ ...prepared.footing, ...footing }} actions={footing?.actions} canRecord
          requiresActions={!!footing?.actions} allowRemove={false} submitLabel="Review trial reinforcement" onSave={(input) => {
            if (input) { setFooting(input); setReviewRebar(true); }
          }} />
      </>}
    <button type="button" className="text-button" onClick={editor.onClose}>Close footing trial</button>
  </details>;
}
