import { Fragment, useState } from "react";
import type { Cpt44AnchorTrialEditor } from "./cpt44AnchorTrial";
import { FloorPostConnectionPanel } from "./FloorPostConnectionPanel";
import type { FloorPostWindDraftEditor } from "./floorPostWindDraft";
import { FloorPostUpliftPanel } from "./FloorPostUpliftPanel";
import { saveCpt44CombinedCheck, saveFloorPostConnection, type FloorPostConnectionReview } from "./floorPostConnections";
import { saveFloorPostTension, type FloorPostUpliftReview } from "./floorPostUplift";
import { FloorFootingPanel } from "./FloorFootingPanel";
import { FloorFootingConcretePanel } from "./FloorFootingConcretePanel";
import { FloorFootingTrialPanel, type FloorFootingTrialEditor } from "./FloorFootingTrialPanel";
import { FloorConcreteBaseGravityPanel } from "./FloorConcreteBaseGravityPanel";
import { FloorFoundationUpliftPanel } from "./FloorFoundationUpliftPanel";
import { FloorFoundationSoilPanel } from "./FloorFoundationSoilPanel";
import { LateralFootingStrengthPanel } from "./LateralFootingStrengthPanel";
import { FloorPostLateralPanel } from "./FloorPostLateralPanel";
import { FloorBeamBracingPanel } from "./FloorBeamBracingPanel";
import { FloorUpperPostRestraintPanel } from "./FloorUpperPostRestraintPanel";
import { prepareUpperPostReactionDraft, type UpperPostReactionDraft } from "./floorUpperPostRestraint";
import { floorPostEvidenceInputSchema, type FloorPostEvidenceInput } from "./floorBeamSchema";
import { floorPostReviewLines, floorPostReviewTitle, floorPostScope, floorPostSource, saveFloorPostEvidence, type FloorPostReview } from "./floorPostChecks";
import { floorPostEccentricSource, hasPostBendingEvidence } from "./floorPostEccentric";
import type { Project } from "./model";

const fields = [
  { key: "compressionPsi", label: "Adjusted compression before column stability (psi)" },
  { key: "stabilityPsi", label: "Adjusted stability modulus E′min (psi)" },
  { key: "effectiveWidthIn", label: "Effective length for buckling along section width (in)" },
  { key: "effectiveDepthIn", label: "Effective length for buckling along section depth (in)" },
  { key: "selfWeightLbf", label: "Post self-weight (lbf)" },
] as const;

function PostEvidenceForm({ review, onSave }: {
  review: FloorPostReview;
  onSave: (input: FloorPostEvidenceInput | null) => void;
}) {
  const { evidence, signature, bending } = review;
  const [stock, setStock] = useState(evidence?.stock ?? "");
  const [source, setSource] = useState(evidence?.source ?? "");
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(({ key }) => [key, String(evidence?.[key] ?? "")])));
  const [bendingValues, setBendingValues] = useState(() => ({
    widthPsi: evidence?.bending?.widthPsi?.toString() ?? "",
    depthPsi: evidence?.bending?.depthPsi?.toString() ?? "",
    effectiveEdgewiseIn: evidence?.bending?.effectiveEdgewiseIn?.toString() ?? "",
  }));
  const [confirmed, setConfirmed] = useState(false);
  const bendingInput = bending ? {
    ...(bending.required.width && { widthPsi: Number(bendingValues.widthPsi) }),
    ...(bending.required.depth && { depthPsi: Number(bendingValues.depthPsi) }),
    ...(bending.required.biaxial && { effectiveEdgewiseIn: Number(bendingValues.effectiveEdgewiseIn) }),
    confirmed: true as const,
  } : evidence?.bending;
  const parsed = floorPostEvidenceInputSchema.safeParse({
    stock, source, ...Object.fromEntries(fields.map(({ key }) => [key, Number(values[key])])),
    ...(bendingInput && { bending: bendingInput }),
  });
  const able = parsed.success && (!bending || hasPostBendingEvidence(bending.required, parsed.data.bending));
  const bendingFields = [
    { key: "widthPsi", label: "Adjusted bending for width offset (psi)", needed: bending?.required.width },
    { key: "depthPsi", label: "Adjusted bending for depth offset (psi)", needed: bending?.required.depth },
    { key: "effectiveEdgewiseIn", label: "Effective edgewise bending length (in)", needed: bending?.required.biaxial },
  ] as const;
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (signature && confirmed && able && parsed.success) onSave(parsed.data);
  }}>
    {signature && <>
      <label className="field">Post species and grade stamp
        <input required maxLength={160} value={stock} onChange={(e) => { setStock(e.target.value); setConfirmed(false); }} />
      </label>
      {fields.map(({ key, label }) => <label className="field" key={key}>{label}
        <input required type="number" step="any" value={values[key]} onChange={(e) => {
          setValues({ ...values, [key]: e.target.value });
          setConfirmed(false);
        }} />
      </label>)}
      {bendingFields.filter(({ needed }) => needed).map(({ key, label }) => <label className="field" key={key}>{label}
        <input required type="number" step="any" value={bendingValues[key]} onChange={(e) => {
          setBendingValues({ ...bendingValues, [key]: e.target.value });
          setConfirmed(false);
        }} />
      </label>)}
      <label className="field">Post design and restraint source
        <input required maxLength={400} value={source} onChange={(e) => { setSource(e.target.value); setConfirmed(false); }}
          placeholder="Design detail, sawn grade and effective length basis for each direction" />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>These values apply to the installed single sawn wood post. The effective lengths reflect its actual end restraint and bracing in each direction.</span>
      </label>
      {bending && <p className="small-note">Use the lower applicable adjusted design values for the dead-only and dead-plus-live cases. Verify end restraint and moment transfer at the joints and base.</p>}
      <button type="submit" className="button secondary" disabled={!confirmed || !able}>Save post design values</button>
    </>}
    {evidence && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove post design values</button>}
  </form>;
}

