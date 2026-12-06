import { useState } from "react";
import { screwRowPatternLabels, type compareFastenerContactRows, type FastenerContactRowPreview, type ScrewRowPattern } from "./fastenerContactRow";
import { LengthInput } from "./LengthInput";
import { formatPreciseInches, formatStockLength } from "./measurement";
import { sdwsReceiverDistanceCases } from "./sdwsFramingReference";
import type { SdwsPlacementMode } from "./sdwsPlacement";
import { SdwsPlacementCase, SdwsPlacementResult } from "./SdwsPlacementResult";

export function FastenerContactRowFields({
  initiallyOpen,
  initialPattern = "single",
  comparisonRequested,
  productId,
  preview,
  alternatives,
  onPreview,
  onCompare,
  onClear,
  onUse,
  onInspect,
}: {
  initiallyOpen?: boolean;
  initialPattern?: ScrewRowPattern;
  comparisonRequested?: boolean;
  productId: string;
  preview: FastenerContactRowPreview | null;
  alternatives?: ReturnType<typeof compareFastenerContactRows>;
  onPreview: (
    inputs: Parameters<
      typeof import("./fastenerContactRow").previewFastenerContactRow
    >[3],
  ) => void;
  onCompare: (inputs: Parameters<typeof compareFastenerContactRows>[3]) => void;
  onClear: () => void;
  onUse: () => void;
  onInspect?: () => void;
}) {
  const [pattern, setPattern] = useState(initialPattern);
  const [count, setCount] = useState(initialPattern !== "single" || comparisonRequested ? 4 : 2);
  const [endInset, setEndInset] = useState(NaN);
  const [beforeFloorPlacement, setBeforeFloorPlacement] = useState(false);
  const [placement, setPlacement] = useState<SdwsPlacementMode>("all");
  const [autoFit, setAutoFit] = useState(!!comparisonRequested);
  const supportsPlacement = sdwsReceiverDistanceCases(productId).length > 0;
  const paired = pattern !== "single";
  const minimum = pattern === "aligned" ? 4 : paired ? 3 : supportsPlacement && autoFit ? 1 : 2;
  const fitToReport = supportsPlacement && (autoFit || paired);
  const inputs = { count, endInset, beforeFloorPlacement, placement, fitToReport, pattern };
  return (
    <details
      className="field-section fastener-contact-row"
      open={initiallyOpen}
    >
      <summary>Lay out a row along the joint</summary>
      {(supportsPlacement || paired) && <label className="field">
        Screw row pattern
        <select value={pattern} onChange={(event) => {
          const next = event.target.value as typeof pattern;
          setPattern(next);
          if (next !== "single" && count < 4) setCount(4);
          onClear();
        }}>
          {Object.entries(screwRowPatternLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
      {(paired || comparisonRequested) && !supportsPlacement && <p className="small-note">Choose an evaluated SDWS framing screw to compare fitted row layouts.</p>}
      <label className="field">
        {paired ? "Total marks in both rows" : "Number of row marks"}
        <input
          type="number"
          min={minimum}
          max={100}
          step={1}
          value={Number.isFinite(count) ? count : ""}
          onChange={(event) => {
            setCount(event.target.valueAsNumber);
            onClear();
          }}
        />
      </label>
      {supportsPlacement && (
        <>
          <SdwsPlacementCase
            mode={placement}
            onChange={(mode) => {
              setPlacement(mode);
              onClear();
            }}
          />
          {!paired && <label className="field checkbox">
            <input
              type="checkbox"
              checked={autoFit}
              onChange={(event) => {
                setAutoFit(event.target.checked);
                onClear();
              }}
            />
            Fit to ER-192 placement limits
          </label>}
        </>
      )}
      {!paired && !fitToReport && (
        <LengthInput
          label="Inset from each contact end"
          value={endInset}
          min={0.001}
          max={12000}
          onChange={(value) => {
            setEndInset(value);
            onClear();
          }}
        />
      )}
      <label className="field">
        Entry access
        <select
          value={beforeFloorPlacement ? "before" : "in-place"}
          onChange={(event) => {
            setBeforeFloorPlacement(event.target.value === "before");
            onClear();
          }}
        >
          <option value="in-place">In the modeled position</option>
          <option value="before">Before setting the assembly down</option>
        </select>
      </label>
      <button
        className="button secondary full"
        type="button"
        disabled={paired && !supportsPlacement}
        onClick={() => onPreview(inputs)}
      >
        {paired ? `Preview ${pattern} rows` : "Preview screw row"}
      </button>
      {supportsPlacement && <button className="button secondary full" type="button" onClick={() => onCompare(inputs)}>
        Compare fitted screw layouts
      </button>}
      {alternatives && <section aria-label="Fitted screw layout comparison" aria-live="polite">
        <p className="small-note">{count} marks under the selected ER-192 placement case. Strength still depends on the documented loads and installed joint.</p>
        <ul>
          {alternatives.map(({ pattern: alternative, preview: candidate, issue }) => <li key={alternative}>
            <strong>{screwRowPatternLabels[alternative]}</strong>
            {candidate ? <>
              <p className="small-note">{count === 1 ? "One centered mark" : `Fits all ${count} marks`} · {candidate.fitted?.maxCount} maximum by spacing
                {count > 1 && ` · ${formatPreciseInches(candidate.rowSpacing)} within each row`}
                {candidate.rowSeparation !== undefined && ` · ${formatPreciseInches(candidate.rowSeparation)} between rows`}
                {candidate.placementReview?.lateralRowFactor !== undefined && ` · ${candidate.placementReview.lateralRowFactor} lateral spacing factor`}.</p>
              <button className="text-button" type="button" onClick={() => {
                setPattern(alternative);
                setAutoFit(true);
                onPreview({ ...inputs, pattern: alternative, fitToReport: true });
              }}>Preview {screwRowPatternLabels[alternative].toLowerCase()}</button>
            </> : <p className="small-note">{issue}</p>}
          </li>)}
        </ul>
      </section>}
      {preview && (
        <section
          className="fastener-strip-preview"
          aria-label="Screw row preview"
          aria-live="polite"
        >
          <p className="small-note">
            {preview.plan.locations.length} entry marks ·{" "}
            {formatStockLength(preview.length)} contact length ·{" "}
            {formatStockLength(preview.width)} contact width ·{" "}
            {preview.rowSeparation !== undefined
              ? `${formatPreciseInches(preview.rowSpacing)} within each row · ${formatPreciseInches(preview.rowSeparation)} between rows.${preview.pattern === "staggered" ? ` ${formatPreciseInches(preview.spacing)} alternating offset along the joint.` : ""}`
              : preview.plan.locations.length === 1 ? "Centered on the fitted interval."
                : `${(preview.fitted ? formatPreciseInches : formatStockLength)(preview.spacing)} on center.`}{" "}
            {preview.floorAccess &&
              "Plan to drive these screws before setting the assembly down."}
          </p>
          {preview.fitted && (
            <p className="small-note">
              {formatPreciseInches(preview.fitted.startInset)} start inset ·{" "}
              {formatPreciseInches(preview.fitted.endInset)} end inset ·{" "}
              {preview.fitted.maxCount} marks fit this placement case.
            </p>
          )}
          {preview.placementReview && (
            <SdwsPlacementResult result={preview.placementReview} />
          )}
          <p className="small-note">
            Screw and pilot depths still need measurements. Check actual
            spacing, access and the fastening method.
          </p>
          <div className="button-row">
            <button className="button primary" type="button" onClick={onUse}>
              {preview.pattern === "single" ? "Use screw row" : `Use ${preview.pattern} rows`}
            </button>
            {onInspect && (
              <button className="text-button" type="button" onClick={onInspect}>
                View row in 3D
              </button>
            )}
            <button className="text-button" type="button" onClick={onClear}>
              Cancel row preview
            </button>
          </div>
        </section>
      )}
    </details>
  );
}
