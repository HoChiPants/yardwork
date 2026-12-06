import { useState } from "react";
import { cpt44AnchorageRows, cpt44AnchorageSource, cpt44CatalogAnchorSchema, reviewCpt44CatalogAnchor, reviewCpt44PadAnchor,
  type Cpt44CatalogAnchor, type Cpt44PadGeometry } from "./cpt44Anchorage";

const numberFields = [
  ["embedmentIn", "Effective anchor embedment (in)"],
  ["edgeIn", "Anchor edge distance per catalog drawing (in)"],
  ["thicknessIn", "Concrete thickness at the anchors (in)"],
  ["pedestalDiameterIn", "Circular pedestal diameter (in)"],
  ["concretePsi", "Specified concrete compressive strength (psi)"],
] as const;

const amount = (value: string) => value.trim() === "" ? null : Number(value);

export function Cpt44AnchorageFields({ initial, pad, reconfirm, onChange }: {
  initial?: Cpt44CatalogAnchor;
  pad?: Cpt44PadGeometry;
  reconfirm?: boolean;
  onChange: (input: Cpt44CatalogAnchor | undefined) => void;
}) {
  const measured = initial?.padCenters && pad ? reviewCpt44PadAnchor(initial, pad).resolved : undefined;
  const [draft, setDraft] = useState({
    rowId: initial?.rowId ?? "",
    concrete: initial?.concrete ?? "cracked",
    seismic: initial?.seismic ?? "",
    embedmentIn: String(initial?.embedmentIn ?? ""),
    edgeIn: String(initial?.edgeIn ?? ""),
    thicknessIn: String(initial?.thicknessIn ?? ""),
    pedestalDiameterIn: String(initial?.pedestalDiameterIn ?? ""),
    concretePsi: String(initial?.concretePsi ?? ""),
    usePad: !!initial?.padCenters,
    centers: ([0, 1] as const).map((index) => ({
      widthIn: String(initial?.padCenters?.[index].widthIn ?? ""),
      lengthIn: String(initial?.padCenters?.[index].lengthIn ?? ""),
    })),
    confirmed: !reconfirm && !!initial?.matchesCatalogDetail && (!initial.padCenters ||
      measured?.edgeIn === initial.edgeIn && measured.thicknessIn === initial.thicknessIn),
  });
  const row = cpt44AnchorageRows.find(({ id }) => id === draft.rowId);
  const usePad = draft.usePad && row?.diameter === null;
  const read = (value: typeof draft) => {
    const detail = cpt44AnchorageRows.find(({ id }) => id === value.rowId);
    const direct = value.usePad && detail?.diameter === null;
    return cpt44CatalogAnchorSchema.safeParse({
      rowId: value.rowId, concrete: value.concrete, seismic: value.seismic, matchesCatalogDetail: true,
      embedmentIn: amount(value.embedmentIn), edgeIn: direct ? detail.edge : amount(value.edgeIn),
      thicknessIn: direct ? pad?.thicknessIn : amount(value.thicknessIn),
      pedestalDiameterIn: detail?.diameter == null ? null : amount(value.pedestalDiameterIn),
      concretePsi: detail?.method === "SET-3G" ? amount(value.concretePsi) : null,
      ...(direct && { padCenters: value.centers.map(({ widthIn, lengthIn }) => ({ widthIn: amount(widthIn), lengthIn: amount(lengthIn) })) }),
    });
  };
  const inspect = (input: Cpt44CatalogAnchor) => {
    if (input.padCenters && pad) return reviewCpt44PadAnchor(input, pad);
    return { ...reviewCpt44CatalogAnchor(input), resolved: input, governing: undefined };
  };
  const parsed = read(draft);
  const review = parsed.success ? inspect(parsed.data) : undefined;
  const change = (update: Partial<typeof draft>) => {
    const next = { ...draft, confirmed: false, ...update };
    setDraft(next);
    const input = read(next);
    const result = next.confirmed && input.success ? inspect(input.data) : undefined;
    onChange(result?.problem === undefined ? result?.resolved : undefined);
  };
  return <fieldset>
    <legend>CPT44Z catalog anchorage</legend>
    <label className="field">Catalog anchor detail
      <select value={draft.rowId} onChange={(event) => change({ rowId: event.target.value })}>
        <option value="">Select the matching catalog detail</option>
        {cpt44AnchorageRows.map(({ id, method, layout }) => <option value={id} key={id}>{method} · {layout}</option>)}
      </select>
    </label>
    {row && <>
      <p>Match the two ½ in anchors, layout, concrete edge measurements, embedment and concrete cover to the project detail and the <a href={cpt44AnchorageSource}>Simpson catalog drawing</a>.</p>
      {row.diameter === null && (pad || draft.usePad) && <label className="field">Anchor concrete geometry
        <select value={usePad ? "pad" : "measured"} onChange={(event) => change({ usePad: event.target.value === "pad" })}>
          <option value="measured">Enter measured edge distance and thickness</option>
          <option value="pad">Calculate from the recorded rectangular footing</option>
        </select>
      </label>}
      {usePad && (!pad ? <p>Reconfirm the recorded footing for this post before using its measurements.</p> : <>
        <p>Use this option for anchors that extend directly into the recorded pad with vertical edges parallel to the post faces. Measure the signed anchor centers from the center of bearing along the pad width and length. Yardwork adds the recorded bearing offset. A blank offset means centered bearing.</p>
        <p>Recorded pad · {pad.widthIn} × {pad.lengthIn} in · {pad.thicknessIn} in thick.</p>
        {draft.centers.map((center, index) => <div className="button-row" key={index}>
          {(["widthIn", "lengthIn"] as const).map((axis) => <label className="field" key={axis}>
            Anchor {index + 1} offset along {axis === "widthIn" ? "width" : "length"} (in)
            <input type="number" step="any" value={center[axis]} onChange={(event) => change({
              centers: draft.centers.map((entry, i) => i === index ? { ...entry, [axis]: event.target.value } : entry),
            })} />
          </label>)}
        </div>)}
      </>)}
      <label className="field">Concrete cracking basis
        <select value={draft.concrete} onChange={(event) => change({ concrete: event.target.value as typeof draft.concrete })}>
          <option value="cracked">Cracked concrete</option>
          <option value="uncracked">Documented uncracked concrete</option>
        </select>
      </label>
      <label className="field">Catalog seismic applicability
        <select value={draft.seismic} onChange={(event) => change({ seismic: event.target.value })}>
          <option value="">Select the documented project category</option>
          <option value="A-B">Seismic Design Category A or B</option>
          <option value="detached-one-two-family-C">Detached one- or two-family dwelling in Category C</option>
        </select>
      </label>
      {numberFields.map(([key, label]) => {
        if (usePad && (key === "edgeIn" || key === "thicknessIn")) return null;
        if (key === "concretePsi" && row.method !== "SET-3G" || key === "pedestalDiameterIn" && row.diameter === null) return null;
        return <label className="field" key={key}>{label}
          <input type="number" min="0" step="any" value={draft[key]} onChange={(event) => change({ [key]: event.target.value })} />
        </label>;
      })}
      {review?.governing && <p>Nearest edge · {Number(review.governing.distance.toPrecision(5))} in from anchor {review.governing.bolt + 1} to the {review.governing.side} edge.</p>}
      {review?.problem && <p role="status">{review.problem}</p>}
      {review && review.problem === undefined && <p role="status">Catalog anchorage · {review.uplift.toLocaleString("en-US")} lbf uplift · {review.f1} lbf F1 · {review.f2} lbf F2.</p>}
      <label className="checkbox-field">
        <input type="checkbox" checked={draft.confirmed} disabled={!review || review.problem !== undefined}
          onChange={(event) => change({ confirmed: event.target.checked })} />
        <span>The documented two-anchor installation matches the catalog detail, including anchor specification, concrete condition, geometry, embedment, and applicable code conditions.</span>
      </label>
    </>}
  </fieldset>;
}
