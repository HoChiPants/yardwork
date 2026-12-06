import type { BuildQuestionAnswer } from "./buildQuestions";
import { connectionCoverage } from "./connectionCoverage";
import { guardBayMemberIds, reviewGuardBay } from "./deckGuardBayReview";
import { deckGuardMemberIds, reviewDeckGuard } from "./deckGuardChecks";
import { reviewDeckStair, stairKey, stairMemberIds } from "./deckStairChecks";
import { reviewStairLanding, stairLandingKey, stairLandingMemberIds } from "./deckStairLandingChecks";
import type { Finding } from "./engine";
import { fastenerReviews } from "./fastenings";
import { floorLoadPathAnalyses, floorPathStatusLabel, type FloorPathStage } from "./floorLoadPaths";
import { gravityBearingFindingId, reviewGravityBearingCases } from "./gravityBearing";
import { gravityBearingCaseKey } from "./gravityBearingSchema";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { currentPartitionFloorNails, partitionFloorFasteningId, partitionFloorStale } from "./partitionFloorFastening";
import { partitionBackingEnds, partitionBackingFindingId } from "./partitionFloorBacking";
import { backingNailFindingId, savedBackingNails } from "./partitionBackingNails";
import { backingBlockLoadId, backingBlockLoadLines, backingBlockLoadStale, savedBackingBlockLoad } from "./partitionBackingLoads";
import { partitionNailingCheckId, partitionNailingStale, reviewPartitions } from "./partitionFraming";
import { reviewSdwsStrength, sdwsStrengthFindingId, sdwsStrengthMemberIds } from "./sdwsStrength";
import { isStructuralReviewFinding, structuralFindingMembers } from "./structuralReview";
import { isSubfloorPanel } from "./subfloor";
import { reviewWoodSupport, woodSupportDependents } from "./woodSupport";

type StructuralChange = NonNullable<BuildQuestionAnswer["rows"]>[number] & {
  priority: "exceeded" | "lost" | "open";
  findingId?: string;
};
type FindingLink = NonNullable<StructuralChange["link"]>;

export function floorRevisionChanges(before: Project, after: Project): StructuralChange[] {
  if (!before.pieces.some(isSubfloorPanel) && !after.pieces.some(isSubfloorPanel) &&
    !before.subfloorChecks?.length && !after.subfloorChecks?.length) return [];
  const previous = new Map(floorLoadPathAnalyses(before).paths.map((path) => [path.panelId, path]));
  const proposed = floorLoadPathAnalyses(after).paths;
  const previousShared = new Map<string, FloorPathStage>();
  for (const { stages } of previous.values()) for (const stage of stages) {
    if (stage.comparisonKey) previousShared.set(stage.comparisonKey, stage);
  }
  const proposedShared = new Set(proposed.flatMap(({ stages }) => stages.flatMap(({ comparisonKey }) => comparisonKey ?? [])));
  const key = (stage: FloorPathStage) => stage.comparisonKey ?? stage.id;
  const changes: StructuralChange[] = [];
  const shared = new Set<string>();
  for (const path of proposed) {
    const earlierStages = new Map(previous.get(path.panelId)?.stages.map((stage) => [key(stage), stage]));
    for (const stage of path.stages) {
      const earlier = earlierStages.get(key(stage)) ?? (stage.comparisonKey ? previousShared.get(stage.comparisonKey) : undefined);
      const lostTransfer = earlier?.transfersLoad && !stage.transfersLoad;
      if (!lostTransfer && (stage.status === "matched" || earlier?.status === stage.status && earlier.detail === stage.detail)) continue;
      const lostComparison = earlier?.status === "matched" && stage.status !== "matched";
      const priority = stage.status === "exceeded" ? "exceeded" : lostComparison || lostTransfer ? "lost" : "open";
      const sharedKey = stage.comparisonKey && `${stage.comparisonKey}/${priority}`;
      if (sharedKey && shared.has(sharedKey)) continue;
      if (sharedKey) shared.add(sharedKey);
      const previousState = lostComparison ? "This stage previously had a current comparison. "
        : lostTransfer ? "The previous model could trace the load through this stage. " : "";
      changes.push({ id: `${path.panelId}/${stage.id}`, title: stage.title, priority,
        detail: `${previousState}${floorPathStatusLabel[stage.status]}. ${stage.detail}`,
        link: { label: "Open affected floor check", action: { kind: "floor-load-path", panelId: path.panelId, stageId: stage.id } } });
    }
  }
  const remainingPieces = new Set(after.pieces.filter(({ offcut }) => !offcut).map(({ id }) => id));
  const proposedStages = new Map(proposed.map(({ panelId, stages }) => [panelId, new Set(stages.map(key))]));
  for (const { panelId, title, memberIds, stages } of previous.values()) {
    const sheetHasPath = proposedStages.has(panelId);
    const survivingMembers = memberIds.filter((id) => id !== panelId && remainingPieces.has(id));
    for (const stage of stages) {
      if (stage.status !== "matched" && !stage.transfersLoad) continue;
      if (stage.comparisonKey) {
        const sharedKey = `${stage.comparisonKey}/lost`;
        if (proposedShared.has(stage.comparisonKey) || shared.has(sharedKey) || (!sheetHasPath && !survivingMembers.length)) continue;
        shared.add(sharedKey);
      } else if (!sheetHasPath || proposedStages.get(panelId)?.has(key(stage))) continue;
      changes.push({ id: `${panelId}/removed/${stage.id}`, title: stage.title, priority: "lost",
        detail: `The revised floor load path no longer reaches this ${stage.status === "matched" ? "comparison" : "load transfer"}. Trace where the loads go after the edit.`,
        link: sheetHasPath ? { label: "Review revised load path", action: { kind: "floor-load-path", panelId } }
          : revisionMemberLink(survivingMembers, "Select remaining load path parts") });
    }
    if (!sheetHasPath && remainingPieces.has(panelId) && stages.some(({ status, transfersLoad }) => status === "matched" || transfersLoad)) {
      changes.push({ id: `${panelId}/removed`, title, priority: "lost",
        detail: "A previously checked floor load path is unavailable for this sheet in the proposal.",
        link: { label: "Open proposal checks", action: { kind: "checks" } } });
    }
  }
  return changes;
}

