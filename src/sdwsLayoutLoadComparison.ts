import { fastenerGroupCentroid, fastenerVectorDot } from "./elasticFastenerGroup";
import { fittedFastenerContactLimits, previewFastenerContactRow, screwRowPatternLabels, type ScrewRowPattern } from "./fastenerContactRow";
import { appendFastenerReferenceHistory, canonicalFastenerValue } from "./fastenerReferences";
import { fastenerReviews, saveFastenerPlan, type FastenerReview } from "./fastenings";
import { emptyFastenerMeasurements, type FastenerPlan } from "./fasteningSchema";
import { formatPreciseInches } from "./measurement";
import type { Project, V3 } from "./model";
import { sdwsGroupAxes } from "./sdwsElasticShear";
import { isSdwsReportCurrent } from "./sdwsFramingReference";
import type { SdwsPlacementMode } from "./sdwsPlacement";
import { currentSdwsStrengthInput, evaluateProposedSdwsStrength, type SdwsScrewCheck, type SdwsStrengthReview } from "./sdwsStrength";
import type { SdwsStrengthInput } from "./sdwsStrengthSchema";
import { rotate } from "./spatial";

const tolerance = 1e-5;
type LoadCase = SdwsStrengthInput["cases"][number];
export type SdwsLayoutHeight = "full-contact" | "above-beam-mid-depth";

export function suspendedSdwsMemberSides(cases: readonly LoadCase[]) {
  return new Set(cases.flatMap(({ beamShear }) =>
    beamShear?.members.filter(({ load }) => load === "suspended").map(({ side }) => side) ?? []));
}

function attachmentCenter(review: FastenerReview) {
  const points = review.locations.flatMap(({ receiverEnterWorld }) => receiverEnterWorld ? [receiverEnterWorld] : []);
  if (review.state === "path-reviewed" && points.length && points.length === review.locations.length)
    return fastenerGroupCentroid(points);
}

function placementMode(cases: readonly LoadCase[]): SdwsPlacementMode {
  const withdrawal = cases.some(({ withdrawalLbf }) => withdrawalLbf > 0);
  const lateral = new Set(cases.flatMap(({ lateralLbf, lateralDirection }) => lateralLbf > 0 ? [lateralDirection] : []));
  if (cases.some(({ obliqueShear }) => obliqueShear?.fittedMomentAllowableLbfIn !== undefined)) {
    lateral.add("parallel");
    lateral.add("perpendicular");
  }
  if (lateral.size === 2) return withdrawal ? "all" : "both-lateral";
  const direction = lateral.values().next().value;
  if (!direction) return "withdrawal";
  return withdrawal ? `${direction}-withdrawal` : direction;
}

function rebaseLoad(action: LoadCase, from: V3, to: V3, axis: V3, count: number) {
  const savedOffset = action.eccentric?.offsetIn ?? [0, 0, 0];
  const offsetIn = from.map((value, i) => value + savedOffset[i] - to[i]) as V3;
  if (action.withdrawalLbf && Math.hypot(...offsetIn) > tolerance)
    return { issue: "The screw group center moves off the saved withdrawal load line. Review the new withdrawal distribution and moment." };

  const along = fastenerVectorDot(offsetIn, axis);
  const momentArm = Math.hypot(...offsetIn.map((value, i) => value - along * axis[i]));
  if (count === 1 && momentArm > tolerance)
    return { issue: "A single screw needs the lateral load line through its entry or a separately resolved moment path." };
  if (count === 1) return {};
  const elasticLoad = action.eccentric || (!action.withdrawalLbf && momentArm > tolerance)
    ? { offsetIn, loadSense: action.eccentric?.loadSense ?? "positive" as const }
    : undefined;
  return { elasticLoad };
}

