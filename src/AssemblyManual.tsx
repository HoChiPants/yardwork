import { bom } from "./engine";
import { sourcedSheetPurchaseIssue } from "./handoffPurchases";
import { drywallJointTapeTakeoff } from "./wallDrywallJoints";
import { drywallScrewTakeoff } from "./wallDrywallScrews";
import { drywallCompound } from "./drywallReference";
import { drywallCompoundTakeoff, squareFeet } from "./drywallFinishTakeoff";
import { electricalMaterialOrders } from "./electricalRoughIn";
import { WallSidingGuide } from "./WallSidingPanel";
import { DrywallJointMap } from "./DrywallJointReview";
import { drywallJointTape, drywallScrews } from "./drywallReference";
import { formatStockLength } from "./measurement";
import { useId } from "react";
import { ArrowDown, Drill } from "lucide-react";
import { AssemblyPlacementFigure } from "./AssemblyPlacementFigure";
import { PilotLocationTable } from "./GuideFastenerSchedule";
import type { AssemblyPartLabel } from "./assemblyPartLabels";
import type { PilotWorksheet } from "./fastenerWorksheet";
import type { IllustratedPanel } from "./illustratedGuide";
import type { Project, Step } from "./model";
import "./AssemblyManual.css";

function PilotFace({ face, printable }: { face: NonNullable<PilotWorksheet["face"]>; printable: boolean }) {
  const scale = Math.min(248 / face.width, 92 / face.height);
  const w = face.width * scale, h = face.height * scale;
  const left = (330 - w) / 2, bottom = (135 + h) / 2;
  const xEdge = face.reverseX ? left + w + 13 : left - 8;
  const placed = face.points.map((point) => ({ label: point.label,
    x: left + (face.reverseX ? face.width - point.x : point.x) * scale, y: bottom - point.y * scale }));
  return <figure className="manual-face">
    <svg role="img" aria-label={`${face.points.length} pilot ${face.points.length === 1 ? "mark" : "marks"} on the ${face.name} face`} viewBox="0 0 330 165">
      <rect x={left} y={bottom - h} width={w} height={h} fill="#f4f4f4" stroke="currentColor" strokeWidth="1.6" />
      {placed.map(({ label, x, y }) => <g key={label}>
        <title>{label}</title>
        <circle cx={x} cy={y} r="4.5" fill="white" stroke="currentColor" strokeWidth="1.4" />
        <path d={`M ${x - 6} ${y} h 12 M ${x} ${y - 6} v 12`} stroke="currentColor" strokeWidth="1" />
        {placed.every((other) => other.label === label || Math.hypot(other.x - x, other.y - y) >= 28) &&
          <text x={x + 8} y={y - 7} className="manual-mark-label">{label.split("/").at(-1)}</text>}
      </g>)}
      <text x={left + w / 2} y={bottom + 17} textAnchor="middle" className="manual-mark-label">−{face.yAxis} edge</text>
      <text x={xEdge} y={bottom - h / 2} textAnchor="middle"
        transform={`rotate(-90 ${xEdge} ${bottom - h / 2})`} className="manual-mark-label">−{face.xAxis} edge</text>
    </svg>
    <figcaption>{printable ? `${face.name} entry face` : `Facing the ${face.name} entry surface. Transfer centers using the worksheet dimensions.`}</figcaption>
  </figure>;
}

function ScrewSequence({ filled = false }: { filled?: boolean }) {
  const arrow = useId();
  return <svg role="img" aria-label={filled ? "Cross-section of filler over a recessed screw head" : "Schematic showing the screw driven into the checked pilot"}
    viewBox="0 0 150 114" className="manual-symbol">
    <defs><marker id={arrow} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto">
      <path d="M0 0L10 5L0 10z" fill="currentColor" />
    </marker></defs>
    <path d="M32 59h86v24H32z M32 83v18h86V83" fill="#f1f1f1" stroke="currentColor" strokeWidth="1.6" />
    {filled ? <>
      <path d="M65 59h20l-6 13h-8z" fill="#cecece" stroke="currentColor" />
      <path d="M68 72h14l-4 6v14l-3 4-3-4V78z" fill="#484848" />
      <path d="M64 59h22" stroke="currentColor" strokeWidth="2" />
    </> : <>
      <path d="M75 62v32" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 3" />
      <path d="M65 17h20l-6 6v22l-4 6-4-6V23z M71 30l8 4m-8 1 8 4m-8 1 8 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M102 22v26" stroke="currentColor" strokeWidth="2.5" markerEnd={`url(#${arrow})`} />
    </>}
  </svg>;
}

