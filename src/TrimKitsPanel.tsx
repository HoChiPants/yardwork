import { useMemo, useState, type FormEvent } from "react";
import { ExternalLink } from "lucide-react";
import { bounds } from "./engine";
import { LengthInput } from "./LengthInput";
import { formatPreciseInches } from "./measurement";
import type { Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { PreviewBoundary } from "./PreviewBoundary";
import { ProposalStockReview } from "./ProposalStockReview";
import { previewProposalStock, type ProposalCutScope } from "./proposalStock";
import { planStockCutLayouts } from "./recordStockCutLayout";
import { Scene } from "./Scene";
import { composeRotation, inverseRotation, rotate } from "./spatial";
import { trimKitKinds, trimKitProducts, trimKits, type TrimKitKind } from "./trimKitReference";
import { trimKitEdges, trimKitFaces, type TrimKitInput } from "./trimKitSchema";
import { defaultTrimFace, previewTrimKit, trimKitFitIssue, trimKitTargets } from "./trimKits";
import "./TrimKitsPanel.css";

const noop = () => {};
const view = { preset: "iso", nonce: 0 };
const titleCase = (label: string) => label[0].toUpperCase() + label.slice(1);
type Draft = ReturnType<typeof previewTrimKit>;

function previewContext(draft: Draft) {
  const orientation = inverseRotation(draft.section.rotation);
  const previewIds = new Set(draft.section.pieceIds);
  const pieces = draft.project.pieces.filter(({ id, offcut }) => !offcut && (draft.contextIds.has(id) || previewIds.has(id)))
    .map((piece) => ({
      ...piece,
      position: rotate(piece.position.map((value, axis) => value - draft.section.origin[axis]) as V3, orientation),
      rotation: composeRotation(orientation, piece.rotation),
    }));
  const floor = Math.min(...pieces.map((piece) => bounds(piece).min[1]));
  return pieces.map((piece) => ({
    ...piece,
    position: [piece.position[0], piece.position[1] - floor, piece.position[2]] as V3,
  }));
}

const targetKey = (target: TrimKitInput["target"]) => "id" in target ? `${target.kind}/${target.id}` : "parts";

export function TrimKitsPanel({ project, selectedParts, selectedSection, onApply, onInspect, onDoorCasing }: {
  project: Project;
  selectedParts: readonly string[];
  selectedSection: string | null;
  onApply: (candidate: Project, source: Project, sectionId: string) => void;
  onInspect: (sectionId: string) => void;
  onDoorCasing?: () => void;
}) {
  const targets = useMemo(() => trimKitTargets(project), [project]);
  const picked = targets.pieces.filter(({ id }) => selectedParts.includes(id));
  const choices = {
    sections: targets.sections.map(({ id, name }) => ({ target: { kind: "section", id } as const, name })),
    builds: targets.builds.map(({ id, name }) => ({ target: { kind: "build", id } as const, name })),
    pieces: targets.pieces.map(({ id, name }) => ({ target: { kind: "piece", id } as const, name: `${partLabel(project, id)} · ${name}` })),
  };
  const selection: TrimKitInput["target"] | undefined = picked.length > 1 ? { kind: "parts", ids: picked.map(({ id }) => id) } : undefined;
  const initialTarget = selection
    ?? choices.pieces.find(({ target }) => target.id === picked[0]?.id)?.target
    ?? choices.sections.find(({ target }) => target.id === selectedSection)?.target
    ?? choices.builds[0]?.target ?? choices.sections[0]?.target ?? choices.pieces[0]?.target
    ?? { kind: "piece", id: "" } as const;
  const faceFor = (target: TrimKitInput["target"]) => {
    const piece = target.kind === "piece" ? targets.pieces.find(({ id }) => id === target.id) : undefined;
    return piece ? defaultTrimFace(piece) : "front";
  };
  const [target, setTarget] = useState<TrimKitInput["target"]>(initialTarget);
  const [face, setFace] = useState<TrimKitInput["face"]>(() => faceFor(initialTarget));
  const [kind, setKind] = useState<TrimKitKind>("face-frame");
  const [stockId, setStockId] = useState<TrimKitInput["material"]>(trimKits[kind].stock[0]);
  const [edge, setEdge] = useState<TrimKitInput["edge"]>(trimKits[kind].edge);
  const [inset, setInset] = useState<number>(trimKits[kind].inset);
  const [endInset, setEndInset] = useState(0);
  const [draft, setDraft] = useState<{ source: Project; value: Draft }>();
  const [error, setError] = useState("");
  const [before, setBefore] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [offcuts, setOffcuts] = useState<string[] | null>(null);
  const [cutScope, setCutScope] = useState<ProposalCutScope | null>(null);
  const value = draft?.source === project ? draft.value : undefined;
  const kit = trimKits[kind];
  const stock = trimKitProducts.find(({ id }) => id === stockId)!;
  const saved = project.sections.filter(({ trimKit }) => trimKit);
  const layout = useMemo(() => {
    if (!value) return {};
    try {
      return { review: previewProposalStock(project, value.project, offcuts) };
    } catch (cause) {
      return { error: cause instanceof Error ? cause.message : "Could not lay out trim stock." };
    }
  }, [project, value, offcuts]);
  const selectedCutUnits = cutScope
    ? layout.review?.recordable.filter(({ existingPartIds }) => cutScope === "shared" || !existingPartIds.length) ?? []
    : [];
  const previewPieces = useMemo(() => value ? previewContext(value) : [], [value]);
  const previewModel = useMemo(() => ({ ...project,
    workZone: null, drawingReference: undefined, planLines: [], siteClearances: undefined,
    pieces: before ? previewPieces.filter(({ id }) => !value?.section.pieceIds.includes(id)) : previewPieces,
  }), [project, previewPieces, value, before]);

  function reset() {
    setDraft(undefined);
    setError("");
    setBefore(false);
    setCutScope(null);
  }

  function pickKit(next: TrimKitKind) {
    const config = trimKits[next];
    setKind(next);
    setStockId(config.stock[0]);
    setInset(config.inset);
    setEndInset(0);
    setEdge(config.edge);
    reset();
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();
    try {
      setDraft({ source: project, value: previewTrimKit(project, { kind, target, face, edge, inset, endInset, material: stockId }) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not fit this trim kit.");
    }
  }

  function add() {
    if (!draft || !value || !layout.review) return;
    try {
      const candidate = selectedCutUnits.length
        ? planStockCutLayouts(layout.review.project, selectedCutUnits.map(({ layout }) => layout)).project
        : layout.review.project;
      onApply(candidate, draft.source, value.section.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add this trim kit.");
    }
  }

  return <div className="trim-kit-panel">
    <h2 id="modal-title">Trim kits</h2>
    <p>Finish an assembly or part with trim you can preview, cut and add to the build.</p>
    {saved.length > 0 && <details className="field-section">
      <summary>Added trim kits · {saved.length}</summary>
      {saved.map((section) => {
        const members = project.pieces.filter(({ id }) => section.pieceIds.includes(id));
        const issue = trimKitFitIssue(project, section, members);
        return <div key={section.id} className="trim-kit-saved">
          <button type="button" className="text-button" onClick={() => onInspect(section.id)}>{section.name}</button>
          {issue && <p className="form-error">{issue}</p>}
        </div>;
      })}
    </details>}
    {!targets.pieces.length ? <p>Add a fixed wood part or drywall panel to the design to fit a trim kit.</p> : <>
      <fieldset className="trim-kit-options">
        <legend>Choose a kit</legend>
        <div className="trim-kit-presets">
          {trimKitKinds.map((option) => <label key={option} className="trim-kit-card">
            <input type="radio" name="trim-kit" checked={kind === option} onChange={() => pickKit(option)} />
            <span className="trim-kit-swatch" data-kit={option} aria-hidden="true"><i /><i /><i /><i /></span>
            <strong>{trimKits[option].name}</strong>
            <span>{trimKits[option].description}</span>
          </label>)}
        </div>
      </fieldset>
      <form className="trim-kit-form" onSubmit={preview}>
        <label className="field">Fit to
          <select value={targetKey(target)} onChange={(event) => {
            const key = event.target.value;
            const next = key === "parts" ? selection : [...choices.builds, ...choices.sections, ...choices.pieces]
              .find(({ target }) => targetKey(target) === key)?.target;
            if (!next) return;
            setTarget(next);
            setFace(faceFor(next));
            reset();
          }}>
            {selection && <option value="parts">Selected parts · {picked.length}</option>}
            {([[ "Whole builds", choices.builds ], [ "Assemblies", choices.sections ], [ "Individual parts", choices.pieces ]] as const)
              .filter(([, options]) => options.length > 0).map(([label, options]) => <optgroup key={label} label={label}>
                {options.map(({ target, name }) => <option key={target.id} value={targetKey(target)}>{name}</option>)}
              </optgroup>)}
          </select>
        </label>
        <label className="field">Face
          <select value={face} onChange={(event) => { setFace(event.target.value as TrimKitInput["face"]); reset(); }}>
            {trimKitFaces.map((option, index) => <option key={option} value={option}>
              {titleCase(option)}{target.kind === "piece" ? ` · local ${["+Z", "−Z", "+X", "−X", "+Y", "−Y"][index]}` : ""}
            </option>)}
          </select>
        </label>
        {kit.layout === "run" && <label className="field">Edge on face
          <select value={edge} onChange={(event) => { setEdge(event.target.value as TrimKitInput["edge"]); reset(); }}>
            {trimKitEdges.map((option) => <option key={option} value={option}>{titleCase(option)}</option>)}
          </select>
        </label>}
        <LengthInput label={kit.layout === "run" ? "Setback from edge" : "Inset from face perimeter"} value={inset}
          onChange={(next) => { setInset(next); reset(); }} min={0} max={120} required />
        {kit.layout === "run" && <LengthInput label="Gap at each end" value={endInset}
          onChange={(next) => { setEndInset(next); reset(); }} min={0} max={120} required />}
        <label className="field trim-kit-stock">Home Depot stock
          <select value={stockId} onChange={(event) => { setStockId(event.target.value as TrimKitInput["material"]); reset(); }}>
            {trimKitProducts.filter(({ id }) => kit.stock.some((allowed) => allowed === id)).map(({ id, name }) =>
              <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <p className="small-note trim-kit-listing">
          {stock.size[1]} × {stock.size[0]} in actual · Model {stock.model}{stock.sku && ` · Store SKU ${stock.sku}`}.{" "}
          <a href={stock.listing} target="_blank" rel="noreferrer">Check store availability <ExternalLink size={12} aria-hidden="true" /></a>
        </p>
        <div className="button-row trim-kit-actions">
          <button type="submit" className="button secondary">Preview trim kit</button>
          {onDoorCasing && <button type="button" className="text-button" onClick={onDoorCasing}>Plan fitted door casing</button>}
        </div>
      </form>
    </>}
    {value && <div className="trim-kit-result">
      <div className="trim-kit-preview-header">
        <h3>{value.section.name}</h3>
        <div className="trim-kit-toggle" aria-label="Trim preview view">
          <button type="button" className="button secondary" aria-pressed={before} onClick={() => setBefore(true)}>Before</button>
          <button type="button" className="button secondary" aria-pressed={!before} onClick={() => setBefore(false)}>With trim</button>
        </div>
      </div>
      <div className="idea-preview trim-kit-scene" aria-label="3D trim preview">
        <PreviewBoundary>
          <Scene project={previewModel} selected={null} selectedSectionId={null}
            onSelect={noop} onMove={noop} onSectionMove={noop} onCamera={noop} view={view}
            mode="rotate" snap={false} explode={false} xray={false} stage={null} readOnly fitToView />
        </PreviewBoundary>
      </div>
      <table>
        <caption>{value.mitered ? "45° miter cuts" : "Square cuts"}</caption>
        <thead><tr><th scope="col">Piece</th><th scope="col">{value.mitered ? "Long point" : "Length"}</th>
          {value.mitered && <th scope="col">Short point</th>}</tr></thead>
        <tbody>{value.pieces.map(({ id, name, size }) => <tr key={id}>
          <th scope="row">{name}</th><td>{formatPreciseInches(size[2])}</td>
          {value.mitered && <td>{formatPreciseInches(size[2] - 2 * size[0])}</td>}
        </tr>)}</tbody>
      </table>
      {!!value.warnings.length && <ul className="small-note">{value.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
      {layout.review?.materials.map(({ row }) => <div className="trim-kit-takeoff" key={row.id}>
        <p>{row.quantity} {row.quantity === 1 ? "piece" : "pieces"} to buy for the project · {value.stock.name}</p>
        {row.inventory && (row.inventory.retailer ?? "home-depot") === "home-depot" && <p className="small-note">
          Store {row.inventory.store} reported {row.inventory.available} available.
          {row.inventory.available < row.quantity && ` Short by ${row.quantity - row.inventory.available}.`}
        </p>}
      </div>)}
      <ProposalStockReview project={project} open={stockOpen} setOpen={setStockOpen} offcuts={offcuts}
        setOffcuts={setOffcuts} review={layout.review} error={layout.error} cutScope={cutScope}
        setCutScope={setCutScope} selectedCutUnits={selectedCutUnits} />
      {layout.error && <p role="alert" className="form-error">{layout.error}</p>}
      <button type="button" className="button primary" disabled={!layout.review || (cutScope !== null && !selectedCutUnits.length)}
        onClick={add}>Add trim kit</button>
    </div>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </div>;
}
