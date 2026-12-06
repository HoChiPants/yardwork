import { attachmentGeometryFingerprint } from "./attachments";
import { stairDimension as rounded } from "./deckStairLayout";
import { fastenerReviews, saveFastenerPlan, type FastenerReview } from "./fastenings";
import type { FastenerPlan } from "./fasteningSchema";
import { isSawnFramingStock } from "./floorJoistCuts";
import { bindingHash } from "./ideaBindingState";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { isSdwsReportCurrent, sdwsFramingPacks, sdwsMultiRowFactor, sdwsReceiverDistanceCases, sdwsStrengthReport, sdwsThreadMajorDiameterIn, sdwsWithdrawalSpacing } from "./sdwsFramingReference";
import { sdwsGroupGeometry, sdwsLateralLayout, sdwsStaggerLine, sdwsStaggerRequirement } from "./sdwsGroupGeometry";
import { reviewSdwsElasticShear } from "./sdwsElasticShear";
import { reviewSdwsPryingBearing } from "./sdwsPryingBearing";
import { pryingLoadSet, reviewSdwsPryingCouple, type SdwsPryingCouple } from "./sdwsPryingCouple";
import { centeredAnchorCase, pryingAnchorReview, sharedPryingAnchorDemands } from "./sdwsPryingTension";
import { sdwsStrengthInputSchema, type SdwsStrengthInput } from "./sdwsStrengthSchema";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { bearingGrain } from "./woodBearingPressure";
import { beamConnectionLoadLabels, screenWoodBeamConnectionShear } from "./woodBeamConnectionShear";
import { screenWoodNetTension } from "./woodNetTension";
import { screenWoodTearOut } from "./woodTearOut";

export { sdwsStrengthReport } from "./sdwsFramingReference";
export const sdwsStrengthScope = "SDWS framing screws in a solid-sawn, wood-to-wood joint with direct face bearing and flush under-head seating. Groups use a documented load distribution and local wood allowable. Lateral spacing accounts for staggered rows. Any withdrawal also needs the full withdrawal spacing. Verify actual lumber, exposure, service loads and applicable adjustments.";
type Species = SdwsStrengthInput["woodGroup"];
type LateralRow = { headIn: number; penetrationIn: number; lbf: Partial<Record<Species, number>> };
type ReportValues = { threadIn: number; perInch: Record<Species, number>; maximum: Record<Species, number>; lateral: LateralRow[] };

// ER-192 Tables 24 and 25, current report revision above. Thickness is the wood side member.
const designValues: Record<string, ReportValues> = {
  "simpson-sdws16212qr50": { threadIn: 1.125, perInch: { SP: 177, DFL: 132, "SPF/HF": 103 }, maximum: { SP: 199, DFL: 149, "SPF/HF": 116 },
    lateral: [{ headIn: 1.5, penetrationIn: 0.9, lbf: { SP: 131, DFL: 106, "SPF/HF": 99 } }] },
  "simpson-sdws16300qr150": { threadIn: 1.625, perInch: { SP: 192, DFL: 127, "SPF/HF": 122 }, maximum: { SP: 310, DFL: 205, "SPF/HF": 200 },
    lateral: [{ headIn: 1.5, penetrationIn: 1.4, lbf: { SP: 229, DFL: 150, "SPF/HF": 150 } },
      { headIn: 2, penetrationIn: 0.9, lbf: { DFL: 129, "SPF/HF": 89 } }] },
};
const tolerance = 1e-6;
const near = (value: number, expected: number) => Math.abs(value - expected) <= tolerance;
const dot = (a: V3, b: V3) => a.reduce((sum, component, i) => sum + component * b[i], 0);
function angleToGrain(force: V3, grainAxis: V3) {
  const parallel = dot(force, grainAxis);
  const perpendicular = Math.hypot(...force.map((component, i) => component - parallel * grainAxis[i]));
  return rounded(Math.atan2(perpendicular, Math.abs(parallel)) * 180 / Math.PI);
}
export const supportsSdwsStrength = (productId: string) => Object.hasOwn(designValues, productId);

function grain(piece: Piece) {
  const axis: V3 = [0, 0, 0];
  axis[stockAxes(piece, piece.cutStock?.size ?? piece.size).length] = 1;
  return rotate(axis, piece.rotation);
}

function strengthSignature(project: Project, plan: FastenerPlan, input: SdwsStrengthInput) {
  const code = project.projectCode;
  const { productId, productEvidenceRevision, measurements, locations, head, receiver } = plan;
  const members = [head, receiver].map(({ pieceId, geometryFingerprint, baselinePose }) => [pieceId, geometryFingerprint, baselinePose]);
  const paths = locations.map(({ id, entranceLocal, driveLocal }) => [id, entranceLocal, driveLocal]);
  const compressionSupports = input.cases.flatMap(({ eccentric }) => {
    const bearing = eccentric?.pryingCouple?.compressionBearing;
    return bearing ? [bearing.supportId] : [];
  });
  // Measured reaction lines are in world coordinates and the limits apply to the recorded support geometry.
  const poseRef = (id: string) => {
    const part = project.pieces.find((piece) => piece.id === id && !piece.offcut);
    return part ? [id, attachmentGeometryFingerprint(part), part.position, part.rotation] : [id, null];
  };
  const bearingRefs = compressionSupports.length ? [...new Set([head.pieceId, ...compressionSupports])].map(poseRef) : [];
  const tensionPlans = new Set(input.cases.flatMap(({ eccentric }) => {
    const anchor = eccentric?.pryingCouple?.tensionAnchor;
    return anchor ? [anchor.planId] : [];
  }));
  const tensionRefs = [...tensionPlans].map((id) => {
    if (id === plan.id) return [id, "self"];
    const anchor = project.fastenerPlans.find((other) => other.id === id);
    return anchor ? [id, anchor.productId, anchor.productEvidenceRevision, anchor.measurements, anchor.sdwsStrength,
      anchor.locations.map(({ id, entranceLocal, driveLocal }) => [id, entranceLocal, driveLocal]),
      poseRef(anchor.head.pieceId), poseRef(anchor.receiver.pieceId)] : [id, null];
  });
  return bindingHash([sdwsStrengthReport, productId, productEvidenceRevision, members, paths, measurements, input, code?.region, code?.siteReference, code?.codePath,
    code?.buildingAuthority, code?.authorityBasis, code?.projectDate, ...bearingRefs, ...tensionRefs]);
}

