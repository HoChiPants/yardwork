import { useState } from "react";
import { braceBoltLayoutLines, braceBoltLayouts, braceBoltLayoutScope, braceBoltLayoutSource, supportBoltLayoutScope, type BoltSupport } from "./braceBoltLayout";
import { boltGroupActionScope, boltGroupActionSource } from "./boltGroupAction";
import { BoltYieldFields, boltYieldFieldsFrom, boltYieldForm, type BoltYieldForm } from "./BoltYieldFields";
import { boltYieldSource } from "./boltYield";
import { SteelTensionPlateFields, steelPlateFieldsFrom, steelPlateForm } from "./SteelTensionPlateFields";
import { steelTensionPlateSource } from "./steelTensionPlate";
import { beamBracingEffectLines, beamBracingEffects, floorBeamBracingLines, floorBeamBracingScope, floorBeamBracingSource,
  reviewFloorBeamBracing, saveFloorBeamBracing } from "./floorBeamBracing";
import { beamDiagonalAction, beamDiagonalActionLine, beamDiagonalCompression, beamDiagonalCompressionLines, beamDiagonalCompressionScope,
  beamDiagonalCompressionSource, beamDiagonalScope, beamDiagonalSource, beamDiagonalTension, beamDiagonalTensionLines,
  beamDiagonalTensionScope, beamDiagonalTensionSource } from "./floorBeamDiagonals";
import type { FloorPostReview } from "./floorPostChecks";
import type { FloorPostConnectionReview } from "./floorPostConnections";
import { floorPostLateralReviews } from "./floorPostLateral";
import { beamBracingInputSchema, beamDiagonalCompressionSchema, beamDiagonalTensionSchema, braceBoltLayoutsSchema,
  type BeamBracingInput, type BeamBracingLayout, type BeamDiagonalInput, type BeamDiagonalTensionInput, type BoltGroupActionInput, type BraceBoltLayoutInput,
  type PinSupportBoltLayoutInput } from "./floorPostLateralSchema";
import { reviewUpperPostRestraint } from "./floorUpperPostRestraint";
import type { Project } from "./model";

const stations = [["nearIn", "Near restraint station (in)"], ["farIn", "Far restraint station (in)"]] as const;
const details = [["nearDetail", "Near restraint detail"], ["farDetail", "Far restraint detail"]] as const;
const ratios = [["beamRatio", "Beam demand-to-capacity"], ["nearRatio", "Near restraint demand-to-capacity"],
  ["farRatio", "Far restraint demand-to-capacity"]] as const;
const fields = [...stations, ...details, ...ratios, ["source", "Beam and bracing design source"] as const] as const;
const numberValue = (value: string) => value.trim() ? Number(value) : NaN;

type Review = NonNullable<ReturnType<typeof reviewFloorBeamBracing>>;
type Diagonal = NonNullable<Review["diagonalOptions"]>[number];
const braceFields = [["upperJointLbf", "beam pin allowance (lbf)"], ["lowerJointLbf", "lower pin allowance (lbf)"]] as const;
const compressionFields = [["compressionPsi", "adjusted compression before column stability (psi)"],
  ["stabilityPsi", "adjusted stability modulus E′min (psi)"]] as const;
