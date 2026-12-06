import { useMemo, useState } from "react";
import { FloorJoistDesignPanel } from "./FloorJoistDesignPanel";
import type { FloorJoistDesignInput } from "./floorJoistDesignSchema";
import { FloorJoistRestraintPanel } from "./FloorJoistRestraintPanel";
import type { FloorJoistRestraintInput } from "./floorJoistRestraintSchema";
import { FloorJoistSeatPanel } from "./FloorJoistSeatPanel";
import { FloorServiceLoadForm } from "./FloorServiceLoadForm";
import type { WoodSeatBearingInput } from "./floorBeamSchema";
import { floorJoistBearingScope, floorJoistReference, floorJoistSpanScope, floorJoistSpecies } from "./floorJoistReference";
import { continuousJoistSource, floorJoistLoadScope, floorJoistLoadSource } from "./floorJoistLoads";
import { centerSupportScope, floorJoistSupportOptions } from "./floorJoistSupportOptions";
import { floorHangerInstallation } from "./floorHangerReference";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import type { SubfloorReview } from "./subfloor";
import { reviewSubfloorJoists, subfloorJoistLines, subfloorLoadLines, type SubfloorJoistSelection } from "./subfloorJoists";
import type { SubfloorJoistSpanInput } from "./subfloorSchema";

type Props = {
  project: Project;
  panel: SubfloorReview;
  onSave: (id: string, selection: SubfloorJoistSelection | null) => void;
  onShow: (id: string, preview?: SubfloorJoistSpanInput | null) => void;
  onInspectSupport?: (id: string) => void;
  initialSeat?: string;
  initialRestraint?: string;
  initialDesign?: string;
  onSaveDesign: (panelId: string, joistId: string, input: FloorJoistDesignInput | null) => void;
  onSaveRestraint: (panelId: string, key: string, input: FloorJoistRestraintInput | null) => void;
  onSaveSeat: (panelId: string, key: string, input: WoodSeatBearingInput | null) => void;
  onSaveUplift: React.ComponentProps<typeof FloorJoistSeatPanel>["onSaveUplift"];
};

