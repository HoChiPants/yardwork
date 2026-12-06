import { AlertCircle, CheckCircle2, ChevronRight, Hammer, Link2, Move3D } from "lucide-react";
import { useMemo, useState } from "react";
import type { ConnectionCoverage } from "./connectionCoverage";
import { electricalMaterialRows, electricalQuantityText } from "./electricalRoughIn";
import type { BomRow, Finding } from "./engine";
import { fastenerPurchaseSummary } from "./fastenerPurchases";
import { formatHvacQuantity, hvacMaterialRows } from "./hvacLayout";
import { material, type Project } from "./model";
import { materialStockDisplayName } from "./materialGroups";
import { purchaseUnitLabel } from "./purchaseUnits";
import { plumbingQuantities } from "./plumbingRoughIn";
import type { supplyRows } from "./supplies";
import { isStructuralFinding } from "./structuralReview";
import { shelfBinsSchema, type ShelfBins } from "./recipeSchemas";
import type { ShelfDimensions } from "./workshopPlanning";

const fitPattern = /^(?:bin-fit-|overlap|collision|envelope-collision|buried|work-zone|outside|stock-|site-clearance|interference|motion-conflict|wall-clearance|hvac-)/;
const binFields = [
  { id: "width", label: "Bin width (in)", min: 0.125, max: 240, step: "any" },
  { id: "height", label: "Bin height (in)", min: 0.125, max: 240, step: "any" },
  { id: "depth", label: "Bin depth (in)", min: 0.125, max: 240, step: "any" },
  { id: "count", label: "Bin count", min: 1, max: 60, step: 1 },
  { id: "clearance", label: "Handling clearance (in)", min: 0, max: 12, step: "any" },
] as const;

function BinFields({ bins }: { bins: ShelfBins }) {
  return <div className="two-col">
    {binFields.map(({ id, label, ...limits }) => <label className="field" key={id}>{label}
      <input required type="number" name={id} defaultValue={bins[id]} {...limits} />
    </label>)}
  </div>;
}

function readBins(values: FormData) {
  return shelfBinsSchema.parse(Object.fromEntries(binFields.map(({ id }) => [id, Number(values.get(id))])));
}

export function BinMeasurements({ name, bins, onPreview }: { name: string; bins: ShelfBins; onPreview: (input: ShelfBins) => void }) {
  return <details className="field-section">
    <summary>Edit bin measurements · {name}</summary>
    <form onSubmit={(event) => {
      event.preventDefault();
      onPreview(readBins(new FormData(event.currentTarget)));
    }}>
      <BinFields bins={bins} />
      <button type="submit" className="button primary full">Preview bin changes</button>
    </form>
  </details>;
}