export function saveSdwsStrength(project: Project, planId: string, proposed: SdwsStrengthInput) {
  const plan = project.fastenerPlans.find(({ id }) => id === planId);
  if (!plan || !supportsSdwsStrength(plan.productId)) throw Error("Choose a saved SDWS framing screw plan for this comparison.");
  const input = sdwsStrengthInputSchema.parse(proposed);
  return saveFastenerPlan(project, { ...plan, updatedAt: new Date().toISOString(), sdwsStrength: { input, signature: strengthSignature(project, plan, input) } });
}

/** NDS 12.4.1, using squared components of the unit vector of the concurrent force. */
export function sdwsCombinedAllowable(lateralLbf: number, axialLbf: number, shearCapacityLbf: number, withdrawalCapacityLbf: number) {
  if (lateralLbf === 0) return withdrawalCapacityLbf;
  if (axialLbf === 0) return shearCapacityLbf;
  const resultant = Math.hypot(lateralLbf, axialLbf);
  return 1 / ((lateralLbf / resultant) ** 2 / shearCapacityLbf + (axialLbf / resultant) ** 2 / withdrawalCapacityLbf);
}

export type SdwsScrewCheck = { demandLbf: number; allowableLbf: number; peak: boolean };
export type SdwsStrengthReview = {
  state: "within" | "exceeded" | "verify" | "stale"; lines: string[]; issues: string[];
  proposedScrewCheck?: SdwsScrewCheck; proposedWoodUtilization?: number; proposedMomentUtilization?: number;
  centeredWithdrawalAllowableLbf?: number;
  netTensionPending?: true; tearOutPending?: true; beamShearPending?: true; pryingCouplePending?: true;
};
type Case = SdwsStrengthInput["cases"][number];
type ProposedLoadLine = Pick<NonNullable<Case["eccentric"]>, "offsetIn" | "loadSense" | "pryingCouple">;

function assignedScrewLoads(action: Case, count: number, group: SdwsStrengthInput["group"]) {
  const lateral = action.lateralLbf / count, withdrawal = action.withdrawalLbf / count;
  if (group?.distribution !== "documented") return { lateral, withdrawal };
  const { screwLateralLbf, screwWithdrawalLbf } = action;
  if (screwLateralLbf === undefined || screwWithdrawalLbf === undefined ||
      screwLateralLbf < lateral - tolerance || screwLateralLbf > action.lateralLbf + tolerance ||
      screwWithdrawalLbf < withdrawal - tolerance || screwWithdrawalLbf > action.withdrawalLbf + tolerance) return;
  return { lateral: screwLateralLbf, withdrawal: screwWithdrawalLbf };
}

function screwDemandCases(lateral: number, axial: number, useEnvelope: boolean) {
  // The maximum NDS utilization on the positive component envelope occurs at a corner.
  const concurrent = { lateral, axial };
  return useEnvelope && lateral > 0 && axial > 0 ? [concurrent, { lateral, axial: 0 }, { lateral: 0, axial }] : [concurrent];
}

function installedScrew(location: FastenerReview["locations"][number], headGrain: V3, receiverGrain: V3) {
  const { driveWorld: drive, entranceWorld: point, receiverEnterDepth: headIn, penetration: penetrationIn, entryDistances: distances } = location;
  if (!drive || !point || headIn === null || penetrationIn === null || !distances?.head || !distances.receiver || !distances.receiverCases?.length ||
      location.gap !== 0 || !near(dot(headGrain, drive), 0) || !near(dot(receiverGrain, drive), 0)) return;
  return { drive, point, headIn, penetrationIn, head: distances.head, receiver: distances.receiver, name: location.location.label };
}

