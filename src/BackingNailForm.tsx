import { useMemo, useState } from "react";
import { backingNailYield, backingNailYieldLine, backingNailYieldScope } from "./backingNailYield";
import type { Project, Section } from "./model";
import { partLabel } from "./partLabels";
import { backingNailFindingId, backingNailLines, backingNailNames, backingNailScope, backingNailSource, backingNailSpacingSource,
  compareBackingNailDemand, fitBackingNails, saveBackingNails, savedBackingNails } from "./partitionBackingNails";
import { backingNailMethods, backingNailPlanSchema, backingNailYieldInputSchema, trialBackingNails,
  type BackingNailLayout, type BackingNailPlan } from "./partitionBackingNailsSchema";
import { backingReactionForEnd } from "./partitionBackingLoads";
import { partitionNailIds, partitionNails } from "./partitionNailingSchema";

const geometry = [
  ["count", "Nails in the row"], ["spacingIn", "Vertical spacing (in)"], ["edgeIn", "Minimum clearance to face edges (in)"],
  ["rowRiseIn", "Row height offset from block center (in)"],
  ["entryClearanceIn", "Straight approach length (in)"],
] as const;

const yieldFields = [
  ["blockGravity", "Backing block specific gravity (G)"],
  ["joistGravity", "Joist specific gravity (G)"],
  ["dowelYieldPsi", "Documented nail bending yield strength (psi)"],
  ["otherFactors", "Product of remaining applicable ASD factors"],
] as const;

