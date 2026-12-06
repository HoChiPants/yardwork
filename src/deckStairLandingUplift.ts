import type { DeckStairLandingInput } from "./deckStairLandingSchema";
import type { landingPostReactions, landingTransferReactions } from "./deckStairLandingReactions";
import { landingTransferKey } from "./deckStairLandingUpliftSchema";
import { stairDimension } from "./deckStairLayout";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { footingWeightResistance } from "./floorFoundationUplift";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

type Capacity = NonNullable<DeckStairLandingInput["capacity"]>;
type Load = { deadLbf: number; minLbf: number };
type PostForce = ReturnType<typeof landingPostReactions>[number];
type TransferForce = ReturnType<typeof landingTransferReactions>[number];
export type LandingUpliftPreview = {
  posts: { postId: string; demandLbf: number }[];
  transfers: { bearingId: string; joistId?: string; demandLbf: number }[];
};

function modeledUplift({ deadLbf, minLbf }: Load, gravityFactor: number) {
  return Math.max(0, -(minLbf - (1 - gravityFactor) * Math.max(0, deadLbf)));
}

export function reviewLandingUplift(project: Project, capacity: Capacity, postActions: PostForce[], transferActions: TransferForce[],
  restrictedPadPosts: ReadonlySet<string>) {
  const evidence = capacity.uplift;
  const gravityFactor = evidence?.gravityFactor ?? 1;
  const lines: string[] = [], issues: string[] = [];
  const preview: LandingUpliftPreview = { posts: [], transfers: [] };
  if (evidence) lines.push(`Uplift design basis · ${evidence.source} · ${gravityFactor}× stabilizing landing and stair dead load credited in the modeled live case.`);
  const usedTransfers = new Set<string>();
  for (const action of transferActions) {
    const { bearingId, joistId } = action;
    const key = landingTransferKey(bearingId, joistId);
    usedTransfers.add(key);
    const data = evidence?.transfers.find((row) => landingTransferKey(row.bearingId, row.joistId) === key);
    const rowPosts = joistId ? [] : capacity.routes.filter(({ beamId, joistId: directId }) => !beamId && directId === bearingId).map(({ postId }) => postId);
    const localDemand = postActions.filter(({ postId }) => rowPosts.includes(postId)).map((post) => modeledUplift(post, gravityFactor));
    const modeled = Math.max(modeledUplift(action, gravityFactor), ...localDemand), demand = Math.max(modeled, data?.designLbf ?? 0);
    preview.transfers.push({ bearingId, joistId, demandLbf: demand });
    if (demand <= epsilon) continue;
    const label = joistId ? `${partLabel(project, joistId)} to ${partLabel(project, bearingId)}` : `Landing to ${partLabel(project, bearingId)}`;
    if (!data) issues.push(`${label} needs a documented uplift connection for ${stairDimension(demand)} lbf.`);
    else {
      lines.push(`${label} transfer · ${stairDimension(modeled)} lbf modeled · ${stairDimension(demand)} lbf governing uplift · ${data.allowableLbf} lbf allowable · ${data.source}.`);
      if (demand > data.allowableLbf + epsilon) issues.push(`${label} uplift exceeds the documented transfer allowable.`);
    }
  }
  for (const record of evidence?.transfers ?? []) {
    if (!usedTransfers.has(landingTransferKey(record.bearingId, record.joistId)))
      issues.push("A saved uplift transfer no longer matches a modeled bearing joint. Confirm the current load path.");
  }
  for (const action of postActions) {
    const { postId } = action;
    const label = partLabel(project, postId);
    const data = evidence?.posts.find((row) => row.postId === postId);
    const modeled = modeledUplift(action, gravityFactor), demand = Math.max(modeled, data?.designLbf ?? 0);
    preview.posts.push({ postId, demandLbf: demand });
    if (demand <= epsilon) continue;
    if (!data) {
      issues.push(`${label} can see ${stairDimension(modeled)} lbf uplift from adverse live loading and the entered dead load. Record the post, anchor and footing tension path.`);
      continue;
    }
    lines.push(`${label} post · ${stairDimension(modeled)} lbf modeled · ${stairDimension(demand)} lbf governing uplift · ${data.upperLbf} lbf post and top connection allowable · ${data.baseLbf} lbf base and concrete anchorage allowable · ${data.connections}.`);
    if (data.designLbf > modeled + epsilon) {
      const route = capacity.routes.find(({ postId: id }) => id === postId)!;
      if (!evidence?.transfers.some(({ bearingId, designLbf }) => bearingId === (route.beamId ?? route.joistId) && designLbf > epsilon))
        issues.push(`${label} has a larger documented uplift case. Record its matching framing transfer on the same bearing row.`);
    }
    if (demand > data.upperLbf + epsilon) issues.push(`${label} uplift exceeds the documented post and top connection allowable.`);
    if (demand > data.baseLbf + epsilon) issues.push(`${label} uplift exceeds the documented base and concrete anchorage allowable.`);
    let resistance: number;
    if (data.foundation.method === "documented") {
      resistance = data.foundation.allowableLbf;
      lines.push(`${label} foundation · ${resistance} lbf documented uplift resistance · ${data.foundationSource}.`);
    } else {
      const footing = capacity.footings?.pads.find((pad) => pad.postId === postId);
      if (!footing || restrictedPadPosts.has(postId)) {
        issues.push(`${label} needs a recorded centered, isolated pad without an unresolved footing geometry or depth finding before using concrete weight for uplift.`);
        continue;
      }
      if (data.foundation.effectivePcf > capacity.footings!.concretePcf + epsilon) {
        issues.push(`${label} effective uplift concrete unit weight exceeds the recorded gravity unit weight.`);
        continue;
      }
      const weight = footingWeightResistance({ ...footing, ...data.foundation });
      resistance = weight.allowance;
      lines.push(`${label} foundation · ${stairDimension(weight.volume)} ft³ pad · ${stairDimension(resistance)} lbf effective concrete weight · ${data.foundationSource}.`);
    }
    if (demand > resistance + epsilon) issues.push(`${label} uplift exceeds the recorded foundation resistance.`);
  }
  return { preview, issues, lines };
}
