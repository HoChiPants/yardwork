import { useEffect, useRef, useState, type ReactNode } from "react";
import { elasticFastenerGroupScope, elasticFastenerGroupSource } from "./elasticFastenerGroup";
import { screwRowPatternLabels, type ScrewRowPattern } from "./fastenerContactRow";
import { fastenerReviews, saveFastenerPlan, type FastenerReview } from "./fastenings";
import type { FastenerPlan } from "./fasteningSchema";
import { isSawnFramingStock } from "./floorJoistCuts";
import { formatPreciseInches } from "./measurement";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { sdwsGroupAxes, sdwsObliqueShearScope } from "./sdwsElasticShear";
import { compareSdwsLayoutsUnderLoad, draftSdwsLoadFromArchive, findSdwsLayoutCounts, sdwsLayoutLoadArchive, suspendedSdwsMemberSides, type SdwsLayoutHeight } from "./sdwsLayoutLoadComparison";
import { sdwsPryingBearingScope, sdwsSharedBearingScope } from "./sdwsPryingBearing";
import { sdwsPryingCoupleScope, sdwsPryingCoupleSource, type SdwsPryingCouple } from "./sdwsPryingCouple";
import { pryingAnchorAxis, pryingAnchorOptions, sdwsPryingTensionScope, sdwsSharedAnchorScope } from "./sdwsPryingTension";
import { evaluateSdwsStrength, reviewSdwsStrength, saveSdwsStrength, sdwsStrengthReport, sdwsStrengthScope, supportsSdwsStrength } from "./sdwsStrength";
import { sdwsStrengthInputSchema, sdwsWoodGroups, type SdwsStrengthInput } from "./sdwsStrengthSchema";
import { beamConnectionLoadLabels, woodBeamShearScope, woodBeamShearSource } from "./woodBeamConnectionShear";
import { woodNetTensionScope, woodNetTensionSource } from "./woodNetTension";
import { woodTearOutScope } from "./woodTearOut";
import { woodBearingPressureSource } from "./woodBearingPressure";

type Eccentric = NonNullable<SdwsStrengthInput["cases"][number]["eccentric"]>;
type CoordinateDraft = [string, string, string];
type PryingCoupleDraft = { tensionPoint: CoordinateDraft; compressionPoint: CoordinateDraft;
  tensionAllowableLbf: string; compressionAllowableLbf: string; source: string; loadSet?: string;
  tensionAnchor?: SdwsPryingCouple["tensionAnchor"];
  compressionBearing?: { supportId: string; loadedPsi: string; supportPsi: string } };
type EccentricDraft = { offsetIn: CoordinateDraft; loadSense: Eccentric["loadSense"];
  inPlaneMomentAllowableLbfIn: string; independentMomentAllowableLbfIn: string; source: string; pryingCouple?: PryingCoupleDraft };
type ObliqueShearDraft = { allowableLbf: string; fittedMomentAllowableLbfIn: string; source: string };
type NetTension = NonNullable<SdwsStrengthInput["cases"][number]["netTension"]>;
type NetMemberDraft = { side: NetTension["members"][number]["side"]; demandLbf: string; adjustedFtPsi: string; affectedWidthIn: string; additionalLossIn2: string };
type NetTensionDraft = { source: string; members: NetMemberDraft[] };
type TearOut = NonNullable<SdwsStrengthInput["cases"][number]["tearOut"]>;
type TearOutMemberDraft = { side: TearOut["members"][number]["side"]; adjustedFvPsi: string; adjustedFtPsi: string; effectiveDepthIn: string; affectedWidthIn: string; additionalLossIn2: string };
type TearOutDraft = { source: string; members: TearOutMemberDraft[] };
type BeamShear = NonNullable<SdwsStrengthInput["cases"][number]["beamShear"]>;
type BeamShearMember = BeamShear["members"][number];
type BeamShearMemberDraft = Omit<BeamShearMember, "demandLbf" | "adjustedFvPsi" | "load"> & {
  demandLbf: string; adjustedFvPsi: string; load: BeamShearMember["load"] | "";
};
type BeamShearDraft = { source: string; members: BeamShearMemberDraft[] };
type CaseDraft = { name: string; lateralLbf: string; withdrawalLbf: string; lateralDirection: SdwsStrengthInput["cases"][number]["lateralDirection"];
  woodAllowableLbf: string; screwLateralLbf: string; screwWithdrawalLbf: string;
  eccentric?: EccentricDraft; obliqueShear?: ObliqueShearDraft; netTension?: NetTensionDraft; tearOut?: TearOutDraft; beamShear?: BeamShearDraft };
type Distribution = NonNullable<SdwsStrengthInput["group"]>["distribution"];
const newCase = (): CaseDraft => ({ name: "", lateralLbf: "0", withdrawalLbf: "0", lateralDirection: "parallel",
  woodAllowableLbf: "", screwLateralLbf: "", screwWithdrawalLbf: "" });
const number = (value: string) => value.trim() ? Number(value) : undefined;
const emptyEccentric = (): EccentricDraft => ({ offsetIn: ["0", "0", "0"], loadSense: "positive",
  inPlaneMomentAllowableLbfIn: "", independentMomentAllowableLbfIn: "", source: "" });
const xyz = ["X", "Y", "Z"] as const;
const netMember = (side: NetMemberDraft["side"]): NetMemberDraft => ({ side, demandLbf: "", adjustedFtPsi: "", affectedWidthIn: "", additionalLossIn2: "0" });
const tearOutMember = (side: TearOutMemberDraft["side"]): TearOutMemberDraft => ({ side, adjustedFvPsi: "", adjustedFtPsi: "", effectiveDepthIn: "", affectedWidthIn: "", additionalLossIn2: "0" });
const beamShearMember = (side: BeamShearMemberDraft["side"]): BeamShearMemberDraft => ({ side, demandLbf: "", adjustedFvPsi: "", load: "" });
const netSides = { head: "Head-side member", receiver: "Receiving member" } as const;