type DeckCheck = { id: string; title: string; memberIds: string[]; status: string; detail: string; link: FindingLink; issues?: string[] };

function deckChecks(project: Project): DeckCheck[] {
  return [
    ...(project.deckGuardEvidence ?? []).map((record) => {
      const { postId } = record;
      const review = reviewDeckGuard(project, postId);
      return { id: `deck-guard-${postId}`, title: `Guard attachment · ${partLabel(project, postId)}`, memberIds: deckGuardMemberIds(postId, record),
        status: review.status, detail: review.detail, issues: review.result?.issues,
        link: { label: "Open proposal guard attachment", action: { kind: "deck-guard" as const, postId } } };
    }),
    ...(project.deckGuardBays ?? []).map((record) => {
      const { topId } = record;
      const review = reviewGuardBay(project, topId);
      return { id: `deck-guard-bay-${topId}`, title: `Guard bay · ${partLabel(project, topId)}`, memberIds: guardBayMemberIds(record),
        status: review.status, detail: review.detail, issues: review.result?.issues,
        link: { label: "Open proposal guard bay", action: { kind: "deck-guard-bay" as const, topId } } };
    }),
    ...(project.deckStairFlights ?? []).map((record) => {
      const { upperId, lowerId } = record;
      const review = reviewDeckStair(project, upperId, lowerId);
      return { id: `deck-stair-${stairKey(upperId, lowerId)}`, title: `Deck stair · ${partLabel(project, lowerId)} to ${partLabel(project, upperId)}`,
        memberIds: stairMemberIds(record), status: review.status, detail: review.detail, issues: review.result?.issues,
        link: { label: "Open proposal stair check", action: { kind: "deck-stair" as const, upperId, lowerId } } };
    }),
    ...(project.deckStairLandings ?? []).map((record) => {
      const { upperId, landingId, lowerId } = record;
      const review = reviewStairLanding(project, upperId, landingId, lowerId);
      return { id: `deck-stair-landing-${stairLandingKey(upperId, landingId, lowerId)}`, title: `Intermediate landing · ${partLabel(project, landingId)}`,
        memberIds: stairLandingMemberIds(record), status: review.status, detail: review.detail, issues: review.result?.issues,
        link: { label: "Open proposal landing check", action: { kind: "deck-stair-landing" as const, upperId, landingId, lowerId } } };
    }),
  ];
}

