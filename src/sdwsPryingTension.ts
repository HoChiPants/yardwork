import { fastenerGroupCentroid, fastenerVectorDot as dot } from "./elasticFastenerGroup";
import { fastenerReviews, type FastenerReview } from "./fastenings";
import type { FastenerPlan } from "./fasteningSchema";
import type { Project, V3 } from "./model";
import { reviewSdwsElasticShear } from "./sdwsElasticShear";
import { pryingLoadSet, pryingLoadSetsOverlap, reviewSdwsPryingCouple, type SdwsPryingCouple } from "./sdwsPryingCouple";
import type { SdwsStrengthInput } from "./sdwsStrengthSchema";

export const sdwsPryingTensionScope =
  "Rechecks the calculated tension reaction on a separate SDWS plan attached to the loaded member. Use a centered withdrawal-only case with equal sharing for multiple screws and the documented downstream load path. The reaction line must pass through the anchor center in the direction the screws pull.";
export const sdwsSharedAnchorScope =
  "Each saved case must include the complete concurrent demand at its joint. For a shared anchor, use the same load set name across joints for actions that can occur together. Use different names for documented mutually exclusive combinations. Unnamed cases count toward the conservative envelope. The maximum eligible reaction from each other joint is added once.";

const tolerance = 1e-6;
type Case = SdwsStrengthInput["cases"][number];
type AnchorLink = NonNullable<SdwsPryingCouple["tensionAnchor"]>;

function anchorLink(action: Case) {
  return action.eccentric?.pryingCouple?.tensionAnchor;
}

export function centeredAnchorCase(action: Case) {
  return action.lateralLbf === 0 && action.withdrawalLbf > 0 &&
    !action.eccentric && !action.netTension && !action.tearOut && !action.beamShear;
}

export function pryingAnchorOptions(project: Project, plan: FastenerPlan) {
  return project.fastenerPlans.flatMap((anchor) => {
    if (anchor.id === plan.id) return [];
    const members = [anchor.head.pieceId, anchor.receiver.pieceId];
    if (!members.includes(plan.head.pieceId) || members.includes(plan.receiver.pieceId)) return [];
    const input = anchor.sdwsStrength?.input;
    if (!input || (anchor.locations.length > 1 && input.group?.distribution !== "equal")) return [];
    return input.cases.filter(centeredAnchorCase).map(({ name }) => ({ planId: anchor.id, label: anchor.label, caseName: name }));
  });
}

export function pryingAnchorAxis(anchor: FastenerReview, loadedId: string) {
  const { plan, locations } = anchor;
  const forward = plan.head.pieceId === loadedId;
  if (!forward && plan.receiver.pieceId !== loadedId) return;
  const drive = locations[0]?.driveWorld;
  if (!drive || anchor.state !== "path-reviewed" || !locations.every(({ includedInDemand, driveWorld, receiverEnterWorld }) =>
    includedInDemand && driveWorld && receiverEnterWorld && Math.abs(1 - dot(driveWorld, drive)) <= tolerance)) return;
  return {
    direction: forward ? drive : drive.map((value) => -value) as V3,
    center: fastenerGroupCentroid(locations.map(({ receiverEnterWorld }) => receiverEnterWorld!)),
  };
}

export function pryingAnchorReview(project: Project, plan: FastenerPlan, planId: string, tensionPoint: V3, normal: V3, now: number,
  reviewed?: readonly FastenerReview[]) {
  const verify = (issue: string) => ({ issue });
  const anchor = project.fastenerPlans.find(({ id }) => id === planId);
  const ends = anchor && [anchor.head.pieceId, anchor.receiver.pieceId];
  if (!anchor || !ends || anchor.id === plan.id || !ends.includes(plan.head.pieceId) || ends.includes(plan.receiver.pieceId))
    return verify("Link a separate screw plan from the loaded member to another support for the tension reaction.");
  const review = (reviewed ?? fastenerReviews(project, now)).find(({ plan }) => plan.id === anchor.id);
  const axis = review && pryingAnchorAxis(review, plan.head.pieceId);
  if (!review || !axis) return verify(`${anchor.label} needs reviewed, parallel screw paths and current seating measurements.`);
  if (Math.hypot(...axis.direction.map((value, i) => value - normal[i])) > tolerance)
    return verify(`${anchor.label} pulls in a different direction from the recorded prying tension reaction.`);
  const delta = tensionPoint.map((value, i) => value - axis.center[i]) as V3;
  const axial = dot(delta, axis.direction);
  const arm = Math.hypot(...delta.map((value, i) => value - axial * axis.direction[i]));
  if (arm > 1e-5)
    return verify(`${anchor.label} is ${Number(arm.toPrecision(5))} in off the tension reaction line. Recheck the couple and anchor for the additional moment.`);
  return { review };
}

type SourceDemand = { label: string; caseName: string; reaction: number };

export function sharedPryingAnchorDemands(project: Project, ownerId: string, link: AnchorLink, now: number,
  reviews: readonly FastenerReview[], currentInput: (review: FastenerReview) => SdwsStrengthInput | undefined) {
  const contributions: SourceDemand[] = [];
  const caseNames = new Set([link.caseName]);
  const issues: string[] = [];
  for (const source of reviews) {
    if (source.plan.id === ownerId || !source.plan.sdwsStrength) continue;
    const relevant = source.plan.sdwsStrength.input.cases.filter((action) => {
      const other = anchorLink(action);
      return other?.planId === link.planId && pryingLoadSetsOverlap(link.loadSet, pryingLoadSet(action.eccentric?.pryingCouple));
    });
    if (!relevant.length) continue;
    if (!currentInput(source)) {
      issues.push(`${source.plan.label} has a stale load case on the shared anchor. Reconfirm it before rating the anchor.`);
      continue;
    }

    let contribution: SourceDemand | undefined;
    for (const action of relevant) {
      const { eccentric } = action;
      if (!eccentric?.pryingCouple) continue;
      const { offsetIn, loadSense, pryingCouple } = eccentric;
      const result = reviewSdwsElasticShear(project, source, action.lateralDirection, { lateralLbf: action.lateralLbf, offsetIn, loadSense });
      const prefix = `${source.plan.label} · ${action.name}`;
      if (!("prying" in result) || !result.prying) {
        issues.push(`${prefix} · Resolve the screw paths and out-of-plane reaction on the shared anchor.`);
        continue;
      }
      const { normal, moment } = result.prying;
      if (Math.hypot(...moment) <= tolerance) continue;
      const geometry = pryingAnchorReview(project, source.plan, link.planId, pryingCouple.tensionPoint, normal, now, reviews);
      if ("issue" in geometry) {
        issues.push(`${prefix} · ${geometry.issue}`);
        continue;
      }
      const load = reviewSdwsPryingCouple(normal, moment, pryingCouple);
      if (!("reaction" in load) || load.reaction === undefined) {
        issues.push(...load.issues.map((issue) => `${prefix} · ${issue}`));
        continue;
      }
      if (pryingCouple.tensionAnchor) caseNames.add(pryingCouple.tensionAnchor.caseName);
      if (!contribution || load.reaction > contribution.reaction)
        contribution = { label: source.plan.label, caseName: action.name, reaction: load.reaction };
    }
    if (contribution) contributions.push(contribution);
  }
  return { contributions, caseNames: [...caseNames], issues };
}
