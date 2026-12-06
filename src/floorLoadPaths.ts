import type { BuildQuestionAction } from "./buildQuestions";
import { concretePostBaseForMaterial } from "./concretePostBaseReference";
import { reviewFloorBeam } from "./floorBeamChecks";
import { floorBeamRollLines, reviewFloorBeamRoll } from "./floorBeamRoll";
import { floorRollBackingLines, floorRollBackingReviews } from "./floorRollBacking";
import { floorBearingPartitionLines, floorBearingPartitionReviews } from "./floorBearingPartitions";
import { floorBearingTolerance } from "./floorBearingSeats";
import { floorConcreteBaseGravityLines, reviewFloorConcreteBaseGravity } from "./floorConcreteBaseGravity";
import { reviewFloorFooting } from "./floorFootingChecks";
import { floorFootingConcreteLines, reviewFloorFootingConcrete } from "./floorFootingConcrete";
import { floorFoundationUpliftLines, floorFoundationUpliftScope, reviewFloorFoundationUplift } from "./floorFoundationUplift";
import { floorFoundationSoilCases, floorFoundationSoilLines } from "./floorFoundationSoil";
import { lateralFootingStrengthLines, lateralFootingStrengthReviews } from "./lateralFootingStrength";
import { interiorLedgerLines, reviewInteriorLedger } from "./interiorLedgerChecks";
import { deckLedgerLines, reviewDeckLedger } from "./deckLedgerChecks";
import { deckLateralLines, reviewDeckLateral } from "./deckLateralChecks";
import { floorJoistCutScope, joistCutStatusLabel, reviewJoistCuts, type JoistCutContext } from "./floorJoistCuts";
import { floorJoistDesignLines, reviewFloorJoistDesigns } from "./floorJoistDesign";
import { floorOpeningReviews, floorOpeningStatus } from "./floorOpeningFraming";
import { floorOpeningLoadSummary } from "./floorOpeningLoads";
import { floorJoistRestraintChecks, floorJoistRestraintLine, floorJoistRestraintScope } from "./floorJoistRestraint";
import { floorJoistSeatConflicts, floorJoistSeatReviewLines, reviewFloorJoistSeats } from "./floorJoistSeatChecks";
import { floorJoistUpliftLines } from "./floorJoistUplift";
import { receiverEffectsNeedUplift } from "./floorBeamAnalysis";
import { floorPostConnectionLines, floorPostConnectionScope } from "./floorPostConnections";
import { floorPostLateralLines, floorPostLateralReviews } from "./floorPostLateral";
import { floorBeamBracingLines, reviewFloorBeamBracing } from "./floorBeamBracing";
import { reviewUpperPostRestraint, upperPostRestraintLines } from "./floorUpperPostRestraint";
import { floorPostUpliftLines, floorUpliftAnalysis } from "./floorPostUplift";
import { floorReceiverLoadReviews, floorReceiverLoadSummary, floorServiceCaseKey, type FloorReceiverLoadReview } from "./floorReceiverLoads";
import { reviewFloorSeats } from "./floorSeatChecks";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import { backingTransferLines, backingTransferReviews } from "./partitionBackingTransfer";
import { isSubfloorPanel, joistBlankAtSubfloor, subfloorReviews, type SubfloorReview } from "./subfloor";
import { reviewSubfloorFastening } from "./subfloorFastening";
import { subfloorHangerLoadChecks, subfloorJoistReviews, subfloorLoadSummary, type SubfloorJoistReview } from "./subfloorJoists";
import { pieceThroughOpenings } from "./throughOpenings";
import type { WoodSupportReview } from "./woodSupport";

export const floorLoadPathScope =
  "Follows recorded vertical loads through the modeled floor framing and identifies supports that may need uplift restraint. Verify the complete load combinations, actual installation and local code requirements.";

export const floorLoadPathMethods =
  "Direct bearing needs a measured wood seat and verified compression limits. A face-mount hanger needs the exact listed fasteners, compatible receiving stock, and a documented allowance for the reaction. A ledger load path needs its own bearing and attachment design.";

type Status = "matched" | "inputs" | "review" | "exceeded";
export type FloorPathStage = {
  id: string;
  comparisonKey?: string;
  transfersLoad?: boolean;
  title: string;
  status: Status;
  detail: string;
  link: { label: string; action: BuildQuestionAction };
};
export type FloorLoadPath = { panelId: string; memberIds: string[]; title: string; stages: FloorPathStage[] };

const statusFor = (state: string): Status => state === "within" ? "matched" : state === "exceeded" ? "exceeded"
  : state === "missing" || state === "partial" ? "inputs" : "review";
const count = (n: number, label: string) => `${n} ${label}${n === 1 ? "" : "s"}`;
const force = (value: number) => Number(value.toFixed(2));

export function floorReviewPanels(project: Project) {
  const ids = [...new Set([
    ...project.subfloorChecks ?? [], ...project.subfloorJoistPlans?.map(({ panelId }) => panelId) ?? [],
    ...project.pieces.filter(isSubfloorPanel).map(({ id }) => id),
  ])];
  return subfloorReviews(project, ids);
}

type JoistCutTarget = JoistCutContext & { panelIds: string[] };

