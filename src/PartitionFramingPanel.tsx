import { useEffect, useMemo, useState } from "react";
import type { ConnectionCoverage } from "./connectionCoverage";
import type { Project } from "./model";
import { ensurePartLabels } from "./partLabels";
import { PartitionFloorFasteningForm } from "./PartitionFloorFasteningForm";
import { BackingNailForm } from "./BackingNailForm";
import { BackingBlockLoadForm } from "./BackingBlockLoadForm";
import { BackingJoistTransferForm } from "./BackingJoistTransferForm";
import { partitionBackingEnds } from "./partitionFloorBacking";
import { partitionFloorFasteningId } from "./partitionFloorFastening";
import type { FloorNailLayout } from "./partitionFloorFasteningSchema";
import {
  partitionIrcSource, partitionJointText, partitionMethods, partitionNailingCheckId, partitionNailingLines, partitionNailingMethod,
  partitionNailingScope, partitionNailingTakeoff, partitionSiteReview, partitionSummary, reviewPartitions, savedPartitionNailingLines,
  savePartitionEvidence, savePartitionNailing, type PartitionReview,
} from "./partitionFraming";
import { partitionNailIds, partitionNailingChoiceSchema, partitionNails, type PartitionNailingChoice, type PartitionNailingInput } from "./partitionNailingSchema";
import { utahSources } from "./utahCodeSources";

type Grade = NonNullable<PartitionReview["grade"]>;

function PartitionEvidence({ review, onSave }: {
  review: PartitionReview;
  onSave: (grade: Grade | null) => void;
}) {
  const [confirmed, setConfirmed] = useState(review.grade !== null);
  const [grade, setGrade] = useState<Grade | "">(review.grade ?? "");
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (confirmed && grade && !review.issue) onSave(grade);
  }}>
    <label className="code-trade-choice">
      <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      Interior nonbearing partition outside braced wall lines, with lateral support at both plates
    </label>
    <label className="field">
      Stud grade stamps
      <select value={grade} onChange={(event) => setGrade(event.target.value as Grade | "")}>
        <option value="">Confirm grade on the actual studs</option>
        <option value="standard-or-stud">No. 3 or better, Standard or Stud</option>
        <option value="utility">Utility is the lowest grade present</option>
      </select>
    </label>
    <button className="button secondary" disabled={!confirmed || !grade || !!review.issue}>Save partition evidence</button>
    {review.section.partitionEvidence && <button className="text-button" type="button" onClick={() => onSave(null)}>Clear partition evidence</button>}
  </form>;
}

const pairKey = (a: string, b: string) => a < b ? `${a}/${b}` : `${b}/${a}`;

const nailingOptions = (["end", "toe"] as const).flatMap((method) => partitionNailIds.flatMap((nail) => {
  const count = partitionNails[nail][method];
  return count ? [{ id: `${method}/${nail}`, label: `${partitionNailingMethod[method]} · ${count} per end · ${partitionNails[nail].name}` }] : [];
}));
const choiceValue = (choice?: PartitionNailingChoice) => choice ? `${choice.method}/${choice.nail}` : "";
const choiceFrom = (value: string) => {
  const [method, nail] = value.split("/");
  return partitionNailingChoiceSchema.safeParse({ method, nail }).data;
};