function prepareLoadedLayout(project: Project, savedReview: FastenerReview, caseName: string | null, now: number, height: SdwsLayoutHeight) {
  const basis = currentSdwsStrengthInput(project, savedReview);
  const cases = caseName === null ? basis?.cases : basis?.cases.filter(({ name }) => name === caseName);
  const savedCenter = attachmentCenter(savedReview);
  const axes = sdwsGroupAxes(project, savedReview);
  if (!isSdwsReportCurrent(now)) return { issue: "Verify the current ER-192 revision before comparing layouts under load." };
  if (!basis || !cases?.length || !savedCenter || !axes) return { issue: "Reconfirm the saved load case and actual screw paths before comparing layouts." };
  const documented = basis.group?.distribution === "documented" ? cases.filter(({ eccentric }) => !eccentric) : [];
  if (documented.length)
    return { issue: `${documented.map(({ name }) => name).join(", ")} · Documented per-screw force bounds apply to the saved pattern. Each revised layout needs its own load distribution.` };

  // Give each alternative the same parts and other connections. Substitute the source
  // screw plan only in this comparison, and keep its original load line in model space.
  const { plan } = savedReview;
  let minimumHeight: number | undefined;
  if (height === "above-beam-mid-depth") {
    const sides = suspendedSdwsMemberSides(cases);
    if (!sides.size) return { issue: "Select a saved beam shear case with a suspended concentrated load to fit above mid-depth." };
    const beams = [...sides].map((side) => project.pieces.find(({ id, offcut }) => id === plan[side].pieceId && !offcut));
    if (beams.some((beam) => !beam)) return { issue: "Resolve the checked suspended beams before fitting the screw layout." };
    minimumHeight = Math.max(...beams.map((beam) => beam!.position[1]));
  }
  const sandbox = { ...project, fastenerPlans: project.fastenerPlans.filter(({ id }) => id !== plan.id) };
  return { setup: { sandbox, plan, cases, basis, savedCenter, axes, placement: placementMode(cases), now, minimumHeight } };
}

type LayoutSetup = NonNullable<ReturnType<typeof prepareLoadedLayout>["setup"]>;
type LayoutCase = { name: string; issue?: string; strength?: SdwsStrengthReview };
type LoadedLayout = { pattern: ScrewRowPattern; issue?: string; strength?: SdwsStrengthReview; layout?: FastenerPlan; cases?: LayoutCase[]; governingCase?: string };

function loadedLayout({ sandbox, plan, cases, basis, savedCenter, axes, placement, now, minimumHeight }: LayoutSetup, pattern: ScrewRowPattern, count: number): LoadedLayout {
  try {
    const preview = previewFastenerContactRow(sandbox, plan.head.pieceId, plan.receiver.pieceId, {
      count, endInset: NaN, beforeFloorPlacement: false, placement, pattern, fitToReport: true, minimumHeight,
    }, { productId: plan.productId }, now);
    const assumed = { ...preview.plan, measurements: plan.measurements };
    const candidateProject = { ...sandbox, fastenerPlans: [...sandbox.fastenerPlans, assumed] };
    const review = fastenerReviews(candidateProject, now).find(({ plan: other }) => other.id === assumed.id);
    const center = review && attachmentCenter(review);
    if (!review || !center) {
      const firstError = review?.issues.find(({ severity }) => severity === "error");
      return { pattern, issue: firstError?.message ?? "The proposed paths need review at the saved seating and pilot dimensions." };
    }
    const checks: LayoutCase[] = cases.map((action) => {
      const { name, lateralLbf, lateralDirection, withdrawalLbf, netTension, tearOut, beamShear, obliqueShear } = action;
      const { elasticLoad, issue } = rebaseLoad(action, savedCenter, center, axes[lateralDirection], count);
      if (issue) return { name, issue };
      return { name, strength: evaluateProposedSdwsStrength(candidateProject, review, {
        ...basis,
        group: count > 1 ? { distribution: "equal", source: "Proposed layout under the saved service load" } : undefined,
        cases: [{ name, lateralLbf, lateralDirection, withdrawalLbf, netTension, tearOut, beamShear, obliqueShear }],
      }, now, elasticLoad && { ...elasticLoad, pryingCouple: action.eccentric?.pryingCouple }) };
    });
    const utilization = ({ strength }: LayoutCase) => Math.max(
      strength?.proposedScrewCheck ? strength.proposedScrewCheck.demandLbf / strength.proposedScrewCheck.allowableLbf : -1,
      strength?.proposedWoodUtilization ?? -1,
      strength?.proposedMomentUtilization ?? -1,
    );
    const governing = checks.reduce((worst, check) => utilization(check) > utilization(worst) ? check : worst);
    const ready = checks.every(({ strength }) => strength?.proposedScrewCheck && strength.state === "verify" &&
      !strength.netTensionPending && !strength.tearOutPending && !strength.beamShearPending && !strength.pryingCouplePending);
    return { pattern, cases: checks, strength: governing.strength, governingCase: utilization(governing) >= 0 ? governing.name : undefined,
      issue: checks.length === 1 ? checks[0].issue : undefined, ...(ready && { layout: preview.plan }) };
  } catch (problem) {
    return { pattern, issue: problem instanceof Error ? problem.message : "The layout could not be reviewed." };
  }
}