const tensionFields = [["adjustedFtPsi", "adjusted parallel-to-grain tension (psi)"], ["netAreaIn2", "governing net section (in²)"]] as const;
const boltPins = [["upper", "beam pin"], ["lower", "lower pin"]] as const;
const boltSizeFields = [["diameterIn", "nominal bolt diameter (in)"], ["holeIn", "drilled hole diameter (in)"]] as const;
const boltRowFields = [["spacingIn", "minimum row spacing (in)"], ["fullGeometryLateralLbf", "group lateral allowance before CΔ (lbf)"]] as const;
const boltDistances = [
  ...boltSizeFields, ["endIn", "minimum end distance (in)"], ["edgeIn", "minimum edge distance (in)"], ...boltRowFields,
] as const;
const supportDistances = [
  ["endIn", "minimum end distance (in)"], ["edgeIn", "edge distance (in)"],
  ["unloadedEdgeIn", "unloaded edge distance (in)"], ["attachedFullSpacingIn", "attached-member full-capacity spacing (in)"],
] as const;
const supportRowFields = [
  ["boltCount", "bolt count"], ...boltSizeFields, ...boltRowFields,
] as const;
const groupActionFields = [
  ["mainModulusPsi", "main member modulus (psi)"], ["mainAreaIn2", "main member area (in²)"],
  ["sideModulusPsi", "side member modulus (psi)"], ["sideAreaIn2", "combined side-member area (in²)"],
  ["perBoltLbf", "per-bolt lateral allowance before Cg and CΔ (lbf)"],
] as const;
type BraceMethod = "documented" | "nds" | "nds-tension";
const braceKey = ({ pieceId, anchorId }: Pick<BeamDiagonalInput, "pieceId" | "anchorId">) => `${pieceId}/${anchorId}`;
type BoltRow = NonNullable<NonNullable<BeamDiagonalTensionInput["rowTearOut"]>["upper"]>;
const groupFieldsFrom = (saved?: BoltGroupActionInput) => ({
  calculated: !!saved, materials: saved?.materials ?? "", shear: saved?.shear ?? "",
  confirmedUniformRow: saved?.confirmedUniformRow ?? false,
  dimensions: Object.fromEntries(groupActionFields.map(([key]) => [key, String(saved?.[key] ?? "")])),
});
type GroupFields = ReturnType<typeof groupFieldsFrom>;
const groupDesignForm = (group: GroupFields, yieldInput: BoltYieldForm) => ({
  materials: yieldInput.calculated ? yieldInput.main.material === yieldInput.side.material ? "wood-wood" : "wood-metal" : group.materials,
  shear: yieldInput.calculated ? yieldInput.shear : group.shear, confirmedUniformRow: group.confirmedUniformRow,
  ...Object.fromEntries(groupActionFields.filter(([key]) => !yieldInput.calculated || key !== "perBoltLbf")
    .map(([key]) => [key, numberValue(group.dimensions[key])])),
});
const calculatedGroup = (count: number, group: GroupFields, yieldInput: BoltYieldForm) => yieldInput.calculated ? count > 1 : group.calculated;
const supportFieldsFrom = (support?: PinSupportBoltLayoutInput) => {
  const layout = support?.layout;
  const row = support?.group === "separate" ? support.row : undefined;
  return {
    group: support?.group ?? "", species: layout?.grain === "parallel" ? layout.species : "",
    bearing: layout?.grain === "parallel" ? layout.bearing : "",
    endIn: String(layout?.endIn ?? ""), edgeIn: String(layout?.edgeIn ?? ""),
    unloadedEdgeIn: layout?.grain === "perpendicular" ? String(layout.unloadedEdgeIn) : "",
    attachedFullSpacingIn: layout?.grain === "perpendicular" ? String(layout.attachedFullSpacingIn ?? "") : "",
    row: Object.fromEntries(supportRowFields.map(([key]) => [key, String(row?.[key] ?? "")])),
    groupAction: groupFieldsFrom(row?.groupAction),
    yieldInput: boltYieldFieldsFrom(row?.yieldDesign),
    steelPlate: steelPlateFieldsFrom(row?.steelPlate),
  };
};
type SupportFields = ReturnType<typeof supportFieldsFrom>;
const rowFieldsFrom = (row?: BoltRow, layout?: BraceBoltLayoutInput) => ({
  enabled: !!row, boltCount: String(layout?.boltCount ?? row?.boltCount ?? ""), criticalShearAreaIn2: String(row?.criticalShearAreaIn2 ?? ""),
  checkLayout: !!layout,
  layout: Object.fromEntries(boltDistances.map(([key]) => [key, String(layout?.[key] ?? "")])),
  groupAction: groupFieldsFrom(layout?.groupAction),
  yieldInput: boltYieldFieldsFrom(layout?.yieldDesign),
  steelPlate: steelPlateFieldsFrom(layout?.steelPlate),
  support: supportFieldsFrom(layout?.support),
});
const braceFieldsFrom = (saved?: BeamDiagonalInput) => {
  const compression = saved && "compression" in saved ? saved.compression : undefined;
  const tension = saved && "tension" in saved ? saved.tension : undefined;
  const method: BraceMethod = compression ? "nds" : tension ? "nds-tension" : "documented";
  return {
    key: saved ? braceKey(saved) : "", mode: saved?.mode ?? "", method,
    grade: compression?.grade ?? tension?.grade ?? "", compressionPsi: String(compression?.compressionPsi ?? ""),
    stabilityPsi: String(compression?.stabilityPsi ?? ""),
    adjustedFtPsi: String(tension?.adjustedFtPsi ?? ""), netAreaIn2: String(tension?.netAreaIn2 ?? ""),
    adjustedFvPsi: String(tension?.rowTearOut?.adjustedFvPsi ?? ""),
    boltSpecies: saved?.boltLayouts?.species ?? "",
    upper: rowFieldsFrom(tension?.rowTearOut?.upper, saved?.boltLayouts?.upper),
    lower: rowFieldsFrom(tension?.rowTearOut?.lower, saved?.boltLayouts?.lower),
    memberLbf: String(saved?.memberLbf ?? ""), upperJointLbf: String(saved?.upperJointLbf ?? ""), lowerJointLbf: String(saved?.lowerJointLbf ?? ""),
  };
};
type BraceFields = ReturnType<typeof braceFieldsFrom>;

