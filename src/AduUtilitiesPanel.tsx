import { useState } from "react";
import { aduUtilityBasisLabels, aduUtilityIds, aduUtilityLabels, aduUtilityScope, blankAduUtilities, reviewAduUtilities } from "./aduUtilities";
import { aduUtilityBasis, type AduUtilities, type AduUtilityId } from "./aduUtilitiesSchema";
import type { V3 } from "./model";

type UtilityReview = ReturnType<typeof reviewAduUtilities>;
const numericInputs = {
  power: [
    ["availableAmps", "Available capacity (A)"],
    ["designAmps", "Calculated design load (A)"],
  ],
  water: [
    ["pipeSize", "Nominal service size (in)"],
    ["designFlowGpm", "Design flow (gpm)"],
    ["residualPsi", "Residual pressure at design flow (psi)"],
    ["minimumPsi", "Required pressure at this point (psi)"],
  ],
  sewer: [
    ["pipeSize", "Nominal connection size (in)"],
    ["startInvert", "Upstream design invert (in)"],
    ["horizontalFeet", "Developed horizontal run (ft)"],
    ["designSlope", "Required design slope (in/ft)"],
  ],
} as const;
const basisNote = {
  power: "Use capacity and calculated load at the same service or feeder, including any existing demand the calculation must carry. Record the utility or electrician’s source.",
  water: "Use pressure at the required flow and the design minimum for the same point. Record shutoff, meter or service information in the source if available.",
  sewer: "Enter the outlet Y at the inside bottom of the pipe. Use the same datum for the upstream invert and enter the developed horizontal route length. Review grade along the full route.",
};

export function AduUtilitiesPanel({ utilities, review, onSave, onShow }: {
  utilities?: AduUtilities;
  review: UtilityReview;
  onSave: (utilities: AduUtilities) => void;
  onShow: (id: AduUtilityId) => void;
}) {
  const [error, setError] = useState("");
  const setup = utilities ?? blankAduUtilities();
  return <section aria-label="ADU utility connections">
    <h3>Building utility connections</h3>
    <p>{aduUtilityScope}</p>
    {!utilities && <button type="button" className="button secondary" onClick={() => onSave(blankAduUtilities("assumed"))}>Assume power, water and sewer</button>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {aduUtilityIds.map((id, index) => {
      const row = review.rows[index];
      const item = setup[id];
      const savedNumbers = new Map(Object.entries(item).filter((entry): entry is [string, number] => typeof entry[1] === "number"));
      return <details className="field-section" key={id} open={index === 0 || undefined}>
        <summary>{row.description}</summary>
        <p className="small-note">{basisNote[id]}</p>
        <p>{row.location}</p>
        {row.check && <p role={row.check.shortfall ? "alert" : undefined}>{row.check.detail}</p>}
        {item.point && <button type="button" className="text-button" onClick={() => onShow(id)}>Show {aduUtilityLabels[id].toLowerCase()} in Rough-in</button>}
        <form key={JSON.stringify(item)} onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const number = (key: string) => {
            const value = String(data.get(key) ?? "").trim();
            return value ? Number(value) : undefined;
          };
          const coordinates = [number("X"), number("Y"), number("Z")];
          if (coordinates.some((value) => value !== undefined) && coordinates.some((value) => value === undefined)) {
            setError(`${aduUtilityLabels[id]} · Enter X, Y and Z together.`);
            return;
          }
          setError("");
          onSave({ ...setup, [id]: {
            basis: aduUtilityBasis.parse(data.get("basis")), reference: String(data.get("reference")),
            point: coordinates[0] === undefined ? undefined : coordinates as V3,
            ...Object.fromEntries(numericInputs[id].map(([name]) => [name, number(name)])),
          } });
        }}>
          <label className="field">Connection basis
            <select name="basis" defaultValue={item.basis}>
              {aduUtilityBasis.options.map((basis) => <option key={basis} value={basis}>{aduUtilityBasisLabels[basis]}</option>)}
            </select>
          </label>
          <fieldset className="field">
            <legend>{id === "sewer" ? "Outlet invert (workspace inches)" : "Building connection (workspace inches)"}</legend>
            <div className="rough-in-coordinate">
              {(["X", "Y", "Z"] as const).map((axis, axisIndex) => <label key={axis}>{axis} (in)
                <input type="number" name={axis} step="any" min={-12000} max={12000} defaultValue={item.point?.[axisIndex]} />
              </label>)}
            </div>
          </fieldset>
          {numericInputs[id].map(([name, label]) => <label className="field" key={name}>{label}
            <input type="number" name={name} step="any" min={name === "startInvert" ? -12000 : 0}
              defaultValue={savedNumbers.get(name)} />
          </label>)}
          <label className="field">Source or notes
            <textarea name="reference" rows={2} maxLength={500} defaultValue={item.reference} />
          </label>
          <button type="submit" className="button primary">Save {aduUtilityLabels[id].toLowerCase()}</button>
        </form>
      </details>;
    })}
  </section>;
}

export function AduUtilitySummary({ review }: { review: UtilityReview }) {
  return <ul>{review.rows.map(({ id, description, location, values, reference, check }) => <li key={id} style={{ overflowWrap: "anywhere" }}>
    <strong>{description}</strong> · {location}{values && <> · {values}</>}{reference && <> · {reference}</>}
    {check && <p>{check.detail}</p>}
  </li>)}</ul>;
}