export function compareSdwsLayoutsUnderLoad(project: Project, savedReview: FastenerReview, caseName: string | null, count: number,
  now = Date.now(), height: SdwsLayoutHeight = "full-contact") {
  const { setup, issue } = prepareLoadedLayout(project, savedReview, caseName, now, height);
  if (!setup) return { issue };
  const alternatives = (Object.keys(screwRowPatternLabels) as ScrewRowPattern[]).map((pattern) => loadedLayout(setup, pattern, count));
  return { alternatives, minimumHeight: setup.minimumHeight };
}

type LayoutCount = {
  pattern: ScrewRowPattern; maxCount?: number; count?: number; check?: SdwsScrewCheck;
  woodUtilization?: number; momentUtilization?: number; governingCase?: string; issue?: string;
};

/** Counts are tried in order because changing the centroid or an obstructed mark can change the result. */
export async function findSdwsLayoutCounts(project: Project, savedReview: FastenerReview, caseName: string | null, {
  now = Date.now(), signal, onProgress, height = "full-contact",
}: { now?: number; signal?: AbortSignal; onProgress?: (pattern: ScrewRowPattern, count: number) => void; height?: SdwsLayoutHeight } = {}) {
  signal?.throwIfAborted();
  const { setup, issue } = prepareLoadedLayout(project, savedReview, caseName, now, height);
  if (!setup) return { issue };
  const { sandbox, plan, placement } = setup;
  let ranges: ReturnType<typeof fittedFastenerContactLimits>;
  try {
    ranges = fittedFastenerContactLimits(sandbox, plan.head.pieceId, plan.receiver.pieceId, plan.productId, placement, now, setup.minimumHeight);
  } catch (problem) {
    return { issue: problem instanceof Error ? problem.message : "The joint geometry could not be reviewed." };
  }
  const alternatives: LayoutCount[] = [];
  for (const { pattern, minimum, maxCount, issue: spacingIssue } of ranges) {
    if (maxCount === undefined) {
      alternatives.push({ pattern, issue: spacingIssue });
      continue;
    }
    let result: LayoutCount = { pattern, maxCount };
    for (let count = minimum; count <= maxCount; count++) {
      onProgress?.(pattern, count);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      const tested = loadedLayout(setup, pattern, count);
      const check = tested.strength?.proposedScrewCheck;
      if (tested.layout && check) {
        result = { pattern, maxCount, count, check, woodUtilization: tested.strength?.proposedWoodUtilization,
          momentUtilization: tested.strength?.proposedMomentUtilization, governingCase: tested.governingCase };
        break;
      }
      const blocked = tested.cases?.find(({ strength }) => !strength?.proposedScrewCheck || strength.netTensionPending ||
        strength.tearOutPending || strength.beamShearPending || strength.pryingCouplePending || strength.state === "exceeded");
      const explained = blocked ?? tested.cases?.find(({ name }) => name === tested.governingCase);
      const reason = explained?.issue ?? explained?.strength?.issues[0];
      result.issue = tested.issue ?? (explained && reason && `${explained.name} · ${reason}`);
    }
    alternatives.push(result);
  }
  return { alternatives, minimumHeight: setup.minimumHeight };
}

export function sdwsLayoutLoadArchive(plan: FastenerPlan) {
  const paths = (locations: FastenerPlan["locations"]) => locations.map(({ id, entranceLocal, driveLocal }) => [id, entranceLocal, driveLocal]);
  const current = canonicalFastenerValue([plan.head, plan.receiver, plan.productId, plan.productEvidenceRevision, paths(plan.locations)]);
  return [...plan.referenceHistory].reverse().find(({ kind, previous, next }) => kind === "layout" && previous.sdwsStrength && next.layoutLocations &&
    canonicalFastenerValue([next.head, next.receiver, next.productId, next.productEvidenceRevision, paths(next.layoutLocations)]) === current);
}

function unchangedOrientation(actual: V3, archived: V3) {
  return ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).every((basis) => {
    const a = rotate(basis, actual), b = rotate(basis, archived);
    return Math.hypot(...a.map((value, i) => value - b[i])) <= tolerance;
  });
}