function floorJoistCutTargets(project: Project, ids: ReadonlySet<string>, panels: SubfloorReview[],
  reviews?: SubfloorJoistReview[], wood?: WoodSupportReview) {
  const targets = new Map<string, JoistCutTarget>();
  if (!ids.size || !panels.length) return targets;
  const pieces = new Map(project.pieces.map((piece) => [piece.id, piece]));
  const cutCandidates = project.pieces.filter(({ id }) => ids.has(id));
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  // Keep actual bearing for the span calculation even when a notch interrupts the sheet contact.
  const layouts = panels.flatMap((panel) => {
    const sheet = pieces.get(panel.panelId);
    if (!panel.layout || !sheet) return [];
    const requested = panel.layout.joistIds.filter((id) => ids.has(id));
    const missing = cutCandidates.filter((piece) => !requested.includes(piece.id) && joistBlankAtSubfloor(piece, sheet));
    const joistIds = [...requested, ...missing.map(({ id }) => id)];
    return joistIds.length ? [{ ...panel, layout: { ...panel.layout, joistIds } }] : [];
  });
  const first = reviews ?? subfloorJoistReviews(project, wood, layouts);
  const rowSpans = new Map(first.flatMap(({ rows }) => rows.flatMap(({ id, spans }) =>
    spans?.length ? [[id, spans] as const] : [])));
  if (reviews) {
    const reviewed = new Set(reviews.flatMap(({ rows }) => rows.map(({ id }) => id)));
    const extra = layouts.flatMap((panel) => {
      const joistIds = panel.layout.joistIds.filter((id) => !reviewed.has(id));
      return joistIds.length ? [{ ...panel, layout: { ...panel.layout, joistIds } }] : [];
    });
    for (const { rows } of subfloorJoistReviews(project, wood, extra)) {
      for (const { id, spans } of rows) if (spans?.length) rowSpans.set(id, spans);
    }
  }
  for (const { panelId, layout } of layouts) {
    for (const id of layout.joistIds) {
      const target = targets.get(id) ?? { spans: rowSpans.get(id) ?? [], moving: moving.has(id), panelIds: [] };
      target.panelIds.push(panelId);
      targets.set(id, target);
    }
  }
  return targets;
}

export function floorJoistCutContext(project: Project, id: string) {
  return floorJoistCutTargets(project, new Set([id]), floorReviewPanels(project)).get(id);
}

export function floorJoistCutReviews(project: Project, panels?: SubfloorReview[],
  reviews?: SubfloorJoistReview[], wood?: WoodSupportReview) {
  const parts = project.pieces.filter((piece) => !piece.offcut && (piece.cutPlanes.length || pieceThroughOpenings(piece).length));
  if (!parts.length) return [];
  const targets = floorJoistCutTargets(project, new Set(parts.map(({ id }) => id)), panels ?? floorReviewPanels(project), reviews, wood);
  return parts.flatMap((piece) => {
    const target = targets.get(piece.id);
    if (!target) return [];
    const review = reviewJoistCuts(piece, target);
    return review ? [{ id: piece.id, panelIds: target.panelIds, ...review }] : [];
  });
}

