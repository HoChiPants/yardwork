import { useMemo, useState } from "react";
import { deckGuardBuildingPlanning, deckGuardLines, deckGuardMethods, deckGuardParts, deckGuardScope,
  evaluateDeckGuard, modeledGuardRoutes, reviewDeckGuard } from "./deckGuardChecks";
import { deckGuardInputSchema, type DeckGuardInput } from "./deckGuardSchema";
import { deckLedgerReference } from "./deckLedgerChecks";
import type { Piece, Project } from "./model";
import { partLabel } from "./partLabels";

export function DeckGuardPanel({ project, initial, focused, onSave }: {
  project: Project;
  initial?: string;
  focused: boolean;
  onSave?: (postId: string, input: DeckGuardInput | null) => void;
}) {
  const parts = useMemo(() => deckGuardParts(project), [project]);
  const [postId, setPost] = useState(initial ?? project.deckGuardEvidence?.[0]?.postId ?? "");
  const review = postId ? reviewDeckGuard(project, postId) : undefined;
  const current = parts.posts.some(({ id }) => id === postId);
  if (!focused && !parts.posts.length && !project.deckGuardEvidence?.length) return null;
  return <details id="deck-guard-review" className="field-section deck-guard-check" open={focused || undefined}>
    <summary>Check deck guard attachment</summary>
    <p>{deckGuardScope}</p>
    <p>{deckGuardMethods}</p>
    <PartSelect label="Guard post" project={project} pieces={parts.posts} value={postId} onChange={setPost} />
    {review && <ul aria-label="Saved deck guard comparison">
      {deckGuardLines(project, review).map((line, index) => <li key={index}>{line}</li>)}
    </ul>}
    {current && onSave && <GuardForm key={JSON.stringify([postId, review?.evidence, review?.status])}
      project={project} parts={parts} postId={postId} evidence={review?.evidence} onSave={(input) => onSave(postId, input)} />}
    {review?.evidence && onSave && <button type="button" className="text-button" onClick={() => onSave(postId, null)}>
      Remove deck guard record
    </button>}
    <p><a href={deckGuardBuildingPlanning}>2021 IRC R301.5 and R312</a>{" · "}
      <a href={deckLedgerReference}>2021 IRC R507.10</a>{" · "}
      <a href="https://seblog.strongtie.com/2020/08/questions-answered-deck-guard-post-connections-webinar/">Side-mount design examples</a></p>
  </details>;
}

function PartSelect({ label, project, pieces, value, onChange, optional }: {
  label: string; project: Project; pieces: Piece[]; value: string; onChange: (id: string) => void; optional?: boolean;
}) {
  const missing = value && !pieces.some(({ id }) => id === value);
  return <label className="field">{label}<select value={value} required={!optional} onChange={(event) => onChange(event.target.value)}>
    <option value="">{optional ? "Direct connection" : "Choose a modeled part"}</option>
    {missing && <option value={value}>{partLabel(project, value)} · restore or replace part</option>}
    {pieces.map(({ id, name }) => <option key={id} value={id}>{partLabel(project, id)} · {name}</option>)}
  </select></label>;
}

const emptyRoute: Omit<DeckGuardInput["routes"][number], "blockId"> & { blockId?: string } = {
  joistId: "", method: "positive", detail: "",
};
const quantities = {
  heightIn: "Guard top above finished decking (in)",
  downwardLbf: "Documented downward assembly allowable (lbf)",
  tensionBelowIn: "Tension center below finished decking (in)",
  compressionBelowIn: "Compression center below finished decking (in)",
  tensionLbf: "Documented tension allowable (lbf)",
  compressionLbf: "Documented compression allowable (lbf)",
  ratedHeightIn: "Maximum guard height covered by the detail (in)",
  outwardLbf: "Documented outward assembly allowable (lbf)",
};
type Quantity = keyof typeof quantities;