function revisionMemberLink(memberIds: string[], label: string): FindingLink {
  return memberIds.length ? { label, action: { kind: "proposal-members", memberIds } }
    : { label: "Open proposal checks", action: { kind: "checks" } };
}

export function deckRevisionChanges(before: Project, after: Project): StructuralChange[] {
  const previous = deckChecks(before);
  if (!previous.length) return [];
  const next = new Map(deckChecks(after).map((check) => [check.id, check]));
  const active = new Set(after.pieces.filter(({ offcut }) => !offcut).map(({ id }) => id));
  return previous.flatMap((prior) => {
    const check = next.get(prior.id);
    if (check?.status === "within" || check?.status === prior.status && check.detail === prior.detail &&
      JSON.stringify(check.issues) === JSON.stringify(prior.issues)) return [];
    const lost = !check || prior.status === "within" || check.status === "stale" && prior.status !== "stale";
    const priority = check?.status === "exceeded" ? "exceeded" : lost ? "lost" : "open";
    const detail = check ? [check.detail, ...check.issues?.slice(0, 2) ?? []].join(" ")
      : "The proposal removes this recorded comparison. Review the affected structure and its new support details.";
    return [{ id: `revision/${prior.id}`, findingId: prior.id, title: check?.title ?? prior.title, priority,
      detail: `${prior.status === "within" ? "The current model has a comparison within the recorded limits. " : ""}${detail}`,
      link: check?.link ?? revisionMemberLink(prior.memberIds.filter((id) => active.has(id)), "Select remaining deck parts") }];
  });
}

export function connectionRevisionChanges(before: Project, after: Project): StructuralChange[] {
  if (!(before.fastenerPlans.length || before.connectorPlans.length || before.lidHingePlans.length || before.attachmentPlans.length ||
      before.restraintPlans.length || before.joints.length || before.woodJointDecisions?.some(({ glueFaces }) => glueFaces))) return [];
  const saved = connectionCoverage(before).intents.filter(({ current, kind }) => current && kind !== "partition-nailing");
  if (!saved.length) return [];
  const next = new Map(connectionCoverage(after).intents.map((intent) => [intent.id, intent]));
  const active = new Set(after.pieces.filter(({ offcut }) => !offcut).map(({ id }) => id));
  const changed = new Map<string, { name: string; memberIds: Set<string>; details: Set<string>; count: number }>();
  for (const prior of saved) {
    const intent = next.get(prior.id);
    const sameParts = intent && prior.pieceIds.length === intent.pieceIds.length && prior.pieceIds.every((id, i) => id === intent.pieceIds[i]);
    if (intent?.current && sameParts && (prior.state !== "geometry-reviewed" || intent.state === "geometry-reviewed")) continue;
    const key = `${prior.kind}/${prior.planId}`;
    const group = changed.get(key) ?? { name: prior.name, memberIds: new Set<string>(), details: new Set<string>(), count: 0 };
    const reason = !intent ? "The saved location or pair record was removed." : !sameParts ? "This connection now refers to different parts."
      : intent.state === "stale" ? "The saved connection geometry changed and needs review."
      : intent.state === "conflict" ? "The saved connection conflicts with the proposed geometry." : "This connection needs a new geometry review.";
    group.count++;
    group.details.add(reason);
    for (const issue of intent?.issues ?? []) {
      if (!prior.issues.some(({ code, message }) => code === issue.code && message === issue.message)) group.details.add(issue.message);
    }
    for (const id of [...prior.pieceIds, ...intent?.pieceIds ?? []]) group.memberIds.add(id);
    changed.set(key, group);
  }
  return [...changed].map(([id, group]) => {
    const labels = [...group.memberIds].slice(0, 4).map((partId) => partLabel(active.has(partId) ? after : before, partId));
    return { id: `connection/${id}`, title: `${group.name} · ${labels.join(", ")}`, priority: "lost",
      detail: `${group.count} saved connection ${group.count === 1 ? "entry needs" : "entries need"} rechecking. ${[...group.details].slice(0, 4).join(" ")}`,
      link: revisionMemberLink([...group.memberIds].filter((partId) => active.has(partId)), "Select affected connection parts") };
  });
}

