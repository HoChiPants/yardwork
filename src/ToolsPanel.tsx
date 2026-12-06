import { useState } from "react";
import { CheckCircle2, Circle, ExternalLink, Plus } from "lucide-react";
import type { Project } from "./model";
import { referenceOffersForProduct } from "./retailerCatalog";
import { guideStepsForTools, selectedToolsForProject, type ToolProject } from "./toolGuide";
import { toolChecklist } from "./tools";
import { addSupply, supplyProducts } from "./supplies";
import type { ToolCapability } from "./toolCapabilities";
import { ownedToolNames, toolOnHand, type WorkshopTools } from "./workshopTools";

export function ToolsPanel({ project, onChange, owned, onSetOperationOwned, onOpenOwnedTools }: {
  project: Project;
  onChange?: (project: Project) => void;
  owned: WorkshopTools;
  onSetOperationOwned: (operation: ToolCapability, have: boolean) => void;
  onOpenOwnedTools: () => void;
}) {
  const [purchaseError, setPurchaseError] = useState("");
  const selected = selectedToolsForProject(project as ToolProject);
  const checklist = toolChecklist(project, selected.tools);
  const products = supplyProducts("home-depot", "tools");
  const purchases = new Set(project.supplies.map(({ productId }) => productId));
  const ownedRequired = checklist.requirements.filter(({ capability, necessity }) => necessity === "required" && toolOnHand(owned, capability)).length;
  const toolSteps = guideStepsForTools(project, checklist.requirements);
  const title = onChange ? "Tools for this build" : "Tools for this proposal";
  function recordTool(productId: string, checked: boolean) {
    onChange?.({
      ...project,
      toolSelections: [
        ...project.toolSelections.filter((selection) => selection.productId !== productId),
        ...(checked ? [{ productId, checkedAt: new Date().toISOString() }] : []),
      ],
    });
  }
  function addToList(productId: string) {
    setPurchaseError("");
    try {
      onChange?.(addSupply(project, productId, 1));
    } catch (error) {
      setPurchaseError(error instanceof Error ? error.message : "The tool could not be added.");
    }
  }
  return <section className="workshop-overview" aria-label={title}>
    <h2>{title}</h2>
    <button type="button" className="text-button" onClick={onOpenOwnedTools}>Manage tools you own</button>
    {purchaseError && <p className="form-error" role="alert">{purchaseError}</p>}
    {!checklist.requirements.length ? <p>Add parts to see the tools you’ll need.</p> : <>
      <p>{checklist.coverage.supportedRequired} of {checklist.coverage.required} required operations have a reviewed tool.</p>
      <p>{ownedRequired} of {checklist.coverage.required} required operations have a tool in this workshop.</p>
      {checklist.requirements.map((row) => {
        const options = products.filter(({ capabilities }) => capabilities.includes(row.capability));
        const ready = row.status === "supported";
        const namedTools = ownedToolNames(owned, row.capability);
        const markedOwned = owned.operations.includes(row.capability);
        const have = namedTools.length > 0 || markedOwned;
        const neededAt = toolSteps.get(row.capability) ?? [];
        return <details className="workshop-check-card workshop-tool" key={row.capability}>
          <summary>
            {ready ? <CheckCircle2 size={16} className="check-clear" /> : <Circle size={16} />}
            <strong>{row.name}</strong>
            <small>{have ? "Owned" : row.necessity === "required" ? "Needed" : "If required"}</small>
          </summary>
          <div className="workshop-tool-detail">
            {namedTools.length > 0 ? <p>{namedTools.join(", ")} on hand.</p> : <label>
              <input type="checkbox" checked={markedOwned} aria-label={`I own a tool for ${row.name}`}
                onChange={(event) => onSetOperationOwned(row.capability, event.target.checked)} /> I have a tool for this operation
            </label>}
            {neededAt.length > 0 && <p>Used in {neededAt.map(({ title }) => title).join(", ")}.</p>}
            {row.condition && <p>{row.condition}</p>}
            {row.sources.slice(0, 2).map((source, index) => <p key={index}>{source.reason}</p>)}
            <p>{row.review}</p>
            {onChange && options.map((product) => {
              const offer = referenceOffersForProduct(product).find(({ retailer }) => retailer === "home-depot");
              if (!offer) return null;
              return <div className="workshop-tool-option" key={product.id}>
                <a href={offer.url} target="_blank" rel="noreferrer">{product.name} <ExternalLink size={12} /></a>
                <label>
                  <input type="checkbox" checked={project.toolSelections.some(({ productId }) => productId === product.id)}
                    aria-label={`Reviewed ${product.manufacturerPartNumber ?? product.name}`}
                    onChange={(event) => recordTool(product.id, event.target.checked)} />
                  Reviewed
                </label>
                {purchases.has(product.id) ? <small>On shopping list</small> : <button type="button" className="text-button"
                  aria-label={`Add ${product.manufacturerPartNumber ?? product.name} to shopping list for ${row.name}`}
                  onClick={() => addToList(product.id)}><Plus size={13} /> Add to list</button>}
              </div>;
            })}
            {row.referenceUrls.filter((url) => !url.includes("lowes.com")).map((url) =>
              <a key={url} href={url} target="_blank" rel="noreferrer">Operation reference <ExternalLink size={12} /></a>)}
          </div>
        </details>;
      })}
    </>}
    {selected.warnings.length > 0 && <details className="workshop-advanced"><summary>Saved tool notes</summary>
      <ul>{selected.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
    </details>}
  </section>;
}
