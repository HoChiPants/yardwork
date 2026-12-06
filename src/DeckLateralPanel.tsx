import { useState } from "react";
import { deckLedgerReference } from "./deckLedgerChecks";
import { deckLateralLines, deckLateralScope, deckTieStation, reviewDeckLateral, saveDeckLateral } from "./deckLateralChecks";
import { deckLateralMethods, proposeDeckLateralTies, reviewDeckLateralLayout } from "./deckLateralLayout";
import { deckLateralInputSchema, type DeckLateralInput, type DeckLateralMethod } from "./deckLateralSchema";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

type Review = ReturnType<typeof reviewDeckLateral>;
const emptyTie = { joistId: "", atIn: "", allowableLbf: "", detail: "", anchor: "top-plate", penetrationIn: "" };

export function DeckLateralPanel({ project, receiver, onChange }: {
  project: Project;
  receiver: FloorReceiverLoadReview;
  onChange?: (project: Project) => void;
}) {
  if (!receiver.ledgerJoistIds?.length && !project.deckLateralEvidence?.some(({ ledgerId }) => ledgerId === receiver.pieceId))
    return null;
  const review = reviewDeckLateral(project, receiver);
  if (!review.context?.bands.length && !review.evidence) return null;
  return <details className="field-section deck-lateral-check">
    <summary>Check deck lateral ties</summary>
    <p>{deckLateralScope}</p>
    <ul aria-label="Saved deck lateral comparison">{deckLateralLines(project, review).map((line, i) => <li key={i}>{line}</li>)}</ul>
    {review.context && review.status !== "unavailable" && onChange && <LateralForm
      key={JSON.stringify([review.evidence, review.context])} project={project} review={review} context={review.context}
      onSave={(input) => onChange(saveDeckLateral(project, receiver, input))} />}
    {review.evidence && onChange && <button type="button" className="text-button"
      onClick={() => onChange(saveDeckLateral(project, receiver, null))}>Remove lateral connection record</button>}
    <p><a href={deckLedgerReference}>2021 IRC R507.9.2 figures</a>
      {" · "}<a href="https://www.strongtie.com/resources/product-installers-guide/dtt2z-installation">Floor-framing product example</a>
      {" · "}<a href="https://www.strongtie.com/resources/product-installers-guide/dtt1zkt-installation">Wall-framing product example</a></p>
  </details>;
}