function bearingRevisionChanges(before: Project, after: Project): StructuralChange[] {
  const previous = reviewGravityBearingCases(before).filter(({ state }) => state !== "stale");
  if (!previous.length) return [];
  const next = new Map(reviewGravityBearingCases(after).map((review) =>
    [gravityBearingCaseKey(review.entry.pieceId, review.entry.caseName), review]));
  const active = new Set(after.pieces.filter(({ offcut }) => !offcut).map(({ id }) => id));
  return previous.flatMap(({ entry, state, supportIds }) => {
    const { pieceId, incoming, caseName } = entry;
    const review = next.get(gravityBearingCaseKey(pieceId, caseName));
    const exceeds = review?.state === "outside" || review?.state === "pressure-exceeded" ||
      review?.state === "uplift-exceeded" || review?.state === "member-exceeded" || review?.state === "restraint-exceeded";
    const lost = !review || review.state === "stale" || (state !== "uplift-review" && review.state === "uplift-review") ||
      (state === "inside" && (review.state === "pressure-review" || review.state === "member-review" || review.state === "restraint-review"));
    if (!lost && (!exceeds || review?.state === state)) return [];
    const ids = [...new Set([pieceId, ...supportIds, ...review?.supportIds ?? [], ...incoming ?? []])].filter((id) => active.has(id));
    const findingId = gravityBearingFindingId(entry);
    return [{ id: `revision/${findingId}`, findingId, title: `Vertical bearing loads · ${partLabel(before, pieceId)}${caseName ? ` · ${caseName}` : ""}`,
      priority: exceeds ? "exceeded" : "lost",
      detail: review?.lines.join(" ") ?? "The proposal removes this saved bearing load case. Trace where the supported loads go after the edit.",
      link: revisionMemberLink(ids, "Select affected bearing parts") }];
  });
}

function screwRevisionChanges(before: Project, after: Project): StructuralChange[] {
  if (!before.fastenerPlans.some(({ sdwsStrength }) => sdwsStrength)) return [];
  const now = Date.now();
  const previous = fastenerReviews(before, now);
  const proposed = fastenerReviews(after, now);
  const proposedPlans = new Map(proposed.map((review) => [review.plan.id, review]));
  const active = new Set(after.pieces.filter(({ offcut }) => !offcut).map(({ id }) => id));
  return previous.flatMap((prior) => {
    const saved = prior.plan.sdwsStrength;
    if (!saved) return [];
    const priorResult = reviewSdwsStrength(before, prior, now, previous);
    const candidate = proposedPlans.get(prior.plan.id);
    const result = candidate && reviewSdwsStrength(after, candidate, now, proposed);
    if (result?.state === "within") return [];
    const newIssues = result?.issues.filter((issue) => !priorResult?.issues.includes(issue)) ?? [];
    const traceChanged = result?.state === "exceeded" && result.lines.join("\n") !== priorResult?.lines.join("\n");
    if (result && result.state === priorResult?.state && !newIssues.length && !traceChanged) return [];

    const priority = result?.state === "exceeded" ? "exceeded"
      : !result || result.state === "stale" || priorResult?.state === "within" ||
        (priorResult?.state !== "stale" && newIssues.length > 0) ? "lost" : "open";
    const cases = saved.input.cases.map(({ name }) => name).join(", ");
    const previousBasis = priorResult?.state === "within" ? "The saved loads were within the documented allowables. " : "";
    const issues = newIssues.length ? newIssues : result?.issues;
    const priorLines = new Set(priorResult?.lines);
    const changedChecks = result?.state === "exceeded" ? result.lines.filter((line) => !priorLines.has(line)) : [];
    const detail = result
      ? [result.state === "stale" ? `Recheck saved ${saved.input.cases.length === 1 ? "case" : "cases"} (${cases}).` : "",
          ...issues ?? [], ...changedChecks.slice(-3)].filter(Boolean).join(" ")
      : `The proposal removes the saved load comparison (${cases}). Confirm how the revised joint carries these loads.`;
    const ids = [...new Set([...sdwsStrengthMemberIds(before, prior.plan),
      ...(candidate ? sdwsStrengthMemberIds(after, candidate.plan) : [])])].filter((id) => active.has(id));
    const findingId = sdwsStrengthFindingId(prior.plan.id);
    return [{ id: `revision/${findingId}`, findingId, title: `${prior.plan.label} · SDWS load comparison`, priority,
      detail: `${previousBasis}${detail}`, link: revisionMemberLink(ids, "Select affected screw load path") }];
  });
}

