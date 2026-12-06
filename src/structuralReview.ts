import type { BuildQuestionAnswer } from "./buildQuestions";
import { backingNailYield, backingNailYieldLine, backingNailYieldScope } from "./backingNailYield";
import { floorLoadPathAnalyses, floorPathStatusLabel, openFloorPathStages } from "./floorLoadPaths";
import { connectionCoverage } from "./connectionCoverage";
import type { Finding } from "./engine";
import type { Project } from "./model";
import { backingBlockLoadLines, backingBlockLoadScope, backingBlockLoadSource, backingBlockLoadStale, savedBackingBlockLoad } from "./partitionBackingLoads";
import { backingTransferLines, backingTransferScope, evaluateBackingTransfer } from "./partitionBackingTransfer";
import { backingNailLines, backingNailNames, backingNailScope, backingNailSource, backingNailSpacingSource, fitBackingNails, savedBackingNails } from "./partitionBackingNails";
import { backingNailMethods, trialBackingNails } from "./partitionBackingNailsSchema";
import { fitPartitionFloorNails, partitionFloorScope, savedPartitionFloorNailLines } from "./partitionFloorFastening";
import { partitionFloorNails, trialFloorNailLayout, type FloorNailLayout } from "./partitionFloorFasteningSchema";
import { ensurePartLabels, partLabel } from "./partLabels";
import { partitionIrcSource, partitionMethods, partitionNailingScope, partitionNailingTakeoff, partitionSiteReview, partitionSummary,
  reviewPartitions, savedPartitionNailingLines } from "./partitionFraming";
import { reviewProjectCode } from "./projectCode";

const supportPattern = /^(?:floating|panel-bearing|panel-floor-bearing|shelf-span|seat-span|wood-support|furniture-frame|bearing-|support-|partition-(?:framing|fastening|backing-(?:nails|load|transfer)|floor-(?:fastening|backing))|subfloor-joist|subfloor-load-support|subfloor-hanger-capacity|floor-receiver-|floor-roll-backing-|floor-post-load-|floor-footing-load-|floor-joist-(?:restraint|cut|design)-|floor-post-connection-|floor-opening-|floor-bearing-partition-|deck-guard-|deck-stair-|wood-screw-strength-)/;
const relatedPattern = /^(?:shelf-sag|rafter-|greenhouse-(?:eave|ridge|base|anchor)|floor-base-|restraint-|racking-|brace-fit-|casework-tip-up-|subfloor-(?:fasteners|joint)-|project-code-)/;

export const isStructuralFinding = ({ id, severity }: Finding) => severity !== "info" && supportPattern.test(id);
export const isStructuralReviewFinding = (finding: Finding) => isStructuralFinding(finding) ||
  (finding.severity !== "info" && relatedPattern.test(finding.id));

export function structuralFindingMembers({ pieceId, pieceIds, connectionScope }: Finding) {
  return [...new Set([...(connectionScope?.memberIds ?? []), ...(pieceIds ?? []), ...(pieceId ? [pieceId] : [])])];
}