function reviewPryingTension(project: Project, owner: FastenerPlan, normal: V3, reaction: number, couple: SdwsPryingCouple,
  link: NonNullable<SdwsPryingCouple["tensionAnchor"]>, now: number, reviews: readonly FastenerReview[]) {
  const verify = (issue: string) => ({ state: "verify" as const, lines: [], issues: [issue] });
  const anchor = pryingAnchorReview(project, owner, link.planId, couple.tensionPoint, normal, now, reviews);
  if ("issue" in anchor) return verify(anchor.issue);
  const { review } = anchor;
  const input = currentSdwsStrengthInput(project, review);
  const anchorCase = input?.cases.find(({ name }) => name === link.caseName);
  if (!input || !anchorCase || !centeredAnchorCase(anchorCase) ||
    (review.locations.length > 1 && input.group?.distribution !== "equal"))
    return verify(`${review.plan.label} needs a current centered withdrawal-only case with equal sharing for multiple screws.`);

  const { contributions, caseNames, issues } = sharedPryingAnchorDemands(project, owner.id, link, now, reviews,
    (source) => currentSdwsStrengthInput(project, source));
  const total = reaction + contributions.reduce((sum, contribution) => sum + contribution.reaction, 0);
  let governingCase = anchorCase;
  for (const name of caseNames) {
    if (name === anchorCase.name) continue;
    const candidate = input.cases.find((action) => action.name === name && centeredAnchorCase(action));
    if (!candidate) {
      issues.push(`${review.plan.label} needs a current centered withdrawal case named ${name} for the shared anchor.`);
      continue;
    }
    // All of these cases share installation and screw adjustments. The documented group wood limit can differ.
    if ((candidate.woodAllowableLbf ?? Infinity) < (governingCase.woodAllowableLbf ?? Infinity)) governingCase = candidate;
  }

  // This centered withdrawal check has no eccentric action or dependent wood screen to evaluate recursively.
  const result = analyzeSdwsStrength(project, review, { ...input, cases: [{ ...governingCase, withdrawalLbf: total }] }, now);
  const allowable = result.centeredWithdrawalAllowableLbf;
  const lines = [
    ...(contributions.length ? [
      `Shared anchor ${review.plan.label} · ${link.loadSet ?? "Conservative load envelope"} · ${rounded(reaction)} lbf from this joint · ${rounded(total)} lbf combined demand.`,
      ...contributions.map(({ label, caseName, reaction }) => `${label} · ${caseName} · ${rounded(reaction)} lbf added to the shared anchor.`),
    ] : []),
    `${review.plan.label} · ${governingCase.name} · ${rounded(total)} lbf applied to the linked withdrawal check.`,
    ...(allowable === undefined ? [] : [`${rounded(allowable)} lbf adjusted total anchor allowable.`]), ...result.lines];
  return {
    state: result.state !== "exceeded" && issues.length ? "verify" as const : result.state,
    lines,
    issues: [...issues, ...result.issues],
    ...(allowable !== undefined && { utilization: total / allowable }),
  };
}

export function evaluateSdwsStrength(project: Project, review: FastenerReview, input: SdwsStrengthInput, now = Date.now(),
  calculatedShearLbf?: number): SdwsStrengthReview {
  return analyzeSdwsStrength(project, review, input, now, calculatedShearLbf);
}

export function evaluateProposedSdwsStrength(project: Project, review: FastenerReview, input: SdwsStrengthInput,
  now: number, elasticLoad?: ProposedLoadLine): SdwsStrengthReview {
  const [action] = input.cases;
  if (input.cases.length !== 1 || (input.group && input.group.distribution !== "equal") ||
    (elasticLoad && (!input.group || !action.lateralLbf || action.withdrawalLbf)))
    return { state: "verify", lines: [], issues: ["Use one service case with equal shares or a resolved lateral-only load line."] };
  return analyzeSdwsStrength(project, review, input, now, undefined, { elasticLoad });
}

