import { useMemo, useState } from "react";
import { evaluateDeckStair, reviewDeckStair, stairKey, stairReviewLines, stairScope } from "./deckStairChecks";
import { dcaStair, deckStairAWC, deckStairIRC, stairDimension, stairLayoutOptions } from "./deckStairLayout";
import { deckStairInputSchema, type DeckStairInput } from "./deckStairSchema";
import { stairLandingMembers, surveyDeckStair } from "./deckStairSurvey";
import { levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import type { Piece, Project } from "./model";
import { partLabel } from "./partLabels";

type Selection = { upperId?: string; lowerId?: string; risers?: number; widthIn?: number };
export function DeckStairPanel({ project, initial, focused, onSave, onSplit }: {
  project: Project; initial: Selection; focused: boolean;
  onSave?: (upperId: string, lowerId: string, input: DeckStairInput | null) => void;
  onSplit?: (upperId: string, lowerId: string) => void;
}) {
  const [upperId, setUpper] = useState(initial.upperId ?? project.deckStairFlights?.[0]?.upperId ?? "");
  const [lowerId, setLower] = useState(initial.lowerId ?? project.deckStairFlights?.[0]?.lowerId ?? "");
  const landings = useMemo(() => stairLandingMembers(project), [project]);
  if (!focused && !project.deckStairFlights?.length && landings.length < 2) return null;
  const review = upperId && lowerId ? reviewDeckStair(project, upperId, lowerId) : undefined;
  const pair = stairKey(upperId, lowerId);
  return <details id="deck-stair-review" className="field-section" open={focused || undefined}>
    <summary>Plan a straight deck stair</summary>
    <p>{stairScope}</p>
    <StairMemberField project={project} label="Finished upper landing" options={landings} value={upperId} onChange={setUpper} />
    <StairMemberField project={project} label="Finished lower landing" options={landings.filter(({ id }) => id !== upperId)} value={lowerId} onChange={setLower} />
    {review && <ul aria-label="Saved stair review">{stairReviewLines(review).map((line, index) => <li key={index}>{line}</li>)}</ul>}
    {review && onSplit && <button type="button" className="text-button" onClick={() => onSplit(upperId, lowerId)}>Compare an intermediate landing</button>}
    {review && onSave && <StairForm key={JSON.stringify([pair, review.evidence, review.status])} project={project} upperId={upperId} lowerId={lowerId}
      preferred={initial.upperId === upperId && initial.lowerId === lowerId ? initial : undefined}
      saved={review.evidence} onSave={(input) => onSave(upperId, lowerId, input)} />}
    {review?.evidence && onSave && <button type="button" className="text-button" onClick={() => onSave(upperId, lowerId, null)}>Remove saved stair</button>}
    <p><a href={deckStairIRC}>2021 IRC stair layout and attachment</a>{" · "}<a href={deckStairAWC}>AWC DCA 6 stringer and connection details</a></p>
  </details>;
}

export function StairMemberField({ project, label, options, value, onChange }: {
  project: Project; label: string; options: Piece[]; value: string; onChange: (id: string) => void;
}) {
  return <label className="field">{label}<select value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">Choose a modeled member</option>
    {value && !options.some(({ id }) => id === value) && <option value={value}>{partLabel(project, value)} · restore or replace member</option>}
    {options.map(({ id, name }) => <option key={id} value={id}>{partLabel(project, id)} · {name}</option>)}
  </select></label>;
}

const measures = {
  spanIn: "Horizontal span between end supports (in)",
  blankDepthIn: "Stringer blank depth (in)",
  blankThicknessIn: "Stringer blank thickness (in)",
  spacingIn: "Largest stringer spacing on center (in)",
  count: "Number of stringers",
  throatIn: "Minimum cut-stringer throat perpendicular to the slope (in)",
  hangerLbf: "Documented vertical allowable per sloped hanger (lbf)",
};
type FramingMeasure = keyof typeof measures;
const toNumber = (value?: string) => value?.trim() ? Number(value) : undefined;

function StairForm({ project, upperId, lowerId, preferred, saved, onSave }: {
  project: Project; upperId: string; lowerId: string; preferred?: Selection; saved?: DeckStairInput; onSave: (input: DeckStairInput) => void;
}) {
  const survey = useMemo(() => surveyDeckStair(project, upperId, lowerId), [project, upperId, lowerId]);
  const options = survey.frame && stairLayoutOptions(survey.frame.riseIn, survey.frame.runIn);
  const [width, setWidth] = useState(String(saved?.clearWidthIn ?? preferred?.widthIn ?? 36));
  const [count, setCount] = useState(String(saved?.risers ?? preferred?.risers ?? ""));
  const [nosing, setNosing] = useState(saved?.nosingIn === undefined ? "" : String(saved.nosingIn));
  const [thickness, setThickness] = useState(saved?.treadThicknessIn === undefined ? "" : String(saved.treadThicknessIn));
  const [handrail, setHandrail] = useState(saved?.handrail ?? "");
  const [recordFraming, setRecordFraming] = useState(Boolean(saved?.framing));
  const [method, setMethod] = useState<NonNullable<DeckStairInput["framing"]>["method"]>(saved?.framing?.method ?? "cut");
  const [upperSupportId, setReceiver] = useState(saved?.framing?.upperSupportId ?? "");
  const [upperDetail, setUpperDetail] = useState(saved?.framing?.upperDetail ?? "");
  const [bottomDetail, setBottomDetail] = useState(saved?.framing?.bottomDetail ?? "");
  const [source, setSource] = useState(saved?.framing?.source ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [values, setValues] = useState<Partial<Record<FramingMeasure, string>>>(() => ({
    blankDepthIn: String(dcaStair.blankDepthIn), blankThicknessIn: String(dcaStair.blankThicknessIn),
    ...Object.fromEntries(Object.entries(saved?.framing ?? {}).filter(([key, value]) => key in measures && typeof value === "number")
      .map(([key, value]) => [key, String(value)])),
  }));
  const risers = count || String(options?.minimumRisers ?? "");
  const layout = { upperId, lowerId, clearWidthIn: toNumber(width), risers: toNumber(risers),
    treadThicknessIn: toNumber(thickness), nosingIn: toNumber(nosing), handrail: handrail.trim() || undefined };
  const framing = { method, upperSupportId, upperDetail, bottomDetail, source,
    ...Object.fromEntries(Object.keys(measures).filter((field) => method === "cut" || field !== "throatIn")
      .map((field) => [field, toNumber(values[field as FramingMeasure])])),
  };
  const parsed = deckStairInputSchema.safeParse({ ...layout, ...(recordFraming && { framing }) });
  const geometry = deckStairInputSchema.safeParse(layout);
  const previewInput = parsed.success ? parsed.data : geometry.success ? geometry.data : undefined;
  const preview = useMemo(() => previewInput ? evaluateDeckStair(project, previewInput) : undefined, [project, JSON.stringify(previewInput)]);
  if (!survey.frame) return <p>{survey.error}</p>;
  const supports = project.pieces.filter((piece) => !piece.offcut && ![upperId, lowerId].includes(piece.id) &&
    isSawnFramingStock(piece.material) && levelFloorMember(piece));
  return <form onChange={() => setConfirmed(false)} onSubmit={(event) => {
    event.preventDefault();
    if (parsed.success && (!recordFraming || confirmed)) { onSave(parsed.data); setConfirmed(false); }
  }}>
    {options?.options.length ? <ul aria-label="Equal stair layouts">{options.options.map((option) => <li key={option.risers}>
      {option.risers} risers at {stairDimension(option.riserIn)} in · {option.treads} treads at {stairDimension(option.treadIn)} in.{" "}
      <button type="button" className="text-button" onClick={() => { setCount(String(option.risers)); setConfirmed(false); }}>Use {option.risers} risers</button>
    </li>)}</ul> : <p>This rise needs at least {options?.minimumRunIn} in between finished edges for an equal flight.</p>}
    <label className="field">Number of equal risers<input type="number" step="1" min="2" max="1201" value={risers} onChange={(event) => setCount(event.target.value)} /></label>
    <label className="field">Planned clear flight width above the handrail (in)<input type="number" step="any" min="1" value={width}
      onChange={(event) => setWidth(event.target.value)} /></label>
    <label className="field">Finished nosing projection (in)<input type="number" step="any" min="0" value={nosing} onChange={(event) => setNosing(event.target.value)} /></label>
    <label className="field">Tread stock thickness (in)<input type="number" step="any" min="0.01" value={thickness} onChange={(event) => setThickness(event.target.value)} /></label>
    <label className="field">Handrail detail where required<input maxLength={400} value={handrail} onChange={(event) => setHandrail(event.target.value)} /></label>
    {preview?.plan && preview.plan.positions.length <= 30 && <details>
      <summary>Leading-edge layout marks</summary>
      <table><thead><tr><th>Edge</th><th>From first nosing (in)</th><th>Above lower landing (in)</th>
        {toNumber(thickness) !== undefined && <th>Seat above lower landing (in)</th>}</tr></thead>
        <tbody>{preview.plan.positions.map(({ stationIn, riseIn, seatIn }, index) => <tr key={index}>
          <th scope="row">{index === preview.plan!.treads ? "Upper edge" : `Tread ${index + 1}`}</th>
          <td>{stairDimension(stationIn)}</td><td>{stairDimension(riseIn)}</td>
          {toNumber(thickness) !== undefined && <td>{seatIn === undefined ? "—" : stairDimension(seatIn)}</td>}
        </tr>)}</tbody>
      </table>
    </details>}
    <label className="check-label"><input type="checkbox" checked={recordFraming} onChange={(event) => setRecordFraming(event.target.checked)} /> Record an AWC stringer and hanger detail</label>
    {recordFraming && <fieldset>
      <legend>Stringer, receiver and bottom bearing</legend>
      <label className="field">Stringer method<select value={method} onChange={(event) => setMethod(event.target.value as typeof method)}>
        <option value="cut">Cut 2×12 with treads on the seats</option><option value="solid">Solid 2×12 with tread ledgers</option>
      </select></label>
      <StairMemberField project={project} label="Upper structural receiver" options={supports} value={upperSupportId} onChange={setReceiver} />
      {(Object.keys(measures) as FramingMeasure[]).filter((field) => method === "cut" || field !== "throatIn").map((field) => <label className="field" key={field}>{measures[field]}
        <input type="number" step={field === "count" ? 1 : "any"} min={field === "count" ? 2 : 0.01} value={values[field] ?? ""} required
          onChange={(event) => setValues({ ...values, [field]: event.target.value })} />
      </label>)}
      <label className="field">Upper hanger, fasteners and receiving framing<input maxLength={400} required value={upperDetail} onChange={(event) => setUpperDetail(event.target.value)} /></label>
      <label className="field">Bottom landing bearing and positive anchorage<input maxLength={400} required value={bottomDetail} onChange={(event) => setBottomDetail(event.target.value)} /></label>
      <label className="field">Applicable detail and product source<input maxLength={400} required value={source} onChange={(event) => setSource(event.target.value)} /></label>
      <label className="check-label"><input type="checkbox" checked={confirmed} onChange={(event) => { event.stopPropagation(); setConfirmed(event.target.checked); }} />
        The source matches this flight, including lumber grade and treatment, tread connections, support positions and the installed hanger schedule.
      </label>
    </fieldset>}
    {preview && <ul aria-label="Stair comparison preview">
      {[...preview.comparisons, ...preview.issues, ...preview.missing].map((line, index) => <li key={index}>{line}</li>)}
    </ul>}
    <button type="submit" className="button secondary" disabled={!parsed.success || (recordFraming && !confirmed)}>Save deck stair comparison</button>
  </form>;
}