function GuardForm({ project, parts, postId, evidence, onSave }: {
  project: Project; parts: ReturnType<typeof deckGuardParts>; postId: string; evidence?: DeckGuardInput;
  onSave: (input: DeckGuardInput) => void;
}) {
  const [method, setMethod] = useState<DeckGuardInput["method"]>(evidence?.method ?? "side");
  const [deckingId, setDecking] = useState(evidence?.deckingId ?? "");
  const [supportId, setSupport] = useState(evidence?.supportId ?? "");
  const [detail, setDetail] = useState(evidence?.detail ?? "");
  const [source, setSource] = useState(evidence?.source ?? "");
  const [routes, setRoutes] = useState(evidence?.routes ?? [emptyRoute]);
  const [layout, setLayout] = useState<ReturnType<typeof modeledGuardRoutes> | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [values, setValues] = useState<Partial<Record<Quantity, string>>>(() => Object.fromEntries(Object.entries(evidence ?? {})
    .filter(([field, value]) => field in quantities && typeof value === "number").map(([field, value]) => [field, String(value)])));
  const numeric = (field: Quantity) => values[field]?.trim() ? Number(values[field]) : undefined;
  const measure = (field: Quantity) => <label className="field" key={field}>{quantities[field]}
    <input type="number" step="any" min="0" value={values[field] ?? ""} required
      onChange={(event) => setValues({ ...values, [field]: event.target.value })} />
  </label>;
  const common = { method, deckingId, supportId, detail, source, routes, heightIn: numeric("heightIn"), downwardLbf: numeric("downwardLbf") };
  const parsed = deckGuardInputSchema.safeParse(method === "side" ? {
    ...common, tensionBelowIn: numeric("tensionBelowIn"), compressionBelowIn: numeric("compressionBelowIn"),
    tensionLbf: numeric("tensionLbf"), compressionLbf: numeric("compressionLbf"),
  } : { ...common, ratedHeightIn: numeric("ratedHeightIn"), outwardLbf: numeric("outwardLbf") });
  const preview = useMemo(() => parsed.success ? evaluateDeckGuard(project, postId, parsed.data) : undefined,
    [project, postId, JSON.stringify(parsed.success ? parsed.data : null)]);
  const framing = parts.framing.filter(({ id }) => id !== deckingId && id !== supportId);
  const updateRoute = (index: number, change: Partial<DeckGuardInput["routes"][number]>) =>
    setRoutes(routes.map((route, row) => row === index ? { ...route, ...change } : route));

  return <form onChange={() => setConfirmed(false)} onSubmit={(event) => {
    event.preventDefault();
    if (confirmed && parsed.success) {
      onSave(parsed.data);
      setConfirmed(false);
    }
  }}>
    <label className="field">Post mount<select value={method} onChange={(event) => setMethod(event.target.value as DeckGuardInput["method"])}>
      <option value="side">Side mount into rim or joist</option><option value="top">Top mount into framing or blocking</option>
    </select></label>
    <PartSelect label="Finished decking on the walking side" project={project} pieces={parts.level} value={deckingId}
      onChange={(id) => { setDecking(id); setLayout(null); }} />
    <PartSelect label="Framing directly receiving the post attachment" project={project} pieces={parts.framing.filter(({ id }) => id !== deckingId)} value={supportId}
      onChange={(id) => { setSupport(id); setLayout(null); }} />
    {measure("heightIn")}
    {method === "side" ? <>
      <p>Measure to the centers of the tension and compression resultants in the documented detail. This comparison applies the full outward load at one post, perpendicular to its attachment face and in line with the resultants.</p>
      {["tensionBelowIn", "compressionBelowIn", "tensionLbf", "compressionLbf"].map((field) => measure(field as Quantity))}
    </> : <>
      <p>Use the manufacturer's allowable for the complete specified assembly, including the anchors, wood framing and routing into adjacent joists.</p>
      {measure("ratedHeightIn")}{measure("outwardLbf")}
    </>}
    {measure("downwardLbf")}
    <label className="field">Attachment and fastener detail<input maxLength={400} required value={detail} onChange={(event) => setDetail(event.target.value)} /></label>
    <label className="field">Manufacturer or engineered source and revision<input maxLength={400} required value={source} onChange={(event) => setSource(event.target.value)} /></label>
    <button type="button" className="button secondary" disabled={!deckingId || !supportId || deckingId === supportId}
      onClick={() => setLayout(modeledGuardRoutes(project, deckingId, supportId))}>Find modeled joist routes</button>
    {layout && (layout.length ? <ul aria-label="Modeled joist route options">{layout.map(({ joistId, blockId }) => <li key={`${joistId}/${blockId ?? "direct"}`}>
      {partLabel(project, supportId)} → {blockId ? `${partLabel(project, blockId)} → ` : ""}{partLabel(project, joistId)}{" "}
      <button type="button" className="text-button" disabled={routes.some((route) => route.joistId === joistId) || routes.length >= 8}
        onClick={() => {
          const draft = { ...emptyRoute, joistId, blockId };
          setRoutes(routes.length === 1 && !routes[0].joistId ? [draft] : [...routes, draft]);
          setConfirmed(false);
        }}>Use route to {partLabel(project, joistId)}</button>
    </li>)}</ul> : <p>Model the receiving framing and a continuous contact route to a joist bearing against this decking.</p>)}
    {routes.map((route, index) => <fieldset key={index}>
      <legend>Route to adjacent joist {index + 1}</legend>
      <PartSelect label="Receiving deck joist" project={project} pieces={framing} value={route.joistId}
        onChange={(joistId) => updateRoute(index, { joistId })} />
      <PartSelect label="Intermediate blocking" project={project} pieces={framing.filter(({ id }) => id !== route.joistId)} value={route.blockId ?? ""}
        onChange={(blockId) => updateRoute(index, { blockId: blockId || undefined })} optional />
      <label className="field">Joist connection<select value={route.method} onChange={(event) =>
        updateRoute(index, { method: event.target.value as DeckGuardInput["routes"][number]["method"] })}>
        <option value="positive">Positive connection that restrains rotation</option><option value="end-grain-withdrawal">End-grain withdrawal alone</option>
      </select></label>
      <label className="field">Fasteners or hardware at every connection on this route
        <input required maxLength={400} value={route.detail} onChange={(event) => updateRoute(index, { detail: event.target.value })} />
      </label>
      {routes.length > 1 && <button type="button" className="text-button" onClick={() => {
        setRoutes(routes.filter((_, i) => i !== index)); setConfirmed(false);
      }}>Remove this route</button>}
    </fieldset>)}
    {routes.length < 8 && <button type="button" className="text-button" onClick={() => {
      setRoutes([...routes, emptyRoute]); setConfirmed(false);
    }}>Add adjacent joist route</button>}
    {preview && <ul aria-label="Deck guard comparison preview">{[...preview.comparisons, ...preview.issues].map((line, index) => <li key={index}>{line}</li>)}</ul>}
    <label className="check-label"><input type="checkbox" checked={confirmed} onChange={(event) => {
      event.stopPropagation(); setConfirmed(event.target.checked);
    }} /> The detail and allowables match this framing, fastener schedule, joist routes and load application. This level-deck guard is separate from any handrail.</label>
    <button type="submit" className="button secondary" disabled={!confirmed || !parsed.success || preview?.unavailable}>Save deck guard comparison</button>
  </form>;
}