const compressionForm = ({ grade, compressionPsi, stabilityPsi }: BraceFields) =>
  ({ grade, compressionPsi: numberValue(compressionPsi), stabilityPsi: numberValue(stabilityPsi) });
const rowForm = (row: BraceFields["upper"]) => ({
  boltCount: numberValue(row.boltCount), criticalShearAreaIn2: numberValue(row.criticalShearAreaIn2),
});
const tensionForm = ({ grade, adjustedFtPsi, netAreaIn2, adjustedFvPsi, upper, lower }: BraceFields) => ({
  grade, adjustedFtPsi: numberValue(adjustedFtPsi), netAreaIn2: numberValue(netAreaIn2),
  ...((upper.enabled || lower.enabled) && { rowTearOut: {
    adjustedFvPsi: numberValue(adjustedFvPsi),
    ...(upper.enabled && { upper: rowForm(upper) }), ...(lower.enabled && { lower: rowForm(lower) }),
  } }),
});
function supportBoltLayoutForm(value: SupportFields, stock: BoltSupport, sharedBoltCount: number) {
  const count = value.group === "shared" ? sharedBoltCount : numberValue(value.row.boltCount);
  const group = calculatedGroup(count, value.groupAction, value.yieldInput);
  const layout = { grain: stock.grain, endIn: numberValue(value.endIn), edgeIn: numberValue(value.edgeIn),
    ...(stock.grain === "parallel" ? { species: value.species, bearing: value.bearing } : {
      unloadedEdgeIn: numberValue(value.unloadedEdgeIn),
      ...(count > 1 && { attachedFullSpacingIn: numberValue(value.attachedFullSpacingIn) }),
    }) };
  return { group: value.group, layout, ...(value.group === "separate" && {
    row: {
      ...Object.fromEntries(supportRowFields.filter(([key]) => (key !== "spacingIn" || count > 1) &&
        (key !== "fullGeometryLateralLbf" || !group && !value.yieldInput.calculated)).map(([key]) => [key, numberValue(value.row[key])])),
      ...(group && { groupAction: groupDesignForm(value.groupAction, value.yieldInput) }),
      ...(value.yieldInput.calculated && { yieldDesign: boltYieldForm(value.yieldInput) }),
      ...(value.steelPlate.enabled && { steelPlate: steelPlateForm(value.steelPlate) }),
    },
  }) };
}
function boltLayoutForm({ layout, boltCount, support, groupAction, yieldInput, steelPlate }: BraceFields["upper"], stock: BoltSupport) {
  const count = numberValue(boltCount);
  const group = calculatedGroup(count, groupAction, yieldInput);
  return {
    boltCount: count,
    ...Object.fromEntries(boltDistances.filter(([key]) => (key !== "spacingIn" || count > 1) &&
      (key !== "fullGeometryLateralLbf" || !group && !yieldInput.calculated)).map(([key]) => [key, numberValue(layout[key])])),
    ...(group && { groupAction: groupDesignForm(groupAction, yieldInput) }),
    ...(yieldInput.calculated && { yieldDesign: boltYieldForm(yieldInput) }),
    ...(steelPlate.enabled && { steelPlate: steelPlateForm(steelPlate) }),
    ...(support.group && { support: supportBoltLayoutForm(support, stock, count) }),
  };
}
const boltLayoutsForm = ({ boltSpecies, upper, lower }: BraceFields, supports: Diagonal["supports"]) => ({
  species: boltSpecies,
  ...(upper.checkLayout && { upper: boltLayoutForm(upper, supports.upper) }), ...(lower.checkLayout && { lower: boltLayoutForm(lower, supports.lower) }),
});

function diagonalPreview(selected: Diagonal | undefined, value: BraceFields, force?: number) {
  const action = selected && force !== undefined ? beamDiagonalAction(selected, force) : undefined;
  const compressionDesign = value.method === "nds" && beamDiagonalCompressionSchema.safeParse(compressionForm(value));
  const tensionDesign = value.method === "nds-tension" && beamDiagonalTensionSchema.safeParse(tensionForm(value));
  const allowance = numberValue(value.memberLbf);
  const limit = allowance > 0 ? allowance : undefined;
  const compression = selected && action && compressionDesign && compressionDesign.success
    ? beamDiagonalCompression(selected, action.axialLbf, compressionDesign.data, limit)
    : undefined;
  const tension = selected && action && tensionDesign && tensionDesign.success
    ? beamDiagonalTension(selected, action.axialLbf, tensionDesign.data, limit)
    : undefined;
  const result = compression ?? tension;
  const layoutRequested = value.upper.checkLayout || value.lower.checkLayout;
  const layoutDesign = layoutRequested && selected && braceBoltLayoutsSchema.safeParse(boltLayoutsForm(value, selected.supports));
  const layouts = selected && action && layoutDesign && layoutDesign.success
    ? braceBoltLayouts(selected, action.axialLbf, layoutDesign.data, tensionDesign && tensionDesign.success ? tensionDesign.data : undefined, selected.supports)
    : undefined;
  const calculatedFits = (value.method === "documented" || !!result && !("problem" in result)) &&
    (!layoutRequested || !!layouts && !("problem" in layouts));
  return { action, compression, tension, layouts, calculatedFits };
}

