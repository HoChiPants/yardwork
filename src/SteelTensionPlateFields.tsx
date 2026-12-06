import type { SteelTensionPlateInput } from "./floorPostLateralSchema";
import { steelPlateDiameterSupported, steelTensionPlateScope } from "./steelTensionPlate";

const plateFields = [
  ["thicknessIn", "thickness (in)"], ["widthIn", "width (in)"],
  ["effectiveWidthIn", "documented effective width before hole deduction (in)"], ["shearLag", "documented shear lag factor U"],
  ["loadedEndIn", "loaded-end center distance (in)"], ["oppositeEndIn", "opposite-end center distance (in)"],
  ["yieldKsi", "specified yield strength (ksi)"], ["tensileKsi", "specified tensile strength (ksi)"],
] as const;
const blockFields = [
  ["grossShearIn2", "gross shear area (in²)"], ["netShearIn2", "net shear area (in²)"], ["netTensionIn2", "net tension area (in²)"],
] as const;
type PlateKey = typeof plateFields[number][0];
type BlockKey = typeof blockFields[number][0];
const numberValue = (value: string) => value.trim() ? Number(value) : NaN;

export function steelPlateFieldsFrom(saved?: SteelTensionPlateInput) {
  return {
    enabled: !!saved,
    count: String(saved?.count ?? ""),
    plate: Object.fromEntries(plateFields.map(([key]) => [key, String(saved?.[key] ?? "")])) as Record<PlateKey, string>,
    confirmedDetail: saved?.confirmedDetail ?? false,
    blockShear: !!saved?.blockShear,
    block: Object.fromEntries(blockFields.map(([key]) => [key, String(saved?.blockShear?.[key] ?? "")])) as Record<BlockKey, string>,
    stressFactor: String(saved?.blockShear?.stressFactor ?? ""),
  };
}
type PlateForm = ReturnType<typeof steelPlateFieldsFrom>;

export function steelPlateForm(value: PlateForm) {
  return {
    count: numberValue(value.count), confirmedDetail: value.confirmedDetail,
    ...Object.fromEntries(plateFields.map(([key]) => [key, numberValue(value.plate[key])])),
    ...(value.blockShear && { blockShear: {
      stressFactor: numberValue(value.stressFactor),
      ...Object.fromEntries(blockFields.map(([key]) => [key, numberValue(value.block[key])])),
    } }),
  };
}

export function SteelTensionPlateFields({ label, diameter, tension, value, update }: {
  label: string; diameter: number; tension: boolean; value: PlateForm; update: (value: PlateForm) => void;
}) {
  const available = tension && steelPlateDiameterSupported(diameter);
  if (!available && !value.enabled) return null;
  const change = (next: PlateForm) => update({ ...next, confirmedDetail: false });
  return <>
    <label className="checkbox-field">
      <input type="checkbox" checked={value.enabled} onChange={(event) => change({ ...value, enabled: event.target.checked })} />
      <span>{label} check steel tension plate</span>
    </label>
    {value.enabled && (available ? <>
      <p className="small-note">{steelTensionPlateScope}</p>
      <label className="field">{label} steel plate count
        <select required value={value.count} onChange={(event) => change({ ...value, count: event.target.value })}>
          <option value="">Choose the documented configuration</option>
          <option value="1">One plate</option>
          <option value="2">Two identical plates</option>
        </select>
      </label>
      {plateFields.map(([key, title]) => <label className="field" key={key}>{label} steel plate {title}
        <input required type="number" min="0" max={key === "shearLag" ? 1 : undefined} step="any" value={value.plate[key]}
          onChange={(event) => change({ ...value, plate: { ...value.plate, [key]: event.target.value } })} />
      </label>)}
      <label className="checkbox-field">
        <input type="checkbox" checked={value.blockShear} onChange={(event) => change({ ...value, blockShear: event.target.checked })} />
        <span>{label} enter a documented critical block shear path</span>
      </label>
      {value.blockShear && <>
        {blockFields.map(([key, title]) => <label className="field" key={key}>{label} steel plate block shear {title}
          <input required type="number" min="0" step="any" value={value.block[key]}
            onChange={(event) => change({ ...value, block: { ...value.block, [key]: event.target.value } })} />
        </label>)}
        <label className="field">{label} steel plate block shear tension stress
          <select required value={value.stressFactor} onChange={(event) => change({ ...value, stressFactor: event.target.value })}>
            <option value="">Choose the documented stress distribution</option>
            <option value="1">Uniform</option>
            <option value="0.5">Nonuniform</option>
          </select>
        </label>
      </>}
      <label className="checkbox-field">
        <input type="checkbox" checked={value.confirmedDetail} onChange={(event) => update({ ...value, confirmedDetail: event.target.checked })} />
        <span>{label} documented axial tension, centered bolt row, round standard holes and plate load sharing</span>
      </label>
    </> : <p className="small-note">The steel plate calculation requires axial tension and a 1/2, 5/8, 3/4, 7/8 or 1 in bolt.</p>)}
  </>;
}