function partitionNailingChanges(before: Project, after: Project): StructuralChange[] {
  const ids = new Set(before.sections.filter(({ partitionNailing, partitionFloorFastening, partitionFloorBacking }) =>
    partitionNailing || partitionFloorFastening || partitionFloorBacking?.length).map(({ id }) => id));
  if (!ids.size) return [];
  const proposed = new Map(reviewPartitions(after, ids).map((review) => [review.section.id, review]));
  const active = new Set(after.pieces.filter(({ offcut }) => !offcut).map(({ id }) => id));
  const changes = reviewPartitions(before, ids).flatMap((prior): StructuralChange[] => {
    const { section, nailing } = prior;
    const review = proposed.get(section.id);
    const retained = after.sections.find(({ id }) => id === section.id);
    const changes: StructuralChange[] = [];
    for (const floor of [false, true] as const) {
      const wasCurrent = floor ? currentPartitionFloorNails(before, prior) : nailing === "current";
      if (!wasCurrent || review && (floor ? currentPartitionFloorNails(after, review) : review.nailing === "current")) continue;
      const saved = floor ? retained?.partitionFloorFastening : retained?.partitionNailing;
      const findingId = floor ? partitionFloorFasteningId(section.id) : partitionNailingCheckId(section.id);
      const stale = floor ? partitionFloorStale : partitionNailingStale;
      changes.push({ id: `revision/${findingId}`, findingId, priority: "lost",
        title: `${section.name} · ${floor ? "Bottom plate to floor fastening" : "Stud-to-plate fastening"}`,
        detail: saved ? stale : "The proposal removes the saved fastening plan. Check the applicable detail for the revised connection.",
        link: review || saved ? { label: "Open proposal fastening plan", action: { kind: "partition-nailing", sectionId: section.id, ...(floor && { floor: true }) } }
          : revisionMemberLink(section.pieceIds.filter((id) => active.has(id)), "Select remaining partition parts") });
    }
    return changes;
  });
  for (const section of before.sections.filter(({ partitionFloorBacking }) => partitionFloorBacking?.length)) {
    const next = after.sections.find(({ id }) => id === section.id);
    const ends = new Map(next && partitionBackingEnds(after, next).map((review) => [review.blockId, review]));
    for (const { blockId, joistIds, current } of partitionBackingEnds(before, section)) {
      const review = ends.get(blockId);
      if (!current || review?.current) continue;
      const findingId = partitionBackingFindingId(blockId);
      changes.push({ id: `revision/${findingId}`, findingId, priority: "lost",
        title: `${partLabel(before, blockId)} · Floor backing end connections`,
        detail: review?.detail ?? "The proposal removes a fitted backing record. Recheck how the plate attaches to the revised floor framing.",
        link: revisionMemberLink([blockId, ...joistIds].filter((id) => active.has(id)), "Select block and joists") });
    }
    for (const record of section.partitionFloorBacking ?? []) {
      const nextRecord = next?.partitionFloorBacking?.find(({ blockId }) => blockId === record.blockId);
      const priorCase = savedBackingBlockLoad(before, record);
      const nextCase = nextRecord && savedBackingBlockLoad(after, nextRecord);
      if (priorCase?.current && (!nextCase?.current || nextCase.result.exceeded && !priorCase.result.exceeded)) {
        const findingId = backingBlockLoadId(record.blockId);
        changes.push({ id: `revision/${findingId}`, findingId, priority: nextCase?.current ? "exceeded" : "lost",
          title: `${partLabel(before, record.blockId)} · Backing block loads`,
          detail: nextCase?.current ? backingBlockLoadLines(after, nextCase.input, nextCase.result).join(" ") : backingBlockLoadStale,
          link: nextRecord ? { label: "Open proposal block load case", action: { kind: "backing-block-load", blockId: record.blockId } }
            : revisionMemberLink([record.blockId, ...record.joistIds].filter((id) => active.has(id)), "Select backing parts") });
      }
      for (const { joistId } of record.endNails ?? []) {
        const priorNails = savedBackingNails(before, record, joistId);
        const updated = nextRecord && savedBackingNails(after, nextRecord, joistId);
        if (!priorNails?.current || updated?.current && (updated.load.state !== "exceeded" || priorNails.load.state === "exceeded")) continue;
        const findingId = backingNailFindingId(record.blockId, joistId);
        changes.push({ id: `revision/${findingId}`, findingId, priority: updated?.current ? "exceeded" : "lost",
          title: `${partLabel(before, record.blockId)} to ${partLabel(before, joistId)} · Backing nail layout`,
          detail: updated?.current ? updated.load.detail : updated ? ["Recheck the saved nail layout and load comparison.", ...updated.fit.issues].join(" ")
            : "The proposal removes this saved backing nail comparison.",
          link: nextRecord ? { label: "Open proposal nail comparison", action: { kind: "backing-nails", blockId: record.blockId, joistId } }
            : revisionMemberLink([record.blockId, joistId].filter((id) => active.has(id)), "Select backing parts") });
      }
    }
  }
  return changes;
}

