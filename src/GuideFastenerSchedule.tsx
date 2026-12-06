import type { PilotWorksheet } from "./fastenerWorksheet";
import { fastenerGuideActions, type TimelineFastener } from "./timelineFasteners";
import "./GuideFastenerSchedule.css";

export function PilotLocationTable({ worksheet }: { worksheet: PilotWorksheet }) {
  return <div className="guide-pilot-table">
    <p>{worksheet.basis}</p>
    <table aria-label="Pilot hole locations">
      <thead><tr><th scope="col">Mark</th>{worksheet.columns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{worksheet.rows.map(({ label, values }) => <tr key={label}>
        <th scope="row">{label}</th>{values.map((value, index) => <td key={worksheet.columns[index]}>{value}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function GuideFastenerSchedule({ actions, printable = false }: { actions?: readonly TimelineFastener[]; printable?: boolean }) {
  if (!actions?.length) return null;
  return <section className="guide-fastener-schedule" aria-label="Drill, drive and finish">
    <h4>Drill, drive and finish</h4>
    {fastenerGuideActions(actions).map(({ title, detail, notes, operation, planLabel, worksheet, hold }) => (
      <section key={`${operation}/${planLabel}`} className="guide-fastener-task">
        <h5>{title}</h5>
        {operation !== "drive" && <p>{detail}</p>}
        {hold && <p className="guide-operation-hold"><strong>Before drilling</strong> · {hold}</p>}
        <ul>{notes.map((note) => <li key={note}>{note}</li>)}</ul>
        {!!worksheet?.rows.length && (printable ? <PilotLocationTable worksheet={worksheet} /> :
          <details><summary>Pilot hole locations ({worksheet.rows.length})</summary><PilotLocationTable worksheet={worksheet} /></details>)}
      </section>
    ))}
  </section>;
}
