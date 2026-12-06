import type { ReactNode } from "react";
import { roughInKey, roughInTrades, type RoughInFocus, type RoughInRecord, type RoughInReviewFinding, type RoughInTrade } from "./roughIn";
import "./RoughInPanel.css";

export function RoughInPanel({
  records, findings, visible, focus, onVisibility, onFocus, onBack, children,
}: {
  records: readonly RoughInRecord[];
  findings: readonly RoughInReviewFinding[];
  visible: Readonly<Record<RoughInTrade, boolean>>;
  focus?: RoughInFocus;
  onVisibility: (trade: RoughInTrade, visible: boolean) => void;
  onFocus: (focus: RoughInFocus) => void;
  onBack: () => void;
  children: ReactNode;
}) {
  const shown = records.filter(({ trade }) => visible[trade]);
  const shownKeys = new Set(shown.map(roughInKey));
  const shownFindings = findings.filter(({ routeKeys }) => routeKeys.some((key) => shownKeys.has(key)));
  return <section aria-label="Rough-in" className="rough-in-panel">
    <div className="panel-intro">
      <button type="button" className="text-button" onClick={onBack}>Back to Checks</button>
      <h2>Rough-in</h2>
    </div>
    <fieldset className="rough-in-visibility">
      <legend>Show on canvas</legend>
      {(Object.entries(roughInTrades) as [RoughInTrade, string][]).map(([trade, label]) => <label key={trade}>
        <input type="checkbox" checked={visible[trade]} onChange={(event) => onVisibility(trade, event.target.checked)} /> {label}
      </label>)}
    </fieldset>
    {children}
    {shown.some(({ reference }) => reference) && <details className="field-section" open>
      <summary>Building utility connection points</summary>
      <ul className="rough-in-findings">
        {shown.filter(({ reference }) => reference).map((record) => {
          const key = roughInKey(record);
          return <li key={key}><button type="button" className="text-button"
            aria-pressed={focus?.routeKeys.includes(key) ?? false}
            onClick={() => onFocus({ routeKeys: [key] })}>{record.label}</button></li>;
        })}
      </ul>
    </details>}
    {shown.some(({ reference }) => !reference) && <details className="field-section">
      <summary>Modeled routes and markers · {shown.filter(({ reference }) => !reference).length}</summary>
      <ul className="rough-in-findings">
        {shown.filter(({ reference }) => !reference).map((record) => {
          const key = roughInKey(record);
          return <li key={key}><button type="button" className="text-button"
            aria-pressed={focus?.routeKeys.includes(key) ?? false}
            onClick={() => onFocus({ routeKeys: [key] })}>{roughInTrades[record.trade]} · {record.label}</button></li>;
        })}
      </ul>
    </details>}
    <section aria-label="Rough-in findings" className="field-section">
      <h3>Findings</h3>
      {shownFindings.length === 0 && <p>No findings for the visible trades.</p>}
      <ul className="rough-in-findings">
        {shownFindings.map((finding) => <li key={finding.id}>
          <button type="button" className={`finding ${finding.severity === "info" ? "info" : "warning"}`}
            aria-pressed={focus?.findingId === finding.id}
            onClick={() => onFocus({ routeKeys: finding.routeKeys, findingId: finding.id })}>
            <span><strong>{finding.title}</strong><span>{finding.detail}</span></span>
          </button>
        </li>)}
      </ul>
    </section>
  </section>;
}
