import { useEffect, useState } from "react";
import { floorPostConnectionInputSchema, postConnectionCaseLimit, type FloorPostConnectionInput, type ListedPostBaseModel, type ListedPostCapModel, type ListedPostHardwareModel, type PostBaseFlangeNormal, type PostConnectionCase } from "./floorPostConnectionSchema";
import { floorPostConnectionLines, floorPostConnectionScope, floorPostConnectionSource, postConnectionDirections, type FloorPostConnectionReview } from "./floorPostConnections";
import { floorPostCapRevision, floorPostCapScope, floorPostCapSource, listedPostCapDetail, reviewFloorPostCaps } from "./floorPostCaps";
import { currentConcreteBaseFooting, floorPostBaseProduct, floorPostBaseRevision, floorPostBaseScope, floorPostBaseSource, listedPostBaseDetail, reviewFloorPostBases } from "./floorPostBases";
import { concretePostBaseForMaterial, concretePostBaseForModel, type ConcretePostBase } from "./concretePostBaseReference";
import { concreteBaseScope, cpt44BaseScope } from "./floorConcreteBasePreview";
import { Cpt44AnchorageFields } from "./Cpt44AnchorageFields";
import { reviewCpt44PadAnchor, type Cpt44PadGeometry } from "./cpt44Anchorage";
import { prepareCpt44AnchorTrial, type Cpt44AnchorDraft, type Cpt44AnchorTrialEditor } from "./cpt44AnchorTrial";
import { Cpt44CombinedCheckPanel, type SaveCpt44CombinedCheck } from "./Cpt44CombinedCheckPanel";
import { prepareFloorPostWindDraft, type FloorPostWindDraftEditor } from "./floorPostWindDraft";
import { postWindDescription } from "./postConnectionWind";
import type { UpperPostReactionDraft } from "./floorUpperPostRestraint";
import type { Project } from "./model";

const emptyCase = {
  name: "",
  demand: { uplift: "0", width: "0", depth: "0" },
  allowable: { uplift: "", width: "", depth: "" },
  interaction: "unverified" as PostConnectionCase["interaction"],
};
type CaseDraft = typeof emptyCase & { upperReactionBasis?: string };
type UpperDraftEditor = { request: UpperPostReactionDraft; current?: UpperPostReactionDraft; onClose: () => void };
const capFields = [
  ["specificGravity", "Lowest wood specific gravity"],
  ["moisturePercent", "Highest wood moisture content (%)"],
  ["temperatureF", "Highest sustained temperature (°F)"],
] as const;
type ListedChoice = { kind: "cap"; model: ListedPostCapModel } |
  { kind: "base"; model: Exclude<ListedPostBaseModel, ConcretePostBase["model"]>; flangeNormals: PostBaseFlangeNormal[] } |
  { kind: "concrete"; model: ConcretePostBase["model"] };

