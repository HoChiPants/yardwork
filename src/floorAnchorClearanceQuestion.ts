import { cpt44AnchorageRevision, cpt44AnchorageSource } from "./cpt44Anchorage";
import { cpt44AnchorOptionsScope, screenCpt44AnchorOptions } from "./cpt44AnchorOptions";
import { parsePostWindDemand, type PostWindDemand } from "./postConnectionWind";
import { createCpt44AnchorTrial } from "./cpt44AnchorTrial";
import { cpt44Standoff } from "./concretePostBaseReference";
import { cpt44MinimumPlanLine, footingAnchorBasis, reviewFloorFootingAnchorage } from "./floorFootingAnchorage";
import { floorFootingDimensionLimitIn } from "./floorFootingSchema";
import { floorFootingSizingRequest } from "./floorFootingSizing";
import { floorLoadPathAnalyses } from "./floorLoadPaths";
import { currentConcreteBaseFooting } from "./floorPostBases";
import type { Project } from "./model";
import { partLabel } from "./partLabels";

export type AnchorClearanceRequest = {
  partLabel: string;
  trial?: { widthIn?: number; lengthIn?: number; thicknessIn?: number };
} & ({ mode?: "clearance" } | { mode: "options"; wind?: PostWindDemand });
const prefix = /^(?:check|compare|show|review) (?:the )?(?:(?:CPT44Z|footing) )?anchor (?:edge )?clearance (?:for|in|under|on|at) /i;
const optionsPrefix = /^(?:compare|show|review) (?:the )?(?:CPT44Z )?anchor options (?:for|in|under|on|at) /i;
const dimensions = /^(?:an? )?(\d+(?:\.\d+)?) (?:by|x|×) (\d+(?:\.\d+)?)(?: (?:by|x|×) (\d+(?:\.\d+)?))? (?:in|inch(?:es)?)(?:-thick)? (?:concrete )?footing (?:under|for|at) (p\d{1,6})$/i;
const labelKey = (label: string) => `P${String(Number(label.slice(1))).padStart(3, "0")}`;

function anchorClearanceTarget(target: string): Pick<AnchorClearanceRequest, "partLabel" | "trial"> | undefined {
  if (/^p\d{1,6}$/i.test(target)) return { partLabel: labelKey(target) };
  const rectangle = dimensions.exec(target);
  if (rectangle) return { partLabel: labelKey(rectangle[4]), trial: {
    widthIn: Number(rectangle[1]), lengthIn: Number(rectangle[2]), ...(rectangle[3] && { thicknessIn: Number(rectangle[3]) }),
  } };
  const squareOrDepth = floorFootingSizingRequest(`Preview ${target}`);
  if (!squareOrDepth || squareOrDepth.mode === "reinforcement") return;
  const { partLabel, thicknessIn } = squareOrDepth;
  const sideIn = squareOrDepth.mode === "size" ? squareOrDepth.sideIn : undefined;
  return { partLabel, trial: { thicknessIn, ...(sideIn !== undefined && { widthIn: sideIn, lengthIn: sideIn }) } };
}

export function floorAnchorClearanceRequest(text: string): AnchorClearanceRequest | undefined {
  if (prefix.test(text)) return anchorClearanceTarget(text.replace(prefix, ""));
  if (!optionsPrefix.test(text)) return;
  const targetText = text.replace(optionsPrefix, "");
  const split = /^(.*?) with (.*)$/i.exec(targetText);
  const target = anchorClearanceTarget(split?.[1] ?? targetText);
  if (!target) return;
  return { ...target, mode: "options", wind: split ? parsePostWindDemand(split[2]) : undefined };
}

const inches = (value: number) => Number(value.toPrecision(6));