function LateralForm({ project, review, context, onSave }: {
  project: Project;
  review: Review;
  context: NonNullable<Review["context"]>;
  onSave: (input: DeckLateralInput) => void;
}) {
  const { evidence } = review;
  const { bands, ledgerBandId, lengthIn, slots } = context;
  const [chosenBand, setChosenBand] = useState(evidence?.bandId ?? bands[0]?.bandId ?? "");
  const bandId = ledgerBandId || chosenBand;
  const [method, setMethod] = useState<DeckLateralMethod>(evidence?.method ?? "floor-joists");
  const [start, setStart] = useState(String(evidence?.deckStartIn ?? 0));
  const [end, setEnd] = useState(String(evidence?.deckEndIn ?? lengthIn));
  const [spacing, setSpacing] = useState(evidence?.method === "floor-joists" ? String(evidence.sheathingSpacingIn) : "");
  const [even, setEven] = useState(evidence?.method === "wall-framing" && evidence.evenDistributionConfirmed);
  const [source, setSource] = useState(evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [drafts, setDrafts] = useState<(typeof emptyTie)[]>(() => evidence?.devices.map((device) => ({
    joistId: device.joistId, atIn: String(device.atIn), allowableLbf: String(device.allowableLbf), detail: device.detail,
    anchor: "anchor" in device ? device.anchor : "top-plate", penetrationIn: "penetrationIn" in device ? String(device.penetrationIn) : "",
  })) ?? []);
  const edit = (index: number, changed: typeof emptyTie) => {
    const previous = drafts[index];
    setDrafts(drafts.map((tie, i) => i === index ? changed : tie));
    setConfirmed(false);
    if (previous.joistId !== changed.joistId || previous.atIn !== changed.atIn) setEven(false);
  };
  const numeric = (value: string) => value.trim() ? Number(value) : undefined;
  const common = { bandId, method, deckStartIn: numeric(start), deckEndIn: numeric(end), source };
  const ties = drafts.map(({ joistId, atIn, allowableLbf, detail }) => ({
    joistId, atIn: numeric(atIn), allowableLbf: numeric(allowableLbf), detail,
  }));
  const parsed = deckLateralInputSchema.safeParse(method === "floor-joists"
    ? { ...common, sheathingSpacingIn: numeric(spacing), devices: ties }
    : { ...common, evenDistributionConfirmed: even, devices: ties.map((tie, index) => ({
      ...tie, anchor: drafts[index].anchor, penetrationIn: numeric(drafts[index].penetrationIn),
    })) });
  const preview = parsed.success ? reviewDeckLateralLayout(slots, lengthIn, parsed.data) : undefined;
  const alternatives = (Object.keys(deckLateralMethods) as DeckLateralMethod[]).map((choice) => ({
    choice, ...deckLateralMethods[choice],
    slots: proposeDeckLateralTies(slots, choice, lengthIn, { deckStartIn: numeric(start) ?? NaN, deckEndIn: numeric(end) ?? NaN }),
  }));
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (confirmed && parsed.success && bands.some((band) => band.bandId === bandId)) onSave(parsed.data);
  }}>
    <label className="field">House band at lateral connection
      <select value={bandId} disabled={!!ledgerBandId} onChange={(event) => { setChosenBand(event.target.value); setConfirmed(false); }}>
        {!bands.some((band) => band.bandId === bandId) && <option value={bandId}>Select current backing</option>}
        {bands.map(({ bandId: id }) => <option value={id} key={id}>{partLabel(project, id)}</option>)}
      </select>
    </label>
    <label className="field">Deck start from ledger start (in)
      <input type="number" step="any" value={start} onChange={(event) => { setStart(event.target.value); setConfirmed(false); }} required />
    </label>
    <label className="field">Deck end from ledger start (in)
      <input type="number" step="any" value={end} onChange={(event) => { setEnd(event.target.value); setConfirmed(false); }} required />
    </label>
    <ul aria-label="Deck lateral connection options">{alternatives.map((option) => <li key={option.choice}>
      {option.label} · {option.minimumLbf} lbf minimum allowable tension at each tie.
      {option.slots.length ? <> Model locations · {option.slots.map(({ joistId }) => partLabel(project, joistId)).join(", ")}.{" "}
        <button type="button" className="text-button" onClick={() => {
          setMethod(option.choice);
          setDrafts(option.slots.map(({ joistId, centerIn }) => ({ ...emptyTie, joistId, atIn: String(deckTieStation(centerIn)) })));
          setConfirmed(false);
          setEven(false);
        }}>Use {option.choice === "floor-joists" ? "floor framing" : "wall framing"} locations</button>
      </> : " The modeled joists do not provide the end locations and count for this detail."}
    </li>)}</ul>
    <label className="field">Recorded lateral connection detail
      <select value={method} onChange={(event) => { setMethod(event.target.value as DeckLateralMethod); setConfirmed(false); setEven(false); }}>
        <option value="floor-joists">House floor framing</option>
        <option value="wall-framing">House wall framing</option>
      </select>
    </label>
    {method === "floor-joists" ? <label className="field">Greatest floor sheathing nail spacing along receiving joists (in)
      <input type="number" step="any" min={0} value={spacing} onChange={(event) => { setSpacing(event.target.value); setConfirmed(false); }} required />
    </label> : <p>Verify parallel house and deck joists. For this detail, use the specified fully threaded ⅜ in anchor screw with a pilot hole and center it in the wall framing.</p>}
    {drafts.map((tie, index) => <fieldset key={index}>
      <legend>Tension tie {index + 1}</legend>
      <label className="field">Deck joist
        <select required value={tie.joistId} onChange={(event) => {
          const joistId = event.target.value;
          const center = slots.find((slot) => slot.joistId === joistId)?.centerIn;
          edit(index, { ...tie, joistId, atIn: center === undefined ? "" : String(deckTieStation(center)) });
        }}>
          {!slots.some(({ joistId }) => joistId === tie.joistId) && <option value={tie.joistId}>Select a modeled joist</option>}
          {slots.map(({ joistId }) => <option key={joistId} value={joistId}>{partLabel(project, joistId)}</option>)}
        </select>
      </label>
      <label className="field">Tie station from ledger start (in)
        <input type="number" step="any" value={tie.atIn} onChange={(event) => edit(index, { ...tie, atIn: event.target.value })} required />
      </label>
      <label className="field">Documented allowable tension (lbf)
        <input type="number" step="any" min={0} value={tie.allowableLbf} onChange={(event) => edit(index, { ...tie, allowableLbf: event.target.value })} required />
      </label>
      <label className="field">Device and house attachment detail
        <input maxLength={400} value={tie.detail} onChange={(event) => edit(index, { ...tie, detail: event.target.value })} required />
      </label>
      {method === "wall-framing" && <>
        <label className="field">House anchor framing
          <select value={tie.anchor} onChange={(event) => edit(index, { ...tie, anchor: event.target.value })}>
            <option value="top-plate">Top plate</option><option value="stud">Stud</option><option value="header">Header</option>
          </select>
        </label>
        <label className="field">Anchor penetration into house framing (in)
          <input type="number" step="any" min={0} value={tie.penetrationIn} onChange={(event) => edit(index, { ...tie, penetrationIn: event.target.value })} required />
        </label>
      </>}
      <button type="button" className="text-button" onClick={() => { setDrafts(drafts.filter((_, i) => i !== index)); setConfirmed(false); setEven(false); }}>Remove tie {index + 1}</button>
    </fieldset>)}
    {drafts.length < 64 && <button type="button" className="text-button" onClick={() => {
      setDrafts([...drafts, emptyTie]); setConfirmed(false); setEven(false);
    }}>Add tension tie</button>}
    <label className="field">Deck lateral design source
      <input value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} required maxLength={400} />
    </label>
    {preview?.intervals.length ? <p>Tie intervals · {preview.intervals.map(deckTieStation).join(", ")} in.</p> : null}
    {method === "wall-framing" && <label className="checkbox-field">
      <input type="checkbox" checked={even} onChange={(event) => { setEven(event.target.checked); setConfirmed(false); }} />
      <span>The recorded wall-framing ties are evenly distributed along this ledger.</span>
    </label>}
    <label className="checkbox-field">
      <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      <span>The source covers the adopted detail, measured deck ends, hardware and actual framing, and the lateral load path into the house and ground.</span>
    </label>
    {preview?.issues.length ? <ul aria-label="Deck lateral draft findings">{preview.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul> : null}
    <button type="submit" className="button secondary" disabled={!confirmed || !parsed.success || !bands.some((band) => band.bandId === bandId)}>
      Save deck lateral comparison
    </button>
  </form>;
}