function ManualPanel({ panel, number, printable }: { panel: IllustratedPanel; number: number; printable: boolean }) {
  if (panel.kind === "placement") {
    return <li className="manual-panel">
      <header><span>{number}</span><h5>Fit {panel.member.label} · {panel.member.piece.name}</h5></header>
      <AssemblyPlacementFigure {...panel} />
      {panel.review ? <p className="manual-check">{panel.review}</p>
        : <p className="manual-caption">{panel.bench ? "Fit on the bench." : "Dry-fit in the shown position."}</p>}
    </li>;
  }
  if (panel.kind === "finish") {
    return <li className="manual-panel">
      <header><span>{number}</span><h5>Fill {panel.marks} recessed heads</h5></header>
      <ScrewSequence filled />
      <p className="manual-caption">For the hidden-head finish on {panel.plans.join(" · ")}. Inspect the driven screws, fill the verified recesses, then sand flush after curing.</p>
      {panel.pending && <p className="manual-check">Check recess and seating before filling.</p>}
    </li>;
  }
  if (panel.kind === "review") {
    return <li className="manual-panel">
      <header><span>{number}</span><h5>{panel.action.title}</h5></header>
      <p className="manual-joint">{panel.action.detail}</p>
      <p className="manual-check">{panel.action.notes.join(" ")}</p>
    </li>;
  }
  if (panel.kind === "drywall") {
    const { joints, screws, notes } = panel;
    const sources = [joints.section.wallDrywall?.sheet, joints.section.wallDrywall?.compound];
    return <li className="manual-panel">
      <header><span>{number}</span><h5>Fasten and finish the drywall face</h5></header>
      <DrywallJointMap review={joints} />
      {joints.problem ? <p className="manual-check">{joints.problem}</p>
        : <p className="manual-caption">{formatStockLength(joints.length)} of flat joints · green lines show tape runs ·
          {" "}<a href={drywallJointTape.listing}>{drywallJointTape.name}</a></p>}
      {screws.problem ? <p className="manual-check">{screws.problem}</p>
        : <p className="manual-caption">{screws.total} planned screws · <a href={drywallScrews.listing}>{drywallScrews.name}</a></p>}
      {notes.map((note) => <p className="manual-caption" key={note}>{note}</p>)}
      <ul>{sources.flatMap((source) => source ? [<li key={source.id}>
        <a href={source.listing?.url}>{source.name} · model {source.model}</a>
        {" · "}<a href={source.facts.find(({ provider }) => provider === source.manufacturer)?.url}>Manufacturer specification</a>
      </li>] : [])}</ul>
    </li>;
  }
  const { drill, drive } = panel;
  const worksheet = drill.worksheet;
  return <li className="manual-panel">
    <header><span>{number}</span><h5>Drill and drive · {drill.planLabel}</h5></header>
    <p className="manual-joint">{drill.detail}</p>
    {drill.hold && <p className="manual-check"><strong>Before drilling.</strong> {drill.hold}</p>}
    {drill.benchAccess && <p className="manual-caption">{drill.benchAccess}</p>}
    <div className="manual-joint-actions">
      <section>
        <h6><Drill size={15} aria-hidden="true" /> Mark and drill</h6>
        {worksheet?.face ? <PilotFace face={worksheet.face} printable={printable} /> : <p>Transfer the saved local coordinates and drive directions.</p>}
      </section>
      <section>
        <h6><ArrowDown size={15} aria-hidden="true" /> Drive after drilling</h6>
        <ScrewSequence />
        <p>{worksheet?.rows.length ?? 0} screw marks · check seating and tip clearance.</p>
        {drive?.title.startsWith("Resolve") && <p className="manual-check">Resolve tool access before driving.</p>}
      </section>
    </div>
    {printable ? worksheet && <PilotLocationTable worksheet={worksheet} /> :
      <details><summary>Pilot dimensions and setup</summary>
        {worksheet && <PilotLocationTable worksheet={worksheet} />}
        <ul>{[...new Set([...drill.notes, ...(drive?.notes ?? [])])].map((note) => <li key={note}>{note}</li>)}</ul>
      </details>}
    {printable && <p className="manual-caption">{drill.notes.slice(1).filter((note) => note !== drill.benchAccess).join(" ")}</p>}
  </li>;
}

