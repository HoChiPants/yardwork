import { useState } from "react";
import { cpt44CombinedBasis } from "./cpt44CombinedChecks";
import { cpt44CombinedCheckSchema, hasConcurrentPostActions, type Cpt44CombinedCheck } from "./floorPostConnectionSchema";
import { postConnectionDirections, type FloorPostConnectionReview } from "./floorPostConnections";
import type { Project } from "./model";

export type SaveCpt44CombinedCheck = (caseName: string, reviewedBasis: string, input: Cpt44CombinedCheck | null) => void;
type SavedCheck = NonNullable<NonNullable<FloorPostConnectionReview["evidence"]>["combinedChecks"]>[number];

function CombinedCheckForm({ name, actions, previous, basis, onSave }: {
  name: string;
  actions: string;
  previous?: SavedCheck;
  basis: string;
  onSave: SaveCpt44CombinedCheck;
}) {
  const current = previous?.basis === basis ? previous : undefined;
  const [source, setSource] = useState(current?.source ?? "");
  const [connector, setConnector] = useState(String(current?.connectorRatio ?? ""));
  const [anchors, setAnchors] = useState(String(current?.anchorRatio ?? ""));
  const [confirmed, setConfirmed] = useState(false);
  const parsed = cpt44CombinedCheckSchema.safeParse({ source, connectorRatio: Number(connector), anchorRatio: Number(anchors),
    coversInstalledJoint: confirmed });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (parsed.success) onSave(name, basis, parsed.data);
  }}>
    <fieldset>
      <legend>{name}</legend>
      <p>{actions}</p>
      {previous && !current && <p>Previous source · {previous.source}. Reconfirm both ratios for the current case.</p>}
      <label className="field">Combined-load design source
        <input required maxLength={400} value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }}
          placeholder="Calculation reference, revision and load combination" />
      </label>
      <label className="field">Connector demand-to-capacity ratio
        <input required type="number" step="any" value={connector} onChange={(event) => { setConnector(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="field">Anchor-group demand-to-capacity ratio
        <input required type="number" step="any" value={anchors} onChange={(event) => { setAnchors(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>The cited calculation checks the installed post and connector assembly and the anchor group in concrete for this signed load case.</span>
      </label>
      <button type="submit" className="button secondary" disabled={!parsed.success}>Save combined-load check</button>
      {previous && <button type="button" className="text-button" onClick={() => onSave(name, basis, null)}>Remove combined-load check</button>}
    </fieldset>
  </form>;
}

export function Cpt44CombinedCheckPanel({ project, joint, onSave }: {
  project: Project;
  joint: FloorPostConnectionReview;
  onSave: SaveCpt44CombinedCheck;
}) {
  const evidence = joint.evidence;
  if (evidence?.listedBase?.model !== "CPT44Z" || evidence.signature !== joint.signature || joint.status === "stale" || joint.status === "unavailable") return null;
  const combined = evidence.cases.filter(({ demand }) => hasConcurrentPostActions(demand));
  if (!combined.length) return null;
  return <details className="field-section">
    <summary>Document CPT44Z combined-load checks</summary>
    <p>Use the saved load cases. Enter the governing demand-to-capacity ratios reported for the connector assembly and anchor group. Enter 0.80 for 80%. Directional catalog limits and footing checks still apply.</p>
    {combined.map((row) => {
      const basis = cpt44CombinedBasis(project, joint, evidence, row);
      const previous = evidence.combinedChecks?.find(({ caseName }) => caseName === row.name);
      const actions = postConnectionDirections.filter(([axis]) => row.demand[axis] !== 0)
        .map(([axis, label]) => `${label} · ${row.demand[axis]} lbf`).join(" · ");
      return <CombinedCheckForm key={JSON.stringify([row.name, basis, previous])} name={row.name} actions={actions}
        previous={previous} basis={basis} onSave={onSave} />;
    })}
  </details>;
}