export function MeasuredShelfForm({ initial, onPreview }: {
  initial?: { name: string; dimensions: ShelfDimensions; bins: ShelfBins };
  onPreview: (dimensions: ShelfDimensions, bins: ShelfBins) => void;
}) {
  const [error, setError] = useState("");
  const shelf = initial?.dimensions ?? { width: 48, height: 60, depth: undefined };
  return <form className="measured-shelf-form" onSubmit={(event) => {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    const depth = data.get("shelf-depth");
    try {
      onPreview({
        width: Number(data.get("shelf-width")),
        height: Number(data.get("shelf-height")),
        depth: depth ? Number(depth) : undefined,
      }, initial?.bins ?? readBins(data));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not preview the shelf. Check the measurements and try again.");
    }
  }}>
    <h2 id="modal-title">{initial ? "Shelf dimensions" : "Start a measured shelf"}</h2>
    {initial ? <p>{initial.name}</p> : <p>Replace the example sizes with your measurements. Depth is calculated from the bins.</p>}
    <div className="two-col">
      <label className="field">Shelf width (in)
        <input required type="number" name="shelf-width" min={0.125} max={240} step="any" defaultValue={shelf.width} />
      </label>
      <label className="field">Shelf height (in)
        <input required type="number" name="shelf-height" min={0.125} max={240} step="any" defaultValue={shelf.height} />
      </label>
      {initial && <label className="field">Shelf depth (in)
        <input required type="number" name="shelf-depth" min={0.125} max={240} step="any" defaultValue={shelf.depth} />
      </label>}
    </div>
    {!initial && <fieldset className="measured-shelf-bins">
      <legend>Storage bins</legend>
      <BinFields bins={{ width: 16, height: 12, depth: 12, count: 4, clearance: 1 }} />
    </fieldset>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <button type="submit" className="button primary full">{initial ? "Preview shelf changes" : "Preview shelf"}</button>
  </form>;
}

export function WorkshopChecks({ findings, coverage, preview, onFinding, onConnections, onRepair }: {
  findings: readonly Finding[];
  coverage: ConnectionCoverage;
  preview: boolean;
  onFinding: (finding: Finding) => void;
  onConnections: () => void;
  onRepair?: () => void;
}) {
  const { activeParts, noCurrentIntentParts, pendingIntents, excludedIntents } = coverage.summary;
  const fit = findings.filter(({ severity, id }) => severity !== "info" && fitPattern.test(id));
  const binLayouts = findings.filter(({ id }) => id.startsWith("bin-fit-"));
  const support = findings.filter(isStructuralFinding);
  if (!activeParts) return <section className="workshop-overview">
    <h2>Build checks</h2><p>Fit, support and fastening checks appear as you add parts.</p>
  </section>;
  const suggested = coverage.intents.filter(({ kind, sourceState, explicitLocationCount }) =>
    kind === "wood-fastener" && sourceState === "needs-measurements" && explicitLocationCount > 0).length;
  const fastening = activeParts === 1 && !coverage.intents.length ? "Single part with no assembly joints."
    : excludedIntents > 0 ? `${excludedIntents} connections need repair.`
    : noCurrentIntentParts > 0 ? `${noCurrentIntentParts} parts need a connection plan.`
    : suggested > 0 ? `${suggested} screw paths marked. Confirm the hardware and pilot setup.`
    : pendingIntents > 0 ? `${pendingIntents} connections need review.` : "All parts have a recorded connection.";
  const cards = [
    { title: "Fit", icon: Move3D, issues: fit, text: fit.length ? `Check ${fit.length} fit ${fit.length === 1 ? "issue" : "issues"}.` : "The model shows no fit issues." },
    { title: "Support", icon: Hammer, issues: support, text: support.length ? "Check the support and bracing below." : "The model shows no gaps in support." },
  ];
  return <section className="workshop-overview" aria-label="Build checks">
    <h2>{preview ? "Preview checks" : "Build checks"}</h2>
    {onRepair && <button type="button" className="button primary full" onClick={onRepair}>Preview shelf supports and screws</button>}
    {binLayouts.map(({ id, detail }) => <p key={id}>{detail}</p>)}
    {cards.map(({ title, icon: Icon, issues, text }) => <article className="workshop-check-card" key={title}>
      <header><Icon size={16} /><strong>{title}</strong>
        {issues.length ? <AlertCircle size={16} className="check-needs-attention" /> : <CheckCircle2 size={16} className="check-clear" />}
      </header>
      <p>{text}</p>
      {issues.slice(0, 2).map((finding) => <div key={finding.id}>
        {preview ? <small>{finding.title}</small> : <button type="button" className="workshop-check-link" onClick={() => onFinding(finding)}>
          {finding.title}<ChevronRight size={13}/>
        </button>}
        {finding.id.startsWith("support-bin-") && <small>{finding.detail}</small>}
      </div>)}
    </article>)}
    <article className="workshop-check-card">
      <header><Link2 size={16} /><strong>Fastening</strong>
        {activeParts > 1 && noCurrentIntentParts || pendingIntents || excludedIntents || suggested
          ? <AlertCircle size={16} className="check-needs-attention" /> : <CheckCircle2 size={16} className="check-clear" />}
      </header>
      <p>{fastening}</p>
      {!preview && (activeParts > 1 || !!coverage.intents.length) && <button type="button" className="workshop-check-link" onClick={onConnections}>
        Review connections<ChevronRight size={13}/>
      </button>}
    </article>
    <p>Checks use the model geometry. Confirm joint strength, bracing and anchoring before loading the build.</p>
  </section>;
}

export function WorkshopMaterialList({ project, rows, supplies, onRoughIn, onAddFastenerPacks, onReviewFasteners }: {
  project: Project;
  rows: readonly BomRow[];
  supplies: ReturnType<typeof supplyRows>;
  onRoughIn?: () => void;
  onAddFastenerPacks?: (productId: string) => void;
  onReviewFasteners?: () => void;
}) {
  const items = rows.filter(({ quantity }) => quantity > 0).map(({ id, quantity }) => ({
    id, name: materialStockDisplayName(id), quantity, unit: purchaseUnitLabel(material(id).unit, quantity),
  }));
  const fastening = useMemo(() => project.fastenerPlans.length ? fastenerPurchaseSummary(project) : undefined, [project]);
  const screws = fastening?.products.filter(({ plannedScrews, excludedLocations }) => plannedScrews || excludedLocations) ?? [];
  const plannedProductIds = new Set<string>(screws.map(({ productId }) => productId));
  const hvac = useMemo(() => hvacMaterialRows(project), [project]);
  const electrical = useMemo(() => electricalMaterialRows(project), [project]);
  const drainQuantities = useMemo(() => plumbingQuantities(project), [project]);
  return <section className="workshop-overview" aria-label="Material list">
    <h2>Material list</h2>
    {!items.length && !supplies.length && !screws.length && !hvac.length && !drainQuantities.length ? <p>Materials appear here as you build.</p>
      : <table className="workshop-quantity-table"><thead><tr><th scope="col">Item</th><th scope="col">Quantity</th></tr></thead>
        <tbody>
          {items.map(({ id, name, quantity, unit }) => <tr key={id}><td>{name}</td><td>{quantity} {unit}</td></tr>)}
          {supplies.filter(({ isTool, quantity, productId }) => !isTool && quantity > 0 && !plannedProductIds.has(productId)).map(({ productId, name, quantity, purchaseUnit }) =>
            <tr key={productId}><td>{name}</td><td>{quantity} {purchaseUnit}</td></tr>)}
          {hvac.map((row) => <tr key={`hvac-${row.label}`}><td>{row.label}</td><td>{formatHvacQuantity(row)}</td></tr>)}
          {drainQuantities.map(({ name, quantity, unit, note }, index) => <tr key={`drain-${index}`}>
            <td>{name}<small>{note}</small></td><td>{Number(quantity.toFixed(3))} {unit}</td>
          </tr>)}
          {screws.map(({ productId, productName, plannedScrews, excludedLocations, requiredPacks, selectedPacks, canAddMissing, shortfallPacks }) =>
            <tr key={`${productId}-planned`}><td>{productName.split(" · ")[0]}
              <small>{requiredPacks} {requiredPacks === 1 ? "pack" : "packs"} needed · {selectedPacks} selected</small>
              {canAddMissing && onAddFastenerPacks && <button type="button" className="text-button"
                onClick={() => onAddFastenerPacks(productId)}>
                Add {shortfallPacks} {shortfallPacks === 1 ? "pack" : "packs"} to shopping list
              </button>}</td>
              <td>{plannedScrews} planned screws{excludedLocations > 0 && <small>{excludedLocations} locations excluded</small>}</td></tr>)}
          {!!fastening?.filledLocations && <tr><td>Compatible wood filler</td>
            <td>For {fastening.filledLocations} recessed heads<small>Amount to confirm</small></td></tr>}
          {electrical.map((row) => <tr key={`electrical:${row.unit}:${row.name}`}>
            <td>{row.name}<small>{row.detail}</small></td>
            <td>{electricalQuantityText(row)}</td>
          </tr>)}
        </tbody></table>}
    {screws.length > 0 && onReviewFasteners && <button type="button" className="workshop-check-link" onClick={onReviewFasteners}>
      Review screw locations and pilot holes<ChevronRight size={13}/>
    </button>}
    {!!electrical.length && onRoughIn && <button type="button" className="workshop-check-link" onClick={onRoughIn}>
      Review electrical layout<ChevronRight size={13}/>
    </button>}
  </section>;
}
