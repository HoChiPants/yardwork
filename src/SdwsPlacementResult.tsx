import { sdwsStrengthReport } from "./sdwsFramingReference";
import {
  sdwsPlacementLabels,
  type SdwsPlacementMode,
  type SdwsPlacementReview,
} from "./sdwsPlacement";

export function SdwsPlacementCase({
  mode,
  onChange,
}: {
  mode: SdwsPlacementMode;
  onChange: (mode: SdwsPlacementMode) => void;
}) {
  return (
    <label className="field">
      SDWS placement case
      <select
        value={mode}
        onChange={(event) => onChange(event.target.value as SdwsPlacementMode)}
      >
        {Object.entries(sdwsPlacementLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SdwsPlacementResult({
  result,
  scope,
}: {
  result: SdwsPlacementReview;
  scope?: string;
}) {
  return (
    <section aria-label="SDWS placement check" aria-live="polite">
      {scope && <p className="small-note">{scope}</p>}
      {result.state === "within" && (
        <p className="small-note">
          <strong>Meets the selected ER-192 placement limits.</strong> Check
          seated depth and loads in the screw plan.
        </p>
      )}
      {result.issues.map((issue) => (
        <p className="form-error" key={issue}>
          {issue}
        </p>
      ))}
      {result.lines.map((line) => (
        <p className="small-note" key={line}>
          {line}
        </p>
      ))}
      <a
        className="small-note"
        href={sdwsStrengthReport.url}
        target="_blank"
        rel="noreferrer"
      >
        ER-192 Tables 26 and 39
      </a>
    </section>
  );
}