type ReviewLayout = (caseName: string | null, count: number, pattern: ScrewRowPattern, height: SdwsLayoutHeight) => void;

export function SdwsStrengthPanel({ project, review, disabled, onChange, onReviewLayout, onClearLayout }: {
  project: Project; review: FastenerReview; disabled: boolean; onChange: (next: Project) => void;
  onReviewLayout: ReviewLayout; onClearLayout: () => void;
}) {
  const saved = review.plan.sdwsStrength?.input;
  const multiple = review.plan.locations.length > 1;
  const [woodGroup, setWoodGroup] = useState<SdwsStrengthInput["woodGroup"] | "">(saved?.woodGroup ?? "");
  const [wetService, setWetService] = useState(saved ? (saved.wetService ? "wet" : "dry") : "");
  const [lateralFactor, setLateralFactor] = useState(String(saved?.lateralFactor ?? ""));
  const [withdrawalFactor, setWithdrawalFactor] = useState(String(saved?.withdrawalFactor ?? ""));
  const [threadDepth, setThreadDepth] = useState(String(saved?.threadPenetrationIn ?? ""));
  const [source, setSource] = useState(saved?.source ?? "");
  const [distribution, setDistribution] = useState<Distribution | "">(saved?.group?.distribution ?? "");
  const [groupSource, setGroupSource] = useState(saved?.group?.source ?? "");
  const [cases, setCases] = useState<CaseDraft[]>(() => saved?.cases.map((row) => ({ ...row,
    lateralLbf: String(row.lateralLbf), withdrawalLbf: String(row.withdrawalLbf), woodAllowableLbf: String(row.woodAllowableLbf ?? ""),
    screwLateralLbf: String(row.screwLateralLbf ?? ""), screwWithdrawalLbf: String(row.screwWithdrawalLbf ?? ""),
    eccentric: row.eccentric && { ...row.eccentric, offsetIn: row.eccentric.offsetIn.map(String) as EccentricDraft["offsetIn"],
      inPlaneMomentAllowableLbfIn: String(row.eccentric.inPlaneMomentAllowableLbfIn),
      independentMomentAllowableLbfIn: String(row.eccentric.independentMomentAllowableLbfIn),
      pryingCouple: row.eccentric.pryingCouple && { ...row.eccentric.pryingCouple,
        tensionPoint: row.eccentric.pryingCouple.tensionPoint.map(String) as CoordinateDraft,
        compressionPoint: row.eccentric.pryingCouple.compressionPoint.map(String) as CoordinateDraft,
        tensionAllowableLbf: String(row.eccentric.pryingCouple.tensionAllowableLbf),
        compressionAllowableLbf: String(row.eccentric.pryingCouple.compressionAllowableLbf),
        compressionBearing: row.eccentric.pryingCouple.compressionBearing && {
          ...row.eccentric.pryingCouple.compressionBearing,
          loadedPsi: String(row.eccentric.pryingCouple.compressionBearing.loadedPsi),
          supportPsi: String(row.eccentric.pryingCouple.compressionBearing.supportPsi),
        },
      } },
    obliqueShear: row.obliqueShear && { ...row.obliqueShear, allowableLbf: String(row.obliqueShear.allowableLbf),
      fittedMomentAllowableLbfIn: String(row.obliqueShear.fittedMomentAllowableLbfIn ?? "") },
    netTension: row.netTension && { source: row.netTension.source, members: row.netTension.members.map((member) => ({
      side: member.side, demandLbf: String(member.demandLbf), adjustedFtPsi: String(member.adjustedFtPsi),
      affectedWidthIn: String(member.affectedWidthIn), additionalLossIn2: String(member.additionalLossIn2),
    })) },
    tearOut: row.tearOut && { source: row.tearOut.source, members: row.tearOut.members.map((member) => ({
      side: member.side, adjustedFvPsi: String(member.adjustedFvPsi), adjustedFtPsi: String(member.adjustedFtPsi), effectiveDepthIn: String(member.effectiveDepthIn),
      affectedWidthIn: String(member.affectedWidthIn), additionalLossIn2: String(member.additionalLossIn2),
    })) },
    beamShear: row.beamShear && { ...row.beamShear, members: row.beamShear.members.map((member) => ({
      ...member, demandLbf: String(member.demandLbf), adjustedFvPsi: String(member.adjustedFvPsi),
    })) },
  })) ?? [newCase()]);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const archive = sdwsLayoutLoadArchive(review.plan);
  const archivedCases = archive?.previous.sdwsStrength?.input.cases;
  const [archivedCase, setArchivedCase] = useState(archivedCases?.[0].name ?? "");
  const [archiveMessage, setArchiveMessage] = useState("");
  const current = reviewSdwsStrength(project, review);
  const hasLateral = cases.some(({ lateralLbf }) => Number(lateralLbf) > 0);
  const hasWithdrawal = cases.some(({ withdrawalLbf }) => Number(withdrawalLbf) > 0);
  const hasEccentric = multiple && cases.some(({ eccentric }) => eccentric);
  const needsDistribution = cases.some(({ eccentric }) => !eccentric);
  const axes = editing && hasEccentric ? sdwsGroupAxes(project, review) : undefined;
  const parsed = sdwsStrengthInputSchema.safeParse({ woodGroup, wetService: wetService ? wetService === "wet" : undefined,
    lateralFactor: hasLateral ? number(lateralFactor) : 1, withdrawalFactor: hasWithdrawal ? number(withdrawalFactor) : 1,
    threadPenetrationIn: hasWithdrawal ? number(threadDepth) ?? null : null, source,
    ...(multiple && { group: { distribution: needsDistribution ? distribution : distribution || "equal", source: groupSource } }),
    cases: cases.map((row) => ({ name: row.name, lateralDirection: row.lateralDirection, lateralLbf: number(row.lateralLbf), withdrawalLbf: number(row.withdrawalLbf),
      ...(multiple && { woodAllowableLbf: number(row.woodAllowableLbf) }),
      ...(multiple && !row.eccentric && distribution === "documented" && { screwLateralLbf: number(row.screwLateralLbf), screwWithdrawalLbf: number(row.screwWithdrawalLbf) }),
      ...(multiple && row.eccentric && { eccentric: { ...row.eccentric, offsetIn: row.eccentric.offsetIn.map(number),
        inPlaneMomentAllowableLbfIn: number(row.eccentric.inPlaneMomentAllowableLbfIn),
        independentMomentAllowableLbfIn: row.eccentric.pryingCouple ? 0 : number(row.eccentric.independentMomentAllowableLbfIn),
        pryingCouple: row.eccentric.pryingCouple && { ...row.eccentric.pryingCouple,
          tensionPoint: row.eccentric.pryingCouple.tensionPoint.map(number),
          compressionPoint: row.eccentric.pryingCouple.compressionPoint.map(number),
          tensionAllowableLbf: number(row.eccentric.pryingCouple.tensionAllowableLbf),
          compressionAllowableLbf: number(row.eccentric.pryingCouple.compressionAllowableLbf),
          compressionBearing: row.eccentric.pryingCouple.compressionBearing && {
            ...row.eccentric.pryingCouple.compressionBearing,
            loadedPsi: number(row.eccentric.pryingCouple.compressionBearing.loadedPsi),
            supportPsi: number(row.eccentric.pryingCouple.compressionBearing.supportPsi),
          },
        } } }),
      ...(multiple && row.obliqueShear && { obliqueShear: { ...row.obliqueShear, allowableLbf: number(row.obliqueShear.allowableLbf),
        fittedMomentAllowableLbfIn: number(row.obliqueShear.fittedMomentAllowableLbfIn) } }),
      ...(row.netTension && { netTension: { source: row.netTension.source, members: row.netTension.members.map((member) => ({
        side: member.side, demandLbf: number(member.demandLbf), adjustedFtPsi: number(member.adjustedFtPsi),
        affectedWidthIn: number(member.affectedWidthIn), additionalLossIn2: number(member.additionalLossIn2),
      })) } }),
      ...(row.tearOut && { tearOut: { source: row.tearOut.source, members: row.tearOut.members.map((member) => ({
        side: member.side, adjustedFvPsi: number(member.adjustedFvPsi), adjustedFtPsi: number(member.adjustedFtPsi), effectiveDepthIn: number(member.effectiveDepthIn),
        affectedWidthIn: number(member.affectedWidthIn), additionalLossIn2: number(member.additionalLossIn2),
      })) } }),
      ...(row.beamShear && { beamShear: { ...row.beamShear, members: row.beamShear.members.map((member) => ({
        ...member, demandLbf: number(member.demandLbf), adjustedFvPsi: number(member.adjustedFvPsi),
      })) } }),
    })),
  });
  const preview = editing && parsed.success && !disabled ? evaluateSdwsStrength(project, review, parsed.data) : undefined;
  const editCase = (index: number, patch: Partial<CaseDraft>) => setCases(cases.map((row, i) => i === index ? { ...row, ...patch } : row));

  return <details className="field-section" open={current || editing ? true : undefined}>
    <summary>SDWS service load comparison</summary>
    <p>{sdwsStrengthScope}</p>
    <p><a href={sdwsStrengthReport.url}>{sdwsStrengthReport.version}</a></p>
    {hasEccentric && <p>{elasticFastenerGroupScope} <a href={elasticFastenerGroupSource}>Fastener Design Manual</a></p>}
    {current && <ul aria-label="Saved SDWS strength comparison">
      {current.state === "within" && <li>The recorded loads are within the adjusted screw allowables.</li>}
      {current.lines.map((line, index) => <li key={`line/${index}`}>{line}</li>)}
      {current.issues.map((issue, index) => <li key={`issue/${index}`}>{issue}</li>)}
      {saved && <li>Load and applicability basis · {saved.source}</li>}
      {saved?.group && <li>Group load and local wood basis · {saved.group.source}</li>}
    </ul>}
    {!editing && !disabled && saved && current?.state !== "stale" && <LayoutLoadComparison
      key={review.plan.sdwsStrength?.signature} project={project} review={review} cases={saved.cases} onReviewLayout={onReviewLayout} onClearLayout={onClearLayout} />}
    {archivedCases && (!saved || editing) && <div>
      {review.state === "path-reviewed" ? <>
        <label className="field">Archived service case<select value={archivedCase} onChange={(event) => {
          setArchivedCase(event.target.value);
          setArchiveMessage("");
        }}>
          {archivedCases.map(({ name }) => <option key={name} value={name}>{name}</option>)}
        </select></label>
        <button type="button" className="button secondary" disabled={disabled || !archivedCase} onClick={() => {
          const result = draftSdwsLoadFromArchive(project, review.plan.id, archivedCase);
          if (!result.load) { setArchiveMessage(result.issue); return; }
          const { name, lateralLbf, withdrawalLbf, lateralDirection, elasticLoad } = result.load;
          const existing = editing && !(cases.length === 1 && JSON.stringify(cases[0]) === JSON.stringify(newCase())) ? cases : [];
          if (existing.some((row) => row.name === name) || existing.length >= 6) {
            setArchiveMessage("Use a distinct case name and keep at most six service cases.");
            return;
          }
          onClearLayout();
          setError("");
          setCases([...existing, { ...newCase(), name, lateralLbf: String(lateralLbf), withdrawalLbf: String(withdrawalLbf), lateralDirection,
            ...(elasticLoad && { eccentric: { ...emptyEccentric(), offsetIn: elasticLoad.offsetIn.map(String) as EccentricDraft["offsetIn"], loadSense: elasticLoad.loadSense } }),
          }]);
          setEditing(true);
          setArchiveMessage("Archived forces added to the draft. Complete the revised load basis and applicable adjustments and capacities before saving.");
        }}>Use archived forces</button>
      </> : <p>Record the revised screw seating and resolve the screw paths to reuse an archived load.</p>}
      {archiveMessage && <p role="status">{archiveMessage}</p>}
    </div>}
    {!editing && supportsSdwsStrength(review.plan.productId) && <button type="button" className="text-button" disabled={disabled}
      onClick={() => { onClearLayout(); setEditing(true); }}>{saved ? "Revise SDWS load cases" : "Enter SDWS load cases"}</button>}
    {!editing && saved && <button type="button" className="text-button" disabled={disabled} onClick={() => {
      if (!disabled) onChange(saveFastenerPlan(project, { ...review.plan, sdwsStrength: undefined, updatedAt: new Date().toISOString() }));
    }}>Remove SDWS load comparison</button>}
    {disabled && <p>Save the screw geometry and measurements before recording the load comparison.</p>}
    {editing && <fieldset disabled={disabled}>
      <legend>Service loads and adjustment factors</legend>
      <label className="field">Governing lumber group<select value={woodGroup} onChange={(event) => setWoodGroup(event.target.value as typeof woodGroup)}>
        <option value="">Choose the group with the lower specific gravity</option>
        {sdwsWoodGroups.map((group) => <option key={group} value={group}>{group}</option>)}
      </select></label>
      <label className="field">In-service moisture<select value={wetService} onChange={(event) => setWetService(event.target.value)}>
        <option value="">Choose moisture condition</option><option value="dry">19% or less</option><option value="wet">Over 19%</option>
      </select></label>
      <p>Enter the product of the applicable adjustments for each direction apart from the report’s moisture factor. Use a factor of 1 where the documented basis permits the reference value. This comparison caps other adjustments at 1.</p>
      <label className="field">Lateral adjustment factor<input type="number" step="any" min="0" max="1" value={lateralFactor} onChange={(event) => setLateralFactor(event.target.value)} /></label>
      <label className="field">Withdrawal adjustment factor<input type="number" step="any" min="0" max="1" value={withdrawalFactor} onChange={(event) => setWithdrawalFactor(event.target.value)} /></label>
      <label className="field">Effective thread penetration in the receiver (in)<input type="number" step="any" min="0" max="3" value={threadDepth} onChange={(event) => setThreadDepth(event.target.value)} />
        <small>Required for withdrawal. Use the effective engaged thread from the actual seated detail.</small></label>
      {multiple && <fieldset>
        <legend>Screw group design</legend>
        {needsDistribution && <label className="field">Group load distribution<select value={distribution} onChange={(event) => setDistribution(event.target.value as Distribution | "")}>
          <option value="">Choose a documented load distribution</option>
          <option value="equal">Equal shares under centered loading</option>
          <option value="documented">Documented upper bounds for each screw</option>
        </select></label>}
        <p>Enter the total load assigned to the group and the adjusted whole-joint allowable from the local wood stress check for each case.</p>
        <label className="field">Group load and local wood basis<input maxLength={500} value={groupSource} onChange={(event) => setGroupSource(event.target.value)} /></label>
      </fieldset>}
      {cases.map((row, index) => <fieldset key={index}>
        <legend>SDWS case {index + 1}</legend>
        <label className="field">Service case name<input maxLength={100} value={row.name} onChange={(event) => editCase(index, { name: event.target.value })} /></label>
        <label className="field">Lateral load along the joint (lbf)<input type="number" step="any" min="0" value={row.lateralLbf} onChange={(event) => editCase(index, { lateralLbf: event.target.value })} /></label>
        <label className="field">Lateral direction relative to receiving grain<select value={row.lateralDirection} onChange={(event) => editCase(index, { lateralDirection: event.target.value as CaseDraft["lateralDirection"] })}>
          <option value="parallel">Parallel to grain</option><option value="perpendicular">Perpendicular to grain</option>
        </select></label>
        <label className="field">Concurrent withdrawal (lbf)<input type="number" step="any" min="0" value={row.withdrawalLbf} onChange={(event) => editCase(index, { withdrawalLbf: event.target.value })} /></label>
        {multiple && <label className="field">Adjusted local wood allowable for the whole joint (lbf)
          <input type="number" step="any" min="0" value={row.woodAllowableLbf} onChange={(event) => editCase(index, { woodAllowableLbf: event.target.value })} /></label>}
        {multiple && <label><input type="checkbox" checked={!!row.eccentric}
          onChange={(event) => editCase(index, { eccentric: event.target.checked ? emptyEccentric() : undefined })} /> Calculate eccentric screw loads</label>}
        {multiple && row.eccentric && <EccentricFields project={project} plan={review.plan} value={row.eccentric} axis={axes?.[row.lateralDirection]}
          onChange={(eccentric) => editCase(index, { eccentric })} />}
        {multiple && row.eccentric && Number(row.withdrawalLbf) !== 0 && <p>Set concurrent withdrawal to zero for the elastic shear calculation.</p>}
        {multiple && <label><input type="checkbox" checked={!!row.obliqueShear} onChange={(event) => editCase(index, {
          obliqueShear: event.target.checked ? { allowableLbf: "", fittedMomentAllowableLbfIn: "", source: "" } : undefined,
        })} /> Use a documented off-axis shear allowable</label>}
        {multiple && row.obliqueShear && <ObliqueShearFields value={row.obliqueShear} onChange={(obliqueShear) => editCase(index, { obliqueShear })} />}
        {multiple && !row.eccentric && distribution === "documented" && <>
          <label className="field">Maximum lateral force on any screw (lbf)<input type="number" step="any" min="0" value={row.screwLateralLbf}
            onChange={(event) => editCase(index, { screwLateralLbf: event.target.value })} /></label>
          <label className="field">Maximum withdrawal on any screw (lbf)<input type="number" step="any" min="0" value={row.screwWithdrawalLbf}
            onChange={(event) => editCase(index, { screwWithdrawalLbf: event.target.value })} /></label>
        </>}
        <label><input type="checkbox" checked={!!row.netTension} onChange={(event) => editCase(index, {
          netTension: event.target.checked ? { source: "", members: [netMember("head")] } : undefined,
        })} /> Check wood net-section tension</label>
        {row.netTension && <NetTensionFields value={row.netTension} onChange={(netTension) => editCase(index, { netTension })} />}
        <label><input type="checkbox" checked={!!row.tearOut} onChange={(event) => editCase(index, {
          tearOut: event.target.checked ? { source: "", members: [tearOutMember("head")] } : undefined,
        })} /> Check wood row and group tear-out</label>
        {row.tearOut && <TearOutFields value={row.tearOut} onChange={(tearOut) => editCase(index, { tearOut })} />}
        <label><input type="checkbox" checked={!!row.beamShear} onChange={(event) => editCase(index, {
          beamShear: event.target.checked ? { source: "", members: [beamShearMember("receiver")] } : undefined,
        })} /> Check beam shear at the connection</label>
        {row.beamShear && <BeamShearFields value={row.beamShear} onChange={(beamShear) => editCase(index, { beamShear })} />}
        {cases.length > 1 && <button type="button" className="text-button" onClick={() => setCases(cases.filter((_, i) => i !== index))}>Remove case</button>}
      </fieldset>)}
      {cases.length < 6 && <button type="button" className="text-button" onClick={() => setCases([...cases, newCase()])}>Add service case</button>}
      <label className="field">Load and applicability basis<input maxLength={500} value={source} onChange={(event) => setSource(event.target.value)} /></label>
      {preview && <ul aria-label="SDWS strength preview">{[...preview.lines, ...preview.issues].map((line, index) => <li key={index}>{line}</li>)}</ul>}
      <button type="button" className="button secondary" disabled={!parsed.success || disabled} onClick={() => {
        if (!parsed.success || disabled) return;
        try {
          onChange(saveSdwsStrength(project, review.plan.id, parsed.data));
          setEditing(false);
          setError("");
        } catch (problem) {
          setError(problem instanceof Error ? problem.message : "The load comparison could not be saved.");
        }
      }}>Save SDWS load comparison</button>
      {error && <p role="alert">{error}</p>}
    </fieldset>}
  </details>;
}