function BoltGroupFields({ label, boltCount, diameter, value, update, yieldCalculated }: {
  label: string; boltCount: number; diameter: number; value: GroupFields; update: (value: GroupFields) => void; yieldCalculated: boolean;
}) {
  const available = boltCount >= 2 && diameter >= 0.25 && diameter <= 1;
  const active = yieldCalculated ? boltCount > 1 : value.calculated;
  if (!available && !active) return null;
  const scope = yieldCalculated
    ? "Group action uses the calculated per-bolt yield allowance. Enter the documented member moduli and gross areas or cross-grain equivalent areas. For double shear, use the combined area of the two identical side members."
    : boltGroupActionScope;
  return <>
    {!yieldCalculated && <label className="checkbox-field">
      <input type="checkbox" checked={value.calculated} onChange={(event) => update({ ...value, calculated: event.target.checked, confirmedUniformRow: false })} />
      <span>{label} calculate bolt group action</span>
    </label>}
    {active && <>
      <p className="small-note">{available ? scope : "Calculated group action uses two or more bolts from ¼ to 1 in diameter."}</p>
      {!yieldCalculated && <><label className="field">{label} group connection materials
        <select required value={value.materials} onChange={(event) => update({ ...value, materials: event.target.value as GroupFields["materials"] })}>
          <option value="">Choose connection materials</option>
          <option value="wood-wood">Wood to wood</option>
          <option value="wood-metal">Wood to metal</option>
        </select>
      </label>
      <label className="field">{label} group shear configuration
        <select required value={value.shear} onChange={(event) => update({ ...value, shear: event.target.value as GroupFields["shear"] })}>
          <option value="">Choose the physical configuration</option>
          <option value="single">Single shear</option>
          <option value="symmetric-double">Symmetric double shear</option>
        </select>
      </label></>}
      {groupActionFields.filter(([key]) => !yieldCalculated || key !== "perBoltLbf").map(([key, text]) => <label className="field" key={key}>{label} {text}
        <input required type="number" min="0" step="any" value={value.dimensions[key]}
          onChange={(event) => update({ ...value, dimensions: { ...value.dimensions, [key]: event.target.value } })} />
      </label>)}
      <label className="checkbox-field">
        <input type="checkbox" checked={value.confirmedUniformRow} onChange={(event) => update({ ...value, confirmedUniformRow: event.target.checked })} />
        <span>{label} one equally spaced row aligned with the force{yieldCalculated ? "" : " and documented per-bolt allowance"}</span>
      </label>
    </>}
  </>;
}