export function AssemblyManualPanels({ panels }: { panels?: readonly IllustratedPanel[] }) {
  if (!panels?.length) return null;
  return <ol className="manual-panels" aria-label="Illustrated assembly actions">
    {panels.map((panel, index) => <ManualPanel key={index} panel={panel} number={index + 1} printable={false} />)}
  </ol>;
}

export function AssemblyManualOverview({ pages }: {
  pages: ReadonlyMap<string, readonly IllustratedPanel[]>;
}) {
  const parts = [...pages.values()].flatMap((panels) => panels.flatMap((panel) =>
    panel.kind === "placement" ? [panel.member] : []));
  const last = parts.at(-1);
  return last && parts.length <= 24
    ? <AssemblyPlacementFigure overview member={last} installed={parts.slice(0, -1)} />
    : null;
}

function PrintStep({ step, number, panels = [] }: { step: Step; number: number; panels?: readonly IllustratedPanel[] }) {
  const notes = step.notes.trim();
  const defaultNotes = step.generated?.kind === "assembly-stage" ? step.generated.notes.trim() : "";
  const caption = defaultNotes && notes !== defaultNotes && notes.endsWith(defaultNotes)
    ? notes.slice(0, -defaultNotes.length).trim() : notes;
  const rows = [];
  for (let index = 0; index < panels.length; index += 2) {
    rows.push(<ol className="manual-print-row" key={index} start={index + 1}>
      {panels.slice(index, index + 2).map((panel, offset) =>
        <ManualPanel key={offset} panel={panel} number={index + offset + 1} printable />)}
    </ol>);
  }
  return <section className="manual-print-step">
    <div className="manual-print-lead">
      <h2>{number}. {step.title}</h2>
      {caption && <p className="manual-print-notes">{caption}</p>}
      {rows[0]}
    </div>
    {rows.slice(1)}
  </section>;
}

export function SourcedWallGuide({ project }: { project: Project }) {
  const electrical = project.electricalRoughIn ? electricalMaterialOrders(project) : [];
  const compound = drywallCompoundTakeoff(project);
  const sheets = new Map(project.sections.flatMap(({ wallDrywall }) => wallDrywall?.sheet
    ? [[wallDrywall.sheet.id, wallDrywall.sheet] as const] : []));
  const purchaseRows = sheets.size ? bom(project).filter(({ id, quantity }) => quantity > 0 && sheets.has(id)) : [];
  const tape = sheets.size ? drywallJointTapeTakeoff(project) : null;
  const screws = sheets.size ? drywallScrewTakeoff(project) : null;
  return <>
    {compound && <section aria-label="Drywall finishing quantities">
      <h3>Drywall finishing quantities</h3>
      {compound.netArea === null || compound.required === null
        ? <p>Review the changed drywall layout before buying compound.</p>
        : <p>{squareFeet(compound.netArea)} of installed gypsum · {compound.required} × 3.5-qt {compound.required === 1 ? "tub" : "tubs"} ·
          {" "}<a href={drywallCompound.listing}>USG model {drywallCompound.model}</a></p>}
      <ul>
        {purchaseRows.map(({ id, quantity }) => {
          const sheet = sheets.get(id)!;
          const conflict = sourcedSheetPurchaseIssue(project, id);
          return <li key={id}>{conflict ?? `${quantity} sheet purchase units in the project`} ·
            {" "}<a href={sheet.listing?.url}>{sheet.name} · model {sheet.model}</a></li>;
        })}
        {screws && <li>{screws.required === null ? "Review screw layout and backing before buying."
          : `${screws.required} × 1-lb drywall screw boxes`}</li>}
        {tape && <li>{tape.required === null ? "Review flat joints before buying tape."
          : `${tape.required} × 250-ft rolls of drywall joint tape`}</li>}
      </ul>
    </section>}
    {electrical.length > 0 && <section aria-label="Sourced electrical parts">
      <h3>Electrical rough-in products</h3>
      <ul>{electrical.map(({ product, required, basis, issue }) => <li key={product.id}>
        <a href={product.listing?.url}>{product.name} · model {product.model}</a>
        {" · "}{issue ?? `${required} purchase unit(s) · ${basis}`}
        {" · "}<a href={product.facts[0].url}>Manufacturer data</a>
      </li>)}</ul>
      <p>Confirm the circuit, box fill, protection and local requirements with a qualified electrician before concealment.</p>
    </section>}
    <WallSidingGuide project={project} />
  </>;
}