function PartitionNailingForm({ review, onSave }: {
  review: PartitionReview;
  onSave?: (input: PartitionNailingInput | null) => void;
}) {
  const saved = review.section.partitionNailing?.input;
  const [top, setTop] = useState(choiceValue(saved?.top));
  const [bottom, setBottom] = useState(choiceValue(saved?.bottom));
  const [basis, setBasis] = useState(saved?.basis ?? "");
  useEffect(() => {
    setTop(choiceValue(saved?.top));
    setBottom(choiceValue(saved?.bottom));
    setBasis(saved?.basis ?? "");
  }, [saved]);
  const topChoice = choiceFrom(top), bottomChoice = choiceFrom(bottom);
  const takeoff = topChoice && bottomChoice && partitionNailingTakeoff(review, { top: topChoice, bottom: bottomChoice });
  const lines = savedPartitionNailingLines(review);
  return <details id={partitionNailingCheckId(review.section.id)}>
    <summary>Stud-to-plate fastening plan</summary>
    <p>{partitionNailingScope} <a href={partitionIrcSource}>2021 IRC Table R602.3(1), item 17</a></p>
    {!!lines.length && <ul aria-label="Saved stud-to-plate fastening plan">{lines.map((line) => <li key={line}>{line}</li>)}</ul>}
    {review.issue && <p>Resolve the modeled stud and plate fit to count the fasteners.</p>}
    {onSave && <form onSubmit={(event) => {
      event.preventDefault();
      if (takeoff && topChoice && bottomChoice && basis.trim()) onSave({ top: topChoice, bottom: bottomChoice, basis });
    }}>
      {([{ side: "Top", value: top, setValue: setTop }, { side: "Bottom", value: bottom, setValue: setBottom }]).map(({ side, value, setValue }) =>
        <label key={side} className="field">{side} plate nail and method
          <select value={value} onChange={(event) => setValue(event.target.value)}>
            <option value="">Choose a nail and method</option>
            {nailingOptions.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>)}
      <label className="field">Applicable schedule and driving access
        <input value={basis} maxLength={500} onChange={(event) => setBasis(event.target.value)} />
      </label>
      {takeoff && <ul aria-label="Stud-to-plate nail preview">{partitionNailingLines(takeoff).map((line) => <li key={line}>{line}</li>)}</ul>}
      <div className="button-row">
        <button className="button secondary" disabled={!takeoff || !basis.trim()}>Save stud-to-plate fastening plan</button>
        {saved && <button className="text-button" type="button" onClick={() => onSave(null)}>Clear saved fastening plan</button>}
      </div>
    </form>}
  </details>;
}

export function PartitionFramingPanel({ project, coverage, onChange, onPair, onPreviewBacking }: {
  project: Project;
  coverage: ConnectionCoverage;
  onChange?: (project: Project) => void;
  onPair?: (pair: [string, string], label: string) => void;
  onPreviewBacking?: (sectionId: string, layout: FloorNailLayout) => void;
}) {
  const reviews = useMemo(() => reviewPartitions(project), [project]);
  const reviewedIds = new Set(reviews.map(({ section }) => section.id));
  const unsupported = project.sections.filter(({ id, partitionNailing, partitionFloorFastening }) => (partitionNailing || partitionFloorFastening) && !reviewedIds.has(id));
  const labels = useMemo(() => reviews.length
    ? new Map(ensurePartLabels(project).partLabels.map(({ partId, label }) => [partId, label]))
    : new Map<string, string>(), [project, reviews]);
  const jointPlans = useMemo(() => {
    const plans = new Map<string, { open: boolean; reviewed: boolean }>();
    for (const intent of coverage.intents) {
      if (intent.purpose !== "assembly" || intent.pieceIds.length !== 2) continue;
      const key = pairKey(intent.pieceIds[0], intent.pieceIds[1]);
      const row = plans.get(key);
      plans.set(key, {
        open: !!row?.open || (intent.state !== "stale" && intent.state !== "conflict"),
        reviewed: !!row?.reviewed || (intent.current && intent.state === "geometry-reviewed"),
      });
    }
    return plans;
  }, [coverage]);
  if (!reviews.length && !unsupported.length) return null;
  return <section className="workshop-overview" aria-label="Interior partition framing">
    <h2>Interior partition framing</h2>
    {reviews.map((review) => <details key={review.section.id} className="workshop-check-card">
      <summary>{review.section.name} · {review.issue ? "Fit to review" : review.code.state === "discrepancy" ? "Stud limits exceeded" : review.code.state === "within-limits" ? "Stud dimensions within limits" : "Review stud details"}</summary>
      <p>{partitionSummary(review)}</p>
      {review.issue && review.spacing !== null && <p>{review.issue}</p>}
      <p>{review.code.detail}</p>
      {review.section.partitionEvidence && !review.grade && <p>Reconfirm the saved evidence for the current panel.</p>}
      {onChange && <PartitionEvidence key={`${review.grade}/${!!review.section.partitionEvidence}`}
        review={review} onSave={(grade) => onChange(savePartitionEvidence(project, review.section.id, grade))} />}
      <PartitionNailingForm review={review}
        onSave={onChange && ((input) => onChange(savePartitionNailing(project, review.section.id, input)))} />
      <PartitionFloorFasteningForm project={project} review={review} onChange={onChange} onPreviewBacking={onPreviewBacking} />
      {!!review.section.partitionFloorBacking?.length && <details>
        <summary>Floor backing connections</summary>
        <ul>{partitionBackingEnds(project, review.section).map(({ blockId, joistIds, current, detail }) => {
          const record = review.section.partitionFloorBacking?.find((item) => item.blockId === blockId);
          return <li key={blockId}>
          <p>{detail}</p>
          {current && onPair && <div className="button-row">{joistIds.map((joistId) => {
            const label = `Review ${labels.get(blockId)} to ${labels.get(joistId)}`;
            return <button key={joistId} type="button" className="button secondary" onClick={() => onPair([blockId, joistId], label)}>{label}</button>;
          })}</div>}
          {record && <>
            <BackingBlockLoadForm project={project} record={record} onChange={onChange} />
            <BackingJoistTransferForm project={project} record={record} onChange={onChange} />
            {joistIds.map((joistId) => <BackingNailForm key={joistId} project={project} record={record} joistId={joistId} onChange={onChange} />)}
          </>}
        </li>;
        })}</ul>
      </details>}
      {!!review.joints.length && <details>
        <summary>Stud-to-plate joints</summary>
        <ul>
          {[...review.joints].sort((a, b) => Number(a.state === "full-contact") - Number(b.state === "full-contact")).map((joint) => {
            const { studId, plateId, side } = joint;
            const name = `${labels.get(studId)} to ${labels.get(plateId)} (${side})`;
            const plan = jointPlans.get(pairKey(studId, plateId));
            const planStatus = plan?.reviewed ? "Geometry-reviewed locations" : plan?.open
              ? review.nailing === "current" ? "Saved nail schedule" : "Saved detail to review"
              : plan ? "Saved detail needs repair" : "Connection plan needed";
            const label = `${name} · ${partitionJointText(joint)} · ${planStatus}`;
            return <li key={studId + side}>{onPair
              ? <button className="workshop-check-link" type="button" onClick={() => onPair([studId, plateId], name)}>{label}</button>
              : label}</li>;
          })}
        </ul>
      </details>}
    </details>)}
    {unsupported.map(({ id, name, partitionNailing, partitionFloorFastening }) => <details key={id} id={partitionNailing ? partitionNailingCheckId(id) : partitionFloorFasteningId(id)} className="workshop-check-card">
      <summary>{name} · Recheck partition fastening</summary>
      <p>The saved fastening detail needs review because this section falls outside the plain interior partition check.</p>
      {onChange && partitionNailing && <button type="button" className="text-button" onClick={() => onChange(savePartitionNailing(project, id, null))}>Clear saved stud-to-plate plan</button>}
      {onChange && partitionFloorFastening && <button type="button" className="text-button" onClick={() => onChange({ ...project, sections: project.sections.map((section) =>
        section.id === id ? { ...section, partitionFloorFastening: undefined } : section) })}>Clear bottom plate fastening plan</button>}
    </details>)}
    <details className="workshop-check-card">
      <summary>Compare fastening methods</summary>
      <p>2021 IRC Table R602.3(1), item 17 gives these options. Confirm the applicable schedule for the project.</p>
      {partitionMethods.map(({ label, detail, count, nail }) => <p key={label}><strong>{label}</strong> · {count} nails per stud end ({nail}). {detail}</p>)}
      <p>{partitionSiteReview}</p>
      <p><a href={partitionIrcSource} target="_blank" rel="noreferrer">2021 IRC Chapter 6</a> · <a href={utahSources.irc.url} target="_blank" rel="noreferrer">Utah IRC amendments</a> · <a href={utahSources.local.url} target="_blank" rel="noreferrer">Local amendments</a></p>
    </details>
  </section>;
}
