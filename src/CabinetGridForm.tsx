import { useState } from "react";
import { cabinetCellKey, cabinetFrontAt, cabinetFronts, type CabinetFront, type CabinetGridInput } from "./cabinetGrid";

export function CabinetGridForm({ initial, onPreview }: {
  initial: CabinetGridInput;
  onPreview: (input: CabinetGridInput) => void;
}) {
  const [input, setInput] = useState(initial);
  const [error, setError] = useState("");
  return <form className="cabinet-grid-form" aria-label="Cabinet grid" onSubmit={(event) => {
    event.preventDefault();
    setError("");
    try {
      onPreview(input);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Check the cabinet size and try again.");
    }
  }}>
    <div className="cabinet-grid-counts">
      {(["columns", "rows"] as const).map((key) => <label key={key}>
        {key === "columns" ? "Columns" : "Rows"}
        <select value={input[key]} onChange={(event) => setInput({ ...input, [key]: Number(event.target.value) })}>
          {Array.from({ length: key === "columns" ? 3 : 4 }, (_, index) => <option key={index}>{index + 1}</option>)}
        </select>
      </label>)}
    </div>
    <fieldset>
      <legend>Each cabinet (inches)</legend>
      <div className="cabinet-grid-sizes">
        {(["width", "height", "depth"] as const).map((key) => <label key={key}>
          {key[0].toUpperCase() + key.slice(1)}
          <input type="number" required min={8} max={48} step="any" value={Number.isNaN(input[key]) ? "" : input[key]}
            onChange={(event) => setInput({ ...input, [key]: event.target.valueAsNumber })} />
        </label>)}
      </div>
    </fieldset>
    <fieldset>
      <legend>Fronts, from top to bottom</legend>
      {Array.from({ length: input.rows }, (_, row) => <fieldset key={row}>
        <legend>Row {row + 1}</legend>
        <div className="cabinet-grid-fronts">
          {Array.from({ length: input.columns }, (_, column) => <label key={column}>
            Cabinet {row + 1}.{column + 1}
            <select value={cabinetFrontAt(input, row, column)} onChange={(event) => setInput({
              ...input, fronts: { ...input.fronts, [cabinetCellKey(row, column)]: event.target.value as CabinetFront },
            })}>
              {Object.entries(cabinetFronts).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>)}
        </div>
      </fieldset>)}
    </fieldset>
    <output>{input.columns * input.width || "–"} in wide × {input.rows * input.height || "–"} in tall</output>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button primary" type="submit">Preview cabinets</button>
  </form>;
}