export function floorLoadPathAnalyses(project: Project, wood?: WoodSupportReview) {
  const panels = floorReviewPanels(project);
  const reviews = subfloorJoistReviews(project, wood, panels);
  const openings = floorOpeningReviews(project);
  const receivers = floorReceiverLoadReviews(project, reviews, wood, openings);
  const interiorLedgers = new Map(receivers.map((receiver) => [receiver.id, reviewInteriorLedger(project, receiver)]));
  const { posts, postConnections, postUplift, restrainedBeams } = floorUpliftAnalysis(project, receivers, wood);
  const rolls = new Map(receivers.map((receiver) => [receiver.id, reviewFloorBeamRoll(project, receiver, restrainedBeams.has(receiver.id))]));
  const rollBacking = floorRollBackingReviews(project, receivers, rolls);
  const conflicts = floorJoistSeatConflicts(reviews);
  const restraints = floorJoistRestraintChecks(project, reviews);
  const cuts = floorJoistCutReviews(project, panels, reviews, wood);
  const bearingPartitions = floorBearingPartitionReviews(project);
  const backingTransfers = backingTransferReviews(project);
  const fastening = new Map(project.subfloorNailPlans?.map(({ panelId, schedule }) => [panelId, schedule]));
  const paths = reviews.map((review, index): FloorLoadPath => {
    const { panelId, rows, load } = review;
    const panel = panels[index];
    const id = partLabel(project, panelId);
    const stages: FloorPathStage[] = [];
    const memberIds = new Set([panelId, ...rows.flatMap(({ id, supportIds, ends }) =>
      [id, ...supportIds, ...ends.flatMap(({ supportId }) => supportId ? [supportId] : [])])]);
    const sheetAction = { kind: "subfloor-support", panelId } as const;
    const joistAction = { ...sheetAction, joists: true } as const;
    const schedule = fastening.get(panelId);
    const fasteners = schedule && reviewSubfloorFastening(project, panel, schedule);
    const panelProblem = panel.problem ?? panel.layout?.issues.join(" ");
    const panelIssue = panelProblem || (fasteners && fasteners.problem);
    stages.push({
      id: "panel", title: "Subfloor bearing and fastening",
      status: panelIssue ? "review" : fasteners && fasteners.current ? "matched" : "inputs",
      detail: panelIssue || (fasteners && fasteners.current ? `${count(fasteners.marks, "modeled nail path")} match the saved schedule.`
        : "Save a fastening schedule after checking spacing, edge bearing, and the nailing surface."),
      link: { label: "Open subfloor support", action: sheetAction },
    });
    for (const wall of bearingPartitions.filter(({ panelIds }) => panelIds.includes(panelId))) {
      project.sections.find(({ id }) => id === wall.sectionId)?.pieceIds.forEach((id) => memberIds.add(id));
      wall.joistIds.forEach((id) => memberIds.add(id));
      const outside = wall.crossings.find(({ depth, offsetIn }) => offsetIn !== undefined && offsetIn > depth + floorBearingTolerance);
      const missingBearing = wall.crossings.some(({ offsetIn }) => offsetIn === undefined);
      const blocking = wall.serviceBlocking?.find(({ within }) => !within);
      stages.push({ id: `bearing-wall/${wall.sectionId}`, comparisonKey: `bearing-wall/${wall.sectionId}`,
        title: `Bearing wall ${wall.title}`, status: outside || blocking ? "exceeded" : wall.status === "ready" && !missingBearing ? "matched"
          : wall.status === "missing" ? "inputs" : "review",
        detail: [wall.detail, outside ? floorBearingPartitionLines(project, wall)[wall.crossings.indexOf(outside) + 1]
          : missingBearing ? "Locate the actual bearing below every crossing." : undefined,
          blocking && "Review the full-depth blocking layout at the separated joist pair."].filter(Boolean).join(" "),
        link: { label: "Open bearing wall review", action: { kind: "floor-bearing-partition", sectionId: wall.sectionId } } });
    }
    const joistIds = new Set(rows.map((row) => row.id));
    const floorCase = load && floorServiceCaseKey(load);
    for (const transfer of backingTransfers.filter(({ joistIds: receivers, caseKey }) => receivers.some((joistId) => joistIds.has(joistId)) &&
      (!caseKey || !floorCase || caseKey === floorCase))) {
      memberIds.add(transfer.blockId);
      transfer.joistIds.forEach((joistId) => memberIds.add(joistId));
      stages.push({ id: `backing/${transfer.blockId}`, comparisonKey: `backing/${transfer.blockId}/${floorCase ?? ""}`,
        title: `Backing block ${partLabel(project, transfer.blockId)} transfer`,
        status: transfer.status === "ready" ? "matched" : transfer.status,
        detail: backingTransferLines(project, transfer).join(" "),
        link: { label: "Open backing load transfer", action: { kind: "backing-block-load", blockId: transfer.blockId, transfer: true } } });
    }
    const designs = reviewFloorJoistDesigns(project, review, conflicts).filter(({ continuous, wallLoaded, evidence }) => continuous || wallLoaded || evidence);
    const checkedDesigns = new Set(designs.filter(({ status }) => status === "within").map(({ joistId }) => joistId));
    const prescriptiveRows = rows.filter(({ id, demand, reactionHold }) => !demand?.continuous && !demand?.wallPoints && !demand?.wallLines && !reactionHold && !checkedDesigns.has(id));
    const joistProblem = review.loadProblem ?? review.problem ?? (prescriptiveRows.length
      ? review.referenceProblem ?? review.referenceLoadIssue ?? prescriptiveRows.find((row) => row.issue)?.issue : undefined);
    const resolved = rows.length > 0 && rows.every(({ id, demand, limit, clear }) =>
      demand && clear.length && (limit !== null || demand.continuous || demand.wallPoints || demand.wallLines || checkedDesigns.has(id)));
    const noReaction = rows.find(({ demand, reactionHold }) => !demand || reactionHold);
    const continuous = rows.some(({ demand }) => demand?.continuous);
    const exceededJoist = prescriptiveRows.find(({ clear, limit }) => limit !== null && clear.some((span) => span > limit + floorBearingTolerance));
    const panelCuts = cuts.filter(({ panelIds }) => panelIds.includes(panelId));
    stages.push({
      id: "joists", title: "Joist spans and reactions",
      ...(load && { transfersLoad: !review.loadProblem && rows.length > 0 && !noReaction }),
      status: exceededJoist ? "exceeded"
        : joistProblem || panelCuts.length || (load && noReaction) ? "review" : resolved ? "matched" : "inputs",
      detail: [panelCuts.length ? "Verify span and reactions for the altered joists. Any displayed reactions cover the intact joists only." : undefined,
        subfloorLoadSummary(project, review),
        (exceededJoist ? `${partLabel(project, exceededJoist.id)}. ${exceededJoist.issue}` : joistProblem) ??
        (load && noReaction ? `${partLabel(project, noReaction.id)}. ${noReaction.reactionHold ?? noReaction.loadIssue ?? "Resolve both end supports."}`
          : continuous ? "Three-seat geometry supplies the joist reactions for this case. Review the joist design comparison for member limits."
            : resolved ? "Saved span references match the modeled clear spans."
            : "Confirm the applicable lumber, loads and span reference.")].join(" "),
      link: { label: "Open joist bearing and loads", action: joistAction },
    });
    const design = designs.find(({ status }) => status === "exceeded")
      ?? designs.find(({ status }) => status === "unavailable" || status === "stale" || status === "conflict")
      ?? designs.find(({ status }) => status === "missing") ?? designs[0];
    if (design) stages.push({ id: "joist-design", title: "Joist member strength and deflection", status: statusFor(design.status),
      detail: `${designs.filter(({ status }) => status === "within").length} of ${designs.length} joist designs within their recorded comparisons. ${design.title}. ${floorJoistDesignLines(design).join(" ")}`,
      link: { label: "Open joist design check", action: { ...joistAction, joistDesign: design.joistId } },
    });
    if (panelCuts.length) {
      const outside = panelCuts.find(({ state }) => state === "outside");
      const pending = panelCuts.find(({ state }) => state === "review");
      const first = outside ?? pending ?? panelCuts[0];
      panelCuts.forEach(({ id }) => memberIds.add(id));
      stages.push({
        id: "joist-cuts", title: "Joist holes and notches",
        status: outside ? "exceeded" : pending ? "inputs" : "matched",
        detail: `${count(panelCuts.length, "altered joist")}. ${partLabel(project, first.id)}. ${joistCutStatusLabel[first.state]}. ${first.details[0]}`,
        link: { label: "Inspect joist cuts", action: { kind: "joist-cuts", id: first.id } },
      });
    }
    const ends = restraints.get(panelId) ?? [];
    if (ends.length) {
      const issue = ends.find(({ state }) => state === "stale" || state === "missing");
      const pending = ends.find(({ state }) => state === "inputs" || state === "alternative");
      const open = issue ?? pending;
      const intermediate = rows.some(({ clear }) => clear.length > 1);
      const recorded = ends.filter(({ state }) => state === "documented").length;
      stages.push({
        id: "joist-restraint", title: "Joist-end rotation restraint",
        status: issue ? "review" : pending || intermediate ? "inputs" : "matched",
        detail: [
          `${recorded} of ${ends.length} ends have a current modeled attachment detail.`,
          open ? floorJoistRestraintLine(open) : undefined,
          intermediate ? "Check the site's seismic category. R502.7 also calls for restraint at intermediate supports in D₀, D₁ and D₂." : undefined,
        ].filter(Boolean).join(" "),
        link: { label: "Open joist restraint check", action: { ...sheetAction, joists: true, joistRestraint: open?.key ?? ends[0].key } },
      });
    }
    for (const tie of rows.flatMap(({ uplift }) => uplift ?? [])) {
      stages.push({ id: `joist-uplift/${tie.key}`, title: `Joist uplift at ${tie.title}`, status: statusFor(tie.state),
        detail: floorJoistUpliftLines(tie).join(" "),
        link: { label: "Open joist uplift check", action: tie.signature ? { ...joistAction, joistSeat: tie.key } : joistAction } });
    }
    if (!load || !review.receiverLoads.size) return { panelId, memberIds: [...memberIds], title: id, stages };

    const hangerChecks = subfloorHangerLoadChecks(review);
    const woodEnds = reviewFloorJoistSeats(project, review, conflicts);
    const exceededSeat = woodEnds.find(({ state, short }) => short || state === "exceeded");
    const severeSeat = exceededSeat ?? woodEnds.find(({ state }) => ["stale", "conflict", "unavailable"].includes(state));
    const missingSeat = woodEnds.find(({ state }) => state === "missing");
    const seat = severeSeat ?? missingSeat;
    const hanger = hangerChecks.find(({ state }) => state === "exceeded") ?? hangerChecks.find(({ state }) => state === "pending");
    const modeDetails = [
      woodEnds.length ? `${count(woodEnds.length, "direct wood seat")}. ${seat
        ? floorJoistSeatReviewLines(seat).slice(0, 4).join(" ")
        : "The recorded bearing limits cover the calculated reactions."}` : undefined,
      hangerChecks.length ? `${count(hangerChecks.length, "hanger")}. ${hanger
        ? `${partLabel(project, hanger.joistId)} to ${partLabel(project, hanger.rimId)}. ${hanger.detail}`
        : "The recorded allowances cover the calculated hanger reactions."}` : undefined,
    ].filter(Boolean).join(" ");
    const seatLink = seat ? { label: "Open joist seat check", action: { ...joistAction, joistSeat: seat.key } } : undefined;
    const hangerLink = hanger ? { label: "Open hanger end", action: { kind: "floor-hanger-review" as const,
      joistId: hanger.joistId, rimId: hanger.rimId, sectionId: hanger.sectionId } } : undefined;
    stages.push({
      id: "joist-ends", title: "Joist-to-beam connections",
      status: exceededSeat || hanger?.state === "exceeded" ? "exceeded" : severeSeat ? "review" : seat || hanger ? "inputs" : "matched",
      detail: modeDetails,
      link: (hanger?.state === "exceeded" ? hangerLink : seatLink ?? hangerLink)
        ?? { label: "Open joist bearing and loads", action: joistAction },
    });

    const caseKey = floorServiceCaseKey(load);
    const caseBeams = receivers.filter(({ pieceId, caseKey: key }) => key === caseKey && review.receiverLoads.has(pieceId));
    addReceiverStages(stages, memberIds, caseKey, caseBeams);
    return { panelId, memberIds: [...memberIds], title: `${id} · ${load.livePsf} psf live + ${load.deadPsf} psf dead · ${load.basis}`, stages };
  });
  for (const opening of openings) {
    if (opening.state === "bay") continue;
    let path = paths.find(({ panelId }) => panelId === opening.panelId);
    if (!path) {
      path = { panelId: opening.panelId, memberIds: [], title: partLabel(project, opening.panelId), stages: [] };
      paths.push(path);
    }
    path.memberIds = [...new Set([...path.memberIds, ...opening.memberIds])];
    const issue = opening.checks.find(({ state }) => state === "conflict") ?? opening.checks.find(({ state }) => state === "review");
    path.stages.push({
      id: `opening/${opening.id}`, title: opening.title,
      status: opening.state === "conflict" ? "review" : "inputs",
      detail: [`${floorOpeningStatus[opening.state]}.`, issue?.detail, floorOpeningLoadSummary(opening.load)].filter(Boolean).join(" "),
      link: { label: "Open framing review", action: { kind: "floor-opening-framing", id: opening.id } },
    });
    if (opening.load.saved) {
      const caseKey = floorServiceCaseKey(opening.load.saved.load);
      const memberIds = new Set(path.memberIds);
      addReceiverStages(path.stages, memberIds, caseKey, receivers.filter((beam) => beam.openingIds?.includes(opening.id)));
      path.memberIds = [...memberIds];
    }
  }
  return { paths, receivers, posts, restraints, postConnections, postUplift, restrainedBeams, rolls, rollBacking, interiorLedgers };

  function addReceiverStages(stages: FloorPathStage[], memberIds: Set<string>, caseKey: string, caseBeams: FloorReceiverLoadReview[]) {
    const supportIds = new Set<string>();
    for (const beam of caseBeams) {
      if (stages.some(({ id }) => id === beam.id)) continue;
      memberIds.add(beam.pieceId);
      const title = `Receiving member ${partLabel(project, beam.pieceId)}`;
      const savedLedger = project.deckLedgerEvidence?.find(({ ledgerId }) => ledgerId === beam.pieceId);
      const savedLateral = project.deckLateralEvidence?.some(({ ledgerId }) => ledgerId === beam.pieceId);
      const interiorLedger = interiorLedgers.get(beam.id);
      if (interiorLedger && !savedLedger) {
        const key = `interior-ledger/${beam.pieceId}/${beam.caseKey}`;
        stages.push({ id: beam.id, comparisonKey: key, title: `Interior ledger ${partLabel(project, beam.pieceId)}`,
          status: statusFor(interiorLedger.status), transfersLoad: interiorLedger.status === "within",
          detail: interiorLedgerLines(project, interiorLedger).join(" "),
          link: { label: "Open interior ledger check", action: { kind: "floor-receiver-loads", reviewId: beam.id, interiorLedger: true } } });
        if (interiorLedger.status === "within" && interiorLedger.geometry) {
          const { backingId } = interiorLedger.geometry;
          memberIds.add(backingId);
          stages.push({ id: `interior-ledger-backing/${beam.id}`, comparisonKey: `${key}/backing`,
            title: `Ledger backing ${partLabel(project, backingId)}`, status: "review",
            detail: "Verify the receiving member and its attachment to the primary structure.",
            link: { label: "Inspect ledger backing support", action: { kind: "wood-support", id: backingId } } });
        }
        continue;
      }
      if (savedLedger || (!beam.solution && beam.deckLedgerLoad && !beam.deckLedgerLoad.problem)) {
        const ledger = reviewDeckLedger(project, beam);
        if (savedLedger || ledger.bands.length) {
          const action = { kind: "floor-receiver-loads", reviewId: beam.id, ledger: true } as const;
          stages.push({ id: beam.id, comparisonKey: `ledger/${beam.pieceId}/${beam.caseKey}`,
            title: `Deck ledger ${partLabel(project, beam.pieceId)}`, status: statusFor(ledger.status), transfersLoad: ledger.status === "within",
            detail: deckLedgerLines(project, ledger).join(" "), link: { label: "Open deck ledger layout", action } });
          if (ledger.status === "within" && savedLedger) {
            memberIds.add(savedLedger.bandId);
            stages.push({ id: `ledger-band/${beam.id}`, comparisonKey: `ledger/${beam.pieceId}/${beam.caseKey}/band`,
              title: `House band ${partLabel(project, savedLedger.bandId)}`, status: "review", detail:
                "Verify that the house band bears fully on the primary structure.",
              link: { label: "Inspect house band support", action: { kind: "wood-support", id: savedLedger.bandId } } });
          }
          addDeckLateralStage(stages, memberIds, beam);
          continue;
        }
      }
      if (savedLateral) addDeckLateralStage(stages, memberIds, beam);
      const restrained = restrainedBeams.has(beam.id);
      const result = reviewFloorBeam(project, beam, restrained);
      const action = { kind: "floor-receiver-loads", reviewId: beam.id } as const;
      const beamKey = `beam/${beam.pieceId}/${beam.caseKey}`;
      const effects = result.effects ?? beam.solution?.effects;
      const uplift = !restrained && effects && receiverEffectsNeedUplift(effects);
      const roll = rolls.get(beam.id);
      stages.push({ id: beam.id, comparisonKey: beamKey, transfersLoad: !!beam.solution && !uplift,
        title, status: uplift ? "review" : statusFor(result.state),
        detail: beam.openingIds?.length || beam.conflicts.length || beam.otherOpeningCases || beam.otherWallCases || beam.otherBackingCases || beam.solution?.effects.continuous || uplift || restrained
          ? [floorReceiverLoadSummary(project, beam), beam.solution ? result.detail : undefined,
            uplift && "A modeled seat may require uplift restraint.",
            restrained && "Each lifting seat has a documented centered uplift path to the foundation."].filter(Boolean).join(" ")
          : beam.problem ?? result.detail,
        link: { label: beam.solution ? "Open beam design check" : "Open receiving member check",
          action: { ...action, ...(beam.solution && { beam: true }) } } });
      if (roll) {
        roll.blockIds.forEach((id) => memberIds.add(id));
        stages.push({ id: `beam-roll/${beam.id}`, comparisonKey: `${beamKey}/roll`,
          transfersLoad: roll.status === "within", title: `Beam roll and torsion at ${partLabel(project, beam.pieceId)}`,
          status: statusFor(roll.status), detail: floorBeamRollLines(project, roll).join(" "),
          link: { label: "Open beam roll check", action: { ...action, roll: true } } });
        if ("backingUnresolved" in roll && roll.backingUnresolved?.length)
          stages.push({ id: `beam-roll-destinations/${beam.id}`, comparisonKey: `${beamKey}/roll-destinations`, transfersLoad: false,
            title: `Blocking destinations at ${partLabel(project, beam.pieceId)}`, status: "inputs",
            detail: roll.backingUnresolved.map(({ blockId, reason }) => `${partLabel(project, blockId)} · ${reason}`).join(" "),
            link: { label: "Open blocking destinations", action: { ...action, roll: true } } });
      }
      for (const backing of rollBacking) {
        if (backing.caseKey !== caseKey || !backing.sourceIds.includes(beam.pieceId) ||
          stages.some(({ id }) => id === `beam-roll-backing/${backing.id}`)) continue;
        memberIds.add(backing.backingId);
        backing.sourceIds.forEach((id) => memberIds.add(id));
        stages.push({ id: `beam-roll-backing/${backing.id}`, comparisonKey: `beam-roll-backing/${backing.id}`,
          transfersLoad: backing.status === "within", title: backing.title, status: statusFor(backing.status),
          detail: floorRollBackingLines(project, backing).join(" "),
          link: { label: "Open roll backing check", action: { kind: "floor-roll-backing", reviewId: backing.id } } });
      }
      for (const seat of reviewFloorSeats(project, beam, result, restrained)) {
        memberIds.add(seat.supportId);
        supportIds.add(seat.supportId);
        const geometry = beam.solution?.supports.find(({ supportId }) => supportId === seat.supportId);
        stages.push({ id: `${beam.id}/${seat.supportId}`, comparisonKey: `${beamKey}/${seat.supportId}`, title: `${title} · ${seat.name}`,
          transfersLoad: !!seat.demand && !geometry?.short,
          status: geometry?.short ? "exceeded" : statusFor(seat.state),
          detail: [seat.detail, geometry?.short ? "Bearing length is below the 1½ in reference." : undefined,
            geometry?.grounded ? undefined : "Trace this seat to its actual support."].filter(Boolean).join(" "),
          link: { label: "Open wood seat check", action: { ...action, supportId: seat.supportId } } });
      }
    }
    for (const supportId of supportIds) {
      const post = posts.find((candidate) => candidate.postId === supportId && candidate.caseKey === caseKey);
      const label = partLabel(project, supportId);
      if (stages.some(({ id }) => id === (post ? `post/${post.id}` : `support/${supportId}`))) continue;
      if (!post) {
        stages.push({ id: `support/${supportId}`, title: `Support ${label}`, status: "review",
          detail: "No matching vertical sawn-post case reaches a footing through this support. Verify the wall, pier, or other support method.",
          link: { label: "Inspect modeled supports", action: { kind: "wood-support", id: supportId } } });
        continue;
      }
      const action = { kind: "floor-post-loads", reviewId: post.id } as const;
      const footing = reviewFloorFooting(project, post);
      if (post.baseId) memberIds.add(post.baseId);
      const postKey = `post/${post.postId}/${post.caseKey}`;
      stages.push({ id: `post/${post.id}`, comparisonKey: postKey, transfersLoad: !!post.baseLoad, title: `Post ${label}`, status: statusFor(post.status),
        detail: `${force(post.baseLoad?.force ?? post.totals.force)} lbf recorded at this post. ${post.detail}`,
        link: { label: "Open floor post check", action } });
      const gravity = reviewFloorConcreteBaseGravity(project, post);
      if (gravity) stages.push({ id: `post-base-gravity/${post.id}`, comparisonKey: `${postKey}/base-gravity`,
        title: `Concrete base compression at ${label}`, status: statusFor(gravity.status),
        detail: floorConcreteBaseGravityLines(gravity).join(" "),
        link: { label: "Open concrete base compression check", action: { ...action, connection: "base-gravity" } } });
      const connections = postConnections.get(post.postId) ?? [];
      const connection = connections.find(({ status }) => status === "exceeded")
        ?? connections.find(({ status }) => status === "stale" || status === "unavailable")
        ?? connections.find(({ status }) => status !== "within") ?? connections[0];
      if (connection) stages.push({ id: `post-connections/${post.id}`, comparisonKey: `${postKey}/connections`, title: `Positive connections at post ${label}`,
        status: connection.status === "pending" ? "inputs" : statusFor(connection.status),
        detail: `${connections.filter(({ status }) => status === "within").length} of ${connections.length} joints within recorded comparisons. ${connection.title}. ${connection.detail}`,
        link: { label: "Open post connection check", action: { ...action, connection: connection.jointKey } },
      });
      const base = connections.find(({ jointKey }) => jointKey === "base");
      const tension = postUplift.get(post.postId);
      if (tension) stages.push({ id: `post-tension/${post.id}`, comparisonKey: `${postKey}/tension`,
        title: `Post tension and uplift path at ${label}`, status: statusFor(tension.status),
        transfersLoad: tension.status === "within", detail: floorPostUpliftLines(tension).join(" "),
        link: { label: "Open post uplift path", action: { ...action, connection: "next" in tension ? tension.next : "tension" } } });
      if (base) {
        const resistance = reviewFloorFoundationUplift(project, base);
        floorPostLateralReviews(project, post, base).forEach((member, index) => {
          stages.push({ id: `lateral-post/${post.id}/${index}`, comparisonKey: `post/${post.postId}/lateral-post/${member.name}`,
            title: `Post member strength at ${label} · ${member.name}`, status: statusFor(member.status),
            detail: floorPostLateralLines(member).join(" "),
            link: { label: "Open lateral post member check", action: { ...action, connection: "lateral-post", caseName: member.name } } });
          const upper = reviewUpperPostRestraint(project, post, member, connections);
          if (upper) stages.push({ id: `upper-post-restraint/${post.id}/${index}`, comparisonKey: `post/${post.postId}/upper-post-restraint/${member.name}`,
            title: `Upper restraint at ${label} · ${member.name}`, status: statusFor(upper.status),
            detail: upperPostRestraintLines(project, upper).join(" "),
            link: { label: "Open upper restraint check", action: { ...action, connection: "upper-post-restraint", caseName: member.name } } });
          const bracing = reviewFloorBeamBracing(project, post, member, upper);
          if (bracing) stages.push({ id: `beam-bracing/${post.id}/${index}`, comparisonKey: `post/${post.postId}/beam-bracing/${member.name}`,
            title: `Receiving beam to bracing at ${label} · ${member.name}`, status: statusFor(bracing.status),
            detail: floorBeamBracingLines(bracing).join(" "),
            link: { label: "Open beam bracing check", action: { ...action, connection: "beam-bracing", caseName: member.name } } });
        });
        const soilCases = floorFoundationSoilCases(project, post, base);
        soilCases.forEach((soil, index) => stages.push({
          id: `foundation-soil/${post.id}/${index}`, comparisonKey: `post/${post.postId}/foundation-soil/${soil.name}`,
          title: `Lateral soil response at ${label} · ${soil.name}`, status: statusFor(soil.status),
          detail: floorFoundationSoilLines(soil).join(" "),
          link: { label: "Open foundation lateral check", action: { ...action, connection: "foundation-soil", caseName: soil.name } },
        }));
        lateralFootingStrengthReviews(project, post, base, soilCases).forEach((concrete, index) => stages.push({
          id: `lateral-footing-strength/${post.id}/${index}`, comparisonKey: `post/${post.postId}/lateral-footing-strength/${concrete.name}`,
          title: `Factored concrete footing at ${label} · ${concrete.name}`, status: statusFor(concrete.status),
          detail: lateralFootingStrengthLines(concrete).join(" "),
          link: { label: "Open factored footing design", action: { ...action, connection: "lateral-footing-strength", caseName: concrete.name } },
        }));
        if (base.uplift > floorBearingTolerance) stages.push({ id: `post-base-uplift/${post.id}`, comparisonKey: `${postKey}/base-uplift`,
          title: `Base anchorage at post ${label}`, status: base.status === "pending" ? "inputs" : statusFor(base.status),
          detail: floorPostConnectionLines(base).slice(1).join(" "),
          link: { label: "Open post base check", action: { ...action, connection: "base" } } });
        if (resistance.demand > floorBearingTolerance || resistance.evidence) stages.push({ id: `foundation-uplift/${post.id}`,
          comparisonKey: `${postKey}/foundation-uplift`, title: `Foundation uplift at post ${label}`, status: statusFor(resistance.status),
          detail: floorFoundationUpliftLines(resistance).join(" "),
          link: { label: "Open foundation uplift check", action: { ...action, connection: "foundation" } } });
      }
      stages.push({ id: `footing/${post.id}`, comparisonKey: `${postKey}/footing`, title: `Footing under ${label}`, status: statusFor(footing.status),
        detail: [footing.detail, ...footing.issues ?? []].join(" "),
        link: { label: "Open footing check", action: { ...action, footing: true } } });
      if (footing.evidence) {
        const concrete = reviewFloorFootingConcrete(project, post, footing);
        stages.push({ id: `footing-concrete/${post.id}`, comparisonKey: `${postKey}/footing-concrete`,
          title: `Concrete pad under ${label}`, status: statusFor(concrete.status), detail: floorFootingConcreteLines(concrete).join(" "),
          link: { label: "Open concrete footing check", action: { ...action, connection: "footing-concrete" } } });
      }
    }
  }
  function addDeckLateralStage(stages: FloorPathStage[], memberIds: Set<string>, receiver: FloorReceiverLoadReview) {
    const lateral = reviewDeckLateral(project, receiver);
    if (lateral.evidence) {
      memberIds.add(lateral.evidence.bandId);
      lateral.evidence.devices.forEach(({ joistId }) => memberIds.add(joistId));
    }
    stages.push({ id: `deck-lateral/${receiver.id}`, comparisonKey: `deck-lateral/${receiver.pieceId}/${receiver.caseKey}`,
      title: `Deck lateral ties at ${partLabel(project, receiver.pieceId)}`, status: statusFor(lateral.status),
      detail: [lateral.detail, ...lateral.layout?.issues ?? []].join(" "),
      link: { label: "Open deck lateral layout", action: { kind: "floor-receiver-loads", reviewId: receiver.id, lateral: true } } });
  }
}