function SupportingBoltFields({ label, value, stock, sharedBoltCount, tension, update }: {
  label: string; value: SupportFields; stock: BoltSupport; sharedBoltCount: number; tension: boolean; update: (value: SupportFields) => void;
}) {
  const parallel = stock.grain === "parallel";
  const count = value.group === "shared" ? sharedBoltCount : numberValue(value.row.boltCount);
  const group = calculatedGroup(count, value.groupAction, value.yieldInput);
  if (stock.grain === "oblique") return <p className="small-note">
    The reaction is oblique to the grain of {stock.label}. Use the cited project design for its supporting bolt layout.
    {value.group && <button className="text-button" type="button" onClick={() => update(supportFieldsFrom())}>Clear previous supporting layout</button>}
  </p>;
  return <>
    <label className="field">{label} supporting bolt group
      <select value={value.group} onChange={(event) => update({ ...value, group: event.target.value as SupportFields["group"] })}>
        <option value="">Use documented supporting detail</option>
        <option value="shared" disabled={!stock.sharedAxisFits}>Same through-bolt group</option>
        <option value="separate">Separate supporting bolt group</option>
      </select>
    </label>
    {value.group && <>
      <p className="small-note">{stock.label} takes the reaction {parallel ? "parallel" : "perpendicular"} to grain. {supportBoltLayoutScope}</p>
      {parallel && <>
        <label className="field">{label} supporting wood type
          <select required value={value.species} onChange={(event) => update({ ...value, species: event.target.value as SupportFields["species"] })}>
            <option value="">Choose documented stock type</option>
            <option value="softwood">Softwood</option><option value="hardwood">Hardwood</option>
          </select>
        </label>
        <label className="field">{label} bolt bearing at the supporting end
          <select required value={value.bearing} onChange={(event) => update({ ...value, bearing: event.target.value as SupportFields["bearing"] })}>
            <option value="">Choose measured end condition</option>
            <option value="toward-end">Toward that end</option><option value="away-from-end">Away from that end</option>
          </select>
        </label>
      </>}
      {supportDistances.filter(([key]) => key === "endIn" || key === "edgeIn" || !parallel && (key !== "attachedFullSpacingIn" || count > 1))
        .map(([key, text]) => <label className="field" key={key}>{label} supporting {!parallel && key === "edgeIn" ? "loaded edge distance (in)" : text}
          <input required type="number" min="0" step="any" value={value[key]} onChange={(event) => update({ ...value, [key]: event.target.value })} />
        </label>)}
      {value.group === "separate" && supportRowFields.filter(([key]) => (key !== "spacingIn" || count > 1) &&
        (key !== "fullGeometryLateralLbf" || !group && !value.yieldInput.calculated))
        .map(([key, text]) => <label className="field" key={key}>{label} supporting {text}
          <input required type="number" min={key === "boltCount" ? 1 : 0} step={key === "boltCount" ? 1 : "any"} value={value.row[key]}
            onChange={(event) => update({ ...value, row: { ...value.row, [key]: event.target.value } })} />
        </label>)}
      {value.group === "separate" && <BoltGroupFields label={`${label} supporting`} boltCount={count}
        diameter={numberValue(value.row.diameterIn)} value={value.groupAction} update={(groupAction) => update({ ...value, groupAction })}
        yieldCalculated={value.yieldInput.calculated} />}
      {value.group === "separate" && <BoltYieldFields label={`${label} supporting`} diameter={numberValue(value.row.diameterIn)}
        value={value.yieldInput} update={(yieldInput) => update({ ...value, yieldInput })} />}
      {value.group === "separate" && <SteelTensionPlateFields label={`${label} supporting`} diameter={numberValue(value.row.diameterIn)}
        tension={tension} value={value.steelPlate} update={(steelPlate) => update({ ...value, steelPlate })} />}
    </>}
  </>;
}