function LayoutLoadComparison({ project, review, cases, onReviewLayout, onClearLayout }: {
  project: Project; review: FastenerReview; cases: SdwsStrengthInput["cases"];
  onReviewLayout: ReviewLayout; onClearLayout: () => void;
}) {
  const [caseName, setCaseName] = useState<string | null>(cases.length > 1 ? null : cases[0].name);
  const [height, setHeight] = useState<SdwsLayoutHeight>("full-contact");
  const [count, setCount] = useState(Math.max(4, review.plan.locations.length));
  const [compared, setCompared] = useState<{ project: Project; value: ReturnType<typeof compareSdwsLayoutsUnderLoad> }>();
  const [searched, setSearched] = useState<{ project: Project; value: Awaited<ReturnType<typeof findSdwsLayoutCounts>> }>();
  const [searchProgress, setSearchProgress] = useState<string>();
  const search = useRef<AbortController | null>(null);
  useEffect(() => () => search.current?.abort(), [project]);
  const result = compared?.project === project ? compared.value : undefined;
  const countResult = searched?.project === project ? searched.value : undefined;
  const canRaise = suspendedSdwsMemberSides(cases.filter(({ name }) => caseName === null || caseName === name)).size > 0;
  const show = (value: number) => Number(value.toFixed(3));

  function cancelSearch() {
    search.current?.abort();
    search.current = null;
    setSearchProgress(undefined);
  }

  async function findCounts() {
    cancelSearch();
    onClearLayout();
    setCompared(undefined);
    setSearched(undefined);
    setSearchProgress("Checking fitted screw spacing…");
    const task = new AbortController();
    search.current = task;
    try {
      const value = await findSdwsLayoutCounts(project, review, caseName, {
        height,
        signal: task.signal,
        onProgress: (pattern, marks) => setSearchProgress(`${screwRowPatternLabels[pattern]} · checking ${marks} screws`),
      });
      if (!task.signal.aborted) setSearched({ project, value });
    } catch (problem) {
      if (!task.signal.aborted) setSearched({ project, value: { issue: problem instanceof Error ? problem.message : "The layout search could not finish." } });
    } finally {
      if (search.current === task) {
        search.current = null;
        setSearchProgress(undefined);
      }
    }
  }

  return <details className="field-section">
    <summary>Compare layouts under a saved load</summary>
    <p>Check each selected load on the same layout using the saved seating and pilot dimensions. Verify the revised wood and restraint before use.</p>
    <label className="field">Saved load case<select value={caseName ?? ""} onChange={(event) => {
      cancelSearch();
      onClearLayout();
      setCaseName(event.target.value || null);
      setHeight("full-contact");
      setCompared(undefined);
      setSearched(undefined);
    }}>
      {cases.length > 1 && <option value="">All saved load cases</option>}
      {cases.map(({ name }) => <option key={name} value={name}>{name}</option>)}
    </select></label>
    {canRaise && <label className="field">Screw layout height<select value={height} onChange={(event) => {
      cancelSearch();
      onClearLayout();
      setHeight(event.target.value as SdwsLayoutHeight);
      setCompared(undefined);
      setSearched(undefined);
    }}>
      <option value="full-contact">Full wood contact</option>
      <option value="above-beam-mid-depth">Above suspended beam mid-depth</option>
    </select></label>}
    <label className="field">Proposed screw count<input type="number" min="1" max="100" step="1"
      value={Number.isFinite(count) ? count : ""} onChange={(event) => {
        onClearLayout();
        setCount(event.target.valueAsNumber);
        setCompared(undefined);
      }} /></label>
    <button type="button" className="button secondary" disabled={!Number.isInteger(count) || count < 1 || count > 100}
      onClick={() => { cancelSearch(); onClearLayout(); setSearched(undefined); setCompared({ project, value: compareSdwsLayoutsUnderLoad(project, review, caseName, count, undefined, height) }); }}>
      Compare loaded screw layouts
    </button>
    <button type="button" className="button secondary" disabled={!!searchProgress} onClick={findCounts}>Find fewest screws</button>
    {searchProgress && <div>
      <p role="status">{searchProgress}</p>
      <button type="button" className="text-button" onClick={cancelSearch}>Cancel screw-count search</button>
    </div>}
    {countResult?.issue && <p role="status">{countResult.issue}</p>}
    {countResult?.alternatives && <section aria-label="Screw-count search" aria-live="polite">
      {countResult.minimumHeight !== undefined && <p>Screw centers above beam mid-depth at Y {formatPreciseInches(countResult.minimumHeight)}.</p>}
      <p>First fitted count that meets the calculated screw and any selected wood limits in every case. Verify the revised seating, wood and restraint before use.</p>
      <ul>{countResult.alternatives.map(({ pattern, count: marks, check, maxCount, woodUtilization, momentUtilization, governingCase, issue }) => <li key={pattern}>
        <strong>{screwRowPatternLabels[pattern]}</strong>
        {marks !== undefined && check ? <>
          <p>{marks} screws · {show(check.demandLbf)} lbf demand versus {show(check.allowableLbf)} lbf adjusted allowable
            {` · ${show(100 * check.demandLbf / check.allowableLbf)}% utilization`}.</p>
          {woodUtilization !== undefined && <p>Highest modeled wood utilization · {show(100 * woodUtilization)}%.</p>}
          {momentUtilization !== undefined && <p>Modeled moment restraint utilization · {show(100 * momentUtilization)}%.</p>}
          {caseName === null && governingCase && <p>Governing case · {governingCase}</p>}
          <button type="button" className="text-button" onClick={() => onReviewLayout(caseName, marks, pattern, height)}>
            Preview {marks}-screw {screwRowPatternLabels[pattern].toLowerCase()} revision
          </button>
        </> : <>
          {maxCount !== undefined && <p>No matching count through {maxCount} screws.</p>}
          {issue && <p>{issue}</p>}
        </>}
      </li>)}</ul>
    </section>}
    {result?.issue && <p role="status">{result.issue}</p>}
    {result?.alternatives && <section aria-label="Loaded screw layout comparison" aria-live="polite">
      {result.minimumHeight !== undefined && <p>Screw centers above beam mid-depth at Y {formatPreciseInches(result.minimumHeight)}.</p>}
      {result.alternatives.map(({ pattern, cases: checkedCases, issue, layout, governingCase }) => <article key={pattern}>
        <h4>{screwRowPatternLabels[pattern]}</h4>
        {!checkedCases && issue && <p>{issue}</p>}
        {checkedCases?.map(({ name, strength, issue: caseIssue }) => <div key={name}>
          {caseName === null && <h5>{name}{name === governingCase && " · highest calculated utilization"}</h5>}
          {caseIssue && <p>{caseIssue}</p>}
          {strength?.proposedScrewCheck && <p>{strength.proposedScrewCheck.peak ? "Peak screw" : "Per screw"} · {show(strength.proposedScrewCheck.demandLbf)} lbf demand versus {show(strength.proposedScrewCheck.allowableLbf)} lbf adjusted allowable
            {` · ${show(100 * strength.proposedScrewCheck.demandLbf / strength.proposedScrewCheck.allowableLbf)}% utilization`}.</p>}
          {strength?.state === "exceeded" && <p>{strength.proposedScrewCheck && strength.proposedScrewCheck.demandLbf > strength.proposedScrewCheck.allowableLbf + 1e-6
            ? "The screw demand exceeds the adjusted allowable." : "A modeled connection limit is exceeded."}</p>}
          {strength && <details>
            <summary>Calculation and open checks</summary>
            <ul>{[...strength.lines, ...strength.issues].map((line, index) => <li key={index}>{line}</li>)}</ul>
          </details>}
        </div>)}
        {layout && <button type="button" className="button secondary" onClick={() => onReviewLayout(caseName, count, pattern, height)}>
          Preview revision for {screwRowPatternLabels[pattern].toLowerCase()}
        </button>}
      </article>)}
    </section>}
  </details>;
}

