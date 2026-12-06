import { useState } from "react";
import { elasticFastenerGroupSource } from "./elasticFastenerGroup";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import { floorJoistReference } from "./floorJoistReference";
import { interiorLedgerLines, interiorLedgerScope, reviewInteriorLedger, saveInteriorLedger } from "./interiorLedgerChecks";
import { interiorLedgerInputSchema, type InteriorLedgerInput } from "./interiorLedgerSchema";
import { interiorLedgerScrewOptions, interiorLedgerScrewScope } from "./interiorLedgerScrews";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { sdwsStrengthReport } from "./sdwsFramingReference";

type Review = NonNullable<ReturnType<typeof reviewInteriorLedger>>;
const fields = [
  ["centeredDeadLbf", "Ledger weight and other centered dead load (lbf)"],
  ["verticalLbf", "Simultaneous vertical shear allowance (lbf)"],
  ["rollLbfIn", "Simultaneous roll moment allowance (lbf·in)"],
  ["inPlaneLbfIn", "Simultaneous in-plane moment allowance (lbf·in)"],
] as const;
const numberValue = (value: string | undefined) => value?.trim() ? Number(value) : NaN;
const screwKey = ({ planId, caseName }: { planId: string; caseName: string }) => JSON.stringify([planId, caseName]);

function LedgerEvidenceForm({ project, ledgerId, review, onSave }: {
  project: Project; ledgerId: string; review: Review; onSave: (input: InteriorLedgerInput | null) => void;
}) {
  const { evidence, backings, geometry } = review;
  const [backingId, setBackingId] = useState(evidence?.backingId ?? geometry?.backingId ?? "");
  const [screwChoice, setScrewChoice] = useState(evidence?.screws ? screwKey(evidence.screws) : "");
  const [source, setSource] = useState(evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(([key]) => [key, String(evidence?.[key] ?? "")])));
  const current = backings.some((backing) => backing.backingId === backingId);
  const options = backingId ? interiorLedgerScrewOptions(project, ledgerId, backingId) : [];
  const selectedScrews = options.find((option) => screwKey(option) === screwChoice);
  const validScrews = !screwChoice || !!selectedScrews;
  const parsed = interiorLedgerInputSchema.safeParse({ backingId, source, confirmedCombined: confirmed,
    ...(selectedScrews && { screws: { planId: selectedScrews.planId, caseName: selectedScrews.caseName } }),
    ...Object.fromEntries(fields.map(([key]) => [key, numberValue(values[key])])) });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (current && validScrews && parsed.success) onSave(parsed.data);
  }}>
    {!!backings.length && review.status !== "unavailable" && <>
      <label className="field">Ledger backing
        <select required value={backingId} onChange={(event) => {
          setBackingId(event.target.value); setScrewChoice(""); setConfirmed(false);
        }}>
          <option value="">Choose the modeled continuous backing</option>
          {evidence && !current && <option value={evidence.backingId}>Previous backing needs review</option>}
          {backings.map(({ backingId }) => <option key={backingId} value={backingId}>{partLabel(project, backingId)}</option>)}
        </select>
      </label>
      {(options.length > 0 || screwChoice) && <>
        <label className="field">Ledger SDWS group case
          <select value={screwChoice} onChange={(event) => { setScrewChoice(event.target.value); setConfirmed(false); }}>
            <option value="">Use the documented whole attachment</option>
            {!validScrews && <option value={screwChoice}>Previous screw case needs review</option>}
            {options.map((option) => <option key={screwKey(option)} value={screwKey(option)}>{option.label}</option>)}
          </select>
        </label>
        {screwChoice && <p className="small-note">{interiorLedgerScrewScope}</p>}
      </>}
      {fields.map(([key, label]) => <label className="field" key={key}>{label}
        <input required type="number" min="0" step="any" value={values[key]} onChange={(event) => {
          setValues({ ...values, [key]: event.target.value }); setConfirmed(false);
        }} />
      </label>)}
      <label className="field">Ledger attachment design source
        <input required maxLength={400} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>The cited design covers these allowances acting together at the modeled backing face and verifies the actual ledger, seats and attachment</span>
      </label>
      <button type="submit" className="button secondary" disabled={!parsed.success || !current || !validScrews}>Save interior ledger comparison</button>
    </>}
    {evidence && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove interior ledger comparison</button>}
  </form>;
}

export function InteriorLedgerPanel({ project, receiver, review, onChange, onFastenerPlan }: {
  project: Project; receiver: FloorReceiverLoadReview; review: Review; onChange?: (project: Project) => void;
  onFastenerPlan?: (id: string) => void;
}) {
  const linkedPlan = review.evidence?.screws && project.fastenerPlans.find(({ id }) => id === review.evidence?.screws?.planId);
  return <details className="field-section interior-ledger-check">
    <summary>Check interior ledger attachment</summary>
    <p>{interiorLedgerScope}</p>
    <ul aria-label="Interior ledger attachment comparison">
      {interiorLedgerLines(project, review).map((line, index) => <li key={index}>{line}</li>)}
    </ul>
    {linkedPlan && onFastenerPlan && <button type="button" className="text-button" onClick={() => onFastenerPlan(linkedPlan.id)}>
      Open linked screw plan {linkedPlan.label}
    </button>}
    {onChange && <LedgerEvidenceForm key={JSON.stringify([review.evidence, review.backings.map(({ signature }) => signature)])}
      project={project} ledgerId={receiver.pieceId} review={review} onSave={(input) => onChange(saveInteriorLedger(project, receiver, input))} />}
    <p><a href={floorJoistReference.code}>2021 Seattle Residential Code R502.6 floor bearing reference</a>
      {review.evidence?.screws && <> · <a href={sdwsStrengthReport.url}>IAPMO UES ER-192 SDWS design values</a>
        {" · "}<a href={elasticFastenerGroupSource}>Elastic fastener-group analysis</a></>}
    </p>
  </details>;
}
