import { boltYieldScope } from "./boltYield";
import type { BoltYieldDesignInput } from "./floorPostLateralSchema";

const numberValue = (value: string) => value.trim() ? Number(value) : NaN;
type BearingMember = BoltYieldDesignInput["main"];
const memberFields = (member?: BearingMember) => ({
  material: member?.material ?? "",
  bearingIn: String(member?.bearingIn ?? ""),
  specificGravity: member?.material === "wood" ? String(member.specificGravity) : "",
  grainAngleDegrees: member?.material === "wood" ? String(member.grainAngleDegrees) : "",
  bearingPsi: member?.material === "steel" ? String(member.bearingPsi) : "",
});
export const boltYieldFieldsFrom = (saved?: BoltYieldDesignInput) => ({
  calculated: !!saved, shear: saved?.shear ?? "",
  main: memberFields(saved?.main), side: memberFields(saved?.side),
  boltYieldPsi: String(saved?.boltYieldPsi ?? ""), otherAsdFactors: String(saved?.otherAsdFactors ?? ""),
  confirmedFit: saved?.confirmedFit ?? false,
});
export type BoltYieldForm = ReturnType<typeof boltYieldFieldsFrom>;
const bearingForm = (member: ReturnType<typeof memberFields>) => ({
  material: member.material, bearingIn: numberValue(member.bearingIn),
  ...(member.material === "steel" ? { bearingPsi: numberValue(member.bearingPsi) }
    : { specificGravity: numberValue(member.specificGravity), grainAngleDegrees: numberValue(member.grainAngleDegrees) }),
});

export const boltYieldForm = (value: BoltYieldForm) => ({
  shear: value.shear, main: bearingForm(value.main), side: bearingForm(value.side),
  boltYieldPsi: numberValue(value.boltYieldPsi), otherAsdFactors: numberValue(value.otherAsdFactors), confirmedFit: value.confirmedFit,
});

const members = [["main", "main"], ["side", "side"]] as const;
const woodFields = [["specificGravity", "assigned specific gravity"], ["grainAngleDegrees", "load angle to grain (degrees)"]] as const;
const designFields = [["boltYieldPsi", "bolt bending yield strength (psi)"], ["otherAsdFactors", "remaining ASD adjustment factor product"]] as const;

export function BoltYieldFields({ label, diameter, value, update }: {
  label: string;
  diameter: number;
  value: BoltYieldForm;
  update: (value: BoltYieldForm) => void;
}) {
  const available = diameter >= 0.25 && diameter <= 1;
  if (!available && !value.calculated) return null;
  const change = (next: BoltYieldForm) => update({ ...next, confirmedFit: false });
  return <>
    <label className="checkbox-field">
      <input type="checkbox" checked={value.calculated} onChange={(event) => change({ ...value, calculated: event.target.checked })} />
      <span>{label} calculate per-bolt yield</span>
    </label>
    {value.calculated && <>
      <p className="small-note">{boltYieldScope}</p>
      <label className="field">{label} yield shear configuration
        <select required value={value.shear} onChange={(event) => change({ ...value, shear: event.target.value as BoltYieldForm["shear"] })}>
          <option value="">Choose the physical configuration</option>
          <option value="single">Single shear</option>
          <option value="symmetric-double">Symmetric double shear</option>
        </select>
      </label>
      {members.map(([name, title]) => {
        const member = value[name];
        const fields = [["bearingIn", "bearing length (in)"], ...(member.material === "wood" ? woodFields : [["bearingPsi", "documented dowel bearing strength (psi)"]] as const)] as const;
        return <div key={name}>
          <label className="field">{label} {title} bearing member
            <select required value={member.material} onChange={(event) => change({
              ...value, [name]: { ...member, material: event.target.value as typeof member.material },
            })}>
              <option value="">Choose the member material</option>
              <option value="wood">Sawn wood</option>
              <option value="steel">Steel</option>
            </select>
          </label>
          {member.material && fields.map(([key, field]) => <label className="field" key={key}>{label} {title} {field}
            <input required type="number" min="0" step="any" value={member[key]}
              onChange={(event) => change({ ...value, [name]: { ...member, [key]: event.target.value } })} />
          </label>)}
        </div>;
      })}
      {designFields.map(([key, field]) => <label className="field" key={key}>{label} {field}
        <input required type="number" min="0" step="any" value={value[key]} onChange={(event) => change({ ...value, [key]: event.target.value })} />
      </label>)}
      <label className="checkbox-field">
        <input type="checkbox" checked={value.confirmedFit} onChange={(event) => update({ ...value, confirmedFit: event.target.checked })} />
        <span>{label} full shank bearing in contacting members with lateral load normal to the bolt</span>
      </label>
    </>}
  </>;
}
