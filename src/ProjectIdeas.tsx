import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { archwayLayout, type ArchwayMeasurements } from "./archwayLayout";
import type { BuildFixtureId } from "./buildFixtures";
import {
  ideaCategories, ideaStartLabels, projectIdeaBrief, projectIdeaStarter, searchProjectIdeas, type ProjectIdea, type ProjectIdeaTool,
} from "./homeProjectCatalog";
import { LengthInput } from "./LengthInput";
import {
  compareImprovement, improvementGoals, improvementMeasurementFields, type ImprovementGoal, type ImprovementMeasurements,
} from "./homeProjectImprovements";
import "./ProjectIdeas.css";

const batch = 24;
const inches = (n: number) => `${Number(n.toFixed(2))} in`;

type ImprovementRecord = { title: string; values: ImprovementMeasurements };

export function ProjectIdeas({ savedMeasurements, onStudy, onWorkshop, onTool, onSaveBrief }: {
  savedMeasurements?: Record<string, ImprovementMeasurements>;
  onStudy: (id: BuildFixtureId) => void;
  onWorkshop: (starter: string) => void;
  onTool: (tool: ProjectIdeaTool) => void;
  onSaveBrief: (notes: string, improvement?: ImprovementRecord) => string;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [kind, setKind] = useState("");
  const [goal, setGoal] = useState<ImprovementGoal>();
  const [measurements, setMeasurements] = useState<Record<string, ImprovementMeasurements>>(() => savedMeasurements ?? {});
  const [limit, setLimit] = useState(batch);
  const [idea, setIdea] = useState<ProjectIdea | null>(null);
  const [custom, setCustom] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customNotes, setCustomNotes] = useState("");
  const [arch, setArch] = useState<ArchwayMeasurements>({
    width: NaN, height: NaN, depth: NaN, rise: NaN, shape: "circular",
  });
  const [notice, setNotice] = useState<{ brief: string; text: string }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const lastChoice = useRef<HTMLButtonElement>(null);
  const lastChoiceTitle = useRef("");
  const results = searchProjectIdeas(query, category, goal).filter(({ start }) => !kind || start.kind === kind);

  useEffect(() => {
    if (idea || custom) heading.current?.focus();
    else if (lastChoice.current?.isConnected) lastChoice.current.focus();
    else search.current?.focus();
  }, [idea, custom]);

  if (custom) {
    const title = customTitle.trim(), notes = customNotes.trim();
    const brief = [title, notes].filter(Boolean).join("\n\n");
    return (
      <div className="home-ideas home-idea-detail">
        <button type="button" className="text-button" onClick={() => setCustom(false)}><ArrowLeft size={15} /> Home project ideas</button>
        <h2 ref={heading} id="modal-title" tabIndex={-1}>Custom project</h2>
        <label className="field">Project name
          <input value={customTitle} maxLength={120} onChange={(event) => setCustomTitle(event.target.value)} />
        </label>
        <label className="field">What you want to build
          <textarea value={customNotes} maxLength={2700} rows={5} onChange={(event) => setCustomNotes(event.target.value)}
            placeholder="Include the site, dimensions, what already exists and how you want to use it." />
        </label>
        <div className="button-row">
          <button type="button" className="button primary" disabled={!title || !notes}
            onClick={() => onWorkshop(`Plan ${title}.\n\n${notes}`)}>Use in Workshop chat</button>
          <button type="button" className="button secondary" disabled={!title || !notes}
            onClick={() => setNotice({ brief, text: onSaveBrief(brief) })}>Add brief to project notes</button>
        </div>
        {notice?.brief === brief && <p role="status">{notice.text}</p>}
      </div>
    );
  }

  if (!idea) return (
    <div className="home-ideas">
      <h2 id="modal-title">Home project ideas</h2>
      <div className="home-ideas-filters">
        <label className="search-field">
          <Search size={16} aria-hidden="true" />
          <input ref={search} type="search" aria-label="Search home projects" placeholder="Search archways, built-ins, decks…"
            value={query} onChange={(event) => { setQuery(event.target.value); setLimit(batch); }} />
        </label>
        <label className="field home-idea-goal">
          What do you want to improve?
          <select value={goal ?? ""} onChange={(event) => {
            setGoal(improvementGoals.find((choice) => choice === event.target.value));
            setLimit(batch);
          }}>
            <option value="">All goals</option>
            {improvementGoals.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="field">
          Area
          <select value={category} onChange={(event) => { setCategory(event.target.value); setLimit(batch); }}>
            <option value="">All areas</option>
            {ideaCategories.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="field">
          Starting point
          <select value={kind} onChange={(event) => { setKind(event.target.value); setLimit(batch); }}>
            <option value="">All starting points</option>
            {Object.entries(ideaStartLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="home-ideas-results">
        <p role="status">{results.length} {results.length === 1 ? "project" : "projects"}</p>
        <button type="button" className="text-button" onClick={() => { setNotice(undefined); setCustom(true); }}>Plan a different project <ArrowRight size={14} /></button>
      </div>
      {results.length === 0 && <p className="small-note">Try another search or broaden the filters.</p>}
      <ul className="home-ideas-list">
        {results.slice(0, limit).map((choice) => (
          <li key={choice.title}>
            <button type="button" className="home-idea-choice"
              ref={lastChoiceTitle.current === choice.title ? lastChoice : undefined}
              onClick={() => {
                lastChoiceTitle.current = choice.title;
                setNotice(undefined);
                setIdea(choice);
              }}>
              <span>
                <strong>{choice.title}</strong>
                <small>{choice.improvement?.benefit ?? choice.category}</small>
              </span>
              <span className="home-idea-kind">{ideaStartLabels[choice.start.kind]}</span>
            </button>
          </li>
        ))}
      </ul>
      {results.length > limit &&
        <button type="button" className="button secondary full" onClick={() => setLimit((count) => count + batch)}>
          Show more projects
        </button>}
    </div>
  );

  const { start, improvement } = idea;
  const values = measurements[idea.title] ?? {};
  const metric = improvement?.metric;
  const comparison = metric && compareImprovement(metric, values);
  const starter = projectIdeaStarter(idea, values.target);
  const layout = start.kind === "arch" ? archwayLayout(arch) : undefined;
  const archNotes = layout && !("error" in layout) ? [
    `Existing clear opening ${inches(arch.width)} wide × ${inches(arch.height)} high × ${inches(arch.depth)} deep.`,
    `${arch.shape === "circular" ? "Circular" : "Elliptical"} arch with a ${inches(arch.rise)} rise, a crown at ${inches(arch.height)} and a springline (where the curve meets the sides) at ${inches(layout.springline)} above the floor.`,
    layout.radius !== undefined && `Arc radius ${inches(layout.radius)}.`,
    "Confirm the required clear opening and check existing framing, utilities and door or fire-separation requirements before altering the opening. The layout assumes a finish insert inside the existing opening with its header and jamb framing retained.",
  ].filter(Boolean).join("\n") : undefined;

  const brief = projectIdeaBrief(idea, archNotes, comparison?.text);
  return (
    <div className="home-ideas home-idea-detail">
      <button type="button" className="text-button" onClick={() => setIdea(null)}><ArrowLeft size={15} /> Home project ideas</button>
      <h2 ref={heading} id="modal-title" tabIndex={-1}>{idea.title}</h2>
      <p className="home-idea-kind">{ideaStartLabels[start.kind]}</p>
      {improvement && (
        <section className="home-idea-improvement">
          <h3>What gets better</h3>
          <p>{improvement.benefit}</p>
          <h3>How to check it</h3>
          <p>{improvement.check}</p>
          {metric && comparison && (
            <fieldset>
              <legend>{metric.label} ({metric.unit})</legend>
              <div className="home-idea-comparison">
                {Object.entries(improvementMeasurementFields).map(([key, label]) => {
                  const field = key as keyof ImprovementMeasurements;
                  return (
                    <label className="field" key={field}>
                      {label}
                      <input type="number" min={0} max={100000} step={metric.whole ? 1 : "any"} value={values[field] ?? ""}
                        onChange={(event) => {
                          const value = event.target.value === "" ? undefined : event.target.valueAsNumber;
                          setMeasurements((previous) => ({ ...previous, [idea.title]: { ...previous[idea.title], [field]: value } }));
                        }} />
                    </label>
                  );
                })}
              </div>
              {!comparison.valid && <p>Enter {metric.whole ? "whole numbers" : "numbers"} between 0 and 100,000.</p>}
              {!!comparison.lines.length && (
                <ul aria-label="Improvement comparison" aria-live="polite">
                  {comparison.lines.map((line) => <li key={line}>{line}</li>)}
                </ul>
              )}
            </fieldset>
          )}
        </section>
      )}
      {layout && (
        <section className="archway-layout" aria-labelledby="archway-layout-title">
          <h3 id="archway-layout-title">Layout inside the existing opening</h3>
          <p>Measure the clear rectangular opening where the arch insert will sit. This layout keeps the existing header and jamb framing in place. Confirm framing, utilities, passage clearances and any door or fire-separation requirements before changing the opening.</p>
          <div className="archway-fields">
            <LengthInput label="Opening width" value={arch.width} onChange={(width) => setArch({ ...arch, width })} max={240} />
            <LengthInput label="Opening height" value={arch.height} onChange={(height) => setArch({ ...arch, height })} max={240} />
            <LengthInput label="Opening depth" value={arch.depth} onChange={(depth) => setArch({ ...arch, depth })} max={48} />
            <LengthInput label="Arch rise" value={arch.rise} onChange={(rise) => setArch({ ...arch, rise })} max={240} />
            <label className="field">Profile
              <select aria-label="Arch profile" value={arch.shape} onChange={(event) => setArch({ ...arch, shape: event.target.value === "elliptical" ? "elliptical" : "circular" })}>
                <option value="circular">Circular</option>
                <option value="elliptical">Elliptical</option>
              </select>
            </label>
          </div>
          {"error" in layout ? <p role="status">{layout.error}</p> : (
            <div className="archway-result">
              <div className="archway-elevation" role="img" aria-label={`${arch.shape} arch in a ${inches(arch.width)} by ${inches(arch.height)} opening`}
                style={{ aspectRatio: `${arch.width} / ${arch.height}`, width: Math.min(280, 190 * arch.width / arch.height) }}>
                <div className="archway-passage" style={{ clipPath: layout.outline }} />
              </div>
              <dl>
                <dt>Crown height</dt><dd>{inches(arch.height)}</dd>
                <dt>Springline height</dt><dd>{inches(layout.springline)}</dd>
                <dt>Opening depth</dt><dd>{inches(arch.depth)}</dd>
                {layout.radius !== undefined && <><dt>Arc radius</dt><dd>{inches(layout.radius)}</dd></>}
              </dl>
            </div>
          )}
        </section>
      )}
      <section>
        <h3>What to record on site</h3>
        <p>{idea.measure}</p>
      </section>
      {!!idea.sources.length && (
        <details>
          <summary>Inspiration</summary>
          <ul className="home-idea-sources">
            {idea.sources.map(({ title, url }) => <li key={url}><a href={url} target="_blank" rel="noreferrer">{title}</a></li>)}
          </ul>
        </details>
      )}
      {starter && <p className="home-idea-prompt">{starter}</p>}
      {start.kind === "workshop" && !starter &&
        <p className="home-idea-prompt">The Workshop starter accepts a target of 1 to 60 bins per unit.</p>}
      <div className="button-row">
        {start.kind === "example" &&
          <button type="button" className="button primary" onClick={() => onStudy(start.id)}>Open editable study</button>}
        {starter &&
          <button type="button" className="button primary" disabled={comparison?.valid === false} onClick={() => onWorkshop(starter)}>Use in Workshop chat</button>}
        {start.kind === "tool" &&
          <button type="button" className="button primary" onClick={() => onTool(start.id)}>{start.label}</button>}
        <button type="button" className="button secondary" disabled={(!!layout && !archNotes) || comparison?.valid === false}
          onClick={() => {
            const record = comparison && (comparison.text || savedMeasurements?.[idea.title])
              ? { title: idea.title, values } : undefined;
            setNotice({ brief, text: onSaveBrief(brief, record) });
          }}>
          {layout ? "Add layout to project notes" : "Add brief to project notes"}
        </button>
      </div>
      {notice?.brief === brief && <p role="status">{notice.text}</p>}
    </div>
  );
}