export const floorPathStatusLabel: Record<Status, string> = { matched: "Within recorded comparison", inputs: "Needs evidence",
  review: "Needs review", exceeded: "Exceeds a checked limit" };
const priority: Record<Status, number> = { exceeded: 0, review: 1, inputs: 2, matched: 3 };

export function openFloorPathStages({ stages }: FloorLoadPath) {
  return stages.filter(({ status }) => status !== "matched").sort((a, b) => priority[a.status] - priority[b.status]);
}

export const floorPathStageId = (panelId: string, stageId: string) => `floor-load-path-${panelId}-stage-${stageId}`;

export function floorLoadPathSummary(path: FloorLoadPath) {
  const { stages } = path;
  const review = stages.filter(({ status }) => status === "review").length;
  const incomplete = stages.filter(({ status }) => status === "inputs").length;
  const exceeded = stages.filter(({ status }) => status === "exceeded").length;
  const next = openFloorPathStages(path)[0];
  const counts = `${exceeded ? `${exceeded} above checked limits, ` : ""}${review} to review, ${incomplete} needing evidence.`;
  return next ? `${counts} First open check is ${next.title}. ${next.detail}`
    : "Each modeled stage has a current comparison for this gravity case.";
}

export function floorLoadPathLines(project: Project) {
  const { paths, receivers } = floorLoadPathAnalyses(project);
  const layouts = (project.deckLedgerEvidence ?? []).flatMap((layout) => {
    const receiver = receivers.find(({ pieceId }) => pieceId === layout.ledgerId);
    if (!receiver) return [];
    const ledger = reviewDeckLedger(project, receiver);
    const stations = layout.fasteners.map(({ atIn, row }) => `${Number(atIn.toFixed(4))} in ${row}`).join(", ");
    return [`Recorded deck ledger ${partLabel(project, layout.ledgerId)}. ${ledger.detail}`,
      `Rows below ledger top · ${layout.upperFromTopIn} in upper and ${layout.lowerFromTopIn} in lower. Fasteners from ledger stock start · ${stations}.`];
  });
  const lateral = (project.deckLateralEvidence ?? []).flatMap(({ ledgerId }) => {
    const receiver = receivers.find(({ pieceId }) => pieceId === ledgerId);
    return receiver ? [`Recorded deck lateral ties at ${partLabel(project, ledgerId)}.`,
      ...deckLateralLines(project, reviewDeckLateral(project, receiver))] : [];
  });
  return paths.length ? [floorLoadPathScope, floorLoadPathMethods, ...paths.flatMap((path) =>
    [path.title, ...path.stages.map((stage) => `${stage.title} · ${floorPathStatusLabel[stage.status]}. ${stage.detail}`)]), ...layouts, ...lateral] : [];
}

