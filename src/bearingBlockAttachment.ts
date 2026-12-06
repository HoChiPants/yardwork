import type { FastenerReview } from "./fastenings";
import type {
  GravityBearingInput,
  SeatAttachmentScrews,
} from "./gravityBearingSchema";
import type { Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { currentSdwsStrengthInput, evaluateSdwsStrength } from "./sdwsStrength";
import { reviewSdwsElasticShear } from "./sdwsElasticShear";

export type BlockBackingAction = { backingId: string; point: V3; force: V3; moment: V3 };

export function canReceiveBlockAction(project: Project, id: string, excluded: ReadonlySet<string>) {
  return !excluded.has(id) && project.pieces.some(({ id: pieceId, offcut }) => pieceId === id && !offcut) &&
    !project.motionPlans?.some(({ memberIds }) => memberIds.includes(id)) &&
    !project.lidHingePlans.some(({ selectedForMotion, moving }) => selectedForMotion && moving.pieceId === id);
}

export function hasSeatAttachmentScrews(
  entry: Pick<GravityBearingInput, "seatRestraints">,
) {
  return !!entry.seatRestraints?.some(
    ({ upper, lower }) => upper.screws || lower.screws,
  );
}

export function bearingBlockScrewOptions(
  project: Project,
  blockId: string,
  beamId: string,
) {
  return project.fastenerPlans.flatMap((plan) => {
    const [head, receiver] = [plan.head.pieceId, plan.receiver.pieceId];
    if (
      ![head, receiver].includes(blockId) ||
      [head, receiver].includes(beamId) ||
      plan.locations.length < 2
    )
      return [];
    const evidence = plan.sdwsStrength?.input;
    if (!evidence?.group) return [];
    const supportId = head === blockId ? receiver : head;
    return evidence.cases
      .filter(
        ({ lateralLbf, withdrawalLbf }) =>
          lateralLbf > 0 && withdrawalLbf === 0,
      )
      .map(({ name }) => ({
        planId: plan.id,
        caseName: name,
        label: `${plan.label} · ${name} · to ${partLabel(project, supportId)}`,
      }));
  });
}

const review = (reason: string) => ({
  state: "restraint-review" as const,
  lines: [reason],
});

export function reviewBearingBlockAttachment(
  project: Project,
  reviews: readonly FastenerReview[],
  blockId: string,
  excluded: ReadonlySet<string>,
  location: V3,
  applied: V3,
  input: SeatAttachmentScrews,
) {
  const fasteners = reviews.find(({ plan }) => plan.id === input.planId);
  if (!fasteners)
    return review("The linked block attachment screw plan is unavailable.");
  const { plan } = fasteners;
  const ends = [plan.head.pieceId, plan.receiver.pieceId];
  const supportId = ends.find((id) => id !== blockId);
  if (!ends.includes(blockId) || !supportId || !canReceiveBlockAction(project, supportId, excluded))
    return review(
      "Link the blocking to a separate supporting member instead of returning the force to the beam or its blocking.",
    );
  const evidence = currentSdwsStrengthInput(project, fasteners);
  const prior = evidence?.cases.find(
    ({ name, lateralLbf, withdrawalLbf }) =>
      name === input.caseName && lateralLbf > 0 && withdrawalLbf === 0,
  );
  if (!evidence?.group || !prior || fasteners.state !== "path-reviewed")
    return review(
      `${plan.label} · Reconfirm the saved lateral-only SDWS group case before using this attachment.`,
    );
  const elastic = reviewSdwsElasticShear(project, fasteners, prior.lateralDirection, { point: location, force: applied }, input);
  const lines = [
    `${plan.label} · ${input.caseName} · transfers to ${partLabel(project, supportId)} · ${input.source}.`,
    ...elastic.lines, ...elastic.issues,
  ];
  if (elastic.state !== "within")
    return { state: elastic.state === "exceeded" ? "restraint-exceeded" as const : "restraint-review" as const, lines };
  const result = evaluateSdwsStrength(
    project,
    fasteners,
    {
      ...evidence,
      cases: [{ ...prior, lateralLbf: Math.hypot(...applied), eccentric: undefined, netTension: undefined, tearOut: undefined, beamShear: undefined }],
    },
    undefined,
    elastic.peakShearLbf,
  );
  const state = result.state === "exceeded"
    ? ("restraint-exceeded" as const)
    : result.state === "within" && !prior.netTension && !prior.tearOut && !prior.beamShear && !prior.eccentric?.pryingCouple
      ? ("inside" as const)
      : ("restraint-review" as const);
  const independent = Math.hypot(...elastic.prying.moment) > 1e-6;
  const hasDestination = input.momentReceiverId && canReceiveBlockAction(project, input.momentReceiverId, excluded);
  if (independent && input.momentReceiverId && !hasDestination) return review("Choose a fixed, separate member for the independent out-of-plane moment.");
  const transmitted: BlockBackingAction[] = [
    { backingId: supportId, point: elastic.groupAction.point, force: applied, moment: elastic.groupAction.moment },
    ...(independent && hasDestination && input.momentReceiverId ? [{ backingId: input.momentReceiverId,
      point: elastic.groupAction.point, force: [0, 0, 0] as V3, moment: elastic.prying.moment }] : []),
  ];
  return {
    state,
    ...(state === "inside" && { transmitted, unroutedMoment: independent && !hasDestination }),
    lines: [...lines, ...result.lines, ...result.issues,
      ...(prior.netTension ? ["Review the net-section tension demand under this linked blocking force."] : []),
      ...(prior.tearOut ? ["Review the wood tear-out demand under this linked blocking force."] : []),
      ...(prior.beamShear ? ["Review the beam shear demand under this linked blocking force."] : []),
      ...(prior.eccentric?.pryingCouple ? ["Review the independent tension and compression reactions under this linked blocking force."] : [])],
  };
}