function DiagonalFields({ label, value, options, selected, preview, update }: {
  label: string;
  value: BraceFields;
  options: Diagonal[];
  selected?: Diagonal;
  preview: ReturnType<typeof diagonalPreview>;
  update: (value: BraceFields) => void;
}) {
  if (!value.key && !options.length) return null;
  const { action, compression, tension, layouts } = preview;
  const methodLabel = value.method === "nds-tension" || action && action.axialLbf > 0 && value.method !== "nds" ? "tension" : "compression";
  const memberLabel = value.method === "documented" ? "brace axial allowance" : `whole-brace ${methodLabel} allowance`;
  return <>
    <label className="field">{label} modeled diagonal
      <select value={value.key} onChange={(event) => update({ ...braceFieldsFrom(), key: event.target.value })}>
        <option value="">Use the documented restraint detail</option>
        {value.key && !selected && <option value={value.key}>Previous diagonal needs review</option>}
        {options.map((option) => <option key={braceKey(option)} value={braceKey(option)}>
          {option.label} at {Number(option.stationIn.toPrecision(7))} in
        </option>)}
      </select>
    </label>
    {selected && action && <>
      <p>{beamDiagonalActionLine(selected, action)}</p>
      <label className="field">{label} diagonal force directions
        <select required value={value.mode} onChange={(event) => update({ ...value, mode: event.target.value as BraceFields["mode"] })}>
          <option value="">Choose the documented brace behavior</option>
          <option value="reversible">Tension and compression</option>
          <option value="tension-only">Tension only</option>
          <option value="compression-only">Compression only</option>
        </select>
      </label>
      {(action.axialLbf !== 0 || value.method !== "documented") && <label className="field">{label} brace {methodLabel} basis
        <select value={value.method} onChange={(event) => update({ ...value, method: event.target.value as BraceMethod })}>
          <option value="documented">Documented whole-brace allowance</option>
          {(action.axialLbf < 0 || value.method === "nds") && <option value="nds">Calculate NDS solid sawn compression</option>}
          {(action.axialLbf > 0 || value.method === "nds-tension") && <option value="nds-tension">Calculate NDS net-section tension</option>}
        </select>
      </label>}
      {value.method !== "documented" && <>
        <p className="small-note">{value.method === "nds" ? beamDiagonalCompressionScope : beamDiagonalTensionScope}</p>
        <label className="field">{label} brace species and grade
          <input required maxLength={160} value={value.grade} onChange={(event) => update({ ...value, grade: event.target.value })} />
        </label>
        {(value.method === "nds" ? compressionFields : tensionFields).map(([key, text]) => <label key={key} className="field">{label} {text}
          <input required type="number" min="0" step="any" value={value[key]} onChange={(event) => update({ ...value, [key]: event.target.value })} />
        </label>)}
      </>}
      {(value.upper.checkLayout || value.lower.checkLayout) && <>
        <p className="small-note">{braceBoltLayoutScope}</p>
        <label className="field">{label} bolt layout wood type
          <select required value={value.boltSpecies} onChange={(event) => update({ ...value, boltSpecies: event.target.value as BraceFields["boltSpecies"] })}>
            <option value="">Choose documented stock type</option>
            <option value="softwood">Softwood</option>
            <option value="hardwood">Hardwood</option>
          </select>
        </label>
      </>}
      {boltPins.map(([pin, title]) => {
        const row = value[pin];
        const tearOut = value.method === "nds-tension" && row.enabled;
        const count = numberValue(row.boltCount);
        const group = calculatedGroup(count, row.groupAction, row.yieldInput);
        return <div key={pin}>
          {value.method === "nds-tension" && <label className="checkbox-field">
            <input type="checkbox" checked={row.enabled} onChange={(event) => update({ ...value, [pin]: { ...row, enabled: event.target.checked } })} />
            <span>{label} {title} bolt-row tear-out</span>
          </label>}
          <label className="checkbox-field">
            <input type="checkbox" checked={row.checkLayout} onChange={(event) => update({ ...value, [pin]: { ...row, checkLayout: event.target.checked } })} />
            <span>{label} {title} NDS bolt layout</span>
          </label>
          {(tearOut || row.checkLayout) && <label className="field">{label} {title} bolt count
            <input required type="number" min={tearOut ? 2 : 1} value={row.boltCount} onChange={(event) => update({ ...value, [pin]: { ...row, boltCount: event.target.value } })} />
          </label>}
          {tearOut && <label className="field">{label} {title} critical area on one shear plane (in²)
            <input required type="number" min="0" step="any" value={row.criticalShearAreaIn2}
              onChange={(event) => update({ ...value, [pin]: { ...row, criticalShearAreaIn2: event.target.value } })} />
          </label>}
          {row.checkLayout && boltDistances.filter(([key]) => (key !== "spacingIn" || count > 1) &&
            (key !== "fullGeometryLateralLbf" || !group && !row.yieldInput.calculated)).map(([key, text]) =>
            <label key={key} className="field">{label} {title} {text}
              <input required type="number" min="0" step="any" value={row.layout[key]} onChange={(event) =>
                update({ ...value, [pin]: { ...row, layout: { ...row.layout, [key]: event.target.value } } })} />
            </label>)}
          {row.checkLayout && <BoltGroupFields label={`${label} ${title}`} boltCount={count}
            diameter={numberValue(row.layout.diameterIn)} value={row.groupAction}
            update={(groupAction) => update({ ...value, [pin]: { ...row, groupAction } })} yieldCalculated={row.yieldInput.calculated} />}
          {row.checkLayout && <BoltYieldFields label={`${label} ${title}`} diameter={numberValue(row.layout.diameterIn)}
            value={row.yieldInput} update={(yieldInput) => update({ ...value, [pin]: { ...row, yieldInput } })} />}
          {row.checkLayout && <SteelTensionPlateFields label={`${label} ${title}`} diameter={numberValue(row.layout.diameterIn)}
            tension={action.axialLbf > 0} value={row.steelPlate} update={(steelPlate) => update({ ...value, [pin]: { ...row, steelPlate } })} />}
          {row.checkLayout && <SupportingBoltFields label={`${label} ${title}`} value={row.support} stock={selected.supports[pin]}
            sharedBoltCount={numberValue(row.boltCount)} tension={action.axialLbf > 0}
            update={(support) => update({ ...value, [pin]: { ...row, support } })} />}
        </div>;
      })}
      {value.method === "nds-tension" && (value.upper.enabled || value.lower.enabled) && <label className="field">{label} adjusted parallel-to-grain shear (psi)
        <input required type="number" min="0" step="any" value={value.adjustedFvPsi} onChange={(event) => update({ ...value, adjustedFvPsi: event.target.value })} />
      </label>}
      {layouts && ("problem" in layouts ? <p>{layouts.problem}</p> : <ul aria-label={`${label} calculated bolt geometry`}>
        {boltPins.flatMap(([pin, title]) => {
          const result = layouts[pin];
          return result ? braceBoltLayoutLines(title, result).map((line) => <li key={`${pin}/${line}`}>{line}</li>) : [];
        })}
      </ul>)}
      <label className="field">{label} {memberLabel} (lbf)
        <input required={value.method === "documented" || value.method === "nds" && selected.hasProfileCuts} type="number" min="0" step="any"
          value={value.memberLbf} onChange={(event) => update({ ...value, memberLbf: event.target.value })} />
      </label>
      {compression && <ul aria-label={`${label} calculated brace compression`}>
        {beamDiagonalCompressionLines(compression).map((line) => <li key={line}>{line}</li>)}
      </ul>}
      {tension && <ul aria-label={`${label} calculated brace tension`}>
        {beamDiagonalTensionLines(tension, { upperJointLbf: numberValue(value.upperJointLbf), lowerJointLbf: numberValue(value.lowerJointLbf) })
          .map((line) => <li key={line}>{line}</li>)}
      </ul>}
      {braceFields.map(([key, text]) => <label key={key} className="field">{label} {text}
        <input required type="number" min="0" step="any" value={value[key]} onChange={(event) => update({ ...value, [key]: event.target.value })} />
      </label>)}
    </>}
  </>;
}

