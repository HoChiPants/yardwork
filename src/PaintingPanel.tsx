import { useId, useMemo, useState } from "react";
import { paintFaces, paintInputSchema, type PaintCoat, type PaintFace, type PaintPlan, type PaintInput } from "./paintPlanSchema";
import { canMeasurePaintFaces, estimatePaint, paintGuideLines, paintNumber, paintSurfaceArea } from "./painting";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { homeDepotPaintCoat } from "./homeDepotPaint";

type SavedPaintCoat = NonNullable<ReturnType<typeof homeDepotPaintCoat>>;

function CoatFields({ label, coat, catalog = [] }: { label: "Primer" | "Topcoat"; coat?: PaintCoat; catalog?: SavedPaintCoat[] }) {
  const name = label.toLowerCase();
  const catalogPicker = useId();
  const [product, setProduct] = useState(coat?.product ?? "");
  const [coverage, setCoverage] = useState(coat?.coverage?.toString() ?? "");
  const [canGallons, setCanGallons] = useState((coat?.canGallons ?? 1).toString());
  const [recoatHours, setRecoatHours] = useState(coat?.recoatHours?.toString() ?? "");
  const selectedPaint = catalog.find((saved) => saved.product === product);
  function applyCatalogCoat(id: string) {
    const saved = catalog.find((option) => option.id === id);
    if (!saved) return;
    setProduct(saved.product);
    setCoverage(saved.coverage?.toString() ?? "");
    setCanGallons(saved.canGallons.toString());
    setRecoatHours(saved.recoatHours?.toString() ?? "");
  }
  return <fieldset className="field-section">
    <legend>{label}</legend>
    {!!catalog.length && <>
      <div className="field">
        <label htmlFor={catalogPicker}>Use saved Home Depot paint</label>
        <select id={catalogPicker} value={selectedPaint?.id ?? ""}
          onChange={(event) => applyCatalogCoat(event.currentTarget.value)}>
          <option value="" disabled>Choose a saved paint product</option>
          {catalog.map(({ id, label, coverage }) => <option key={id} value={id}>
            {label}{coverage !== undefined && ` · ${coverage} sq ft/gal`}
          </option>)}
        </select>
      </div>
      {selectedPaint && <p className="small-note">
        Published coverage {selectedPaint.publishedCoverage}
        {selectedPaint.publishedRecoat && ` · Recoat ${selectedPaint.publishedRecoat}`}
        {selectedPaint.technicalSheetUrl && <> · <a href={selectedPaint.technicalSheetUrl} target="_blank" rel="noreferrer">Technical data sheet</a></>}
      </p>}
      <p className="small-note">Yardwork starts at the low end of a published coverage range and the high end of a recoat range. Enter coverage when the sheet gives a single figure.</p>
    </>}
    <label className="field">{label} product, color and sheen
      <input name={`${name}-product`} value={product} onChange={(event) => setProduct(event.currentTarget.value)} maxLength={120} required />
    </label>
    <div className="two-col">
      <label className="field">{label} coats
        <input name={`${name}-coats`} type="number" min={1} max={12} defaultValue={coat?.coats ?? 1} required />
      </label>
      <label className="field">{label} coverage (sq ft/gal)
        <input name={`${name}-coverage`} type="number" min={1} max={5000} step="any" value={coverage}
          onChange={(event) => setCoverage(event.currentTarget.value)} required />
      </label>
      <label className="field">{label} container size (gal)
        <input name={`${name}-can`} type="number" min={0.03125} max={55} step="any" value={canGallons}
          onChange={(event) => setCanGallons(event.currentTarget.value)} required />
      </label>
      <label className="field">{label} recoat interval (hr)
        <input name={`${name}-recoat`} type="number" min={0} max={720} step="any" value={recoatHours}
          onChange={(event) => setRecoatHours(event.currentTarget.value)} />
      </label>
    </div>
  </fieldset>;
}