export function floorJoistRestraintGuideLines(project: Project) {
  if (!project.floorJoistRestraintEvidence?.length) return [];
  const reviews = subfloorJoistReviews(project, undefined, floorReviewPanels(project));
  const checks = floorJoistRestraintChecks(project, reviews);
  const saved = new Map([...checks.values()].flat().filter(({ evidence }) => evidence).map((row) => [row.key, row]));
  return saved.size ? [floorJoistRestraintScope, ...[...saved.values()].map(floorJoistRestraintLine)] : [];
}

export function floorJoistCutGuideLines(project: Project, cuts = floorJoistCutReviews(project)) {
  return cuts.length ? [floorJoistCutScope, ...cuts.map(({ id, state, details }) =>
    `${partLabel(project, id)} · ${joistCutStatusLabel[state]}. ${details.join(" ")}`)] : [];
}

export function floorPostConnectionGuideLines(project: Project) {
  if (!project.subfloorJoistPlans?.length && !project.floorOpeningLoadPlans?.length &&
    !project.floorPostConnectionEvidence?.some(({ listedCap, listedBase }) => listedCap || listedBase)) return [];
  const { postConnections } = floorUpliftAnalysis(project, floorReceiverLoadReviews(project, subfloorJoistReviews(project)));
  const joints = [...postConnections.values()].flat();
  const checked = joints.filter(({ evidence, uplift, jointKey, otherId }) => evidence || uplift > floorBearingTolerance ||
    (jointKey === "base" && project.pieces.some(({ id, material }) => id === otherId && concretePostBaseForMaterial(material))));
  const foundation = joints.filter(({ jointKey }) => jointKey === "base").flatMap((base) => {
    const review = reviewFloorFoundationUplift(project, base);
    return review.evidence || review.demand > floorBearingTolerance
      ? [`Foundation uplift at post ${partLabel(project, base.postId)}`, ...floorFoundationUpliftLines(review)] : [];
  });
  return [...(checked.length ? [floorPostConnectionScope, ...checked.flatMap(floorPostConnectionLines)] : []),
    ...(foundation.length ? [floorFoundationUpliftScope, ...foundation] : [])];
}
