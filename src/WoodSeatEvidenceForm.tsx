import { useState } from "react";
import { woodSeatBearingInputSchema, type WoodSeatBearingInput } from "./floorBeamSchema";
import type { WoodSeatGrain } from "./woodSeatBearing";

export function WoodSeatEvidenceForm({ member, evidence, grain, canRecord, onSave }: {
  member: "Beam" | "Joist";
  evidence?: WoodSeatBearingInput;
  grain?: WoodSeatGrain;
  canRecord: boolean;
  onSave: (input: WoodSeatBearingInput | null) => void;
}) {
  const [loadedPsi, setLoadedPsi] = useState(String(evidence?.loadedPsi ?? ""));
  const [supportPsi, setSupportPsi] = useState(String(evidence?.supportPsi ?? ""));
  const [source, setSource] = useState(evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const input = woodSeatBearingInputSchema.safeParse({ loadedPsi: Number(loadedPsi), supportPsi: Number(supportPsi), source });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (canRecord && confirmed && input.success) onSave(input.data);
  }}>
    {canRecord && <>
      <label className="field">{member} direct-bearing allowable, perpendicular to grain (psi)
        <input type="number" required step="any" value={loadedPsi}
          onChange={(e) => { setLoadedPsi(e.target.value); setConfirmed(false); }} />
      </label>
      <label className="field">Support direct-bearing allowable, {grain} to grain (psi)
        <input type="number" required step="any" value={supportPsi}
          onChange={(e) => { setSupportPsi(e.target.value); setConfirmed(false); }} />
      </label>
      <label className="field">Direct-bearing design source
        <input required maxLength={400} value={source}
          onChange={(e) => { setSource(e.target.value); setConfirmed(false); }}
          placeholder="Both grades or products and the applicable design detail" />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>These adjusted limits cover the actual wood grades, grain, service conditions and direct bearing detail at this seat.</span>
      </label>
      <button type="submit" className="button secondary" disabled={!confirmed || !input.success}>Save bearing limits</button>
    </>}
    {evidence && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove bearing limits</button>}
  </form>;
}