export function AssemblyPartsTable({ parts }: { parts: readonly AssemblyPartLabel[] }) {
  return <table className="manual-parts-table"><thead><tr>
    <th scope="col">Part</th><th scope="col">Stock</th><th scope="col">Dimensions</th>
  </tr></thead>
    <tbody>{parts.map((part) => <tr key={part.pieceId}><th scope="row">{part.label} · {part.name}</th>
      <td>{part.stock}</td><td>{part.caption} {part.dimensions}</td></tr>)}</tbody>
  </table>;
}

export function IllustratedManualPrint({ project, steps, pages, parts }: {
  project: Project;
  steps: readonly Step[];
  pages: ReadonlyMap<string, readonly IllustratedPanel[]>;
  parts: readonly AssemblyPartLabel[];
}) {
  const panels = [...pages.values()].flat();
  const hardware = new Map<string, number>();
  for (const panel of panels) {
    if (panel.kind !== "joint" || !panel.drill.hardwareName) continue;
    const quantity = panel.drill.worksheet?.rows.length ?? 0;
    hardware.set(panel.drill.hardwareName, (hardware.get(panel.drill.hardwareName) ?? 0) + quantity);
  }
  const holes = [...hardware.values()].reduce((total, quantity) => total + quantity, 0);
  const hasHiddenHeads = panels.some(({ kind }) => kind === "finish");
  return <article className="manual-print" aria-label="Illustrated print manual">
    <header className="manual-print-heading">
      <div className="manual-print-cover">
        <div>
          <p>Yardwork assembly booklet</p>
          <h1>{project.name}</h1>
          <p>{steps.length} steps · {parts.length} parts{holes > 0 ? ` · ${holes} planned screw marks` : ""}</p>
        </div>
        <AssemblyManualOverview pages={pages} />
      </div>
      {project.notes.trim() && <p className="manual-print-notes">{project.notes}</p>}
    </header>
    <section className="manual-print-parts">
      <h2>Parts to prepare</h2>
      <AssemblyPartsTable parts={parts} />
      {(hardware.size > 0 || hasHiddenHeads) && <>
        <h2>Hardware and supplies</h2>
        <ul>
          {[...hardware].map(([name, quantity]) => <li key={name}>{quantity} {quantity === 1 ? "screw" : "screws"} · {name}</li>)}
          {hasHiddenHeads && <li>Wood filler for the hidden-head finish</li>}
        </ul>
      </>}
      <p>Review the cut plan and open checks before working. Use the full guide for detailed cut instructions and connection evidence.</p>
    </section>
    <SourcedWallGuide project={project} />
    {steps.map((step, index) =>
      <PrintStep key={step.id} step={step} number={index + 1} panels={pages.get(step.id)} />)}
  </article>;
}