function modeledSupportRevisionChanges(before: Project, after: Project): StructuralChange[] {
  const beforeParts = new Map(before.pieces.filter(({ offcut }) => !offcut).map((part) => [part.id, part]));
  const afterParts = new Map(after.pieces.filter(({ offcut }) => !offcut).map((part) => [part.id, part]));
  const geometry = ({ material, size, position, rotation, cutPlanes, roundOpenings, rectangularOpenings }: Project["pieces"][number]) =>
    JSON.stringify([material, size, position, rotation, cutPlanes, roundOpenings, rectangularOpenings]);
  const changed = new Set([...beforeParts].flatMap(([id, part]) => {
    const revised = afterParts.get(id);
    return !revised || geometry(part) !== geometry(revised) ? [id] : [];
  }));
  if (!changed.size) return [];
  const prior = reviewWoodSupport(before);
  const dependents = woodSupportDependents(prior);
  for (const id of changed) for (const upper of dependents.get(id) ?? []) changed.add(upper);
  const affected = [...prior.values()].filter(({ piece, onFloor, supports }) => afterParts.has(piece.id) &&
    changed.has(piece.id) && (onFloor || supports.length > 0));
  if (!affected.length) return [];
  const proposed = reviewWoodSupport(after);
  return affected.flatMap(({ piece, onFloor, next, supports }): StructuralChange[] => {
    const revised = proposed.get(piece.id);
    const revisedSupports = revised?.supports ?? [];
    const revisedById = new Map(revisedSupports.map(({ pieceId, area }) => [pieceId, area]));
    const reduced = supports.filter(({ pieceId, area }) => (revisedById.get(pieceId) ?? 0) < area - 0.001);
    const lostGround = (onFloor || !!next) && !revised?.onFloor && !revised?.next;
    const losesArea = supports.reduce((sum, { area }) => sum + area, 0) > revisedSupports.reduce((sum, { area }) => sum + area, 0) + 0.001;
    const losesSeat = reduced.length > 0 && revisedSupports.length < supports.length;
    if (!lostGround && !losesArea && !losesSeat) return [];
    const seats = reduced.map(({ pieceId }) => partLabel(before, pieceId)).slice(0, 5);
    const detail = [lostGround && "The previous contact path to the floor is broken.",
      seats.length && `Bearing contact was reduced at ${seats.join(", ")}.`,
      "Check the support fit before building."].filter(Boolean).join(" ");
    const ids = [piece.id, ...reduced.map(({ pieceId }) => pieceId).filter((id) => afterParts.has(id))];
    return [{ id: `support-contact/${piece.id}`, title: `Bearing changed · ${partLabel(after, piece.id)}`, detail,
      priority: "lost", link: revisionMemberLink(ids, "Select affected bearing parts") }];
  });
}

export function proposalRevisionChanges(before: Project, after: Project) {
  return { floor: floorRevisionChanges(before, after), deck: deckRevisionChanges(before, after),
    connections: connectionRevisionChanges(before, after), bearing: bearingRevisionChanges(before, after),
    screws: screwRevisionChanges(before, after), partitions: partitionNailingChanges(before, after),
    support: modeledSupportRevisionChanges(before, after) };
}