function ObliqueShearFields({ value, onChange }: { value: ObliqueShearDraft; onChange: (value: ObliqueShearDraft) => void }) {
  return <fieldset>
    <legend>Off-axis screw shear</legend>
    <p>{sdwsObliqueShearScope}</p>
    <label className="field">Adjusted per-screw allowable for all lateral angles (lbf)
      <input type="number" step="any" min="0" value={value.allowableLbf} onChange={(event) => onChange({ ...value, allowableLbf: event.target.value })} /></label>
    <label className="field">Fitted layout in-plane moment allowable (lbf·in)
      <input type="number" step="any" min="0" value={value.fittedMomentAllowableLbfIn} onChange={(event) => onChange({ ...value, fittedMomentAllowableLbfIn: event.target.value })} />
      <small>Fill this only when the documented shear and moment limits cover the revised layouts together.</small></label>
    <label className="field">Off-axis shear design basis
      <input maxLength={500} value={value.source} onChange={(event) => onChange({ ...value, source: event.target.value })} /></label>
  </fieldset>;
}

function NetTensionFields({ value, onChange }: { value: NetTensionDraft; onChange: (value: NetTensionDraft) => void }) {
  const fields = { demandLbf: "Parallel-to-grain tension demand (lbf)", adjustedFtPsi: "Adjusted tension design value (psi)",
    affectedWidthIn: "Affected width per screw (in)", additionalLossIn2: "Additional section loss (in²)" } as const;
  return <fieldset>
    <legend>Wood net-section tension</legend>
    <p>{woodNetTensionScope} <a href={woodNetTensionSource}>AWC 2024 NDS</a></p>
    <p>Use the affected width that includes the actual pilot, thread and any other wood disturbed at each screw. Record the documented parallel-to-grain force in each member.</p>
    <WoodMemberFields members={value.members} fields={fields} makeMember={netMember} onChange={(members) => onChange({ ...value, members })} />
    <label className="field">Net-section design basis<input maxLength={500} value={value.source} onChange={(event) => onChange({ ...value, source: event.target.value })} /></label>
  </fieldset>;
}