function BracingForm({ review, onSave }: { review: Review; onSave: (input: BeamBracingInput | null) => void }) {
  const { demand, evidence, basis, diagonalOptions = [] } = review;
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(([key]) => [key, String(evidence?.[key] ?? "")])));
  const [axialAt, setAxialAt] = useState<BeamBracingLayout["axialAt"] | "">(evidence?.axialAt ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [nearBrace, setNearBrace] = useState(() => braceFieldsFrom(evidence?.nearBrace));
  const [farBrace, setFarBrace] = useState(() => braceFieldsFrom(evidence?.farBrace));
  const update = (key: string, value: string) => { setValues((current) => ({ ...current, [key]: value })); setConfirmed(false); };
  const selectedNear = diagonalOptions.find((option) => braceKey(option) === nearBrace.key);
  const selectedFar = diagonalOptions.find((option) => braceKey(option) === farBrace.key);
  const selectedFits = (!nearBrace.key || selectedNear) && (!farBrace.key || selectedFar) &&
    (!selectedNear || selectedNear.pieceId !== selectedFar?.pieceId);
  const layout = { nearIn: selectedNear?.stationIn ?? numberValue(values.nearIn), farIn: selectedFar?.stationIn ?? numberValue(values.farIn), axialAt };
  const preview = demand && axialAt && Number.isFinite(layout.nearIn) && Number.isFinite(layout.farIn) ? beamBracingEffects(demand, { ...layout, axialAt }) : undefined;
  const effects = preview && !("problem" in preview) ? preview : undefined;
  const nearPreview = diagonalPreview(selectedNear, nearBrace, effects?.nearCrossLbf);
  const farPreview = diagonalPreview(selectedFar, farBrace, effects?.farCrossLbf);
  const calculatedFits = nearPreview.calculatedFits && farPreview.calculatedFits;
  const braceInput = (option: Diagonal, value: BraceFields) => ({
    pieceId: option.pieceId, anchorId: option.anchorId, mode: value.mode,
    ...Object.fromEntries(braceFields.map(([key]) => [key, numberValue(value[key])])),
    ...((value.method === "documented" || value.memberLbf) && { memberLbf: numberValue(value.memberLbf) }),
    ...(value.method === "nds" && { compression: compressionForm(value) }),
    ...(value.method === "nds-tension" && { tension: tensionForm(value) }),
    ...((value.upper.checkLayout || value.lower.checkLayout) && { boltLayouts: boltLayoutsForm(value, option.supports) }),
  });
  const parsed = beamBracingInputSchema.safeParse({
    ...values, ...layout, ...Object.fromEntries(ratios.map(([key]) => [key, numberValue(values[key])])),
    ...(selectedNear && { nearBrace: braceInput(selectedNear, nearBrace) }),
    ...(selectedFar && { farBrace: braceInput(selectedFar, farBrace) }),
    confirmed,
  });
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (basis && effects && selectedFits && calculatedFits && parsed.success) onSave(parsed.data);
  }}>
    {demand && <>
      {!!diagonalOptions.length && <p>{beamDiagonalScope}</p>}
      <DiagonalFields label="Near" value={nearBrace} selected={selectedNear} options={diagonalOptions} preview={nearPreview}
        update={(value) => { setNearBrace(value); setConfirmed(false); }} />
      <DiagonalFields label="Far" value={farBrace} selected={selectedFar} options={diagonalOptions} preview={farPreview}
        update={(value) => { setFarBrace(value); setConfirmed(false); }} />
      {!selectedFits && <p>Use a distinct current diagonal at each modeled restraint station.</p>}
      {stations.map(([key, label]) => <label className="field" key={key}>{label}
        <input required type="number" step="any" min="0" readOnly={key === "nearIn" ? !!selectedNear : !!selectedFar}
          value={(key === "nearIn" ? selectedNear : selectedFar)?.stationIn ?? values[key]} onChange={(event) => update(key, event.target.value)} />
      </label>)}
      <label className="field">Axial restraint station
        <select required value={axialAt} onChange={(event) => {
          setAxialAt(event.target.value as typeof axialAt);
          setConfirmed(false);
        }}>
          <option value="">Choose the restraint that takes along-beam force</option>
          <option value="near">Near restraint</option>
          <option value="far">Far restraint</option>
        </select>
      </label>
      {preview && <ul aria-label="Calculated beam bracing demands">
        {beamBracingEffectLines(preview).map((line) => <li key={line}>{line}</li>)}
      </ul>}
      {preview && !("problem" in preview) && <>
        {details.map(([key, label]) => <label className="field" key={key}>{label}
          <input required maxLength={160} value={values[key]} onChange={(event) => update(key, event.target.value)}
            placeholder="Connection and bracing element from the drawing" />
        </label>)}
        {ratios.map(([key, label]) => <label className="field" key={key}>{label}
          <input required type="number" min="0" step="any" value={values[key]} onChange={(event) => update(key, event.target.value)} />
        </label>)}
        <label className="field">Beam and bracing design source
          <input required maxLength={400} value={values.source} onChange={(event) => update("source", event.target.value)}
            placeholder="Project calculation or detail number" />
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          <span>The cited ASD design verifies the restraint layout, combined beam and connection strength and stability, eccentric couples, concurrent loads, and onward bracing transfer for this case.</span>
        </label>
        {(selectedNear || selectedFar) && <p className="small-note">Confirm the selected brace acts axially through both pins and the design addresses member stability, net section and actual connection details.</p>}
        <button className="button secondary" type="submit" disabled={!selectedFits || !calculatedFits || !parsed.success}>Save beam bracing design</button>
      </>}
    </>}
    {evidence && <button className="text-button" type="button" onClick={() => onSave(null)}>Remove beam bracing design</button>}
  </form>;
}