function analyzeSdwsStrength(project: Project, review: FastenerReview, input: SdwsStrengthInput, now: number,
  calculatedShearLbf?: number, proposal?: { elasticLoad?: ProposedLoadLine }, reviews?: readonly FastenerReview[]): SdwsStrengthReview {
  const { plan, locations } = review;
  const values = designValues[plan.productId];
  const screw = sdwsFramingPacks.find(({ productId }) => productId === plan.productId);
  const verify = (issue: string): SdwsStrengthReview => ({ state: "verify", lines: [], issues: [issue] });
  if (!isSdwsReportCurrent(now)) return verify(`Verify the current ER-192 revision. The recorded report is valid through ${sdwsStrengthReport.validThrough}.`);
  if (!values || !screw) return verify("Select either evaluated SDWS framing screw model for this comparison.");
  const count = locations.length, group = input.group;
  if (!count) return verify("Record at least one screw location for the service load comparison.");
  if (count > 1 && !group) return verify("A multiple-screw connection needs a group design and local wood stress checks. Record the group load distribution and local wood allowable.");
  if (count === 1 && group) return verify("Revise the previous group cases for the remaining screw.");
  if (review.state !== "path-reviewed" || locations.some((location) => location.state !== "path-reviewed" || !location.includedInDemand))
    return verify("Resolve every screw path and record the seated tip depth before comparing the service loads.");

  const [head, receiver] = [plan.head.pieceId, plan.receiver.pieceId].map((id) => project.pieces.find((piece) => piece.id === id && !piece.offcut));
  if (!head || !receiver || ![head, receiver].every((piece) => isSawnFramingStock(piece.material) && !piece.cutPlanes.length &&
    !piece.rectangularOpenings?.length && !piece.roundOpenings?.length)) return verify("Use two solid-sawn members with uncut rectangular faces for these report tables.");
  const pair = new Set([head.id, receiver.id]);
  if (project.fastenerPlans.some((other) => other.id !== plan.id && pair.has(other.head.pieceId) && pair.has(other.receiver.pieceId)) ||
      project.joints.some(({ a, b }) => pair.has(a) && pair.has(b)) ||
      project.connectorPlans.some(({ base, post }) => pair.has(base.pieceId) && pair.has(post.pieceId)))
    return verify("This joint has another recorded connection plan. Resolve the load sharing and applicability of this screw comparison.");

  const headGrain = grain(head), receiverGrain = grain(receiver);
  const screws = locations.flatMap((location) => installedScrew(location, headGrain, receiverGrain) ?? []);
  if (screws.length !== count) return verify("Each screw needs to enter square through directly touching side-grain faces in both wood members.");
  const [{ drive, headIn, penetrationIn }] = screws;
  if (screws.some((screw) => !near(dot(screw.drive, drive), 1) || !near(screw.headIn, headIn) || !near(screw.penetrationIn, penetrationIn)))
    return verify("Use common drive directions, side thicknesses and measured penetrations for this screw group.");
  const points = screws.map(({ point }) => point);
  const headGeometry = group && sdwsGroupGeometry(points, headGrain, drive), receiverGeometry = group && sdwsGroupGeometry(points, receiverGrain, drive);
  if (group && (!headGeometry || !receiverGeometry)) return verify("Check for overlapping screw locations in the joint faces.");
  const elasticCases = !!proposal?.elasticLoad || input.cases.some(({ eccentric }) => eccentric);
  const grainAlignment = Math.abs(dot(headGrain, receiverGrain));
  const withdrawalThread = input.threadPenetrationIn ?? 0;
  const availableThread = Math.min(penetrationIn, Number(screw.underHeadLength) - headIn, values.threadIn);
  const lines = [`${sdwsStrengthReport.version} · ${input.woodGroup} governing lumber · ${input.wetService ? "wet" : "dry"} service · ${rounded(headIn)} in side thickness · ${rounded(penetrationIn)} in measured tip penetration.`];
  if (group) lines.push(`${count} screws · ${calculatedShearLbf !== undefined ? "calculated elastic screw shear envelope"
    : elasticCases ? "load distribution checked for each case"
      : group.distribution === "equal" ? "documented equal shares" : "documented screw force envelope"}.`);
  if (headGeometry && receiverGeometry) {
    for (const [piece, geometry] of [[head, headGeometry], [receiver, receiverGeometry]] as const) {
      const spans = [["along grain", geometry.along.spacing], ["across grain", geometry.across.spacing]] as const;
      lines.push(`${partLabel(project, piece.id)} minimum spacing · ${spans.filter(([, spacing]) => Number.isFinite(spacing)).map(([direction, spacing]) => `${rounded(spacing)} in ${direction}`).join(" · ")}.`);
    }
  }
  const issues: string[] = [];
  let exceeded = false;
  let netTensionPending = false;
  let tearOutPending = false;
  let beamShearPending = false;
  let pryingCouplePending = false;
  let proposedScrewCheck: SdwsScrewCheck | undefined;
  let proposedWoodUtilization: number | undefined;
  let proposedMomentUtilization: number | undefined;
  let centeredWithdrawalAllowableLbf: number | undefined;
  const recordWoodUtilization = (demand: number, allowable: number) => {
    if (proposal) {
      const ratio = demand <= tolerance ? 0 : demand / allowable;
      proposedWoodUtilization = Math.max(proposedWoodUtilization ?? 0, ratio);
    }
  };
  const minimumWidth = Math.max(sdwsThreadMajorDiameterIn, plan.measurements.pilotDiameter ?? 0);

  // Use the nearest retained edge and end for each member, including either possible sense of loading.
  const checkPlacement = (direction: string, distance: { edge: number; end: number }, member: Piece) => {
    const row = sdwsReceiverDistanceCases(plan.productId).find(({ label }) => label === direction)!;
    if (distance.edge < row.edge - tolerance || distance.end < row.end - tolerance)
      return `${partLabel(project, member.id)} needs ${rounded(row.edge)} in edge and ${rounded(row.end)} in end distance for ${row.label.toLowerCase()}. Modeled distances are ${rounded(distance.edge)} in and ${rounded(distance.end)} in.`;
    return undefined;
  };

  for (const action of input.cases) {
    if (action.netTension) {
      lines.push(`${action.name} · Net-section tension basis · ${action.netTension.source}.`);
      for (const member of action.netTension.members) {
        const piece = member.side === "head" ? head : receiver;
        const prefix = `${action.name} · ${partLabel(project, piece.id)} · net-section tension`;
        const screen = screenWoodNetTension(piece, drive, points, member, minimumWidth);
        if (screen.issue !== undefined) {
          issues.push(`${prefix} · ${screen.issue}`);
          netTensionPending = true;
          continue;
        }
        lines.push(`${prefix} · ${rounded(screen.grossArea)} in² gross · ${rounded(screen.screwLoss)} in² projected screw loss · ${member.additionalLossIn2} in² other loss · ${rounded(screen.netArea)} in² net × ${member.adjustedFtPsi} psi adjusted Ft · ${member.demandLbf} lbf demand versus ${rounded(screen.allowableLbf)} lbf screened allowable.`);
        recordWoodUtilization(member.demandLbf, screen.allowableLbf);
        if (screen.exceeded) {
          exceeded = true;
          issues.push(`${prefix} demand exceeds the screened allowable.`);
        }
      }
    }
    if (group && [head, receiver].some((member) => bearingGrain(member).axis === null)) {
      issues.push(`${action.name} · Confirm the grain direction of both wood members before using the adjusted screw allowable.`);
      continue;
    }
    let calculated = calculatedShearLbf;
    let calculatedDemands: number[] | undefined;
    let obliqueAllowable: number | undefined;
    const elasticLoad = proposal ? proposal.elasticLoad : action.eccentric;
    if (elasticLoad && calculatedShearLbf === undefined) {
      const { offsetIn, loadSense, pryingCouple } = elasticLoad;
      const documented = proposal ? undefined : action.eccentric;
      const limits = documented && {
        inPlaneMomentAllowableLbfIn: documented.inPlaneMomentAllowableLbfIn,
        independentMomentAllowableLbfIn: pryingCouple ? undefined : documented.independentMomentAllowableLbfIn,
      };
      const elastic = reviewSdwsElasticShear(project, review, action.lateralDirection,
        { lateralLbf: action.lateralLbf, offsetIn, loadSense }, limits);
      lines.push(`${action.name} · Elastic shear · ${loadSense} load ${action.lateralDirection} to receiving grain · ${offsetIn.map(rounded).join(", ")} in world X, Y, Z from the screw group centroid.`);
      if (!proposal && action.eccentric) {
        const { inPlaneMomentAllowableLbfIn, independentMomentAllowableLbfIn, source } = action.eccentric;
        lines.push(`Documented concurrent moment limits · ${inPlaneMomentAllowableLbfIn} lbf·in in-plane${pryingCouple ? "" : ` · ${independentMomentAllowableLbfIn} lbf·in on the independent out-of-plane path`} · ${source}.`);
      }
      lines.push(...elastic.lines);
      if ("prying" in elastic && elastic.prying && Math.hypot(...elastic.prying.moment) > tolerance) {
        if (pryingCouple) {
          const restraint = reviewSdwsPryingCouple(elastic.prying.normal, elastic.prying.moment, pryingCouple);
          lines.push(...restraint.lines.map((line) => `${action.name} · ${line}`));
          issues.push(...restraint.issues.map((issue) => `${action.name} · ${issue}`));
          exceeded ||= restraint.state === "exceeded";
          pryingCouplePending ||= restraint.state === "verify";
          if (proposal && "utilization" in restraint)
            proposedMomentUtilization = Math.max(proposedMomentUtilization ?? 0, restraint.utilization);
          const reaction = "reaction" in restraint ? restraint.reaction : undefined;
          if (reaction !== undefined && reaction > tolerance && (pryingCouple.tensionAnchor || pryingCouple.compressionBearing))
            reviews ??= fastenerReviews(project, now);
          if (pryingCouple.tensionAnchor && reaction !== undefined && reaction > tolerance) {
            const tension = reviewPryingTension(project, plan, elastic.prying.normal, reaction, pryingCouple,
              { ...pryingCouple.tensionAnchor, loadSet: pryingLoadSet(pryingCouple) }, now, reviews ?? []);
            lines.push(...tension.lines.map((line) => `${action.name} · Tension anchor · ${line}`));
            issues.push(...tension.issues.map((issue) => `${action.name} · Tension anchor · ${issue}`));
            exceeded ||= tension.state === "exceeded";
            pryingCouplePending ||= tension.state === "verify" || tension.state === "stale";
            if (proposal && "utilization" in tension && tension.utilization !== undefined)
              proposedMomentUtilization = Math.max(proposedMomentUtilization ?? 0, tension.utilization);
          }
          if (pryingCouple.compressionBearing && reaction !== undefined && reaction > tolerance) {
            const bearing = reviewSdwsPryingBearing(project, head, elastic.prying.normal, reaction, pryingCouple,
              { ownerId: plan.id, reviews: reviews ?? [], currentInput: (source) => currentSdwsStrengthInput(project, source) });
            lines.push(...bearing.lines.map((line) => `${action.name} · Compression bearing · ${line}`));
            issues.push(...bearing.issues.map((issue) => `${action.name} · Compression bearing · ${issue}`));
            exceeded ||= bearing.state === "exceeded";
            pryingCouplePending ||= bearing.state === "verify";
            if (proposal && "utilization" in bearing)
              proposedMomentUtilization = Math.max(proposedMomentUtilization ?? 0, bearing.utilization);
          }
        } else if (proposal) {
          pryingCouplePending = true;
          issues.push(`${action.name} · Document the independent tension and compression paths to preview a layout with out-of-plane moment.`);
        }
      }
      if (elastic.state === "within") {
        calculated = elastic.peakShearLbf;
        calculatedDemands = elastic.shearLbfByScrew;
      } else if (elastic.state === "verify" && "offAxis" in elastic && elastic.offAxis) {
        const { vectors, magnitudes, axes, planeMoment } = elastic.offAxis;
        lines.push(...vectors.map((force, i) =>
          `${screws[i].name} · ${rounded(dot(force, axes.parallel))} lbf along and ${rounded(dot(force, axes.perpendicular))} lbf across receiving grain${magnitudes[i] > tolerance
            ? ` · ${angleToGrain(force, headGrain)}° to head-side grain · ${angleToGrain(force, receiverGrain)}° to receiving grain` : ""}.`));
        lines.push(`${action.name} · Required off-axis per-screw allowable · ${rounded(Math.max(...magnitudes))} lbf at the modeled angles.`);
        const evidence = action.obliqueShear;
        if (!evidence) {
          issues.push(...elastic.issues.map((issue) => `${action.name} · ${issue}`));
          continue;
        }
        lines.push(`${action.name} · Documented full-angle allowable · ${evidence.allowableLbf} lbf per screw · ${evidence.source}.`);
        if (proposal) {
          const fittedMoment = evidence.fittedMomentAllowableLbfIn;
          if (fittedMoment === undefined) {
            issues.push(`${action.name} · A fitted off-axis layout needs a documented concurrent in-plane moment limit.`);
            continue;
          }
          const momentDemand = Math.abs(planeMoment);
          proposedMomentUtilization = Math.max(proposedMomentUtilization ?? 0, momentDemand <= tolerance ? 0 : momentDemand / fittedMoment);
          lines.push(`${action.name} · ${rounded(momentDemand)} lbf·in in-plane moment versus ${fittedMoment} lbf·in documented for fitted layouts.`);
          if (momentDemand > fittedMoment + tolerance) {
            exceeded = true;
            issues.push(`${action.name} · In-plane moment exceeds the documented limit for fitted off-axis layouts.`);
            continue;
          }
        }
        obliqueAllowable = evidence.allowableLbf;
        calculated = Math.max(...magnitudes);
        calculatedDemands = magnitudes;
      } else {
        exceeded ||= elastic.state === "exceeded";
        issues.push(...elastic.issues.map((issue) => `${action.name} · ${issue}`));
        continue;
      }
    }
    const assigned = calculated !== undefined && group && (action.eccentric || input.cases.length === 1) &&
      action.lateralLbf > 0 && action.withdrawalLbf === 0 && Number.isFinite(calculated) &&
      calculated >= action.lateralLbf / count - tolerance
      ? { lateral: calculated, withdrawal: 0 }
      : calculated === undefined ? assignedScrewLoads(action, count, group) : undefined;
    if (!assigned) {
      issues.push(calculated === undefined
        ? `${action.name} · Documented screw force bounds must be at least the average share and at most the joint total in each direction.`
        : `${action.name} · Use a finite calculated maximum shear for a single lateral-only group case.`);
      continue;
    }
    const shear = assigned.lateral, axial = assigned.withdrawal;
    const problems: string[] = [];
    let shearCapacity = 0, withdrawalCapacity = 0;
    const headDirection = near(grainAlignment, 1) ? action.lateralDirection : action.lateralDirection === "parallel" ? "perpendicular" : "parallel";
    if (action.beamShear) {
      lines.push(`${action.name} · Beam shear basis · ${action.beamShear.source}.`);
      for (const member of action.beamShear.members) {
        const isHead = member.side === "head";
        const piece = isHead ? head : receiver;
        const prefix = `${action.name} · ${partLabel(project, piece.id)} · beam shear at the connection`;
        if (!(shear > 0) || axial > 0 || (!near(grainAlignment, 0) && !near(grainAlignment, 1)) ||
          (isHead ? headDirection : action.lateralDirection) !== "perpendicular" ||
          obliqueAllowable !== undefined || (elasticLoad && member.load !== "reversing")) {
          issues.push(`${prefix} · Use lateral-only loading across the beam grain. For an eccentric screw load use the two-direction shear envelope and review cross-grain tension separately.`);
          beamShearPending = true;
          continue;
        }
        const screen = screenWoodBeamConnectionShear(piece, drive, points, member);
        if (screen.issue !== undefined) {
          issues.push(`${prefix} · ${screen.issue}`);
          beamShearPending = true;
          continue;
        }
        const { depth, breadth, effectiveDepth, endDistance, nearEnd, allowableLbf, belowNeutralAxis } = screen;
        lines.push(`${prefix} · ${rounded(depth)} in beam depth · ${rounded(breadth)} in breadth · ${rounded(effectiveDepth)} in effective depth · ${rounded(endDistance)} in to the nearest end · ${member.demandLbf} lbf induced shear versus ${rounded(allowableLbf)} lbf screened allowable under NDS 3.4-${nearEnd ? "8" : "9"} · ${beamConnectionLoadLabels[member.load]}.`);
        recordWoodUtilization(member.demandLbf, allowableLbf);
        if (member.demandLbf > allowableLbf + tolerance) {
          exceeded = true;
          issues.push(`${prefix} demand exceeds the screened allowable.`);
        }
        if (belowNeutralAxis) {
          beamShearPending = true;
          issues.push(`${prefix} · This suspended load has screw centers below beam mid-depth. Raise the load transfer, provide direct bearing, or review a separate cross-grain reinforcement detail.`);
        }
      }
    }
    if (action.tearOut) {
      lines.push(`${action.name} · Wood tear-out basis · ${action.tearOut.source}.`);
      for (const member of action.tearOut.members) {
        const isHead = member.side === "head";
        const piece = isHead ? head : receiver;
        const prefix = `${action.name} · ${partLabel(project, piece.id)}`;
        if (!(shear > 0) || axial > 0 || obliqueAllowable !== undefined || (!near(grainAlignment, 0) && !near(grainAlignment, 1)) ||
          (isHead ? headDirection : action.lateralDirection) !== "parallel") {
          issues.push(`${prefix} · The modeled tear-out check needs lateral-only loading parallel to this member’s grain.`);
          tearOutPending = true;
          continue;
        }
        const screen = screenWoodTearOut(piece, drive, points, calculatedDemands ?? points.map(() => shear), member,
          minimumWidth, isHead ? headIn : penetrationIn);
        if (screen.issue !== undefined) {
          issues.push(`${prefix} · ${screen.issue}`);
          tearOutPending = true;
          continue;
        }
        for (const [name, result] of [["row", screen.row], ["group", screen.group]] as const) {
          if (!result) continue;
          const span = result.from === result.to ? `row ${result.from}` : `rows ${result.from}–${result.to}`;
          lines.push(`${prefix} · ${name} tear-out at ${span} · ${rounded(result.demandLbf)} lbf demand versus ${rounded(result.allowableLbf)} lbf screened allowable${result.netArea === undefined ? "" : ` · ${rounded(result.netArea)} in² net group area`}.`);
          recordWoodUtilization(result.demandLbf, result.allowableLbf);
          if (result.demandLbf > result.allowableLbf + tolerance) {
            exceeded = true;
            issues.push(`${prefix} · ${name} tear-out demand exceeds the screened allowable.`);
          }
        }
      }
    }
    const checkBoth = (headLoad: string, receiverLoad: string) => {
      for (const screw of screws) {
        const prefix = group ? `${screw.name} · ` : "";
        const headIssue = checkPlacement(headLoad, screw.head, head);
        const receiverIssue = checkPlacement(receiverLoad, screw.receiver, receiver);
        if (headIssue) problems.push(prefix + headIssue);
        if (receiverIssue) problems.push(prefix + receiverIssue);
      }
    };
    let rowFactor = 1;
    if (headGeometry && receiverGeometry) {
      const members = [[head, headGeometry, headDirection], [receiver, receiverGeometry, action.lateralDirection]] as const;
      for (const [piece, geometry, direction] of members) {
        const label = partLabel(project, piece.id);
        const directions = obliqueAllowable === undefined ? [direction] : (["parallel", "perpendicular"] as const);
        for (const checkedDirection of shear > 0 ? directions : []) {
          const layout = sdwsLateralLayout(geometry, checkedDirection);
          if (layout.inRowShort) problems.push(`${label} needs at least 2 in along the load within each row (Table 26).`);
          if (layout.staggerShort) problems.push(`${label} · ${sdwsStaggerRequirement}`);
          if (layout.stagger) lines.push(`${action.name} · ${label} · ${sdwsStaggerLine(layout.stagger)}`);
          // Retain the model-specific reduction for a multiple-row joint, including staggered rows.
          if (layout.multipleRows) rowFactor = sdwsMultiRowFactor(screw.evaluatedModel);
        }
        if (axial > 0 && (geometry.along.spacing < sdwsWithdrawalSpacing.along - tolerance || geometry.across.spacing < sdwsWithdrawalSpacing.across - tolerance))
          problems.push(`${label} needs at least 1⅝ in along grain and ⅞ in across grain for withdrawal (Table 39).`);
      }
    }
    if (shear > 0) {
      const lateral = values.lateral.find((row) => near(headIn, row.headIn));
      const reference = lateral?.lbf[input.woodGroup];
      if (!lateral || reference === undefined) problems.push("Table 24 has no applicable row for this model, wood group and side thickness.");
      else if (penetrationIn < lateral.penetrationIn - tolerance)
        problems.push(`Table 24 requires ${lateral.penetrationIn} in tip penetration for this side thickness.`);
      else {
        const tableCapacity = reference * rowFactor * input.lateralFactor * (input.wetService ? 0.7 : 1);
        shearCapacity = obliqueAllowable === undefined ? tableCapacity : Math.min(obliqueAllowable, tableCapacity);
        if (obliqueAllowable !== undefined)
          lines.push(`${action.name} · Checked both Table 26 loading directions in each member · ${rounded(tableCapacity)} lbf Table 24/26 adjusted ceiling.`);
      }

      if (!near(grainAlignment, 0) && !near(grainAlignment, 1)) problems.push("The two grain axes need to be parallel or perpendicular for this lateral distance comparison.");
      else if (obliqueAllowable === undefined) checkBoth(`Load ${headDirection} to grain`, `Load ${action.lateralDirection} to grain`);
      else {
        checkBoth("Load parallel to grain", "Load parallel to grain");
        checkBoth("Load perpendicular to grain", "Load perpendicular to grain");
      }
    }
    if (axial > 0) {
      if (!near(headIn, 1.5)) problems.push("Table 25 includes head pull-through for a 1.5 in wood side member.");
      if (withdrawalThread <= 0 || withdrawalThread > availableThread + tolerance)
        problems.push("Effective thread penetration must fit within the measured tip penetration, the evaluated under-head reach and the thread length.");
      else withdrawalCapacity = Math.min(values.perInch[input.woodGroup] * withdrawalThread, values.maximum[input.woodGroup]) *
        input.withdrawalFactor * (input.wetService ? 0.65 : 1);
      // Apply the axial minima as well as the lateral minima when both components act.
      checkBoth("Withdrawal only", "Withdrawal only");
    }
    if (group && !proposal) {
      if (action.woodAllowableLbf === undefined) problems.push("Record the adjusted local wood allowable for the whole joint in this service case.");
      else {
        const jointDemand = Math.hypot(action.lateralLbf, action.withdrawalLbf);
        lines.push(`${action.name} · whole joint · ${rounded(jointDemand)} lbf resultant versus ${action.woodAllowableLbf} lbf documented local wood allowable.`);
        if (jointDemand > action.woodAllowableLbf + tolerance) {
          exceeded = true;
          issues.push(`${action.name} demand exceeds the documented local wood allowable for the group.`);
        }
      }
    }
    if (problems.length) {
      issues.push(...problems.map((problem) => `${action.name} · ${problem}`));
      continue;
    }
    if (!proposal && input.cases.length === 1 && centeredAnchorCase(action) && (!group || group.distribution === "equal"))
      centeredWithdrawalAllowableLbf = Math.min(count * withdrawalCapacity, action.woodAllowableLbf ?? Infinity);
    const useEnvelope = calculated === undefined && group?.distribution === "documented";
    const response = screwDemandCases(shear, axial, useEnvelope).map(({ lateral, axial }) => ({
      demand: Math.hypot(lateral, axial), allowable: sdwsCombinedAllowable(lateral, axial, shearCapacity, withdrawalCapacity),
      load: lateral && axial ? "combined loading" : lateral ? "lateral only" : "withdrawal only",
    })).reduce((a, b) => b.demand / b.allowable > a.demand / a.allowable ? b : a);
    const { demand, allowable, load } = response;
    if (proposal) proposedScrewCheck = { demandLbf: demand, allowableLbf: allowable, peak: calculated !== undefined };
    const components = [shear > 0 ? (obliqueAllowable === undefined
      ? `${shear} lbf lateral ${action.lateralDirection} to receiving grain versus ${rounded(shearCapacity)} lbf adjusted shear allowable`
      : `${rounded(shear)} lbf off-axis shear versus ${rounded(shearCapacity)} lbf adjusted shear allowable`) : null,
      axial > 0 ? `${axial} lbf withdrawal versus ${rounded(withdrawalCapacity)} lbf adjusted withdrawal allowable at ${rounded(withdrawalThread)} in effective thread penetration` : null].filter(Boolean);
    lines.push(`${action.name}${group ? calculated === undefined ? " · per screw" : " · peak screw" : ""} · ${components.join(" · ")} · ${rounded(demand)} lbf resultant versus ${rounded(allowable)} lbf allowable${load === "combined loading" ? " under NDS 12.4.1" : ""} · ${rounded(100 * demand / allowable)}% utilization.${useEnvelope ? ` Envelope governs at ${load}.` : ""}${rowFactor < 1 ? ` Table 26 spacing factor ${rowFactor}.` : ""}`);
    if (!proposal && group?.distribution === "equal" && calculated === undefined && action.woodAllowableLbf !== undefined) {
      const screwGroupAllowable = count * allowable;
      const governs = action.woodAllowableLbf <= screwGroupAllowable ? "local wood allowable" : "screw group allowable";
      const limit = rounded(Math.min(screwGroupAllowable, action.woodAllowableLbf));
      lines.push(action.netTension || action.tearOut || action.beamShear
        ? `${action.name} · ${limit} lbf limit from the screw group and documented wood allowable.`
        : `${action.name} · ${limit} lbf allowable for the centered joint · ${governs} governs.`);
    }
    if (demand > allowable + tolerance) {
      exceeded = true;
      issues.push(`${action.name} demand exceeds the adjusted screw allowable.`);
    }
  }
  if (proposal) issues.push("Confirm the revised screw seating, load sharing, local wood strength and any moment restraint for this layout.");
  return { state: exceeded ? "exceeded" : issues.length ? "verify" : "within", lines, issues,
    ...(proposedScrewCheck && { proposedScrewCheck }), ...(proposedWoodUtilization !== undefined && { proposedWoodUtilization }),
    ...(proposedMomentUtilization !== undefined && { proposedMomentUtilization }),
    ...(centeredWithdrawalAllowableLbf !== undefined && { centeredWithdrawalAllowableLbf }),
    ...(netTensionPending && { netTensionPending: true }), ...(tearOutPending && { tearOutPending: true }),
    ...(beamShearPending && { beamShearPending: true }), ...(pryingCouplePending && { pryingCouplePending: true }) };
}