function TearOutFields({ value, onChange }: { value: TearOutDraft; onChange: (value: TearOutDraft) => void }) {
  const fields = { adjustedFvPsi: "Adjusted shear design value (psi)", adjustedFtPsi: "Adjusted tension design value (psi)",
    effectiveDepthIn: "Effective tear-out depth (in)", affectedWidthIn: "Affected width per screw (in)", additionalLossIn2: "Additional group section loss (in²)" } as const;
  return <fieldset>
    <legend>Wood tear-out</legend>
    <p>{woodTearOutScope} <a href={woodNetTensionSource}>AWC 2024 NDS</a></p>
    <WoodMemberFields members={value.members} fields={fields} makeMember={tearOutMember} onChange={(members) => onChange({ ...value, members })} />
    <label className="field">Tear-out design basis<input maxLength={500} value={value.source} onChange={(event) => onChange({ ...value, source: event.target.value })} /></label>
  </fieldset>;
}

function BeamShearFields({ value, onChange }: { value: BeamShearDraft; onChange: (value: BeamShearDraft) => void }) {
  const fields = { demandLbf: "Maximum induced beam shear (lbf)", adjustedFvPsi: "Adjusted shear design value (psi)" } as const;
  return <fieldset>
    <legend>Beam shear at the connection</legend>
    <p>{woodBeamShearScope} <a href={woodBeamShearSource}>AWC 2024 NDS equations and errata</a></p>
    <WoodMemberFields members={value.members} fields={fields} makeMember={beamShearMember} onChange={(members) => onChange({ ...value, members })}
      extra={(member, update) => <label className="field">Vertical load on this beam<select value={member.load}
        onChange={(event) => update({ ...member, load: event.target.value as BeamShearMemberDraft["load"] })}>
        <option value="">Choose load direction and detail</option>
        {Object.entries(beamConnectionLoadLabels).map(([load, label]) => <option key={load} value={load}>{label}</option>)}
      </select></label>} />
    <label className="field">Beam shear design basis<input maxLength={500} value={value.source} onChange={(event) => onChange({ ...value, source: event.target.value })} /></label>
  </fieldset>;
}

