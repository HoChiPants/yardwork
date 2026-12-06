import { useState } from "react";
import { Plus } from "lucide-react";
import { uid } from "./model";
import { toolCapabilities, type ToolCapability } from "./toolCapabilities";
import { toolOperationName } from "./tools";
import { workshopToolTypes, type WorkshopTool, type WorkshopTools } from "./workshopTools";

const newTool = { id: "", name: "", capabilities: [] } satisfies WorkshopTool;

export function OwnedToolsSettings({ inventory, onChange, onDone }: {
  inventory: WorkshopTools;
  onChange: (update: (inventory: WorkshopTools) => WorkshopTools) => boolean;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<WorkshopTool>(newTool);
  const [type, setType] = useState("");
  const editing = Boolean(draft.id);
  function reset() {
    setDraft(newTool);
    setType("");
  }
  function toggle(capability: ToolCapability, checked: boolean) {
    setDraft((tool) => ({ ...tool, capabilities: checked
      ? [...tool.capabilities, capability] : tool.capabilities.filter((id) => id !== capability) }));
  }
  return <>
    <h2 id="modal-title">Tools you own</h2>
    <p>Your tools are saved in this browser and used across all your builds.</p>
    {inventory.tools.length > 0 && <ul className="owned-tool-list" aria-label="Saved tools">
      {inventory.tools.map((tool) => <li key={tool.id}>
        <strong>{tool.name}</strong>
        <button type="button" className="text-button" aria-label={`Edit ${tool.name}`} onClick={() => setDraft(tool)}>Edit</button>
        <button type="button" className="text-button" aria-label={`Remove ${tool.name}`} onClick={() => {
          if (onChange((current) => ({ ...current, tools: current.tools.filter(({ id }) => id !== tool.id) })) && draft.id === tool.id) reset();
        }}>Remove</button>
      </li>)}
    </ul>}
    {inventory.operations.length > 0 && <details className="workshop-advanced">
      <summary>Operations with an unnamed tool</summary>
      <ul className="owned-tool-list">
        {inventory.operations.map((id) => <li key={id}>
          <span>{toolOperationName(id)}</span>
          <button type="button" className="text-button" aria-label={`Clear ownership for ${toolOperationName(id)}`}
            onClick={() => onChange((current) => ({ ...current, operations: current.operations.filter((operation) => operation !== id) }))}>Clear</button>
        </li>)}
      </ul>
    </details>}
    <form className="owned-tool-form" aria-label={editing ? "Edit owned tool" : "Add owned tool"} onSubmit={(event) => {
      event.preventDefault();
      if (!draft.name.trim() || !draft.capabilities.length) return;
      const tool = { ...draft, id: draft.id || uid(), name: draft.name.trim() };
      if (onChange((current) => ({ ...current, tools: editing
        ? current.tools.map((saved) => saved.id === tool.id ? tool : saved) : [...current.tools, tool] }))) reset();
    }}>
      {!editing && <label className="field">Tool type
        <select value={type} onChange={(event) => {
          const choice = event.target.value;
          setType(choice);
          setDraft({ ...newTool, name: choice === "custom" ? "" : choice, capabilities: [...(workshopToolTypes[choice] ?? [])] });
        }}>
          <option value="">Choose a tool type</option>
          {Object.keys(workshopToolTypes).map((name) => <option key={name}>{name}</option>)}
          <option value="custom">Other tool</option>
        </select>
      </label>}
      {(type || editing) && <>
        <label className="field">Tool name
          <input value={draft.name} maxLength={100} required placeholder="e.g. Makita circular saw"
            onChange={(event) => setDraft((tool) => ({ ...tool, name: event.target.value }))} />
        </label>
        <details className="workshop-advanced owned-tool-operations" key={draft.id || type} open={editing || type === "custom"}>
          <summary>Supported operations ({draft.capabilities.length})</summary>
          <div role="group" aria-label="Supported operations">
            {toolCapabilities.map((id) => <label key={id}>
              <input type="checkbox" checked={draft.capabilities.includes(id)} onChange={(event) => toggle(id, event.target.checked)} />
              {toolOperationName(id)}
            </label>)}
          </div>
        </details>
        <div className="project-library-actions">
          <button type="submit" className="button primary" disabled={!draft.name.trim() || !draft.capabilities.length}>
            {!editing && <Plus size={15} />}{editing ? "Save tool" : "Add tool"}
          </button>
          <button type="button" className="button secondary" onClick={reset}>Cancel {editing ? "edit" : "add"}</button>
        </div>
      </>}
    </form>
    <button type="button" className="button secondary full" onClick={onDone}>Done</button>
  </>;
}
