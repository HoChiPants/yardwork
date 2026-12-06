import {
  dimensionPairs, mentionedFamily, namedMeasurement, normalizeIdeaText, retainWithQuestion,
} from "./ideaEdits";
import type { IdeaPlan, PlannerRequest } from "./planSchema";
import { chickenCoopParamsSchema, type StructureIdea } from "./recipeSchemas";

type Coop = Extract<StructureIdea, { kind: "chicken-coop" }>;
type Params = Coop["parameters"];

const featureName = /\b(?:ramps?|(?:pop[ -]|access |chicken )?(?:hatch(?:es)?|doors?)|nest(?:ing)? box(?:es)?|roost(?:ing bars?)?s?|(?:mesh[ -]covered |chicken |attached |outdoor )?runs?|gates?|vents?|ventilation|hardware cloth|wire mesh|chicken wire|welded wire|mesh|floor lift|floor height|hinges?|(?:door |hatch )?latch(?:es)?|rafters?)\b/g;
const tail = /(?:[.;](?!\d)|(?:,|\band\b)\s*(?=(?:make|set|increase|reduce|lower|raise|remove|omit|width|depth|height|overall|coop)\b))/;
const noFeature = /\b(?:no|without|remove|omit|skip|exclude|leave out|delete)\s+(?:(?:the|a|an|all|any|an existing)\s+)?(?:(?:roof|top)\s+)?(?:\d+\s+)?$/;
const bareSize = /^\s*(?:(?:to|at|is|of)\s+)?(\d+(?:\.\d+)?\s*(?:feet|foot|ft|inches|inch|in|["'′″]))\s*$/;
const trailingSize = /\b(\d+(?:\.\d+)?\s*(?:feet|foot|ft|inches|inch|in|["'′″]))\s*$/;
const length = "length|long|deep|depth";
const width = "width|wide";
const height = "height|high|tall";

export function coopHatchPlacementRequest(text: string) {
  return /\b(?:hatch|pop[ -]door|chicken door)\b/i.test(text) &&
    (/\b(?:offset|move|shift|cent(?:er|re)(?:ed)?)\b/i.test(text) ||
     /\d[^.;]*\b(?:left|right)\b/i.test(text));
}

export function coopFeatureRequest(request: Pick<PlannerRequest, "prompt" | "previousPlan">) {
  return request.previousPlan?.structures.some(({ kind }) => kind === "chicken-coop") &&
    !!normalizeIdeaText(request.prompt).match(featureName)?.length &&
    (!mentionedFamily(request.prompt) || mentionedFamily(request.prompt) === "chicken-coop" ||
      /\b(?:nest(?:ing)? box(?:es)?|(?:chicken |poultry )?run frame)\b/i.test(request.prompt));
}

export function chickenCoopPlan(request: Pick<PlannerRequest, "prompt" | "previousPlan"> & {
  existingSections?: readonly { max: readonly number[] }[];
}): IdeaPlan {
  const text = normalizeIdeaText(request.prompt);
  const previous = request.previousPlan;
  const matches = previous?.structures.filter((structure): structure is Coop => structure.kind === "chicken-coop") ?? [];
  const prior = matches[0];
  const empty: IdeaPlan = {
    title: "Chicken coop layout", summary: "Let’s check the coop dimensions.", modules: [],
    structures: [], assumptions: [], suggestions: [], questions: [],
  };
  const question = (message: string): IdeaPlan => previous ? retainWithQuestion(previous, message) : { ...empty, questions: [message] };
  if (matches.length > 1) return question("Which coop should I change? Select its parts before asking again.");
  const p: Params = prior ? chickenCoopParamsSchema.parse(prior.parameters) : chickenCoopParamsSchema.parse({});
  if (coopHatchPlacementRequest(text)) {
    const hatchClause = text.split(/[;\n]|\.(?=\s|$)/)
      .find((line) => coopHatchPlacementRequest(line))!;
    const side = /\b(left|right)\b/.exec(hatchClause)?.[1];
    if (!side && /\bcent(?:er|re)(?:ed)?\b/.test(hatchClause)) p.hatchOffset = 0;
    else if (side) {
      const measurement = hatchClause.match(/(\d+(?:\.\d+)?\s*(?:feet|foot|ft|inches|inch|in|["'′″]))\s*(?:(?:to|towards?)\s+(?:the\s+)?)?(?:left|right)\b/)?.[1]
        ?? hatchClause.match(/\b(?:left|right)\s+(?:by\s+)?(\d+(?:\.\d+)?\s*(?:feet|foot|ft|inches|inch|in|["'′″]))/)?.[1];
      const inches = measurement && namedMeasurement(`offset ${measurement}`, "offset")?.inches;
      if (!inches) return question("How far left or right should the hatch move? Include inches or feet.");
      const relative = /^\s*(?:please\s+)?(?:move|shift)\b/.test(hatchClause) && !/\b(?:of|from)\s+(?:the\s+)?cent(?:er|re)\b/.test(hatchClause);
      p.hatchOffset = (relative ? p.hatchOffset : 0) + (side === "left" ? -inches : inches);
    }
  }
  const features = [...text.matchAll(featureName)];
  let envelope = "";
  let cursor = 0;
  let problem: string | undefined;
  let ventMention = false, meshMention = false;
  const value = (source: string, labels: string, name: string, base: number | undefined, deltaSign: number) => {
    const relative = source.match(/(?:longer|shorter|wider|narrower|taller|deeper|shallower|lower|higher)\b/);
    const comparison = labels.includes("long") ? /longer|shorter|deeper|shallower/ :
      labels.includes("wide") ? /wider|narrower/ : /taller|shorter|lower|higher/;
    if (base !== undefined && relative && comparison.test(relative[0])) {
      const before = source.slice(0, relative.index).trim();
      const after = source.slice(relative.index! + relative[0].length).trim();
      const amount = namedMeasurement(`${before.replace(/\band\s*$/, "")} length`, "length") ??
        namedMeasurement(`length ${after.replace(/^by\s*/, "")}`, "length");
      if (amount?.inches) return base + (/shorter|narrower|shallower|lower/.test(relative[0]) ? -1 : 1) * amount.inches;
      problem ??= `How much should I change the ${name}? Include inches or feet.`;
      return undefined;
    }
    const found = namedMeasurement(deltaSign ? source.replace(/\bby\b/, "to") : source, labels);
    if (found?.inches === null) problem ??= `Give the ${name} in inches or feet.`;
    if (found?.inches === undefined || found.inches === null) return undefined;
    return deltaSign && base !== undefined ? base + deltaSign * found.inches : found.inches;
  };
  let deltaSign = 0;
  const apply = (source: string, key: keyof Params, labels: string, label: string, base?: number) => {
    const current = p[key];
    const next = value(source, labels, label, typeof current === "number" ? current : base, deltaSign);
    if (next !== undefined) Object.assign(p, { [key]: next });
  };
  const applyPair = (source: string, first: "runLength" | "hatchWidth" | "ventWidth" | "rampLength" | "nestWidth",
    second: "runWidth" | "hatchHeight" | "ventHeight" | "rampWidth" | "nestDepth", name: string) => {
    const pair = dimensionPairs(source)[0];
    if (!pair) return;
    const [a, b] = pair.inches ?? [];
    if (a == null || b == null) problem ??= `Give the ${name} dimensions in inches or feet.`;
    else [p[first], p[second]] = [a, b];
  };
  for (const [i, match] of features.entries()) {
    const start = match.index!;
    // A compound name such as "wire mesh run" uses both the mesh and run settings.
    const noun = match[0];
    const after = text.slice(start + noun.length, features[i + 1]?.index ?? text.length);
    const span = after.split(tail)[0];
    const before = text.slice(cursor, start);
    const prefixed = /ramp|run|hatch|door|gate/.test(noun) ? before.match(trailingSize) : null;
    envelope += ` ${prefixed ? before.slice(0, prefixed.index) : before}`;
    cursor = start + noun.length + span.length;
    const off = noFeature.test(before);
    const adjust = before.match(/\b(increase|raise|decrease|reduce|lower)\b[^.;]*$/)?.[1];
    deltaSign = adjust && /\bby\b/.test(span) && !dimensionPairs(span).length
      ? /increase|raise/.test(adjust) ? 1 : -1
      : 0;
    const countBefore = /\b(\d+)\s*$/.exec(before)?.[1];
    const countAfter = /^\s*(?:count\s*)?(?:to|at|is|of|=)?\s*(\d+)\s*$/.exec(span)?.[1];
    const count = countBefore ?? countAfter;
    const justSize = span.match(bareSize)?.[1] ?? prefixed?.[1];
    if (/ramp/.test(noun)) {
      p.ramp = !off;
      applyPair(span, "rampLength", "rampWidth", "ramp");
      apply(justSize ? `length ${justSize}` : span, "rampLength", length, "ramp length");
      apply(span, "rampWidth", width, "ramp width");
    } else if (/nest/.test(noun)) {
      if (off || count) p.nestCount = off ? 0 : Number(count);
      else if (!p.nestCount) p.nestCount = 2;
      applyPair(span, "nestWidth", "nestDepth", "nest box");
      apply(span, "nestWidth", width, "nest box width");
      apply(span, "nestDepth", length, "nest box depth");
      apply(span, "nestHeight", height, "nest box height");
    } else if (/roost/.test(noun)) {
      if (off || count) p.roostCount = off ? 0 : Number(count);
      else if (!p.roostCount) p.roostCount = 1;
      apply(span, "roostHeight", height, "roost height");
    } else if (/run/.test(noun)) {
      p.run = !off;
      if (/mesh/.test(noun) && !off) p.runMesh = true;
      applyPair(span, "runLength", "runWidth", "run (length × width)");
      apply(justSize ? `length ${justSize}` : span, "runLength", length, "run length");
      apply(span, "runWidth", width, "run width", p.width);
      apply(span, "runHeight", height, "run height");
    } else if (/gate/.test(noun)) {
      apply(justSize ? `width ${justSize}` : span, "gateWidth", width, "gate width",
        Math.min(30, (p.runWidth ?? p.width) - 18));
    } else if (/vent/.test(noun)) {
      ventMention = true;
      if (/\bscreens?\b/.test(span)) p.ventMesh = !off;
      else p.vent = !off;
      applyPair(span, "ventWidth", "ventHeight", "vent");
      apply(span, "ventWidth", width, "vent width");
      apply(span, "ventHeight", height, "vent height");
    } else if (/mesh|wire|cloth/.test(noun)) {
      meshMention = true;
      if (/\b(?:vent|ventilation)/.test(before + after) || features[i + 1]?.[0].startsWith("vent")) {
        p.ventMesh = !off;
        ventMention = true;
      } else if (/\b(?:roof|top)\b/.test(before + span)) p.runMeshTop = !off;
      else {
        p.runMesh = !off;
        if (!/\b(?:sides?|walls?)\b/.test(before + span)) p.runMeshTop = !off;
      }
    } else if (/hinge|latch/.test(noun)) p.hatchHardware = !off;
    else if (/rafter/.test(noun)) apply(span, "rafterSpacing", "spacing|on center|on centre|apart", "rafter spacing");
    else if (/floor/.test(noun))
      apply(`height ${span.replace(/^\s*(?:to|at|is|of)\s+/, "")}`, "floorLift", height, "raised floor height");
    else {
      applyPair(span, "hatchWidth", "hatchHeight", "hatch");
      apply(justSize ? `width ${justSize}` : span, "hatchWidth", width, "hatch width");
      apply(span, "hatchHeight", height, "hatch height");
    }
  }
  envelope += ` ${text.slice(cursor)}`;
  deltaSign = 0;
  if (meshMention && !ventMention && p.runMesh && !p.run && !features.some(([noun]) => /\bruns?\b/.test(noun)))
    p.run = true;
  const pair = dimensionPairs(envelope)[0];
  if (pair) {
    const [w, d] = pair.inches ?? [];
    if (w == null || d == null) problem ??= "Give the coop footprint in inches or feet.";
    else [p.width, p.depth] = [w, d];
  }
  apply(envelope, "roofRise", "roof rise|rise", "roof rise");
  apply(envelope, "width", width, "coop width");
  apply(envelope, "depth", length, "coop depth");
  apply(envelope, "height", "wall height|walls?|high|height|tall", "wall height");
  if (problem) return question(problem);
  if (!prior && request.existingSections?.length)
    p.origin = [Math.max(...request.existingSections.map(({ max }) => max[0])) + p.width / 2 + 12, 0, 0];
  const checked = chickenCoopParamsSchema.safeParse(p);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    const field = String(issue.path.at(-1) ?? "").replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
    const units = field.endsWith("count") ? "" : " inches";
    if (issue.code === "too_small") return question(`Set the ${field} to at least ${issue.minimum}${units}.`);
    if (issue.code === "too_big") return question(`Set the ${field} to ${issue.maximum}${units} or less.`);
    return question(issue.message);
  }
  const structure: Coop = { kind: "chicken-coop", entryId: prior?.entryId, parameters: checked.data, selections: {} };
  const summary = `Raised chicken coop · ${p.width} × ${p.depth} in floor, ${p.height} in walls, ${p.roofRise} in roof rise.`;
  const assumptions = [
    `Hatch opening ${p.hatchWidth} × ${p.hatchHeight} in${p.hatchOffset ? `, ${Math.abs(p.hatchOffset)} in ${p.hatchOffset < 0 ? "left" : "right"} of center` : ""}.`,
    ...(p.ramp ? [`Ramp ${p.rampLength} in long × ${p.rampWidth} in wide.`] : []),
    `${p.nestCount} nest ${p.nestCount === 1 ? "box" : "boxes"}, ${p.roostCount} ${p.roostCount === 1 ? "roost" : "roosts"}${p.vent ? `, two ${p.ventMesh ? "mesh-covered " : ""}side vents` : ""}.`,
    ...(p.run ? [`Attached run ${p.runLength} in long × ${p.runWidth ?? p.width} in wide × ${p.runHeight} in high${p.runMesh ? " with hardware cloth" : ""}.`] : []),
  ];
  return {
    ...(prior && previous ? previous : empty), summary, assumptions, questions: [],
    structures: prior && previous ? previous.structures.map((item) => item === prior ? structure : item) : [structure],
  };
}
