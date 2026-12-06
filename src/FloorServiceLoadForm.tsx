import { useState } from "react";
import { subfloorJoistLoadSchema, type SubfloorJoistLoad } from "./subfloorSchema";

export function FloorServiceLoadForm({ load, onSave, opening = false }: {
  load: SubfloorJoistLoad | null;
  onSave: (load: SubfloorJoistLoad) => void;
  opening?: boolean;
}) {
  const [live, setLive] = useState(load?.livePsf.toString() ?? "");
  const [dead, setDead] = useState(load?.deadPsf.toString() ?? "");
  const [width, setWidth] = useState(load?.widthIn.toString() ?? "");
  const [basis, setBasis] = useState(load?.basis ?? "");
  const [normalDuration, setNormalDuration] = useState(!!load?.normalDuration);
  const [confirmed, setConfirmed] = useState(false);
  const valid = subfloorJoistLoadSchema.safeParse({
    livePsf: live === "" ? NaN : Number(live), deadPsf: dead === "" ? NaN : Number(dead),
    widthIn: Number(width), basis, ...(normalDuration && { normalDuration: true }),
  });
  const ready = !opening || confirmed;
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (valid.success && ready) onSave(valid.data);
  }}>
    <label className="field">Unfactored live load (psf)
      <input type="number" min={0} max={500} step="any" required value={live} onChange={(event) => {
        setLive(event.target.value);
        setConfirmed(false);
      }} />
    </label>
    <label className="field">Unfactored dead load including joists (psf)
      <input type="number" min={0} max={500} step="any" required value={dead} onChange={(event) => {
        setDead(event.target.value);
        setConfirmed(false);
      }} />
    </label>
    <label className="field">{opening ? "Loaded width per interrupted joist (in)" : "Loaded width per joist (in)"}
      <input type="number" min={0.01} max={240} step="any" required value={width} onChange={(event) => {
        setWidth(event.target.value);
        setConfirmed(false);
      }} />
    </label>
    <label className="field">Load and width source
      <input value={basis} required maxLength={250} onChange={(event) => {
        setBasis(event.target.value);
        setConfirmed(false);
      }} />
    </label>
    <label className="checkbox-field">
      <input type="checkbox" checked={normalDuration} onChange={(event) => setNormalDuration(event.target.checked)} />
      <span>This is the normal-duration dead plus floor occupancy live load case for the hanger comparison.</span>
    </label>
    {opening && <label className="checkbox-field">
      <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      <span>I checked the service loads and tributary width for the modeled interrupted joists.</span>
    </label>}
    <button type="submit" className="button primary" disabled={!valid.success || !ready}>
      {opening ? "Save and calculate opening loads" : "Save and calculate joist loads"}
    </button>
  </form>;
}