function readPaintCoat(fields: FormData, prefix: string) {
  const recoat = fields.get(`${prefix}-recoat`);
  return {
    product: fields.get(`${prefix}-product`),
    coats: Number(fields.get(`${prefix}-coats`)),
    coverage: Number(fields.get(`${prefix}-coverage`)),
    canGallons: Number(fields.get(`${prefix}-can`)),
    ...(recoat ? { recoatHours: Number(recoat) } : {}),
  };
}

function PaintEditor({ project, plan, selected, onCancel, onSave }: {
  project: Project;
  plan?: PaintPlan;
  selected: readonly string[];
  onCancel: () => void;
  onSave: (input: PaintInput, id?: string) => void;
}) {
  const eligible = useMemo(() => project.pieces.filter(canMeasurePaintFaces).map((piece) => ({
    ...piece, label: `${partLabel(project, piece.id)} · ${piece.name}`,
  })), [project]);
  const [kind, setKind] = useState(plan?.surface.kind ?? (eligible.length ? "modeled" : "measured"));
  const savedModel = plan?.surface.kind === "modeled" ? plan.surface : undefined;
  const [partIds, setPartIds] = useState<string[]>(() => {
    const ids = new Set(savedModel?.partIds ?? selected);
    return eligible.filter(({ id }) => ids.has(id)).map(({ id }) => id);
  });
  const [faces, setFaces] = useState<PaintFace[]>(savedModel?.faces ?? []);
  const [query, setQuery] = useState("");
  const [primer, setPrimer] = useState(!!plan?.primer);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof estimatePaint>>();
  const catalogPaint = (project.homeDepotReferences ?? []).flatMap((reference) => {
    const coat = homeDepotPaintCoat(reference);
    return coat ? [coat] : [];
  });
  const modeled = useMemo(() => {
    if (!partIds.length || !faces.length) return null;
    try { return paintSurfaceArea(project, { kind: "modeled", partIds, faces }); } catch { return null; }
  }, [project, partIds, faces]);

  function submit(form: HTMLFormElement, save: boolean) {
    const fields = new FormData(form);
    const parsed = paintInputSchema.safeParse({
      name: fields.get("name"),
      surface: kind === "modeled" ? { kind, partIds, faces } : { kind, gross: Number(fields.get("gross")) },
      excluded: Number(fields.get("excluded")),
      allowance: Number(fields.get("allowance")),
      primer: primer ? readPaintCoat(fields, "primer") : undefined,
      topcoat: readPaintCoat(fields, "topcoat"),
      notes: fields.get("notes"),
    });
    if (!parsed.success) {
      setError((!partIds.length || !faces.length) && kind === "modeled"
        ? "Choose at least one part and one face." : "Check the paint plan measurements and product fields.");
      return;
    }
    try {
      const input = parsed.data;
      setPreview(estimatePaint(input, paintSurfaceArea(project, input.surface)));
      setError("");
      if (save) onSave(input, plan?.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not calculate the paint estimate.");
    }
  }

  return <form onChange={() => { setError(""); setPreview(undefined); }} onSubmit={(event) => {
    event.preventDefault();
    submit(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !== "preview");
  }}>
    <label className="field">Area name<input name="name" defaultValue={plan?.name} maxLength={80} required /></label>
    <label className="field">Area source
      <select value={kind} onChange={(event) => setKind(event.currentTarget.value === "modeled" ? "modeled" : "measured")}>
        <option value="modeled" disabled={!eligible.length}>Selected part faces</option>
        <option value="measured">Field measurement</option>
      </select>
    </label>
    {kind === "modeled" ? <>
      <details className="field-section" open>
        <summary>Parts to paint · {partIds.length} selected</summary>
        <label className="field">Find a part<input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} /></label>
        <ul className="handoff-items" aria-label="Paintable parts">
          {eligible.filter(({ label }) => label.toLowerCase().includes(query.trim().toLowerCase())).map(({ id, label }) => <li key={id}>
            <label className="checkbox-field"><input type="checkbox" checked={partIds.includes(id)} onChange={(event) => {
              const checked = event.currentTarget.checked;
              setPartIds((current) => checked ? [...current, id] : current.filter((item) => item !== id));
            }} />{label}</label>
          </li>)}
        </ul>
      </details>
      <fieldset className="field-section">
        <legend>Part-local faces</legend>
        <div className="two-col">
          {paintFaces.map((face) => <label key={face} className="checkbox-field">
            <input type="checkbox" checked={faces.includes(face)} onChange={(event) => {
              const checked = event.currentTarget.checked;
              setFaces((current) => checked ? [...current, face] : current.filter((item) => item !== face));
            }} />{face === "cut edges" ? "Profile cuts and opening edges" : face}
          </label>)}
        </div>
        <p className="small-note">Faces apply to each selected part. Subtract any covered or masked areas below.</p>
        {modeled !== null && <p>Modeled area · <output>{paintNumber.format(modeled)} sq ft</output></p>}
      </fieldset>
    </> : <label className="field">Measured gross area (sq ft)
      <input name="gross" type="number" min={0.0001} max={1_000_000} step="any"
        defaultValue={plan?.surface.kind === "measured" ? plan.surface.gross : undefined} required />
    </label>}
    <div className="two-col">
      <label className="field">Excluded area (sq ft)
        <input name="excluded" type="number" min={0} max={1_000_000} step="any" defaultValue={plan?.excluded ?? 0} required />
      </label>
      <label className="field">Extra allowance (%)
        <input name="allowance" type="number" min={0} max={100} step="any" defaultValue={plan?.allowance ?? 0} required />
      </label>
    </div>
    <p className="small-note">Use the label coverage for the substrate and application method. Enter 0.25 gal for a quart.</p>
    <label className="checkbox-field"><input type="checkbox" checked={primer} onChange={(event) => setPrimer(event.currentTarget.checked)} />Add a primer</label>
    {primer && <CoatFields label="Primer" coat={plan?.primer} />}
    <CoatFields label="Topcoat" coat={plan?.topcoat} catalog={catalogPaint} />
    <label className="field">Preparation and finish notes
      <textarea name="notes" maxLength={500} defaultValue={plan?.notes} />
    </label>
    {error && <p className="form-error" role="alert">{error}</p>}
    {preview && <p role="status">
      {paintNumber.format(preview.sqFt)} sq ft net.
      {preview.primer && ` Primer ${paintNumber.format(preview.primer.gallons)} gal · ${preview.primer.containers} × ${paintNumber.format(preview.primer.canGallons)} gal.`}
      {` Topcoat ${paintNumber.format(preview.topcoat.gallons)} gal · ${preview.topcoat.containers} × ${paintNumber.format(preview.topcoat.canGallons)} gal.`}
    </p>}
    <div className="inline">
      <button type="submit" value="preview" className="button secondary">Preview paint quantities</button>
      <button type="submit" value="save" className="button primary">Save paint plan</button>
      <button type="button" className="button secondary" onClick={onCancel}>Cancel</button>
    </div>
  </form>;
}