function WoodMemberFields<T extends { side: NetMemberDraft["side"] }, Field extends Exclude<keyof T, "side">>({ members, fields, makeMember, onChange, extra }: {
  members: T[]; fields: Record<Field, string>; makeMember: (side: NetMemberDraft["side"]) => T; onChange: (members: T[]) => void;
  extra?: (member: T, update: (member: T) => void) => ReactNode;
}) {
  return <>{(Object.keys(netSides) as NetMemberDraft["side"][]).map((side) => {
      const label = netSides[side];
      const member = members.find((entry) => entry.side === side);
      const update = (next: T) => onChange(members.map((entry) => entry.side === side ? next : entry));
      return <fieldset key={side}>
        <legend>{label}</legend>
        <label><input type="checkbox" checked={!!member} onChange={(event) => onChange(
          event.target.checked ? [...members, makeMember(side)] : members.filter((entry) => entry.side !== side),
        )} /> Screen {label.toLowerCase()}</label>
        {member && (Object.keys(fields) as Extract<keyof typeof fields, string>[]).map((field) => <label key={field} className="field">{fields[field]}
          <input type="number" step="any" min="0" value={String(member[field])} onChange={(event) => {
            update({ ...member, [field]: event.target.value });
          }} /></label>)}
        {member && extra?.(member, update)}
      </fieldset>;
    })}</>;
}