export function answerFloorAnchorClearance(project: Project, request: AnchorClearanceRequest) {
  const title = request.mode === "options" ? `Compare CPT44Z anchor options under ${request.partLabel}`
    : `Check CPT44Z anchor clearance under ${request.partLabel}`;
  const scope = request.mode === "options" ? cpt44AnchorOptionsScope
    : "The comparison holds the bearing offset and signed bolt centers fixed. It checks catalog anchor edge distance, embedment and the modeled plate footprint. Soil, reinforcement, load combinations and installation still need their own reviews.";
  if (request.mode === "options" && !request.wind)
    return { title, scope, detail: "Enter one ASD wind case with at least one nonzero action. Specify each lateral axis and keep each action within 1,000,000 lbf. Try “with 1500 lbf wind uplift and -200 lbf lateral along post width”.", rows: [] };
  const { posts, postConnections } = floorLoadPathAnalyses(project);
  const post = posts.find(({ postId }) => partLabel(project, postId) === request.partLabel);
  const base = post && postConnections.get(post.postId)?.find(({ jointKey }) => jointKey === "base");
  if (!post || !base || !project.pieces.some(({ id, material }) => id === base.otherId && material === cpt44Standoff.material))
    return { title, scope, detail: "Choose a floor post with a modeled CPT44Z and a saved floor load case.", rows: [] };

  const connection = { label: "Open post base comparison", action: { kind: "floor-post-loads" as const, reviewId: post.id, connection: "base" } };
  const pad = currentConcreteBaseFooting(project, base);
  const recorded = reviewFloorFootingAnchorage(base, pad);
  if (!pad || !recorded) return { title, scope,
    detail: !pad ? "Record the current rectangular footing for this post." : "Record both bolt centers using the CPT44Z catalog detail and the rectangular footing option.",
    rows: [{ id: "anchor-inputs", title: "CPT44Z anchor geometry", detail: recorded?.lines.join(" ") ?? "The pad and bolt positions are needed to calculate edge clearance.",
      link: pad ? connection : { label: "Open footing and soil inputs", action: { kind: "floor-post-loads" as const, reviewId: post.id, footing: true as const } } }] };

  const { widthIn = pad.widthIn, lengthIn = pad.lengthIn, thicknessIn = pad.thicknessIn } = request.trial ?? {};
  if ([widthIn, lengthIn, thicknessIn].some((value) => !(value > 0) || value > floorFootingDimensionLimitIn))
    return { title, scope, detail: `Enter dimensions greater than zero and at most ${floorFootingDimensionLimitIn} in.`, rows: [] };

  const sources = [{ label: cpt44AnchorageRevision, url: cpt44AnchorageSource }];
  const geometry = { ...pad, widthIn, lengthIn, thicknessIn };
  if (request.mode === "options" && request.wind) {
    const basis = footingAnchorBasis(base);
    if (!basis?.centersCurrent) return { title, scope, detail: "Reconfirm the recorded bolt centers at the current post base before comparing anchor details.",
      rows: [{ id: "anchor-inputs", title: "CPT44Z anchor geometry", detail: recorded.lines.join(" "), link: connection }], sources };
    const wind = request.wind;
    const options = screenCpt44AnchorOptions(basis, geometry, wind);
    const candidates = options.filter(({ candidate }) => candidate).length;
    const simultaneous = [wind.uplift, wind.width, wind.depth].filter((force) => force !== 0).length > 1;
    const caseScope = simultaneous ? "combined-load review of the wind case" : "isolated wind action";
    const plan = `${inches(widthIn)} × ${inches(lengthIn)} in pad · ${inches(thicknessIn)} in thick`;
    return { title, scope,
      detail: candidates ? `${candidates} catalog ${candidates === 1 ? "detail is a candidate" : "details are candidates"} for the ${caseScope} on the ${plan}. Confirm the project installation before selecting a detail.`
        : `All screened details have a geometry or capacity issue for the stated demand on the ${plan}.`,
      rows: options.map(({ id, title: option, detail, candidate }) => ({ id, title: option, detail,
        link: candidate ? { label: "Review anchor candidate", action: { kind: "cpt44-anchor-trial" as const,
          trial: createCpt44AnchorTrial(project, post.id, base, pad, id, geometry, wind) } } : connection })), sources };
  }

  const trial = request.trial ? reviewFloorFootingAnchorage(base, geometry, true) : undefined;
  const state = trial ?? recorded;
  const records = [
    { id: "saved", name: "Saved", geometry: pad, comparison: recorded },
    ...(trial ? [{ id: "trial", name: "Trial", geometry: { widthIn, lengthIn, thicknessIn }, comparison: trial }] : []),
  ];
  return { title, scope,
    detail: state.status === "exceeded" ? "The CPT44Z detail fails a geometry check for these dimensions."
      : state.status === "open" ? "The CPT44Z anchorage needs confirmation for these dimensions." : "The saved footing meets the checked CPT44Z geometry limits.",
    rows: records.map(({ id, name, geometry, comparison }) => ({
      id, title: `${name} ${inches(geometry.widthIn)} × ${inches(geometry.lengthIn)} in pad · ${inches(geometry.thicknessIn)} in thick`,
      detail: [...comparison.lines, ...(comparison.minimumPlan ? [
        cpt44MinimumPlanLine(comparison.minimumPlan),
      ] : [])].join(" "),
      link: connection,
    })),
    sources,
  };
}