/** Force inputs only. A revised installation needs its own adjustments and capacities. */
export function draftSdwsLoadFromArchive(project: Project, planId: string, caseName: string, now = Date.now()) {
  const current = fastenerReviews(project, now).find(({ plan }) => plan.id === planId);
  const archive = current && sdwsLayoutLoadArchive(current.plan);
  if (!current || !archive) return { issue: "Match the current screw paths to a saved layout revision before reusing an archived load." };
  if (!isSdwsReportCurrent(now)) return { issue: "Verify the current ER-192 revision before reusing an archived load." };
  const center = attachmentCenter(current);
  if (!center) return { issue: "Save the revised seating measurements and resolve the screw paths before reusing an archived load." };
  if ([archive.previous.head, archive.previous.receiver].some(({ pieceId, baselinePose }) => {
    const piece = project.pieces.find(({ id, offcut }) => id === pieceId && !offcut);
    return !piece || !unchangedOrientation(piece.rotation, baselinePose.rotation);
  })) return { issue: "Review the load direction and application point after the members rotate." };

  const historical = { ...project, fastenerPlans: project.fastenerPlans.map((plan) =>
    plan.id === planId ? { ...plan, ...archive.previous } : plan) };
  const earlier = fastenerReviews(historical, now).find(({ plan }) => plan.id === planId);
  const earlierCenter = earlier && attachmentCenter(earlier);
  const action = earlier && currentSdwsStrengthInput(historical, earlier)?.cases.find(({ name }) => name === caseName);
  const axes = sdwsGroupAxes(project, current);
  if (!action || !earlierCenter || !axes) return { issue: "Reconfirm the earlier load source, paths and project code basis before carrying the load forward." };
  if (!action.eccentric && archive.previous.sdwsStrength?.input.group?.distribution === "documented")
    return { issue: "Use the archived totals to document a new force distribution for this layout." };
  const { elasticLoad, issue } = rebaseLoad(action, earlierCenter, center, axes[action.lateralDirection], current.locations.length);
  if (issue) return { issue };
  const { name, lateralLbf, lateralDirection, withdrawalLbf } = action;
  return { load: { name, lateralLbf, lateralDirection, withdrawalLbf, elasticLoad } };
}

export function previewSdwsLayoutRevision(project: Project, planId: string, caseName: string | null, count: number,
  pattern: ScrewRowPattern, now = Date.now(), height: SdwsLayoutHeight = "full-contact") {
  const current = fastenerReviews(project, now).find(({ plan }) => plan.id === planId);
  if (!current) throw Error("Open the current saved screw plan before revising its layout.");
  const { setup, issue } = prepareLoadedLayout(project, current, caseName, now, height);
  if (!setup) throw Error(issue);
  const { layout, issue: layoutIssue } = loadedLayout(setup, pattern, count);
  if (!layout) throw Error(height === "full-contact"
    ? "Choose a layout with calculated screw demand within its adjusted allowable for every selected case."
    : layoutIssue ?? "Choose an upper layout that meets the modeled screw and wood limits for every selected case.");

  const { plan } = current;
  const nextLocationNumber = plan.nextLocationNumber + layout.locations.length;
  if (nextLocationNumber > 1000000) throw Error("The screw plan has no room to reserve fresh location labels.");
  const locations = layout.locations.map((location, index) => ({
    ...location, label: `F${String(plan.nextLocationNumber + index).padStart(3, "0")}`,
  }));
  const at = new Date(now).toISOString();
  const heightBasis = setup.minimumHeight === undefined ? "" : ` Centers fitted above beam mid-depth at Y ${formatPreciseInches(setup.minimumHeight)}.`;
  const revised = appendFastenerReferenceHistory({
    ...plan, locations, nextLocationNumber, updatedAt: at, measurements: emptyFastenerMeasurements(),
    sdwsStrength: undefined, driverAccess: undefined,
  }, plan, "layout", `${screwRowPatternLabels[pattern]} · ${locations.length} proposed locations for ${caseName ?? `all ${setup.cases.length} saved cases`}.${heightBasis} Review the revised seating, driver access, local wood, load sharing and restraint.`, "clear", at);
  const review = fastenerReviews(saveFastenerPlan(project, revised), now).find(({ plan: next }) => next.id === planId);
  if (!review || review.state !== "needs-measurements" || review.activePointCount !== locations.length)
    throw Error("Review the proposed paths before saving the revised screw layout.");
  return { plan: review.plan, review };
}