function EccentricFields({ project, plan, value, axis, onChange }: {
  project: Project; plan: FastenerPlan; value: EccentricDraft; axis?: readonly number[]; onChange: (value: EccentricDraft) => void;
}) {
  return <fieldset>
    <legend>Eccentric load line</legend>
    <p>Measure to the force line from the center of the reviewed screw entry points on the receiving wood face. Use the model’s signed X, Y and Z axes.</p>
    {xyz.map((component, i) => <label key={component} className="field">{component} offset from group center (in)
      <input type="number" step="any" value={value.offsetIn[i]} onChange={(event) => {
        const offsetIn: EccentricDraft["offsetIn"] = [...value.offsetIn];
        offsetIn[i] = event.target.value;
        onChange({ ...value, offsetIn });
      }} />
    </label>)}
    <label className="field">Lateral load sense<select value={value.loadSense} onChange={(event) => onChange({ ...value, loadSense: event.target.value as Eccentric["loadSense"] })}>
      <option value="positive">Positive</option><option value="negative">Negative</option>
    </select></label>
    {axis && <p>Positive load follows {axis.map((component, i) => `${xyz[i]} ${Number(component.toFixed(3))}`).join(", ")}.</p>}
    <p>Use moment allowables documented for the concurrent shear. Enter zero where the detail carries no moment. Any out-of-plane moment needs a separate restraint path.</p>
    <label className="field">In-plane moment allowable (lbf·in)<input type="number" step="any" min="0" value={value.inPlaneMomentAllowableLbfIn}
      onChange={(event) => onChange({ ...value, inPlaneMomentAllowableLbfIn: event.target.value })} /></label>
    <label><input type="checkbox" checked={!!value.pryingCouple} onChange={(event) => onChange({ ...value,
      pryingCouple: event.target.checked ? { tensionPoint: ["", "", ""], compressionPoint: ["", "", ""],
        tensionAllowableLbf: "", compressionAllowableLbf: "", source: "" } : undefined,
    })} /> Check an independent tension and compression pair</label>
    {value.pryingCouple
      ? <PryingCoupleFields project={project} plan={plan} value={value.pryingCouple} onChange={(pryingCouple) => onChange({ ...value, pryingCouple })} />
      : <label className="field">Independent out-of-plane moment allowable (lbf·in)<input type="number" step="any" min="0" value={value.independentMomentAllowableLbfIn}
        onChange={(event) => onChange({ ...value, independentMomentAllowableLbfIn: event.target.value })} /></label>}
    <label className="field">Moment and restraint basis<input maxLength={500} value={value.source}
      onChange={(event) => onChange({ ...value, source: event.target.value })} /></label>
  </fieldset>;
}