export function PaintingPanel({ project, selected, onSave, onRemove }: {
  project: Project;
  selected: readonly string[];
  onSave: (input: PaintInput, id?: string) => void;
  onRemove: (id: string) => void;
}) {
  const [editor, setEditor] = useState<string | null>(project.paintPlans?.length ? null : "new");
  const plans = project.paintPlans ?? [];
  const editing = plans.find(({ id }) => id === editor);
  const lines = useMemo(() => paintGuideLines(project), [project]);
  return <>
    <h2 id="modal-title">Painting</h2>
    {editor ? <PaintEditor key={editor} project={project} plan={editing} selected={selected}
      onCancel={() => setEditor(null)} onSave={(input, id) => { onSave(input, id); setEditor(null); }} /> : <>
      {!!lines.length && <ul className="handoff-items">{lines.map((line, index) => <li key={index}>{line}</li>)}</ul>}
      {plans.map(({ id, name }) => <div key={id} className="inline">
        <button type="button" className="button secondary" onClick={() => setEditor(id)}>Edit {name}</button>
        <button type="button" className="text-button" onClick={() => onRemove(id)}>Remove {name}</button>
      </div>)}
      <button type="button" className="button primary" onClick={() => setEditor("new")}>Add paint area</button>
    </>}
  </>;
}
