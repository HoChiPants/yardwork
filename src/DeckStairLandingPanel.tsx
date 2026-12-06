import { useMemo, useState } from "react";
import { StairMemberField } from "./DeckStairPanel";
import { DeckLandingLateralFields, lateralFormDefaults, lateralFormInput } from "./DeckLandingLateralFields";
import { DeckStairLandingFootingFields, footingFormDefaults, footingFormInput } from "./DeckStairLandingFootingFields";
import { DeckStairLandingUpliftFields, upliftFormDefaults, upliftFormInput } from "./DeckStairLandingUpliftFields";
import { evaluateStairLanding, reviewStairLanding, stairLandingReviewLines, stairLandingScope } from "./deckStairLandingChecks";
import { proposeStairLanding, proposedLandingLines } from "./deckStairLandingLayout";
import { deckStairLandingInputSchema, type DeckStairLandingInput } from "./deckStairLandingSchema";
import { stairLandingSupportMembers } from "./deckStairLandingSupports";
import { deckStairAWC, deckStairIRC, stairLandingDepthIn, stairMinimumWidthIn } from "./deckStairLayout";
import { stairLandingMembers, surveyDeckStair } from "./deckStairSurvey";
import type { Project } from "./model";

type Selection = { upperId?: string; landingId?: string; lowerId?: string };
type FlightAction = { upperId: string; lowerId: string; risers: number; widthIn: number };
const numeric = (field: string) => field.trim() ? Number(field) : undefined;
type Route = NonNullable<DeckStairLandingInput["capacity"]>["routes"][number];
const emptyRoute: Route = { joistId: "", postId: "" };

export function DeckStairLandingPanel({ project, initial, focused, onSave, openFlight }: {
  project: Project; initial: Selection; focused: boolean;
  onSave?: (upperId: string, landingId: string, lowerId: string, input: DeckStairLandingInput | null) => void;
  openFlight?: (plan: FlightAction) => void;
}) {
  const first = project.deckStairLandings?.[0];
  const [upperId, setUpper] = useState(initial.upperId ?? first?.upperId ?? "");
  const [lowerId, setLower] = useState(initial.lowerId ?? first?.lowerId ?? "");
  const [landingId, setLanding] = useState(initial.landingId ?? (upperId === first?.upperId && lowerId === first?.lowerId ? first.landingId : ""));
  const members = useMemo(() => stairLandingMembers(project), [project]);
  if (!focused && !first) return null;
  const review = upperId && lowerId && landingId ? reviewStairLanding(project, upperId, landingId, lowerId) : undefined;
  return <details id="deck-stair-landing" className="field-section" open={focused || undefined}>
    <summary>Plan an intermediate stair landing</summary>
    <p>{stairLandingScope}</p>
    <StairMemberField project={project} label="Finished lower surface" options={members.filter(({ id }) => id !== upperId && id !== landingId)} value={lowerId} onChange={setLower} />
    <StairMemberField project={project} label="Finished upper surface" options={members.filter(({ id }) => id !== lowerId && id !== landingId)} value={upperId} onChange={setUpper} />
    <StairMemberField project={project} label="Finished intermediate landing" options={members.filter(({ id }) => id !== upperId && id !== lowerId)} value={landingId} onChange={setLanding} />
    {review && <ul aria-label="Saved intermediate landing review">{stairLandingReviewLines(review).map((line, index) => <li key={index}>{line}</li>)}</ul>}
    {upperId && lowerId && <LandingForm key={JSON.stringify([upperId, lowerId, landingId, review?.evidence, review?.status])}
      project={project} upperId={upperId} lowerId={lowerId} landingId={landingId} evidence={review?.evidence}
      openFlight={openFlight} onSave={onSave ? (input) => onSave(upperId, landingId, lowerId, input) : undefined} />}
    {review?.evidence && onSave && <button type="button" className="text-button" onClick={() => onSave(upperId, landingId, lowerId, null)}>Remove landing review</button>}
    <p><a href={deckStairIRC}>2021 IRC stair landings and live loads</a>{" · "}<a href={deckStairAWC}>AWC DCA 6 stair and independent deck details</a></p>
  </details>;
}

const inputs = {
  widthIn: "Clear flight width (in)",
  stairDeadPsf: "Stair dead load (psf)",
  landingDeadPsf: "Landing dead load (psf)",
  livePsf: "Uniform live load (psf)",
  lowerEdgeLbf: "Documented lower flight receiving edge allowable (lbf)",
  upperEdgeLbf: "Documented upper flight bearing edge allowable (lbf)",
  totalLbf: "Documented total landing and foundation allowable (lbf)",
};
type Field = keyof typeof inputs;