function PryingCoupleFields({ project, plan, value, onChange }: {
  project: Project; plan: FastenerPlan; value: PryingCoupleDraft; onChange: (value: PryingCoupleDraft) => void;
}) {
  const bearing = value.compressionBearing;
  const anchor = value.tensionAnchor;
  const supports = bearing ? project.pieces.filter(({ id, offcut, material }) => id !== plan.head.pieceId && !offcut && isSawnFramingStock(material)) : [];
  const choices = anchor ? pryingAnchorOptions(project, plan) : [];
  const [anchorMessage, setAnchorMessage] = useState("");
  const keyFor = ({ planId, caseName }: NonNullable<SdwsPryingCouple["tensionAnchor"]>) => JSON.stringify([planId, caseName]);
  return <fieldset>
    <legend>Independent out-of-plane restraint</legend>
    <p>{sdwsPryingCoupleScope} <a href={sdwsPryingCoupleSource}>Engineering Statics</a></p>
    {(["tension", "compression"] as const).map((reaction) => {
      const label = reaction === "tension" ? "Tension" : "Compression";
      const point = `${reaction}Point` as const;
      const capacity = `${reaction}AllowableLbf` as const;
      return <fieldset key={reaction}>
        <legend>{label} path</legend>
        {xyz.map((axis, index) => <label key={axis} className="field">{label} point {axis} (in)
          <input type="number" step="any" value={value[point][index]} onChange={(event) => {
            const coordinates: CoordinateDraft = [...value[point]];
            coordinates[index] = event.target.value;
            onChange({ ...value, [point]: coordinates });
          }} /></label>)}
        <label className="field">Adjusted {reaction} path allowable (lbf)<input type="number" step="any" min="0" value={value[capacity]}
          onChange={(event) => onChange({ ...value, [capacity]: event.target.value })} /></label>
      </fieldset>;
    })}
    <label><input type="checkbox" checked={!!anchor} onChange={(event) => {
      setAnchorMessage("");
      onChange({ ...value, tensionAnchor: event.target.checked ? { planId: "", caseName: "" } : undefined });
    }} /> Check a linked SDWS withdrawal anchor</label>
    {anchor && <fieldset>
      <legend>Linked tension anchor</legend>
      <p>{sdwsPryingTensionScope}</p>
      <label className="field">Tension anchor service case<select value={anchor.planId ? keyFor(anchor) : ""}
        onChange={(event) => {
          setAnchorMessage("");
          const choice = choices.find((item) => keyFor(item) === event.target.value);
          onChange({ ...value, tensionAnchor: { ...anchor, planId: choice?.planId ?? "", caseName: choice?.caseName ?? "" } });
        }}>
        <option value="">{choices.length ? "Choose a saved withdrawal case" : "Save a centered withdrawal case on a separate support"}</option>
        {choices.map((choice) => <option key={keyFor(choice)} value={keyFor(choice)}>{choice.label} · {choice.caseName}</option>)}
      </select></label>
      {anchor.planId && <button type="button" className="text-button" onClick={() => {
        setAnchorMessage("");
        const review = fastenerReviews(project).find(({ plan }) => plan.id === anchor.planId);
        const axis = review && pryingAnchorAxis(review, plan.head.pieceId);
        if (axis) onChange({ ...value, tensionPoint: axis.center.map(String) as CoordinateDraft });
        else setAnchorMessage("Resolve the linked screw paths and seating measurements to use their center.");
      }}>Use modeled anchor center</button>}
      {anchorMessage && <p role="status">{anchorMessage}</p>}
    </fieldset>}
    <label><input type="checkbox" checked={!!bearing} onChange={(event) => onChange({ ...value,
      compressionBearing: event.target.checked ? { supportId: "", loadedPsi: "", supportPsi: "" } : undefined,
    })} /> Check modeled wood bearing for compression</label>
    {bearing && <fieldset>
      <legend>Compression bearing surface</legend>
      <p>{sdwsPryingBearingScope} <a href={woodBearingPressureSource}>AWC 2024 NDS bearing values</a></p>
      <label className="field">Supporting wood<select value={bearing.supportId}
        onChange={(event) => onChange({ ...value, compressionBearing: { ...bearing, supportId: event.target.value } })}>
        <option value="">Choose the contact member</option>
        {supports.map(({ id, name }) => <option key={id} value={id}>{partLabel(project, id)} · {name}</option>)}
      </select></label>
      <label className="field">Loaded wood bearing allowable (psi)<input type="number" step="any" min="0" value={bearing.loadedPsi}
        onChange={(event) => onChange({ ...value, compressionBearing: { ...bearing, loadedPsi: event.target.value } })} /></label>
      <label className="field">Supporting wood bearing allowable (psi)<input type="number" step="any" min="0" value={bearing.supportPsi}
        onChange={(event) => onChange({ ...value, compressionBearing: { ...bearing, supportPsi: event.target.value } })} /></label>
    </fieldset>}
    {(anchor?.planId || bearing) && <label className="field">Simultaneous {anchor?.planId ? "anchor" : "bearing"} load set
      <input value={value.loadSet ?? anchor?.loadSet ?? ""} maxLength={100} onChange={(event) => onChange({
        ...value, loadSet: event.target.value || undefined, ...(anchor && { tensionAnchor: { ...anchor, loadSet: undefined } }),
      })} />
      <small>{anchor?.planId ? sdwsSharedAnchorScope : sdwsSharedBearingScope}</small></label>}
    <label className="field">Independent restraint design basis<input maxLength={500} value={value.source}
      onChange={(event) => onChange({ ...value, source: event.target.value })} /></label>
  </fieldset>;
}