export function structuralReviewRequest(prompt: string) {
  const text = prompt.trim();
  if (/^(?:(?:please|can you|could you)\s+)*(?:trace|check|review|show) (?:the )?(?:floor )?backing (?:block )?load transfer\b/i.test(text))
    return "backing-transfer";
  if (/^(?:(?:please|can you|could you)\s+)*(?:calculate|trace|check|review|show) (?:the )?(?:(?:floor )?backing (?:block )?(?:loads?|reactions?)|blocking reactions?)\b/i.test(text))
    return "backing-loads";
  if (/^(?:(?:please|can you|could you)\s+)*(?:compare|check|review|show) (?:the )?(?:floor )?(?:backing|blocking) nail(?:s| paths| layouts| connections| strength| yield| spacing| conflicts)\b/i.test(text))
    return "backing-nails";
  if (/^(?:(?:please|can you|could you)\s+)*(?:preview|fit|plan|add) (?:the )?bottom[- ]plate (?:floor )?(?:blocking|backing)\b/i.test(text))
    return "partition-backing";
  if (/^(?:(?:please|can you|could you)\s+)*(?:plan|compare|check|review|show) (?:the )?bottom[- ]plate (?:to floor )?(?:fastening|nailing|backing)\b/i.test(text))
    return "partition-floor";
  if (/^(?:(?:please|can you|could you)\s+)*(?:plan|compare|check|review|show) (?:the )?(?:partition nailing|stud[- ]to[- ]plate (?:fastening|nailing|nails))\b/i.test(text))
    return "partition-methods";
  if (/^(?:(?:please|can you|could you)\s+)*(?:(?:review|check|show(?: me)?)\s+(?:the\s+)?structural (?:impact|changes)|what (?:changed structurally|structural checks (?:changed|did this change)))\b/i.test(text))
    return "proposal-review";
  if (/^(?:how (?:do|can|should|would) (?:i|we)|what(?:'s| is) the (?:best )?way to|compare)\b/i.test(text) &&
    /\bstuds?\b/i.test(text) && /\bplates?\b/i.test(text) &&
    /\b(?:fasten\w*|nail\w*|join\w*|connect\w*|attach\w*)\b/i.test(text) && !/\bp\d+\b/i.test(text))
    return "partition-methods";
  if (/^(?:(?:please|can you|could you)\s+)*(?:check|review|audit|inspect|double-check|make sure)\b/i.test(text) &&
    /\b(?:structur\w*|load path|bracing|anchoring|code|partition|wall framing|(?:this|the) (?:build|design|proposal|section|assembly|wall))\b/i.test(text) ||
    /^(?:is|are) (?:this|the|these|my|it|p\d{1,6})\b.*\b(?:structurally sound|up to code|adequately supported|properly braced)\b/i.test(text) ||
    /^what (?:should (?:i|we)|(?:do|would) (?:i|we) need to) (?:check|verify) before (?:building|assembling|loading)\b/i.test(text))
    return "review";
  return null;
}

export function partitionReviewText(project: Project, sectionIds?: readonly string[]) {
  return reviewPartitions(project, sectionIds ? new Set(sectionIds) : undefined).map((review) =>
    [`${review.section.name} · ${partitionSummary(review)}`, review.spacing !== null ? review.issue : undefined, review.code.detail].filter(Boolean).join(" "));
}

export function answerStructuralReview(project: Project, findings: readonly Finding[], focus?: {
  sectionId?: string | null; label?: string; preview?: boolean;
}): BuildQuestionAnswer {
  const section = project.sections.find(({ id }) => id === focus?.sectionId);
  const partId = focus?.label && ensurePartLabels(project).partLabels.find(({ label }) => label === focus.label)?.partId;
  if (focus?.label && !partId) return { title: "Construction review", detail: `Choose a current part label. ${focus.label} was not found in this model.` };
  const scope = partId ? new Set([partId]) : section ? new Set(section.pieceIds) : null;
  const title = partId ? `Construction review for ${partLabel(project, partId)}` : section
    ? `Construction review for ${section.name}` : "Construction review for the current model";
  const coverage = connectionCoverage(project);
  const parts = coverage.parts.filter(({ pieceId }) => !scope || scope.has(pieceId));
  if (!parts.length) return { title, detail: "Choose modeled construction parts to review their support and connection plans." };
  const open = parts.filter(({ state }) => state === "missing" || state === "stale" || state === "conflict").length;
  const pending = parts.filter(({ state }) => state === "started" || state === "pending" || state === "legacy-record").length;
  const issues = findings.filter((finding) => isStructuralReviewFinding(finding) &&
    (!scope || structuralFindingMembers(finding).some((id) => scope.has(id))) &&
    !finding.id.startsWith("partition-framing-"));
  const partitionIds = partId ? project.sections.filter(({ pieceIds }) => pieceIds.includes(partId)).map(({ id }) => id)
    : section ? [section.id] : undefined;
  const partitions = partitionReviewText(project, partitionIds);
  const floorPaths = floorLoadPathAnalyses(project).paths.filter(({ memberIds }) =>
    !scope || memberIds.some((id) => scope.has(id)));
  const priority = { exceeded: 0, review: 1, inputs: 2, matched: 3 };
  const checked = new Set<string>();
  const floorStages = floorPaths.flatMap((path) => openFloorPathStages(path).map((stage) => ({ path, stage })))
    .sort((a, b) => priority[a.stage.status] - priority[b.stage.status]).filter(({ stage, path }) => {
      const key = stage.comparisonKey ?? `${path.panelId}/${stage.id}`;
      if (checked.has(key)) return false;
      checked.add(key);
      return true;
    });
  const code = project.projectCode
    ? reviewProjectCode(project.projectCode, project).rows.filter(({ state }) =>
        state === "needs-input" || state === "authority-review" || state === "discrepancy")
    : [];
  const first = floorStages[0]?.stage;
  return { title,
    detail: [
      `${parts.length} modeled ${parts.length === 1 ? "part" : "parts"} reviewed. ${open} ${open === 1 ? "has" : "have"} missing, stale or conflicting connection intent. ${pending} ${pending === 1 ? "has" : "have"} connection details to finish.`,
      first ? `Start with ${first.title}. ${floorPathStatusLabel[first.status]}.` : undefined,
      code[0] ? `${code[0].label}. ${code[0].detail}` : undefined,
      project.projectCode ? undefined : "Record the jurisdiction and project date under Checks to review the applicable code.",
    ].filter(Boolean).join("\n\n"),
    rows: [
      ...floorStages.slice(0, 6).map(({ path, stage }) => ({ id: `${path.panelId}/${stage.id}`, title: stage.title,
        detail: `${floorPathStatusLabel[stage.status]}. ${stage.detail}`,
        link: focus?.preview ? { label: "Open proposal floor check", action: { kind: "floor-load-path" as const, panelId: path.panelId, stageId: stage.id } }
          : stage.link })),
      ...issues.slice(0, 3).map((finding) => {
        const { id, title, detail } = finding;
        const memberIds = structuralFindingMembers(finding);
        return { id, title, detail, link: focus?.preview
          ? memberIds.length ? { label: "Select affected parts", action: { kind: "proposal-members" as const, memberIds } } : undefined
          : { label: "Inspect this finding", action: { kind: "finding" as const, id } } };
      }),
      ...partitions.slice(0, 3).map((detail, index) => ({ id: `partition/${index}`, title: "Partition framing", detail })),
      ...code.slice(0, 3).map(({ id, label, detail }) => ({ id: `code/${id}`, title: label, detail,
        link: focus?.preview ? undefined : { label: "Open code references", action: { kind: "project-code" as const } } })),
      ...(!project.projectCode && !focus?.preview ? [{ id: "code/setup", title: "Project jurisdiction", detail: "Record the site, review date and applicable code path.",
        link: { label: "Open code references", action: { kind: "project-code" as const } } }] : []),
    ],
    scope: partitions.length ? partitionSiteReview : "Confirm intended loads, member and joint capacities, and how the build transfers forces to actual supports.",
    link: { label: "Open all checks", action: { kind: "checks" } },
  };
}

export function partitionQuestionPanels(project: Project, sectionId?: string | null, label?: string) {
  const normalized = label && `P${label.slice(1).padStart(3, "0")}`;
  const piece = normalized && ensurePartLabels(project).partLabels.find((entry) => entry.label === normalized)?.partId;
  const sections = label ? new Set(project.sections.filter(({ pieceIds }) => piece && pieceIds.includes(piece)).map(({ id }) => id))
    : sectionId ? new Set([sectionId]) : undefined;
  return { normalized, panels: reviewPartitions(project, sections) };
}

export function answerBackingNails(project: Project, labels: string[], selected: string[]): BuildQuestionAnswer {
  const title = "Backing end nail layouts";
  const refs = new Map(ensurePartLabels(project).partLabels.map(({ label, partId }) => [label, partId]));
  const ids = labels.length ? labels.map((label) => refs.get(`P${label.slice(1).padStart(3, "0")}`)) : selected;
  const record = ids.length === 2 && new Set(ids).size === 2 ? project.sections.flatMap(({ partitionFloorBacking }) => partitionFloorBacking ?? [])
    .find(({ blockId, joistIds }) => ids.includes(blockId) && joistIds.some((id) => ids.includes(id))) : undefined;
  const joistId = record?.joistIds.find((id) => ids.includes(id));
  if (!record || !joistId) return { title, detail: "Select a fitted bottom-plate backing block and one of its two recorded joists. You can also name both part labels." };
  const saved = savedBackingNails(project, record, joistId);
  const layout = saved?.input ?? trialBackingNails;
  return { title, detail: `${partLabel(project, record.blockId)} to ${partLabel(project, joistId)}. ${saved ? saved.current ? saved.load.detail
    : "Recheck the saved comparison for this end." : "Compare trial paths with two 8d common nails."}`,
    rows: backingNailMethods.map((method) => {
      const trial = { ...layout, method };
      const fit = fitBackingNails(project, record.blockId, joistId, trial);
      const yieldInputs = saved?.current && saved.input.lateralYield;
      const result = yieldInputs && backingNailYield(trial, fit, yieldInputs);
      return { id: method, title: backingNailNames[method], detail: [backingNailLines(project, fit, trial).slice(0, 2).join(" ") || "No path found.",
        result && backingNailYieldLine(result)].filter(Boolean).join(" ") };
    }), scope: saved?.input.lateralYield ? backingNailYieldScope : backingNailScope,
    link: { label: "Open backing nail comparison", action: { kind: "backing-nails", blockId: record.blockId, joistId } },
    sources: [{ label: "2018 NDS Chapter 12", url: backingNailSource },
      { label: "2018 NDS Commentary Table C12.1.6.6", url: backingNailSpacingSource }] };
}

export function answerBackingBlockLoads(project: Project, label?: string, selected: string[] = [], transfer = false): BuildQuestionAnswer {
  const title = transfer ? "Backing load transfer" : "Backing block loads and reactions";
  const blocks = project.sections.flatMap(({ partitionFloorBacking }) => partitionFloorBacking ?? []);
  const normalized = label && `P${label.slice(1).padStart(3, "0").toUpperCase()}`;
  const record = label ? blocks.find(({ blockId }) => partLabel(project, blockId) === normalized)
    : selected.length ? blocks.find(({ blockId }) => selected.includes(blockId)) : blocks.length === 1 ? blocks[0] : undefined;
  if (!record) return { title, detail: "Choose a fitted floor backing block or give its part label." };
  if (transfer) {
    const review = evaluateBackingTransfer(project, record);
    return { title, detail: review ? backingTransferLines(project, review).join(" ") : "Save a block load case to calculate the reactions for transfer.",
      scope: backingTransferScope, link: { label: review ? "Open backing load transfer" : "Open block load case",
        action: { kind: "backing-block-load", blockId: record.blockId, ...(review && { transfer: true as const }) } } };
  }
  const saved = savedBackingBlockLoad(project, record);
  const details = saved ? saved.current ? backingBlockLoadLines(project, saved.input, saved.result) : [backingBlockLoadStale]
    : ["Enter the loads acting on this block to calculate the vertical reaction at each joist face."];
  return { title, detail: details.join(" "), scope: backingBlockLoadScope,
    link: { label: "Open block load case", action: { kind: "backing-block-load", blockId: record.blockId } },
    sources: [{ label: "AWC simple beam formulas", url: backingBlockLoadSource }] };
}

export function answerPartitionMethods(project: Project, sectionId?: string | null, label?: string, floor = false): BuildQuestionAnswer {
  const title = floor ? "Bottom plate to floor fastening" : "Stud-to-plate fastening";
  const { normalized, panels } = partitionQuestionPanels(project, sectionId, label);
  if (floor) return {
    title, detail: panels.length ? "Compare backed nail rows through the bottom plate into the floor framing."
      : `${normalized ? `${normalized} does not identify` : "Choose"} a modeled plain interior partition.`,
    rows: panels.slice(0, 5).map((panel) => {
      const saved = panel.section.partitionFloorFastening;
      const basis = saved?.input ?? trialFloorNailLayout;
      const options = (Object.keys(partitionFloorNails) as FloorNailLayout["nail"][]).map((nail) => {
        const { detail } = fitPartitionFloorNails(project, panel, { ...basis, nail });
        return `${partitionFloorNails[nail].name} · ${detail}`;
      });
      return { id: panel.section.id, title: panel.section.name,
        detail: [saved ? "Using saved dimensions." : "Using trial dimensions for a standing wall.", ...options,
          ...savedPartitionFloorNailLines(project, panel).slice(0, 1)].join(" "),
        link: { label: "Open bottom plate fastening check", action: { kind: "partition-nailing", sectionId: panel.section.id, floor: true } } };
    }),
    scope: partitionFloorScope, sources: [{ label: "2021 IRC Table R602.3(1), item 15", url: partitionIrcSource }],
  };
  const examples = partitionMethods.map(({ label, detail, count, nail }) => `${label}. ${count} nails per stud end (${nail}). ${detail}`);
  return { title, detail: label && !panels.length ? `${normalized} does not identify a modeled plain interior partition.`
    : panels.length ? "Compare the driving sequence and nail quantities for each modeled wall panel."
      : "Compare these options for a plain wood stud-to-plate joint where the 2021 IRC schedule applies.",
  rows: [
    ...panels.map((panel) => {
      const end = { method: "end", nail: "16d-common" } as const;
      const toe = { method: "toe", nail: "8d-common" } as const;
      const endTakeoff = partitionNailingTakeoff(panel, { top: end, bottom: end });
      const toeTakeoff = partitionNailingTakeoff(panel, { top: toe, bottom: toe });
      const totals = endTakeoff && toeTakeoff
        ? `${panel.joints.length} stud ends across both plates. End nailing with 16d common takes ${endTakeoff.materials[0].count} nails. Toe nailing with 8d common takes ${toeTakeoff.materials[0].count} nails.`
        : "Resolve the modeled stud and plate fit to count fasteners.";
      return { id: panel.section.id, title: panel.section.name,
        detail: [totals, ...savedPartitionNailingLines(panel)].join(" "),
        link: { label: "Open stud-to-plate fastening plan", action: { kind: "partition-nailing" as const, sectionId: panel.section.id } } };
    }),
    ...examples.map((detail, index) => ({ id: `method/${index}`, title: index === 0 ? "End nailing" : "Toe nailing", detail })),
  ], scope: partitionNailingScope, sources: [{ label: "2021 IRC Table R602.3(1), item 17", url: partitionIrcSource }] };
}