export const sdwsStrengthFindingId = (planId: string) => `wood-screw-strength-${planId}`;

export function sdwsStrengthMemberIds(project: Project, plan: FastenerPlan) {
  const ids = new Set([plan.head.pieceId, plan.receiver.pieceId]);
  for (const { eccentric } of plan.sdwsStrength?.input.cases ?? []) {
    const couple = eccentric?.pryingCouple;
    if (couple?.compressionBearing) ids.add(couple.compressionBearing.supportId);
    if (couple?.tensionAnchor) {
      const anchor = project.fastenerPlans.find(({ id }) => id === couple.tensionAnchor?.planId);
      if (anchor) {
        ids.add(anchor.head.pieceId);
        ids.add(anchor.receiver.pieceId);
      }
    }
  }
  return [...ids];
}

export function reviewSdwsStrength(project: Project, review: FastenerReview, now = Date.now(),
  reviews?: readonly FastenerReview[]): SdwsStrengthReview | undefined {
  const { sdwsStrength } = review.plan;
  if (!sdwsStrength) return;
  const input = currentSdwsStrengthInput(project, review);
  if (!input) {
    const checkedBearing = sdwsStrength.input.cases.some(({ eccentric }) => eccentric?.pryingCouple?.compressionBearing);
    const checkedTension = sdwsStrength.input.cases.some(({ eccentric }) => eccentric?.pryingCouple?.tensionAnchor);
    return { state: "stale", lines: [], issues: [checkedTension
      ? "The screw detail, linked tension anchor, supporting geometry or project code basis changed. Reconfirm the service load comparison."
      : checkedBearing
      ? "The screw detail, modeled compression bearing or project code basis changed. Reconfirm the service load comparison."
      : "The screw detail or project code basis changed. Reconfirm the service load comparison."] };
  }
  return analyzeSdwsStrength(project, review, input, now, undefined, undefined, reviews);
}

export function currentSdwsStrengthInput(project: Project, review: FastenerReview) {
  const evidence = review.plan.sdwsStrength;
  if (evidence && review.state !== "stale" && evidence.signature === strengthSignature(project, review.plan, evidence.input))
    return evidence.input;
}