export function BackingNailForm({ project, record, joistId, onChange }: {
  project: Project; record: NonNullable<Section["partitionFloorBacking"]>[number]; joistId: string;
  onChange?: (project: Project) => void;
}) {
  const { blockId } = record;
  const saved = useMemo(() => savedBackingNails(project, record, joistId), [project, record, joistId]);
  const [layout, setLayout] = useState<BackingNailLayout>(saved?.input ?? trialBackingNails);
  const [compare, setCompare] = useState(false);
  const [action, setAction] = useState<BackingNailPlan["action"]>(saved?.input.action ?? "lateral");
  const [demand, setDemand] = useState(String(saved?.input.demandLbf ?? ""));
  const [capacity, setCapacity] = useState(String(saved?.input.allowableLbf ?? ""));
  const [basis, setBasis] = useState(saved?.input.basis ?? "");
  const [placementBasis, setPlacementBasis] = useState(saved?.input.placementBasis ?? "");
  const [useReaction, setUseReaction] = useState(!!saved?.input.blockReaction);
  const [includeYield, setIncludeYield] = useState(!!saved?.input.lateralYield);
  const [usePilot, setUsePilot] = useState(!!saved?.input.pilot);
  const [pilotDiameter, setPilotDiameter] = useState(String(saved?.input.pilot?.diameterIn ?? ""));
  const [yieldInputs, setYieldInputs] = useState(() => Object.fromEntries(yieldFields.map(([key]) =>
    [key, String(saved?.input.lateralYield?.[key] ??
      (key === "blockGravity" || key === "joistGravity" ? saved?.input.pilot?.[key] : undefined) ?? "")])));
  const reaction = useMemo(() => backingReactionForEnd(project, record, joistId), [project, record, joistId]);
  const { blockGravity, joistGravity } = yieldInputs;
  const trial = useMemo(() => ({ ...layout, pilot: usePilot
    ? { diameterIn: Number(pilotDiameter), blockGravity: Number(blockGravity), joistGravity: Number(joistGravity) }
    : undefined,
  }), [layout, usePilot, pilotDiameter, blockGravity, joistGravity]);
  const fits = useMemo(() => compare ? backingNailMethods.map((method) => ({ method,
    fit: fitBackingNails(project, blockId, joistId, { ...trial, method }) })) : [], [compare, project, blockId, joistId, trial]);
  const chosen = fits.find(({ method }) => method === layout.method)?.fit;
  const lateral = useReaction || action === "lateral";
  const checkYield = lateral && includeYield;
  const candidateYield = checkYield && backingNailYieldInputSchema.safeParse(Object.fromEntries(yieldFields.map(([key]) =>
    [key, Number(yieldInputs[key])])));
  const input = backingNailPlanSchema.safeParse({ ...trial, action: useReaction ? "lateral" : action,
    demandLbf: useReaction ? reaction?.demandLbf : Number(demand), allowableLbf: Number(capacity), basis,
    blockReaction: useReaction && reaction ? { basisSignature: reaction.basisSignature, direction: reaction.direction } : undefined,
    lateralYield: candidateYield && candidateYield.success ? candidateYield.data : undefined,
    placementBasis: chosen?.placement?.below ? placementBasis.trim() || undefined : undefined });
  const comparison = input.success && compareBackingNailDemand(input.data, chosen);

  return <details id={backingNailFindingId(blockId, joistId)}>
    <summary>Nail layout · {partLabel(project, blockId)} to {partLabel(project, joistId)}</summary>
    <p>{backingNailScope} <a href={backingNailSource}>2018 NDS Chapter 12</a>. <a href={backingNailSpacingSource}>Nail placement recommendations</a>.</p>
    {saved && <ul aria-label="Saved backing nail comparison">
      {(saved.current ? [...backingNailLines(project, saved.fit, saved.input), saved.load.detail, `Design basis · ${saved.input.basis}`]
        : ["Recheck this saved nail layout and load comparison.", ...saved.fit.issues]).map((line) => <li key={line}>{line}</li>)}
    </ul>}
    <form onSubmit={(event) => { event.preventDefault(); setCompare(true); }}>
      <label className="field">Backing nail
        <select value={layout.nail} onChange={(event) => setLayout({ ...layout, nail: event.target.value as BackingNailLayout["nail"] })}>
          {partitionNailIds.map((nail) => <option key={nail} value={nail}>{partitionNails[nail].name}</option>)}
        </select>
      </label>
      {geometry.map(([key, label]) => <label className="field" key={key}>{label}
        <input type="number" step={key === "count" ? 1 : "any"} value={Number.isNaN(layout[key]) ? "" : layout[key] ?? ""}
          placeholder={key === "rowRiseIn" ? "0" : undefined}
          onChange={(event) => setLayout({ ...layout, [key]: key === "rowRiseIn" && !event.target.value ? undefined : event.target.valueAsNumber })} />
      </label>)}
      <button className="button secondary">Compare end nail and toe nail paths</button>
    </form>
    {!!fits.length && <>
      <ul aria-label="Backing nail method comparison">{fits.map(({ method, fit }) => {
        const row = { ...trial, method };
        const result = candidateYield && candidateYield.success && backingNailYield(row, fit, candidateYield.data);
        return <li key={method}>
          {!!fit.issues.length && <strong>{backingNailNames[method]}. </strong>}
          {backingNailLines(project, fit, row).slice(0, 2).join(" ")}{result && ` ${backingNailYieldLine(result)}`}
        </li>;
      })}</ul>
      <label className="field">Nail method to review
        <select value={layout.method} onChange={(event) => setLayout({ ...layout, method: event.target.value as BackingNailLayout["method"] })}>
          {backingNailMethods.map((method) => <option key={method} value={method}>{backingNailNames[method]}</option>)}
        </select>
      </label>
      {chosen && <ul aria-label="Selected backing nail path details">{backingNailLines(project, chosen, trial).map((line) => <li key={line}>{line}</li>)}</ul>}
      <label className="code-trade-choice"><input type="checkbox" checked={usePilot}
        onChange={(event) => setUsePilot(event.target.checked)} /> Prebore the head-side member</label>
      {usePilot && <label className="field">Side-member pilot diameter (in)
        <input type="number" step="any" value={pilotDiameter} onChange={(event) => setPilotDiameter(event.target.value)} />
      </label>}
      {chosen?.placement?.below && <label className="field">Project-specific nail placement detail
        <input maxLength={500} value={placementBasis} onChange={(event) => setPlacementBasis(event.target.value)} />
      </label>}
      {(reaction || useReaction) && <label className="code-trade-choice"><input type="checkbox" checked={useReaction}
        onChange={(event) => setUseReaction(event.target.checked)} /> Use the saved block reaction</label>}
      {useReaction ? <p>{reaction ? `${reaction.caseName} · ${Number(reaction.demandLbf.toFixed(4))} lbf ${reaction.direction === "up" ? "upward" : "downward"} reaction on the block. Use the adjusted lateral allowable in this direction.`
        : "Save a current block load case to supply this end reaction."}</p> : <><label className="field">Load direction relative to the nails
        <select value={action} onChange={(event) => setAction(event.target.value as BackingNailPlan["action"])}>
          <option value="lateral">Lateral to nail shafts</option><option value="withdrawal">Withdrawal along nail shafts</option>
        </select>
      </label>
      <label className="field">Demand at this end (lbf)
        <input type="number" step="any" value={demand} onChange={(event) => setDemand(event.target.value)} />
      </label>
      </>}
      {lateral && <label className="code-trade-choice"><input type="checkbox" checked={includeYield}
        onChange={(event) => setIncludeYield(event.target.checked)} /> Calculate the 2018 NDS nail yield limit</label>}
      {(checkYield || usePilot) && <fieldset>
        <legend>Wood and fastener inputs</legend>
        {usePilot && <p>Enter both assigned specific gravities to compare the same pilot in each method’s head-side member.</p>}
        {checkYield && <p>{backingNailYieldScope}</p>}
        {yieldFields.filter(([key]) => checkYield || key === "blockGravity" || key === "joistGravity").map(([key, label]) => <label key={key} className="field">{label}
          <input type="number" step="any" value={yieldInputs[key]}
            onChange={(event) => setYieldInputs({ ...yieldInputs, [key]: event.target.value })} />
        </label>)}
      </fieldset>}
      <label className="field">Adjusted allowable for this entire end (lbf)
        <input type="number" step="any" value={capacity} onChange={(event) => setCapacity(event.target.value)} />
      </label>
      <label className="field">Connection design and load basis
        <input maxLength={500} value={basis} onChange={(event) => setBasis(event.target.value)} />
      </label>
      {comparison && (!checkYield || candidateYield && candidateYield.success) && <p role="status">{comparison.detail}</p>}
      {onChange && <button type="button" className="button secondary"
        disabled={!chosen || !!chosen.issues.length || !input.success || !!checkYield && (!candidateYield || !candidateYield.success) || !comparison || comparison.state === "hold"}
        onClick={() => { if (input.success) onChange(saveBackingNails(project, blockId, joistId, input.data)); }}>Save backing nail comparison</button>}
    </>}
    {saved && onChange && <button type="button" className="text-button" onClick={() => {
      onChange(saveBackingNails(project, blockId, joistId, null));
      setCompare(false);
    }}>Clear backing nail comparison</button>}
  </details>;
}