function ConnectionEvidenceForm({ joint, choices, pad, candidate, wind, upperDraft, onSave }: {
  joint: FloorPostConnectionReview;
  choices: readonly ListedChoice[];
  pad?: Cpt44PadGeometry;
  candidate?: Cpt44AnchorDraft;
  wind?: ReturnType<typeof prepareFloorPostWindDraft>;
  upperDraft?: UpperDraftEditor;
  onSave: (input: FloorPostConnectionInput | null) => void;
}) {
  const { evidence, signature } = joint;
  const recorded = evidence?.listedCap ?? evidence?.listedBase;
  const [detail, setDetail] = useState(recorded ? "" : evidence?.detail ?? "");
  const [source, setSource] = useState(candidate || wind ? "" : evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [model, setModel] = useState<ListedPostHardwareModel | "">(candidate ? "CPT44Z" : wind?.model ?? recorded?.model ?? "");
  const savedBase = evidence?.listedBase;
  const [flangeNormal, setFlangeNormal] = useState<PostBaseFlangeNormal | "">(savedBase && "flangeNormal" in savedBase ? savedBase.flangeNormal : "");
  const [f1Axis, setF1Axis] = useState<PostBaseFlangeNormal | "">(candidate?.f1Axis ?? wind?.f1Axis ?? (savedBase?.model === "CPT44Z" ? savedBase.f1Axis : ""));
  const [anchorUpliftLbf, setAnchorUpliftLbf] = useState(savedBase && "anchorUpliftLbf" in savedBase ? String(savedBase.anchorUpliftLbf ?? "") : "");
  const [anchorF1Lbf, setAnchorF1Lbf] = useState(savedBase?.model === "CPT44Z" ? String(savedBase.anchorF1Lbf ?? "") : "");
  const [anchorF2Lbf, setAnchorF2Lbf] = useState(savedBase?.model === "CPT44Z" ? String(savedBase.anchorF2Lbf ?? "") : "");
  const [anchorSource, setAnchorSource] = useState(!candidate && savedBase && "anchorSource" in savedBase ? savedBase.anchorSource : "");
  const [catalogAnchor, setCatalogAnchor] = useState(!candidate && savedBase?.model === "CPT44Z" ? savedBase.catalogAnchor : undefined);
  const [useCatalog, setUseCatalog] = useState(!!(catalogAnchor || candidate));
  const [conditions, setConditions] = useState(() => ({
    specificGravity: String(recorded?.specificGravity ?? ""),
    moisturePercent: String(recorded?.moisturePercent ?? ""),
    temperatureF: String(recorded?.temperatureF ?? ""),
  }));
  const choice = choices.find((option) => option.model === model);
  const base = joint.jointKey === "base";
  const concrete = concretePostBaseForModel(model);
  const concealed = model === "CPT44Z";
  const catalog = concealed && useCatalog;
  const padReview = catalogAnchor?.padCenters && pad ? reviewCpt44PadAnchor(catalogAnchor, pad) : undefined;
  const fits = (!model || !!choice && (choice.kind !== "base" || !!flangeNormal && choice.flangeNormals.includes(flangeNormal))) &&
    (!catalog || !!catalogAnchor && (!catalogAnchor.padCenters || !!padReview && !padReview.problem &&
      padReview.resolved?.edgeIn === catalogAnchor.edgeIn && padReview.resolved.thicknessIn === catalogAnchor.thicknessIn));
  const reportRevision = concrete?.revision ?? (base ? floorPostBaseRevision : floorPostCapRevision);
  const listedDetail = choice?.kind === "cap" ? listedPostCapDetail(choice.model)
    : choice?.kind === "concrete" ? listedPostBaseDetail(choice)
      : choice?.kind === "base" && flangeNormal ? listedPostBaseDetail({ model: choice.model, flangeNormal }) : model;
  const [drafts, setDrafts] = useState<CaseDraft[]>(() => (candidate?.cases ?? wind?.cases ?? evidence?.cases)?.map((row) => ({
    name: row.name, interaction: row.interaction,
    demand: { uplift: String(row.demand.uplift), width: String(row.demand.width), depth: String(row.demand.depth) },
    allowable: { uplift: String(row.allowable.uplift ?? ""), width: String(row.allowable.width ?? ""), depth: String(row.allowable.depth ?? "") },
  })) ?? [emptyCase]);
  const { basis: reactionBasis, memberCase, width: reactionWidth, depth: reactionDepth } = upperDraft?.current ?? {};
  const requestedBasis = upperDraft?.request.basis;
  useEffect(() => {
    if (requestedBasis && !reactionBasis) return;
    setDrafts((previous) => {
      if (reactionBasis && previous.some((row) => row.upperReactionBasis === reactionBasis)) return previous;
      const ordinary = previous.filter((row) => !row.upperReactionBasis);
      if (!reactionBasis || !memberCase) return ordinary.length === previous.length ? previous : ordinary.length ? ordinary : [emptyCase];
      if (ordinary.length >= postConnectionCaseLimit) return ordinary.length === previous.length ? previous : ordinary;
      const names = new Set(ordinary.map(({ name }) => name.toLowerCase()));
      const label = `Upper reaction · ${memberCase}`.slice(0, 120).trimEnd();
      let name = label;
      for (let index = 2; names.has(name.toLowerCase()); index++) name = `${label.slice(0, 116).trimEnd()} ${index}`;
      const rows = ordinary.length === 1 && ordinary[0] === emptyCase ? [] : ordinary;
      return [...rows, { ...emptyCase, name, upperReactionBasis: reactionBasis,
        demand: { uplift: "", width: String(reactionWidth), depth: String(reactionDepth) } }];
    });
    if (reactionBasis) setConfirmed(false);
  }, [reactionBasis, requestedBasis, memberCase, reactionWidth, reactionDepth, drafts.length]);
  const staleReaction = drafts.some(({ upperReactionBasis }) => upperReactionBasis && upperReactionBasis !== reactionBasis);
  const reactionPending = !!reactionBasis && !drafts.some((row) => row.upperReactionBasis === reactionBasis);
  const fullDraft = reactionPending && drafts.length >= postConnectionCaseLimit;
  const parseAxes = (values: CaseDraft["demand"], empty: null | undefined) => Object.fromEntries(
    postConnectionDirections.map(([key]) => [key, values[key] === "" ? empty : Number(values[key])]));
  const listed = { reportRevision, dryServiceAndScheduleConfirmed: confirmed,
    ...Object.fromEntries(capFields.map(([key]) => [key, conditions[key].trim() ? Number(conditions[key]) : undefined])) };
  const input = floorPostConnectionInputSchema.safeParse({
    detail: model ? listedDetail : detail, source,
    ...(choice?.kind === "cap" && { listedCap: { model: choice.model, ...listed } }),
    ...(choice?.kind === "base" && { listedBase: { model: choice.model, supportId: joint.otherId, flangeNormal, ...listed } }),
    ...(choice?.kind === "concrete" && { listedBase: { model: choice.model, supportId: joint.otherId,
      anchorUpliftLbf: catalog ? null : anchorUpliftLbf.trim() ? Number(anchorUpliftLbf) : concealed ? null : undefined, anchorSource, ...listed,
      ...(concealed && { f1Axis, anchorF1Lbf: !catalog && anchorF1Lbf.trim() ? Number(anchorF1Lbf) : null,
        anchorF2Lbf: !catalog && anchorF2Lbf.trim() ? Number(anchorF2Lbf) : null, ...(catalog && { catalogAnchor }) }) } }),
    cases: drafts.map((row) => ({ name: row.name, interaction: model ? "unverified" : row.interaction,
      demand: parseAxes(row.demand, undefined), allowable: parseAxes(model ? emptyCase.allowable : row.allowable, null) })),
  });
  const edit = (index: number, row: CaseDraft) => {
    setDrafts(drafts.map((current, i) => i === index ? row : current));
    setConfirmed(false);
  };
  return <form onSubmit={(e) => {
    e.preventDefault();
    if (signature && fits && confirmed && input.success && !staleReaction && !reactionPending) onSave(input.data);
  }}>
    {upperDraft && <section aria-label="Calculated upper reaction draft" className="field-section">
      {staleReaction || !reactionBasis ? <p role="status">The calculated reaction or receiving joint changed. Close this draft and reopen the current upper restraint.</p>
        : fullDraft ? <p>This draft is full. Remove a superseded draft case to add the calculated upper reaction.</p>
          : <p>The calculated lateral forces are in the draft. Enter the concurrent uplift, including zero if the design confirms none, and document the actual joint resistance.</p>}
      <button className="text-button" type="button" onClick={upperDraft.onClose}>Close calculated reaction draft</button>
    </section>}
    {signature && <>
      {(choices.length > 0 || model) && <label className="field">Post connection design basis
        <select value={model} onChange={(e) => {
          setModel(e.target.value as ListedPostHardwareModel | ""); setFlangeNormal(""); setConfirmed(false);
        }}>
          <option value="">Documented project detail</option>
          {choices.map(({ model, kind }) => <option value={model} key={model}>{model} · listed post {kind === "cap" ? "cap" : "base"}</option>)}
          {model && !choice && <option value={model}>{model} · review required</option>}
        </select>
      </label>}
      {model && !choice && <p>Review the changed members and connector fit before saving this listing again.</p>}
      {model ? <>
        {choice?.kind === "base" && <label className="field">Flanges perpendicular to
          <select value={flangeNormal} onChange={(e) => { setFlangeNormal(e.target.value as PostBaseFlangeNormal | ""); setConfirmed(false); }}>
            <option value="">Choose installed orientation</option>
            {choice.flangeNormals.map((axis) => <option value={axis} key={axis}>Post {axis} axis</option>)}
          </select>
        </label>}
        {choice?.kind === "base" && flangeNormal && !fits && <p>The recorded flange orientation no longer fits the supporting wood.</p>}
        <p>{listedDetail}. <a href={concrete?.source ?? (base ? floorPostBaseSource : floorPostCapSource)}>{reportRevision}</a></p>
        {concrete?.model === "CPT44Z" && <p>Confirm the accepted fastener schedule for this project. The Simpson catalog shows three dowels for CPT44Z.
          The post-fastener quantity column in <a href={concrete.evaluationReport}>ICC-ES ESR-1622 Table 4</a> shows two.</p>}
        <p>Record the least specific gravity and highest moisture and temperature for the connected wood. The listed limits require dry service, specific gravity of at least 0.50, moisture at or below 19%, and sustained temperature at or below 100°F.</p>
        {capFields.map(([key, label]) => <label className="field" key={key}>{label}
          <input required type="number" step="any" value={conditions[key]} onChange={(e) => {
            setConditions({ ...conditions, [key]: e.target.value }); setConfirmed(false);
          }} />
        </label>)}
        {concrete && <>
          {concealed && <>
            <label className="field">CPT44Z F1 direction
              <select required value={f1Axis} onChange={(e) => { setF1Axis(e.target.value as PostBaseFlangeNormal | ""); setConfirmed(false); }}>
                <option value="">Match F1 to the Simpson installation figure</option>
                <option value="width">Post width axis</option>
                <option value="depth">Post depth axis</option>
              </select>
            </label>
            <label className="field">CPT44Z anchorage basis
              <select value={useCatalog ? "catalog" : "documented"} onChange={(e) => { setUseCatalog(e.target.value === "catalog"); setConfirmed(false); }}>
                <option value="documented">Documented project capacities</option>
                <option value="catalog">Simpson catalog detail</option>
              </select>
            </label>
          </>}
          {catalog && <Cpt44AnchorageFields initial={catalogAnchor ?? candidate?.catalogAnchor} pad={pad} reconfirm={!!candidate && !catalogAnchor}
            onChange={(input) => { setCatalogAnchor(input); setConfirmed(false); }} />}
          {concealed && !catalog && <>
            <p>Use the allowable for the complete anchor group in each direction. Cover both signs entered in the cases and any reductions for the actual concrete edges and anchor configuration. Leave a direction blank until its allowance is documented.</p>
            <label className="field">Documented concrete anchor F1 allowance (lbf)
              <input type="number" step="any" value={anchorF1Lbf} onChange={(e) => { setAnchorF1Lbf(e.target.value); setConfirmed(false); }} />
            </label>
            <label className="field">Documented concrete anchor F2 allowance (lbf)
              <input type="number" step="any" value={anchorF2Lbf} onChange={(e) => { setAnchorF2Lbf(e.target.value); setConfirmed(false); }} />
            </label>
          </>}
          {!catalog && <label className="field">Documented concrete anchor uplift allowance (lbf)
            <input required={!concealed} type="number" step="any" value={anchorUpliftLbf} onChange={(e) => { setAnchorUpliftLbf(e.target.value); setConfirmed(false); }} />
          </label>}
          <label className="field">Concrete anchor design source
            <input required maxLength={400} value={anchorSource} onChange={(e) => { setAnchorSource(e.target.value); setConfirmed(false); }}
              placeholder="Anchor detail covering embedment, concrete and edge distances for this design case" />
          </label>
        </>}
      </> : <label className="field">Connector or designed attachment
        <input required maxLength={400} value={detail} onChange={(e) => { setDetail(e.target.value); setConfirmed(false); }}
          placeholder="Model, fasteners, orientation, and anchor or substrate details" />
      </label>}
      <label className="field">Post joint design source
        <input required maxLength={400} value={source} onChange={(e) => { setSource(e.target.value); setConfirmed(false); }}
          placeholder={model ? "Design reference for the actual 10-minute ASD actions" : "Design reactions and applicable manufacturer table or calculation"} />
      </label>
      {drafts.map((row, i) => <fieldset key={i}>
        <legend>Connection load case {i + 1}</legend>
        <label className="field">Load case name
          <input required maxLength={120} value={row.name} placeholder="Wind direction or other design combination"
            onChange={(e) => edit(i, { ...row, name: e.target.value })} />
        </label>
        {postConnectionDirections.map(([key, label]) => <div key={key} className="button-row">
          <label className="field">{label} demand (lbf)
            <input required type="number" step="any" value={row.demand[key]} readOnly={!!row.upperReactionBasis && key !== "uplift"}
              onChange={(e) => edit(i, { ...row, demand: { ...row.demand, [key]: e.target.value } })} />
          </label>
          {!model && key === "uplift" && joint.uplift > 0.00001 && <button type="button" className="text-button" onClick={() =>
            edit(i, { ...row, demand: { ...row.demand, uplift: String(Math.max(
              Number(row.demand.uplift) || 0, Math.ceil(joint.uplift * 100) / 100,
            )) } })}>
            Use modeled uplift
          </button>}
          {!model && <label className="field">{label} allowance (lbf)
            <input type="number" step="any" value={row.allowable[key]}
              onChange={(e) => edit(i, { ...row, allowable: { ...row.allowable, [key]: e.target.value } })} />
          </label>}
        </div>)}
        {!model && <label className="field">Interaction for simultaneous actions
          <select value={row.interaction} onChange={(e) => edit(i, { ...row, interaction: e.target.value as CaseDraft["interaction"] })}>
            <option value="unverified">Separate directions or interaction requires review</option>
            <option value="linear">Linear unity equation confirmed by the source</option>
          </select>
        </label>}
        {(drafts.length > 1 || row.upperReactionBasis) && <button type="button" className="text-button" onClick={() => {
          if (row.upperReactionBasis) upperDraft?.onClose();
          const remaining = drafts.filter((_, index) => index !== i);
          setDrafts(remaining.length ? remaining : [emptyCase]);
          setConfirmed(false);
        }}>Remove load case {i + 1}</button>}
      </fieldset>)}
      {drafts.length < postConnectionCaseLimit && <button type="button" className="text-button" onClick={() => {
        setDrafts([...drafts, emptyCase]);
        setConfirmed(false);
      }}>Add connection load case</button>}
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>{concealed ? "The cases use the 10-minute ASD basis. The documented project detail accepts the catalog's three-dowel schedule and covers the two-anchor installation, actual concrete edges and each entered direction. The post is braced and supported at the top, with dry-service Douglas Fir–Larch or Southern Pine."
          : model ? `The cases use the 10-minute ASD basis. The specified ${base ? "base" : "cap"}, fastener schedule, dry-service wood and installation meet the listing conditions.`
          : "The source covers the entered load directions, the complete joint and substrate, and any selected interaction equation."}</span>
      </label>
      <button type="submit" className="button secondary" disabled={!fits || !confirmed || !input.success || staleReaction || reactionPending}>Save post connection comparison</button>
    </>}
    {evidence && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove post connection record</button>}
  </form>;
}

export function FloorPostConnectionPanel({ project, reviewId, joint, anchorTrial, windDraft, upperDraft, onSave, onCombinedCheck }: {
  project: Project;
  reviewId: string;
  joint: FloorPostConnectionReview;
  anchorTrial?: Cpt44AnchorTrialEditor;
  windDraft?: FloorPostWindDraftEditor;
  upperDraft?: UpperDraftEditor;
  onSave?: (input: FloorPostConnectionInput | null) => void;
  onCombinedCheck?: SaveCpt44CombinedCheck;
}) {
  const [title, ...lines] = floorPostConnectionLines(joint);
  const { combinedChecks: _checks, lateralPostChecks: _memberChecks, ...savedComparison } = joint.evidence ?? {};
  const [listingOpen, setListingOpen] = useState(false);
  const [jointOpen, setJointOpen] = useState(false);
  const [loadedCandidate, setLoadedCandidate] = useState<string>();
  const id = `floor-post-connection-${reviewId}/${joint.jointKey}`;
  const base = joint.jointKey === "base";
  const concrete = base ? concretePostBaseForMaterial(project.pieces.find(({ id }) => id === joint.otherId)?.material) : undefined;
  const prepared = anchorTrial ? prepareCpt44AnchorTrial(project, joint, anchorTrial.trial) : undefined;
  const candidate = loadedCandidate === anchorTrial?.nonce ? prepared?.draft : undefined;
  const wind = !candidate && windDraft ? prepareFloorPostWindDraft(project, joint, windDraft.draft) : undefined;
  const kind = base ? "base" : "cap";
  const listing = listingOpen || (jointOpen && onSave) ? base ? reviewFloorPostBases(project, joint) : reviewFloorPostCaps(project, joint) : undefined;
  const choices: ListedChoice[] = listing && "options" in listing ? listing.options.flatMap((option): ListedChoice[] => {
    if (!option.recordable) return [];
    if (option.model === "ABA44" || option.model === "CPT44Z") return [{ kind: "concrete", model: option.model }];
    return ["flangeNormals" in option ? { kind: "base", model: option.model, flangeNormals: option.flangeNormals } : { kind: "cap", model: option.model }];
  }) : [];
  return <details id={id} className="field-section" onToggle={(event) => {
    if (event.target === event.currentTarget) setJointOpen(event.currentTarget.open);
  }}>
    <summary>{title} · Uplift and lateral connection</summary>
    {windDraft && !candidate && <section aria-label="Proposed post base wind case" className="field-section">
      {wind ? <>
        <p>Proposed case · {postWindDescription(windDraft.draft.wind)}.</p>
        <p>{wind.screen.detail}</p>
        <p>Confirm the installed orientation, anchorage and load source before saving these actions.</p>
      </> : <p role="status">The post base or connection record changed. Recheck the case for the current joint.</p>}
      <button className="text-button" type="button" onClick={windDraft.onClose}>Close wind case draft</button>
    </section>}
    {anchorTrial && <section aria-label="CPT44Z anchor candidate" className="field-section">
      <h4>{prepared?.option.title ?? "CPT44Z anchor candidate"}</h4>
      {prepared ? <>
        <p>Compared pad · {anchorTrial.trial.pad.widthIn} × {anchorTrial.trial.pad.lengthIn} in · {anchorTrial.trial.pad.thicknessIn} in thick.</p>
        <p>{prepared.option.detail}</p>
        {!prepared.samePad ? <>
          <p>Recorded pad · {prepared.currentPad.widthIn} × {prepared.currentPad.lengthIn} in · {prepared.currentPad.thicknessIn} in thick. Verify the actual footing dimensions and rerun the comparison for that footing.</p>
          <button className="button secondary" type="button" onClick={anchorTrial.onFooting}>Review saved footing dimensions</button>
        </> : !prepared.cases ? <p>The record already has {postConnectionCaseLimit} cases. Edit an existing case or remove a superseded case in the connection form before carrying a new load into the draft.</p>
          : candidate ? <p>Candidate values are in the draft. Confirm the installed detail and enter the project sources before saving.</p>
            : onSave && <button className="button secondary" type="button" onClick={() => setLoadedCandidate(anchorTrial.nonce)}>Use candidate in connection draft</button>}
      </> : <p role="status">The footing or connection record changed. Run the Workshop comparison again.</p>}
      <button className="text-button" type="button" onClick={anchorTrial.onClose}>Close anchor candidate</button>
    </section>}
    <p>{floorPostConnectionScope}</p>
    <ul aria-label="Post connection comparison">{lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
    {onCombinedCheck && <Cpt44CombinedCheckPanel project={project} joint={joint} onSave={onCombinedCheck} />}
    {joint.axes && !joint.evidence && <p>{joint.axes.join(" ")}</p>}
    <details id={`${id}/${kind}s`} onToggle={(event) => setListingOpen(event.currentTarget.open)}>
      <summary>Compare listed post {kind}s</summary>
      {listingOpen && listing && <>
        <p>{concrete?.model === "CPT44Z" ? cpt44BaseScope : concrete ? concreteBaseScope : base ? floorPostBaseScope : floorPostCapScope}</p>
        {"problem" in listing ? <p>{listing.problem}</p>
          : <ul aria-label={`Listed post ${kind} comparison`}>{listing.options.map(({ model, detail }) =>
            <li key={model}><strong>{model}</strong> · {detail}</li>)}</ul>}
        <p><a href={concrete?.source ?? (base ? floorPostBaseSource : floorPostCapSource)}>{concrete?.model === "CPT44Z"
          ? concrete.revision : `ICC-ES ESR-3096, Table ${concrete ? "16" : base ? "13" : "15"}`}</a>
          {base && <> · <a href={concrete?.installation ?? floorPostBaseProduct}>Simpson {concrete?.model === "CPT44Z" ? "CPTZ" : concrete ? "ABA" : "BC"} base installation</a></>}</p>
      </>}
    </details>
    <p>Use magnitudes for uplift and signed lateral forces for each actual concurrent case. Leave an allowance blank when a loaded direction still needs a rating.</p>
    {onSave && (joint.signature || joint.evidence) && <ConnectionEvidenceForm key={JSON.stringify([joint.signature, savedComparison,
      candidate && loadedCandidate, wind && windDraft?.draft.wind])}
      joint={joint} choices={choices} pad={concrete?.model === "CPT44Z" ? currentConcreteBaseFooting(project, joint) : undefined}
      candidate={candidate} wind={wind} upperDraft={upperDraft}
      onSave={(input) => { onSave(input); if (candidate) anchorTrial?.onClose(); if (wind) windDraft?.onClose(); }} />}
    <p><a href={floorPostConnectionSource}>2021 R502.9 fastening reference</a></p>
  </details>;
}