function LandingForm({ project, upperId, lowerId, landingId, evidence, onSave, openFlight }: {
  project: Project; upperId: string; lowerId: string; landingId: string; evidence?: DeckStairLandingInput;
  onSave?: (input: DeckStairLandingInput) => void; openFlight?: (action: FlightAction) => void;
}) {
  const [method, setMethod] = useState<DeckStairLandingInput["method"]>(evidence?.method ?? "cut");
  const [depth, setDepth] = useState(String(stairLandingDepthIn));
  const [values, setValues] = useState<Record<Field, string>>({ widthIn: String(evidence?.widthIn ?? stairMinimumWidthIn),
    stairDeadPsf: String(evidence?.loads.stairDeadPsf ?? 10), landingDeadPsf: String(evidence?.loads.landingDeadPsf ?? 10),
    livePsf: String(evidence?.loads.livePsf ?? 40), lowerEdgeLbf: String(evidence?.capacity?.lowerEdgeLbf ?? ""),
    upperEdgeLbf: String(evidence?.capacity?.upperEdgeLbf ?? ""), totalLbf: String(evidence?.capacity?.totalLbf ?? "") });
  const [record, setRecord] = useState(Boolean(evidence?.capacity));
  const [detail, setDetail] = useState(evidence?.capacity?.detail ?? "");
  const [source, setSource] = useState(evidence?.capacity?.source ?? "");
  const [routes, setRoutes] = useState<Route[]>(evidence?.capacity?.routes ?? [emptyRoute, emptyRoute]);
  const [recordFootings, setRecordFootings] = useState(Boolean(evidence?.capacity?.footings));
  const [footings, setFootings] = useState(() => footingFormDefaults(evidence?.capacity?.footings));
  const [recordUplift, setRecordUplift] = useState(Boolean(evidence?.capacity?.uplift));
  const [uplift, setUplift] = useState(() => upliftFormDefaults(evidence?.capacity?.uplift));
  const [recordLateral, setRecordLateral] = useState(Boolean(evidence?.capacity?.lateral));
  const [lateral, setLateral] = useState(() => lateralFormDefaults(evidence?.capacity?.lateral));
  const [confirmed, setConfirmed] = useState(false);
  const endSurvey = useMemo(() => surveyDeckStair(project, upperId, lowerId), [project, upperId, lowerId]);
  const supports = useMemo(() => stairLandingSupportMembers(project), [project]);
  const frame = endSurvey.frame;
  const placement = frame && numeric(depth) !== undefined && proposeStairLanding(frame.riseIn, frame.runIn, Number(depth), method);
  const base = { upperId, lowerId, landingId, method, widthIn: numeric(values.widthIn), loads: {
    stairDeadPsf: numeric(values.stairDeadPsf), landingDeadPsf: numeric(values.landingDeadPsf), livePsf: numeric(values.livePsf),
  } };
  const capacity = {
    lowerEdgeLbf: numeric(values.lowerEdgeLbf), upperEdgeLbf: numeric(values.upperEdgeLbf), totalLbf: numeric(values.totalLbf),
    routes, detail, source,
  };
  const posts = routes.map(({ postId }) => postId);
  const gravityCapacity = { ...capacity,
    ...(recordFootings && { footings: footingFormInput(footings, posts) }),
  };
  const verticalCapacity = { ...gravityCapacity,
    ...(recordUplift && { uplift: upliftFormInput(uplift) }),
  };
  const parsed = deckStairLandingInputSchema.safeParse({ ...base, ...(record && { capacity: { ...verticalCapacity,
    ...(recordLateral && { lateral: lateralFormInput(lateral, posts) }),
  } }) });
  const verticalOnly = record && deckStairLandingInputSchema.safeParse({ ...base, capacity: verticalCapacity });
  const gravityOnly = record && deckStairLandingInputSchema.safeParse({ ...base, capacity: gravityCapacity });
  const supportOnly = record && deckStairLandingInputSchema.safeParse({ ...base, capacity });
  const noCapacity = deckStairLandingInputSchema.safeParse(base);
  const preview = [parsed, verticalOnly, gravityOnly, supportOnly, noCapacity].find((result) => result && result.success);
  const comparison = preview && preview.success ? preview.data : undefined;
  const result = useMemo(() => comparison && evaluateStairLanding(project, comparison), [project, JSON.stringify(comparison)]);
  const measure = (field: Field, minimum = 0) => <label className="field">{inputs[field]}
    <input type="number" step="any" min={minimum} value={values[field]} required onChange={(event) => setValues({ ...values, [field]: event.target.value })} />
  </label>;
  const updateRoute = (index: number, change: Partial<Route>) => setRoutes(routes.map((route, i) => i === index ? { ...route, ...change } : route));
  const showFlight = (side: "lower" | "upper") => {
    const plan = result?.layout?.[side];
    if (!openFlight || !plan || !comparison) return;
    openFlight({ upperId: side === "lower" ? landingId : upperId, lowerId: side === "lower" ? lowerId : landingId,
      risers: plan.risers, widthIn: comparison.widthIn });
  };
  const level = supports.level.filter(({ id }) => ![upperId, lowerId, landingId].includes(id));
  return <form onChange={() => setConfirmed(false)} onSubmit={(event) => {
    event.preventDefault();
    if (parsed.success && onSave && (!record || confirmed)) { onSave(parsed.data); setConfirmed(false); }
  }}>
    <label className="field">Stringer method for planning<select value={method} onChange={(event) => setMethod(event.target.value as typeof method)}>
      <option value="cut">Cut stringers</option><option value="solid">Solid stringers with tread ledgers</option>
    </select></label>
    {!landingId && <>
      <label className="field">Proposed platform depth (in)<input type="number" step="any" min={stairLandingDepthIn} value={depth}
        onChange={(event) => setDepth(event.target.value)} /></label>
      {placement ? <ul aria-label="Intermediate landing placements">{proposedLandingLines(placement, method).map((line) => <li key={line}>{line}</li>)}</ul> : <p>{endSurvey.error}</p>}
    </>}
    {landingId && <>
      {measure("widthIn", 1)}{measure("stairDeadPsf")}{measure("landingDeadPsf")}{measure("livePsf", 40)}
      {result?.layout && openFlight && <div className="button-row">
        <button type="button" className="text-button" onClick={() => showFlight("lower")}>Review lower flight</button>
        <button type="button" className="text-button" onClick={() => showFlight("upper")}>Review upper flight</button>
      </div>}
      <label className="check-label"><input type="checkbox" checked={record} onChange={(event) => setRecord(event.target.checked)} /> Record landing support capacities</label>
      {record && <fieldset>
        <legend>Independent landing framing and foundation</legend>
        {measure("lowerEdgeLbf", 0.01)}{measure("upperEdgeLbf", 0.01)}{measure("totalLbf", 0.01)}
        {routes.map((route, index) => <fieldset key={index}>
          <legend>Landing bearing route {index + 1}</legend>
          <StairMemberField project={project} label="Framing directly under the landing" options={level} value={route.joistId}
            onChange={(joistId) => updateRoute(index, { joistId })} />
          <StairMemberField project={project} label="Beam under that framing, if used" options={level.filter(({ id }) => id !== route.joistId)}
            value={route.beamId ?? ""} onChange={(beamId) => updateRoute(index, { beamId: beamId || undefined })} />
          <StairMemberField project={project} label="Bearing post" options={supports.posts} value={route.postId}
            onChange={(postId) => updateRoute(index, { postId })} />
          {routes.length > 2 && <button type="button" className="text-button" onClick={() => {
            setRoutes(routes.filter((_, i) => i !== index)); setConfirmed(false);
          }}>Remove route</button>}
        </fieldset>)}
        {routes.length < 8 && <button type="button" className="text-button" onClick={() => {
          setRoutes([...routes, emptyRoute]); setConfirmed(false);
        }}>Add bearing route</button>}
        <label className="field">Framing, anchorage and footing detail<input required maxLength={400} value={detail} onChange={(event) => setDetail(event.target.value)} /></label>
        <label className="field">Landing design source and revision<input required maxLength={400} value={source} onChange={(event) => setSource(event.target.value)} /></label>
        <label className="check-label"><input type="checkbox" checked={recordFootings} onChange={(event) => setRecordFootings(event.target.checked)} /> Compare individual centered footings</label>
        {recordFootings && <DeckStairLandingFootingFields project={project} postIds={posts} value={footings} onChange={setFootings} />}
        <label className="check-label"><input type="checkbox" checked={recordUplift} onChange={(event) => setRecordUplift(event.target.checked)} /> Record uplift connections and foundation resistance</label>
        {recordUplift && <DeckStairLandingUpliftFields project={project} preview={result?.uplift} value={uplift}
          onChange={(next) => { setUplift(next); setConfirmed(false); }} />}
        <label className="check-label"><input type="checkbox" checked={recordLateral} onChange={(event) => setRecordLateral(event.target.checked)} /> Compare bracing and lateral load cases</label>
        {recordLateral && <DeckLandingLateralFields project={project} postIds={posts} value={lateral}
          onChange={(next) => { setLateral(next); setConfirmed(false); }} />}
        <label className="check-label"><input type="checkbox" checked={confirmed} onChange={(event) => { event.stopPropagation(); setConfirmed(event.target.checked); }} />
          The source covers both actual flight reactions, the full platform, the bearing routes and the foundations.
        </label>
      </fieldset>}
      {result && <ul aria-label="Intermediate landing preview">
        {[...result.lines, ...result.issues, ...result.missing].map((line, index) => <li key={index}>{line}</li>)}
      </ul>}
      {onSave && <button type="submit" className="button secondary" disabled={!parsed.success || (record && !confirmed)}>Save intermediate landing review</button>}
    </>}
  </form>;
}
