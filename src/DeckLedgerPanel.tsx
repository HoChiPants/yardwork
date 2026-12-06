import { useState } from "react";
import { deckLedgerAlternatives, deckLedgerLines, deckLedgerReference, deckLedgerScope, reviewDeckLedger, saveDeckLedger } from "./deckLedgerChecks";
import { reviewDeckLedgerLayout } from "./deckLedgerLayout";
import { deckLedgerInputSchema, type DeckLedgerInput } from "./deckLedgerSchema";
import type { FloorReceiverLoadReview } from "./floorReceiverLoads";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

type Review = ReturnType<typeof reviewDeckLedger>;

function layoutDraft(text: string) {
  return text.trim().split(/\n+/).map((line) => {
    const [station, row, extra] = line.trim().split(/[\s,]+/);
    return { atIn: station && extra === undefined ? Number(station) : undefined, row };
  });
}

export function DeckLedgerPanel({ project, receiver, onChange }: {
  project: Project;
  receiver: FloorReceiverLoadReview;
  onChange?: (project: Project) => void;
}) {
  const review = reviewDeckLedger(project, receiver);
  if (!review.bands.length && !review.evidence) return null;
  return <details className="field-section deck-ledger-check">
    <summary>Check deck ledger attachment</summary>
    <p>{deckLedgerScope}</p>
    <ul aria-label="Saved deck ledger comparison">{deckLedgerLines(project, review).map((line) => <li key={line}>{line}</li>)}</ul>
    <LedgerForm key={JSON.stringify([review.evidence, review.load?.spanIn, review.bands])} project={project} review={review}
      onSave={onChange ? (input) => onChange(saveDeckLedger(project, receiver, input)) : undefined} />
    <p><a href={deckLedgerReference}>2021 IRC R507.9.1.3 tables and figures</a></p>
  </details>;
}

function LedgerForm({ project, review, onSave }: {
  project: Project;
  review: Review;
  onSave?: (input: DeckLedgerInput | null) => void;
}) {
  const { evidence, bands, load } = review;
  const [bandId, setBandId] = useState(evidence?.bandId ?? bands[0]?.bandId ?? "");
  const band = bands.find((row) => row.bandId === bandId);
  const [sheathing, setSheathing] = useState<DeckLedgerInput["sheathing"]>(evidence?.sheathing ?? (band?.gapIn ? "wood" : "direct"));
  const [method, setMethod] = useState<DeckLedgerInput["method"]>(evidence?.method ?? "lag");
  const [upper, setUpper] = useState(evidence?.upperFromTopIn.toString() ?? "");
  const [lower, setLower] = useState(evidence?.lowerFromTopIn.toString() ?? "");
  const [stations, setStations] = useState(evidence?.fasteners.map(({ atIn, row }) => `${atIn}, ${row}`).join("\n") ?? "");
  const [source, setSource] = useState(evidence?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const alternatives = band && load && review.status !== "unavailable" ? deckLedgerAlternatives(band, load.spanIn, sheathing) : [];
  const draft = { bandId, method, sheathing, source,
    upperFromTopIn: upper.trim() ? Number(upper) : undefined, lowerFromTopIn: lower.trim() ? Number(lower) : undefined,
    fasteners: layoutDraft(stations) };
  const parsed = deckLedgerInputSchema.safeParse(draft);
  const preview = band && load && parsed.success && review.status !== "unavailable"
    ? reviewDeckLedgerLayout(band, load.spanIn, parsed.data, parsed.data) : undefined;
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (band && confirmed && parsed.success && review.status !== "unavailable") onSave?.(parsed.data);
  }}>
    {bands.length > 0 && <label className="field">House band joist
      <select value={bandId} onChange={(event) => {
        const id = event.target.value;
        setBandId(id);
        setSheathing(bands.find((option) => option.bandId === id)?.gapIn ? "wood" : "direct");
        setConfirmed(false);
      }}>{!band && <option value={bandId}>Select current backing</option>}
        {bands.map(({ bandId: id }) => <option key={id} value={id}>{partLabel(project, id)}</option>)}
      </select>
    </label>}
    {band && <>
      <label className="field">Layer between ledger and band
        <select value={sheathing} onChange={(event) => { setSheathing(event.target.value as DeckLedgerInput["sheathing"]); setConfirmed(false); }}>
          <option value="direct">Direct contact</option>
          <option value="wood">Wood structural panel or solid sawn sheathing</option>
          <option value="other-bolt">Other sheathing permitted with through-bolts</option>
        </select>
      </label>
      <p>{Number(band.gapIn.toFixed(3))} in modeled gap between wood faces.</p>
    </>}
    {!!alternatives.length && <ul aria-label="Deck ledger fastener options">{alternatives.map((option) => <li key={option.method}>
      {option.detail} {option.proposal && <button type="button" className="text-button" onClick={() => {
        const { upperFromTopIn, lowerFromTopIn, fasteners } = option.proposal!;
        setMethod(option.method);
        setUpper(String(upperFromTopIn));
        setLower(String(lowerFromTopIn));
        setStations(fasteners.map(({ atIn, row }) => `${atIn}, ${row}`).join("\n"));
        setConfirmed(false);
      }}>Use {option.method === "lag" ? "lag screw" : "through-bolt"} layout</button>}
    </li>)}</ul>}
    {onSave && band && review.status !== "unavailable" && <>
      <label className="field">Recorded fastener
        <select value={method} onChange={(event) => { setMethod(event.target.value as DeckLedgerInput["method"]); setConfirmed(false); }}>
          <option value="lag">½ in lag screw</option>
          <option value="bolt">½ in through-bolt</option>
        </select>
      </label>
      <label className="field">Upper row from ledger top (in)
        <input type="number" step="any" min={0} required value={upper} onChange={(event) => { setUpper(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="field">Lower row from ledger top (in)
        <input type="number" step="any" min={0} required value={lower} onChange={(event) => { setLower(event.target.value); setConfirmed(false); }} />
      </label>
      <label className="field">Fastener stations from ledger start (in)
        <textarea value={stations} onChange={(event) => { setStations(event.target.value); setConfirmed(false); }}
          required rows={4} placeholder={"2, upper\n24, lower"} />
      </label>
      <p>Enter one station and row per line, measured from the ledger’s stock start. Verify clearance around the hanger screws and access to the inside of the band.</p>
      <p>Specify ½ in hot-dipped galvanized or stainless steel fasteners with applicable washers. Lag screw tips must extend past the inside band face. For through-bolts, check washer seating and nut engagement.</p>
      <label className="field">Ledger attachment design basis
        <input value={source} onChange={(event) => { setSource(event.target.value); setConfirmed(false); }} required maxLength={400} />
      </label>
      {preview?.issues.length ? <ul aria-label="Deck ledger draft findings">{preview.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul> : null}
      <label className="checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>The source confirms that the live-load row governs at this site, including snow review. It covers all ledger loads, suitable stock, full band bearing on the house structure, permitted wall layers and the specified fasteners and installation.</span>
      </label>
      <button type="submit" className="button secondary" disabled={!confirmed || !parsed.success}>Save deck ledger comparison</button>
    </>}
    {evidence && onSave && <button type="button" className="text-button" onClick={() => onSave(null)}>Remove ledger comparison</button>}
  </form>;
}