export function FloorPostPanel({ project, reviews, postConnections, postUplift, footingTrial, anchorTrial, windDrafts, onPart, onChange }: {
  project: Project;
  reviews: FloorPostReview[];
  postConnections: ReadonlyMap<string, FloorPostConnectionReview[]>;
  postUplift: ReadonlyMap<string, FloorPostUpliftReview>;
  footingTrial?: FloorFootingTrialEditor;
  anchorTrial?: Cpt44AnchorTrialEditor;
  windDrafts?: FloorPostWindDraftEditor[];
  onPart?: (id: string) => void;
  onChange?: (project: Project) => void;
}) {
  const [upperRequest, setUpperRequest] = useState<{ reviewId: string; request: UpperPostReactionDraft }>();
  const openDetail = (reviewId: string, key: string, caseName?: string) => requestAnimationFrame(() => {
    const detail = document.getElementById(`floor-post-connection-${reviewId}/${key}`);
    if (!(detail instanceof HTMLDetailsElement)) return;
    detail.open = true;
    const loadCase = caseName && Array.from(detail.querySelectorAll<HTMLElement>("[data-load-case]"))
      .find((element) => element.dataset.loadCase === caseName);
    (loadCase || detail).scrollIntoView({ block: "start" });
  });
  if (!reviews.length) return null;
  return <section className="workshop-overview" id="floor-post-loads" aria-label="Floor post compression and buckling">
    <h2>Floor post compression and buckling</h2>
    <p>{floorPostScope}</p>
    {reviews.map((review) => {
      const uplift = postUplift.get(review.postId);
      const connections = postConnections.get(review.postId);
      const request = onChange && upperRequest?.reviewId === review.id ? upperRequest.request : undefined;
      const upper = request && prepareUpperPostReactionDraft(project, review, connections ?? [], request);
      return <details id={`floor-post-${review.id}`} key={`${review.postId}/${review.caseKey}`} className="workshop-check-card">
        <summary>{floorPostReviewTitle(project, review)}</summary>
        <ul aria-label="Post compression comparison">
          {floorPostReviewLines(project, review).map((line) => <li key={line}>{line}</li>)}
        </ul>
        {onChange && (review.signature || review.evidence) && <PostEvidenceForm
          key={JSON.stringify([review.signature, review.evidence])} review={review}
          onSave={(input) => onChange(saveFloorPostEvidence(project, review, input))} />}
        {connections?.map((joint) => <Fragment key={joint.jointKey}>
          <FloorPostConnectionPanel project={project} reviewId={review.id} joint={joint}
            upperDraft={request?.jointKey === joint.jointKey ? { request, current: upper, onClose: () => setUpperRequest(undefined) } : undefined}
            windDraft={joint.jointKey === "base" ? windDrafts?.find(({ draft }) => draft.reviewId === review.id) : undefined}
            anchorTrial={joint.jointKey === "base" && review.id === anchorTrial?.trial.reviewId ? anchorTrial : undefined}
            onCombinedCheck={onChange ? (name, basis, input) => onChange(saveCpt44CombinedCheck(project, joint, name, basis, input)) : undefined}
            onSave={onChange ? (input) => {
              onChange(saveFloorPostConnection(project, joint, input));
              if (request?.jointKey === joint.jointKey) {
                setUpperRequest(undefined);
                if (input && upper) openDetail(review.id, "upper-post-restraint", request.memberCase);
              }
            } : undefined} />
          {joint.jointKey === "base" && <>
            <FloorPostLateralPanel project={project} post={review} base={joint} onChange={onChange} />
            <FloorUpperPostRestraintPanel project={project} post={review} base={joint} connections={connections ?? []} onChange={onChange}
              onDraft={(request) => { setUpperRequest({ reviewId: review.id, request }); openDetail(review.id, request.jointKey); }} />
            <FloorBeamBracingPanel project={project} post={review} base={joint} connections={connections ?? []} onChange={onChange} />
            <FloorFoundationUpliftPanel project={project} reviewId={review.id} base={joint} onChange={onChange} />
            <FloorFoundationSoilPanel project={project} post={review} base={joint} onChange={onChange} />
            <LateralFootingStrengthPanel project={project} post={review} base={joint} onChange={onChange} />
          </>}
        </Fragment>)}
        {uplift && <FloorPostUpliftPanel review={uplift} reviewId={review.id}
          onSave={onChange ? (input) => onChange(saveFloorPostTension(project, uplift, input)) : undefined} />}
        <FloorConcreteBaseGravityPanel project={project} post={review} onChange={onChange} />
        {footingTrial && footingTrial.trial.postId === review.postId && footingTrial.trial.caseKey === review.caseKey &&
          <FloorFootingTrialPanel key={footingTrial.nonce} project={project} post={review}
            base={connections?.find(({ jointKey }) => jointKey === "base")} editor={footingTrial} />}
        <FloorFootingPanel project={project} post={review} onChange={onChange} />
        <FloorFootingConcretePanel project={project} post={review} onChange={onChange} />
        {onPart && <button type="button" className="button secondary" onClick={() => onPart(review.postId)}>Inspect post</button>}
      </details>;
    })}
    <p><a href={floorPostSource}>AWC 2018 NDS column equations, Appendix H</a>
      {reviews.some(({ bending }) => bending) && <>{" · "}<a href={floorPostEccentricSource}>AWC 2018 NDS eccentric end loading § 15.4</a></>}</p>
  </section>;
}