export function newStructuralSupportFindings(previous: readonly Finding[], proposed: readonly Finding[], existingIds?: ReadonlySet<string>) {
  const prior = new Map(previous.map((finding) => [finding.id, finding]));
  return proposed.filter((finding) => {
    if (!isStructuralReviewFinding(finding)) return false;
    const earlier = prior.get(finding.id);
    if (finding.severity === "error" && earlier?.severity !== "error") return true;
    if (!/^(?:floating$|subfloor-load-support-|floor-receiver-load-)/.test(finding.id)) return false;
    const earlierMembers = earlier ? new Set(structuralFindingMembers(earlier)) : new Set<string>();
    return structuralFindingMembers(finding).some((id) => !earlierMembers.has(id) && (!existingIds || existingIds.has(id)));
  });
}

export function proposalStructuralReview(changes: ReturnType<typeof proposalRevisionChanges>, previous: readonly Finding[], proposed: readonly Finding[]): BuildQuestionAnswer & { requiresReview: boolean } {
  const prior = new Map(previous.filter(isStructuralReviewFinding).map((finding) => [finding.id, finding]));
  const floorTitles = new Set(changes.floor.map(({ title }) => title));
  const recordedIds = new Set([...changes.deck, ...changes.bearing, ...changes.screws, ...changes.partitions].map(({ findingId }) => findingId));
  const other = proposed.filter((finding) => {
    if (!isStructuralReviewFinding(finding) || floorTitles.has(finding.title) || recordedIds.has(finding.id)) return false;
    const earlier = prior.get(finding.id);
    return !earlier || earlier.detail !== finding.detail || earlier.severity !== finding.severity ||
      structuralFindingMembers(earlier).sort().join("/") !== structuralFindingMembers(finding).sort().join("/");
  });
  const priority = { exceeded: 0, lost: 1, open: 2 };
  const { floor, deck, connections, bearing, screws, partitions, support } = changes;
  const affected = [...floor, ...deck, ...connections, ...bearing, ...screws, ...partitions, ...support].sort((a, b) => priority[a.priority] - priority[b.priority]);
  const exceeded = floor.filter((row) => row.priority === "exceeded").length;
  const lost = floor.filter((row) => row.priority === "lost").length;
  const open = floor.length - exceeded - lost;
  const counts = [exceeded ? `${exceeded} new or changed floor limit ${exceeded === 1 ? "exceedance" : "exceedances"}` : "",
    lost ? `${lost} floor ${lost === 1 ? "comparison or load transfer needs" : "comparisons or load transfers need"} rechecking` : "",
    open ? `${open} other floor ${open === 1 ? "check changed" : "checks changed"}` : "",
    deck.length ? `${deck.length} deck or stair ${deck.length === 1 ? "check changed" : "checks changed"}` : "",
    connections.length ? `${connections.length} saved connection ${connections.length === 1 ? "plan needs" : "plans need"} rechecking` : "",
    bearing.length ? `${bearing.length} saved bearing ${bearing.length === 1 ? "case needs" : "cases need"} rechecking` : "",
    screws.length ? `${screws.length} saved screw load ${screws.length === 1 ? "comparison needs" : "comparisons need"} rechecking` : "",
    partitions.length ? `${partitions.length} partition fastening ${partitions.length === 1 ? "plan needs" : "plans need"} rechecking` : "",
    support.length ? `${support.length} modeled ${support.length === 1 ? "bearing contact needs" : "bearing contacts need"} rechecking` : "",
    other.length ? `${other.length} new or changed construction ${other.length === 1 ? "finding" : "findings"}` : ""].filter(Boolean);
  return {
    requiresReview: affected.some(({ priority }) => priority !== "open") || newStructuralSupportFindings(previous, proposed).length > 0,
    title: "Structural changes in this proposal",
    detail: counts.length ? `${counts.join(" · ")}.` : "The comparison found zero new construction findings or changes to recorded floor, deck or connection checks.",
    rows: [...affected, ...other.map((finding) => {
      const { id, title, detail } = finding;
      const members = structuralFindingMembers(finding);
      return { id: `finding/${id}`, title, detail,
        link: members.length ? revisionMemberLink(members, "Select affected parts") : undefined };
    })],
    scope: "Compare modeled load paths and saved connection evidence. Verify site conditions, installation and the applicable local code independently.",
    link: { label: "Open proposal checks", action: { kind: "checks" } },
  };
}