export function SubfloorJoistPanel({ project, panel, onSave, onShow, onInspectSupport, initialSeat, onSaveSeat, initialRestraint, onSaveRestraint,
  initialDesign, onSaveDesign, onSaveUplift }: Props) {
  const saved = project.subfloorJoistPlans?.find(({ panelId }) => panelId === panel.panelId);
  const [species, setSpecies] = useState<SubfloorJoistSpanInput["species"] | "">(saved?.reference?.species ?? "");
  const [spacing, setSpacing] = useState<SubfloorJoistSpanInput["spacing"]>(saved?.reference?.spacing ??
    floorJoistReference.spacing.find((value) => value + 0.00001 >= (panel.layout?.widest ?? 24)) ?? 24);
  const [confirmed, setConfirmed] = useState(false);
  const [edited, setEdited] = useState(false);
  const preview = useMemo(() => edited ? species && confirmed ? { species, spacing } : null : undefined,
    [edited, species, confirmed, spacing]);
  const review = useMemo(() => reviewSubfloorJoists(project, panel, preview), [project, panel, preview]);
  const options = useMemo(() => floorJoistSupportOptions(project, review), [project, review]);
  const n = review.rows.flatMap(({ ends }) => ends.filter(({ issue }) => issue)).length;
  const pending = Boolean(species && edited && !confirmed);
  return <details className="field-section" data-joist-bearing open={!!saved}>
    <summary>Joist bearing and span</summary>
    <p className="small-note">{floorJoistBearingScope} <a href={floorJoistReference.code} target="_blank" rel="noreferrer">R502.6 and span table</a></p>
    {review.rows.length > 0 && <>
      <p><strong>{review.rows.length} joist lines{n > 0 ? ` · ${n} end${n === 1 ? "" : "s"} to review` : ""}</strong></p>
      <label className="field">Confirmed lumber stamp
        <select value={species} onChange={(event) => {
          setSpecies(event.target.value as typeof species);
          setEdited(true);
          setConfirmed(false);
        }}>
          <option value="">Measure bearing and clear spans</option>
          {Object.entries(floorJoistSpecies).map(([id, name]) => <option value={id} key={id}>{name} No. 2</option>)}
        </select>
      </label>
      {species && <>
        <label className="field">Maximum joist spacing
          <select value={spacing} onChange={(event) => {
            setSpacing(Number(event.target.value) as typeof spacing);
            setEdited(true);
            setConfirmed(false);
          }}>
            {floorJoistReference.spacing.map((value) => <option value={value} key={value}>{value} in on center</option>)}
          </select>
        </label>
        <p className="small-note">{floorJoistSpanScope}</p>
        <label className="checkbox-field">
          <input type="checkbox" checked={edited ? confirmed : !!saved?.reference && !review.referenceProblem}
            onChange={(event) => { setEdited(true); setConfirmed(event.target.checked); }} />
          These stamps, spacing and reference loads match the floor I’m reviewing.
        </label>
      </>}
    </>}
    <ul>{subfloorJoistLines(project, review).map((line, index) => <li key={index}>{line}</li>)}</ul>
    {!!review.rows.length && <details className="field-section" data-joist-loads open={!!review.load || undefined}>
      <summary>Joist loads and receiving supports</summary>
      <p className="small-note">Enter a common design tributary width for the joists in this review. Check the loaded strip on both sides of each joist, including bays beyond this sheet.</p>
      <FloorServiceLoadForm key={JSON.stringify(review.load)} load={review.load} onSave={(load) => onSave(panel.panelId, { load })} />
      {review.load && <>
        <ul aria-label="Joist load estimates">{subfloorLoadLines(project, review).map((line, index) => <li key={index}>{line}</li>)}</ul>
        <FloorJoistDesignPanel key={initialDesign ?? "joist-design"} project={project} review={review} initialId={initialDesign} onSave={onSaveDesign} />
        {!!options.length && <details className="field-section" data-joist-comparison>
          <summary>Compare a center support</summary>
          <p>{centerSupportScope}</p>
          <ul aria-label="Joist support alternatives">{options.map(({ id, title, single, continuous, uplift }) => <li key={id}>
            <strong>{title}</strong>
            <p>{single}</p>
            <p>{continuous}</p>
            {uplift && <p>{uplift}</p>}
          </li>)}</ul>
          <a href={continuousJoistSource} target="_blank" rel="noreferrer">Continuous beam analysis reference</a>
        </details>}
        {!!review.receivingPaths.size && onInspectSupport && <div className="button-row">
          {[...review.receivingPaths.keys()].map((id) => <button className="text-button" type="button" key={id}
            onClick={() => onInspectSupport(id)}>Inspect support {partLabel(project, id)}</button>)}
        </div>}
        <FloorJoistSeatPanel key={initialSeat ?? "seat"} project={project} review={review} initialKey={initialSeat} onSave={onSaveSeat} onSaveUplift={onSaveUplift} />
        <button className="text-button" type="button" onClick={() => onSave(panel.panelId, { load: null })}>Remove joist loads</button>
      </>}
      <p className="small-note">{floorJoistLoadScope} <a href={floorJoistLoadSource} target="_blank" rel="noreferrer">Uniform beam load reference</a>{" · "}
        <a href={floorHangerInstallation} target="_blank" rel="noreferrer">Face-mount hanger installation</a></p>
    </details>}
    <FloorJoistRestraintPanel key={initialRestraint ?? "restraint"} project={project} panelId={panel.panelId}
      initialKey={initialRestraint} onSave={onSaveRestraint} />
    <div className="inline">
      {review.rows.some(({ marks }) => marks.length > 0) && <button type="button" className="button secondary"
        onClick={() => onShow(panel.panelId, preview)}>Show joist bearing in 3D</button>}
      {(!saved || edited) && <button type="button" className="button primary" disabled={pending || !!review.problem || !!review.referenceProblem}
        onClick={() => { onSave(panel.panelId, { reference: preview ?? null }); setEdited(false); }}>Save joist check</button>}
      {saved && !edited && <span>Joist check saved</span>}
    </div>
    {saved && <button type="button" className="text-button" onClick={() => {
      onSave(panel.panelId, null);
      setSpecies("");
      setEdited(false);
      setConfirmed(false);
    }}>Remove joist check</button>}
  </details>;
}