export function FloorBeamBracingPanel({ project, post, base, connections, onChange }: {
  project: Project;
  post: FloorPostReview;
  base: FloorPostConnectionReview;
  connections: FloorPostConnectionReview[];
  onChange?: (project: Project) => void;
}) {
  const cases = floorPostLateralReviews(project, post, base).flatMap((member) => {
    const review = reviewFloorBeamBracing(project, post, member, reviewUpperPostRestraint(project, post, member, connections));
    return review ? [review] : [];
  });
  if (!cases.length) return null;
  return <details id={`floor-post-connection-${post.id}/beam-bracing`} className="field-section">
    <summary>Receiving beam to bracing</summary>
    <p>{floorBeamBracingScope}</p>
    <p>Positive along runs toward the far station. Positive across is a quarter turn clockwise from along when looking down from above.</p>
    {cases.map((review) => <fieldset key={review.name} data-load-case={review.name} className="field-section">
      <legend>{review.name}</legend>
      <ul aria-label="Beam bracing comparison">{floorBeamBracingLines(review).map((line) => <li key={line}>{line}</li>)}</ul>
      {onChange && (review.demand || review.evidence) && <BracingForm key={JSON.stringify([review.basis, review.evidence, review.diagonalOptions])} review={review}
        onSave={(input) => onChange(saveFloorBeamBracing(project, post, base, connections, review.name, review.basis, input))} />}
    </fieldset>)}
    <p><a href={floorBeamBracingSource}>AWC SDPWS wood lateral system design reference</a>
      {cases.some(({ diagonalOptions }) => diagonalOptions?.length) && <>{" · "}<a href={beamDiagonalSource}>Two-force member equilibrium</a>
        {" · "}<a href={braceBoltLayoutSource}>AWC 2018 NDS dowel installation and geometry</a>
        {" · "}<a href={boltGroupActionSource}>AWC 2018 NDS bolt group action</a>
        {" · "}<a href={boltYieldSource}>AWC 2018 NDS bolt yield limits</a>
        {" · "}<a href={steelTensionPlateSource}>AISC 360-16 steel connection plates</a>
        {" · "}<a href={beamDiagonalTensionSource}>AWC 2018 NDS net tension and row tear-out, Appendix E</a>
        {" · "}<a href={beamDiagonalCompressionSource}>AWC 2018 NDS solid columns, Appendices G and H</a></>}</p>
  </details>;
}
