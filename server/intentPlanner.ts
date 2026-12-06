import { z } from "zod";
import { ollamaTimeoutMs } from "./ollamaTimeout";
import { material, materialIds } from "../src/model";
import { prepareIntentEdits, applyIntentEdits } from "./intentEdits";
import { reconcileNarrative } from "./intentNarrative";
import { localSeatFeaturePlan } from "../src/seatFeatureEdits";
import { localDimensionEditPlan } from "../src/relativeIdeaResize";
import { toOllamaSchema } from "./ollamaSchema";
import { defaultOllamaModel, generatePlannerJson, type PlannerMessage } from "./plannerProvider";
import { assessUnsupportedIntent } from "./unsupportedIntent";
import type { PlannerProvider } from "../src/plannerConnectionSchema";
import {
  completedOllamaJson,
  ollamaTimingReceipt,
  OllamaResponseError,
  type OllamaOutcome,
  type OllamaTimingObserver,
} from "./ollamaResponse";
import {
  referencedFamily,
  closetMeasurements,
  doorMeasurements,
  namedMeasurement,
  editCaseworkShelfCount,
  normalizeIdeaText,
  requestsBanquetteReturn,
  requestedSeatFeatures,
  requestedSeatingSections,
  inlineSeatRunWidth,
  type BuildFamily,
} from "../src/ideaEdits";
import {
  ideaPlanSchema,
  localIdeaPlan,
  type IdeaPlan,
  type PlannerRequest,
} from "../src/planning";

function reviewedPlan(plan: IdeaPlan) {
  return ideaPlanSchema.parse(reconcileNarrative(plan));
}

function withInterfaceNote(plan: IdeaPlan, note: string | undefined): IdeaPlan {
  if (
    !note ||
    [...plan.assumptions, ...plan.questions, ...plan.suggestions].some((item) =>
      item.includes(note),
    )
  )
    return plan;
  // Preserve every existing requirement rather than truncating an array to add a warning.
  if (plan.assumptions.length < 12)
    return { ...plan, assumptions: [...plan.assumptions, note] };
  if (plan.suggestions.length < 12)
    return { ...plan, suggestions: [...plan.suggestions, note] };
  if (plan.questions.length < 8)
    return { ...plan, questions: [...plan.questions, note] };
  const index = plan.assumptions.findIndex(
    (item) => item.length + note.length + 1 <= 400,
  );
  if (index >= 0)
    return {
      ...plan,
      assumptions: plan.assumptions.map((item, i) =>
        i === index ? `${item} ${note}` : item,
      ),
    };
  return plan;
}

const dimension = z.number().finite().positive().max(240).optional();
/** Sparse measurements keep model work small. Missing fields preserve the prior proposal/default disclosure. */
export const modelIntentSchema = z.strictObject({
  family: z.enum([
    "banquette",
    "bench",
    "workbench",
    "cabinet",
    "shelves",
    "frame",
    "greenhouse",
    "chicken-coop",
    "sauna",
    "closet-insert",
    "casework-shelves",
    "clarify",
  ]),
  operation: z
    .enum(["create", "revise", "append", "clarify"])
    .default("create"),
  width: dimension,
  depth: dimension,
  height: dimension,
  shape: z.enum(["straight", "l"]).optional(),
  returnLength: dimension,
  sectionCount: z.number().int().min(1).max(12).optional(),
  targetSection: z.number().int().min(1).max(12).optional(),
  storage: z.boolean().optional(),
  openingLid: z.boolean().optional(),
  backHeight: z.number().finite().min(0).max(48).optional(),
  shelfCount: z.number().int().min(1).max(6).optional(),
  roofRise: dimension,
  doorWidth: dimension,
  doorHeight: dimension,
  towerWidth: dimension,
  leftBayWidth: dimension,
  rightBayWidth: dimension,
  rodHeight: dimension,
  frameMaterial: z.enum(materialIds).optional(),
  panelMaterial: z.enum(materialIds).optional(),
  summary: z.string().max(400).default(""),
  questions: z.array(z.string().min(1).max(300)).max(3).default([]),
  suggestions: z.array(z.string().min(1).max(300)).max(3).default([]),
});
export type ModelIntent = z.infer<typeof modelIntentSchema>;

/** The model-facing wire omits narrative; internal/replay intents remain compatible. */
const designWireSchema = modelIntentSchema
  .omit({ summary: true, questions: true, suggestions: true })
  .extend({
    family: modelIntentSchema.shape.family.exclude(["clarify"]),
    operation: z.enum(["create", "revise", "append"]),
  });
const clarifyWireSchema = z.strictObject({
  family: z.literal("clarify"),
  operation: z.literal("clarify"),
  question: z.string().trim().min(1).max(240),
});
export const intentWireSchema = z.discriminatedUnion("family", [
  designWireSchema,
  clarifyWireSchema,
]);
export type IntentWire = z.infer<typeof intentWireSchema>;

function stockMentions(input: string) {
  const prompt = normalizeIdeaText(input);
  return {
    explicitlyNamed: (id: (typeof materialIds)[number]) =>
      prompt.includes(id) || prompt.includes(normalizeIdeaText(material(id).name)),
    framing: /\b(?:use|frame|build)\b[^.,;\n]{0,90}\b(?:pressure[- ]treated|lumber|studs?|boards?|cedar|pine|fir|2\s*x\s*4)\b/.test(prompt),
    panels: /\b(?:plywood|plytanium|purebond|mdf|osb|melamine|sheet stock)\b/.test(prompt),
  };
}

type IntentField = keyof typeof designWireSchema.shape;

const familyFields: Partial<Record<BuildFamily, readonly IntentField[]>> = {
  bench: ["sectionCount", "storage", "openingLid", "backHeight"],
  workbench: [],
  cabinet: ["shelfCount"],
  shelf: ["shelfCount"],
  frame: [],
  greenhouse: ["roofRise", "doorWidth", "doorHeight"],
  "chicken-coop": ["roofRise"],
  sauna: ["doorWidth", "doorHeight"],
  "closet-insert": ["towerWidth", "leftBayWidth", "rightBayWidth", "rodHeight", "shelfCount"],
  "casework-shelves": ["shelfCount"],
};

function hasPreviousDesign({ previousPlan }: PlannerRequest) {
  return !!previousPlan && (previousPlan.modules.length > 0 || previousPlan.structures.length > 0);
}

const supportedDesignFamilies = designWireSchema.shape.family.options;
type DesignFamily = typeof supportedDesignFamilies[number];

function providerIntentGrammar(request: PlannerRequest) {
  const family = referencedFamily(request.prompt, request.previousPlan);
  const focusedFields = family && familyFields[family];
  const stock = stockMentions(request.prompt);
  const namedStock = materialIds.some(stock.explicitlyNamed);
  const always = new Set<IntentField>(["family", "operation", "width", "depth", "height"]);
  const isEdit = hasPreviousDesign(request);
  const supportsReturn = !focusedFields || (family === "bench" && requestsBanquetteReturn(request.prompt));
  const shape = Object.fromEntries(
    (Object.entries(designWireSchema.shape) as [IntentField, z.ZodType][]).filter(([field]) => {
      if (field === "frameMaterial") return stock.framing || namedStock;
      if (field === "panelMaterial") return stock.panels || namedStock;
      if (field === "shape" || field === "returnLength") return supportsReturn;
      if (field === "targetSection") return isEdit;
      return always.has(field) || !focusedFields || focusedFields.includes(field);
    }),
  );
  const familyOptions: DesignFamily[] = focusedFields
    ? supportedDesignFamilies.filter((key) => (key === "banquette" ? "bench" : key === "shelves" ? "shelf" : key) === family)
    : [...supportedDesignFamilies];
  const schema = z.discriminatedUnion("family", [
    z.strictObject({
      ...shape,
      family: z.enum(familyOptions),
      operation: isEdit ? designWireSchema.shape.operation : z.literal("create"),
    }),
    clarifyWireSchema,
  ]);
  return {
    format: toOllamaSchema(schema.toJSONSchema()),
    fields: Object.keys(shape).filter((field) => field !== "family" && field !== "operation"),
    familyOptions,
    isEdit,
  };
}

export function wireIntentToPlan(
  request: PlannerRequest,
  raw: unknown,
): IdeaPlan {
  let input = raw;
  if (raw && typeof raw === "object" && "family" in raw && raw.family !== "clarify") {
    const design = { ...raw } as Record<string, unknown>;
    // A zero in an optional feature slot indicates an omitted provider value.
    // Primary dimensions and user-supplied facts still need their own validation.
    for (const key of ["returnLength", "sectionCount", "targetSection", "shelfCount", "roofRise", "doorWidth", "doorHeight", "towerWidth", "leftBayWidth", "rightBayWidth", "rodHeight"])
      if (design[key] === 0) delete design[key];
    input = design;
  }
  const wire = intentWireSchema.parse(input);
  if (wire.family === "clarify")
    return intentToPlan(request, {
      family: "clarify",
      operation: "clarify",
      questions: [wire.question],
    });
  if (!hasPreviousDesign(request)) {
    wire.operation = "create";
    delete wire.targetSection;
  }
  const stock = stockMentions(request.prompt);
  if (wire.frameMaterial && !stock.explicitlyNamed(wire.frameMaterial) && !stock.framing)
    delete wire.frameMaterial;
  if (wire.panelMaterial && !stock.explicitlyNamed(wire.panelMaterial) && !stock.panels)
    delete wire.panelMaterial;
  return intentToPlan(request, wire);
}

/** Small local models sometimes fill unused optional slots with zero/null.
 * These denote no intent, never a zero-sized physical part. Raw user facts and
 * the resulting plan still pass their independent dimension/scope validation. */
export function normalizeIntentPlaceholders(input: unknown): unknown {
  if (!input || typeof input !== "object" || Array.isArray(input)) return input;
  const next = { ...input } as Record<string, unknown>;
  const positive = [
    "width",
    "depth",
    "height",
    "returnLength",
    "sectionCount",
    "targetSection",
    "shelfCount",
    "roofRise",
    "doorWidth",
    "doorHeight",
    "towerWidth",
    "leftBayWidth",
    "rightBayWidth",
    "rodHeight",
  ];
  const optional = [
    ...positive,
    "operation",
    "shape",
    "storage",
    "openingLid",
    "backHeight",
    "frameMaterial",
    "panelMaterial",
    "summary",
    "questions",
    "suggestions",
  ];
  for (const key of optional)
    if (next[key] === null || (positive.includes(key) && next[key] === 0))
      delete next[key];
  return next;
}

export function intentToPlan(request: PlannerRequest, raw: unknown): IdeaPlan {
  let intent = modelIntentSchema.parse(normalizeIntentPlaceholders(raw));
  const boundary = assessUnsupportedIntent(request.prompt),
    finalize = (plan: IdeaPlan) =>
      reviewedPlan(
        withInterfaceNote(
          plan,
          boundary && !boundary.primary ? boundary.note : undefined,
        ),
      );
  if (boundary?.primary) {
    const questions = [
      ...new Set([
        boundary.question,
        ...(intent.family === "clarify" || intent.operation === "clarify"
          ? intent.questions
          : []),
      ]),
    ].slice(0, 8);
    if (request.previousPlan)
      return reviewedPlan({
        ...structuredClone(request.previousPlan),
        summary:
          "The existing proposal is retained while the unsupported system request is clarified.",
        questions,
      });
    return reviewedPlan({
      title: "Clarify the system scope",
      summary: boundary.note,
      assumptions: [boundary.note],
      questions,
      suggestions: [],
      modules: [],
      structures: [],
    });
  }
  const seatAdjustment = localSeatFeaturePlan(request);
  if (seatAdjustment) return finalize(seatAdjustment);
  if (request.previousPlan && namedMeasurement(request.prompt, "back height|backrest height")) {
    const dimensions = localDimensionEditPlan(request);
    if (dimensions) return finalize(dimensions);
  }
  const shelfAdjustment = editCaseworkShelfCount(
    request.previousPlan,
    request.prompt,
  );
  if (shelfAdjustment) return finalize(shelfAdjustment);
  if (
    (intent.family === "clarify" || intent.operation === "clarify") &&
    request.previousPlan
  )
    return finalize({
      ...structuredClone(request.previousPlan),
      summary:
        "Your previous proposal is retained while the requested change is clarified.",
      questions: intent.questions.length
        ? intent.questions
        : ["Which part of the previous proposal should change?"],
      suggestions: [
        ...new Set([
          ...request.previousPlan.suggestions,
          ...intent.suggestions,
        ]),
      ].slice(0, 12),
    });
  if (intent.family === "clarify" || intent.operation === "clarify")
    return finalize({
      title: "Let's clarify the design",
      summary:
        intent.summary ||
        "More information is needed before proposing geometry.",
      assumptions: [],
      questions: intent.questions.length
        ? intent.questions
        : [
            "What are you building, and what dimensions and features should it have?",
          ],
      suggestions: intent.suggestions,
      modules: [],
      structures: [],
    });
  const requestedFamily = referencedFamily(
      request.prompt,
      request.previousPlan,
    ),
    modelFamily =
      intent.family === "banquette"
        ? "bench"
        : intent.family === "shelves"
          ? "shelf"
          : intent.family;
  if (requestedFamily && requestedFamily !== modelFamily) {
    // A recognized user request has priority over a conflicting inferred type.
    intent = modelIntentSchema.parse({
      family: requestedFamily === "shelf" ? "shelves" : requestedFamily,
      operation: intent.operation,
    });
  }
  if (intent.family === "banquette" || intent.family === "bench") {
    // A return changes the layout, so the requested footprint must support it.
    if (!requestsBanquetteReturn(request.prompt)) {
      delete intent.shape;
      delete intent.returnLength;
    }
    const normalized = normalizeIdeaText(request.prompt);
    const seating = requestedSeatingSections(normalized);
    if (seating?.widthEach !== undefined || inlineSeatRunWidth(normalized) !== undefined) delete intent.width;
    // Use the editable seating defaults when the request includes features but no measurements.
    if (!/\b\d+(?:\.\d+)?\s*(?:feet|foot|ft|inches|inch|in)\b|\d\s*[′'″"]|\b(?:counter|bar)[ -]height\b/.test(normalized)) {
      delete intent.width;
      delete intent.depth;
      delete intent.height;
      delete intent.returnLength;
    }
  }
  const text = request.prompt.toLowerCase(),
    { noBack, noStorage, noLid, wantsLid, wantsStorage } = requestedSeatFeatures(text);
  if (noStorage && wantsLid)
    return intentToPlan(request, {
      family: "clarify",
      operation: "clarify",
      questions: [
        "Should the opening lid cover enclosed storage, or are you planning a different hinged top?",
      ],
    });
  if (noStorage) {
    intent.storage = false;
    intent.openingLid = false;
  } else if (wantsStorage) intent.storage = true;
  if (noLid) intent.openingLid = false;
  else if (wantsLid) {
    intent.openingLid = true;
    intent.storage = true;
  }
  if (noBack)
    intent.backHeight = 0;
  else {
    const back = namedMeasurement(
      request.prompt,
      "back height|backrest height",
    );
    if (back?.inches !== null && back?.inches !== undefined)
      intent.backHeight = back.inches;
    else if (
      intent.backHeight === 0 &&
      /\b(?:wood(?:en)?|with(?: a)?|add(?: a)?)\s+back\b/.test(text)
    )
      delete intent.backHeight;
  }
  const closet = intent.family === "closet-insert" ? closetMeasurements(request.prompt) : null;
  if (closet) {
    const { envelope, facts } = closet;
    // A model can confuse a bay or rod measurement with the outside envelope.
    if ((facts.leftBayWidth || facts.rightBayWidth || facts.towerWidth) && !namedMeasurement(envelope, "wide|width"))
      delete intent.width;
    if (facts.rodHeight && !namedMeasurement(envelope, "tall|high|height"))
      delete intent.height;
    if (facts.leftBayWidth && !facts.rightBayWidth) delete intent.rightBayWidth;
    if (facts.rightBayWidth && !facts.leftBayWidth) delete intent.leftBayWidth;
    for (const key of Object.keys(facts) as (keyof typeof facts)[]) {
      const value = facts[key]?.inches;
      if (value !== undefined && value !== null) intent[key] = value;
    }
  }
  if (intent.family === "greenhouse" || intent.family === "sauna") {
    const { envelope, facts: { doorWidth, doorHeight } } = doorMeasurements(request.prompt);
    // A requested opening dimension never fills in the structure's overall size.
    if (doorWidth && !namedMeasurement(envelope, "wide|width")) delete intent.width;
    if (doorHeight && !namedMeasurement(envelope, "high|height|tall|eave height")) delete intent.height;
    if (doorWidth?.inches != null) intent.doorWidth = doorWidth.inches;
    if (doorHeight?.inches != null) intent.doorHeight = doorHeight.inches;
  }
  const prepared = prepareIntentEdits(request, intent);
  intent = prepared.intent;
  if (prepared.mode === "clarify") return intentToPlan(request, intent);
  const reducerPrompt =
    prepared.mode === "revise" ? prepared.prompt : request.prompt;
  const family = intent.family === "closet-insert" || intent.family === "chicken-coop"
    ? intent.family.replace("-", " ") : intent.family;
  const additions: string[] = [];
  for (const [key, label] of [
    ["width", "width"],
    ["depth", "depth"],
    ["height", "height"],
    ["returnLength", "return"],
    ["roofRise", "roof rise"],
    ["doorWidth", "door width"],
    ["doorHeight", "door height"],
  ] as const)
    if (intent[key] !== undefined)
      additions.push(`${intent[key]} inches ${label}`);
  if (intent.family === "closet-insert") {
    for (const [key, label] of [
      ["towerWidth", "tower width"],
      ["leftBayWidth", "left hanging bay width"],
      ["rightBayWidth", "right hanging bay width"],
      ["rodHeight", "rod center height"],
    ] as const)
      if (intent[key] !== undefined && !closet?.facts[key])
        additions.push(`${label} ${intent[key]} inches`);
  }
  if (intent.shape === "l") additions.push("L-shaped");
  if (intent.sectionCount !== undefined)
    additions.push(`${intent.sectionCount} sections`);
  if (
    intent.targetSection !== undefined &&
    !/\bsection\s+\d+\b/i.test(request.prompt)
  )
    additions.unshift(`section ${intent.targetSection}`);
  if (intent.storage === true) additions.push("storage");
  if (intent.storage === false) additions.push("no storage");
  if (intent.openingLid === true) additions.push("opening lids");
  if (intent.openingLid === false) additions.push("no opening lids");
  if (intent.backHeight === 0) additions.push("no back");
  else if (prepared.mode === "revise" && intent.backHeight !== undefined)
    additions.push(`${intent.backHeight} inches back height`);
  if (intent.shelfCount !== undefined)
    additions.push(`${intent.shelfCount} shelves`);
  const lead =
    intent.operation === "append"
      ? requestedFamily
        ? "Add "
        : `Add a ${family}. `
      : intent.operation === "create"
        ? requestedFamily
          ? ""
          : `${family}. `
        : "";
  // Structure revisions use the requested measurements directly. Repeating those
  // facts as synthesized clauses can turn the revision into a separate item.
  const structuredRevision = prepared.mode === "revise" &&
    request.previousPlan?.structures.some(({ kind }) => kind === intent.family);
  let plan = localIdeaPlan({
    ...request,
    prompt: structuredRevision ? reducerPrompt : [lead + reducerPrompt, ...additions].join(". "),
  });
  plan = applyIntentEdits(plan, prepared, request);
  if (intent.summary)
    plan.summary = [intent.summary, plan.summary].join(" ").slice(0, 1000);
  const assumptions =
    intent.backHeight === undefined
      ? plan.assumptions
      : plan.assumptions.filter(
          (note) => !/^The optional back panel is a provisional/.test(note),
        );
  if (
    intent.backHeight !== undefined &&
    plan.modules.some((m) => m.kind === "bench" && m.backHeight > 0)
  )
    assumptions.push(
      `Provisional back height: ${intent.backHeight} in above the seat. Verify before cutting.`,
    );
  plan.assumptions = [
    ...new Set([
      ...assumptions,
      "AI-interpreted measurements and features are provisional; review the visible geometry and exact stock before applying.",
    ]),
  ].slice(0, 12);
  plan.questions = [...new Set([...plan.questions, ...intent.questions])].slice(
    0,
    8,
  );
  plan.suggestions = [
    ...new Set([...plan.suggestions, ...intent.suggestions]),
  ].slice(0, 12);
  return finalize(plan);
}

export function intentMessages(request: PlannerRequest, grammar = providerIntentGrammar(request)): PlannerMessage[] {
  const previous = request.previousPlan
    ? {
        modules: request.previousPlan.modules.map(
          ({
            kind,
            name,
            width,
            depth,
            height,
            storage,
            openingLid,
            backHeight,
            levels,
            frameMaterial,
            panelMaterial,
          }) => ({
            kind,
            name,
            width,
            depth,
            height,
            storage,
            openingLid,
            backHeight,
            levels,
            frameMaterial,
            panelMaterial,
          }),
        ),
        structures: request.previousPlan.structures.map(
          ({ kind, parameters }) => ({ kind, parameters }),
        ),
      }
    : null;
  return [
    {
      role: "system",
      content: [
        "Extract DIY design intent as one compact JSON object. Use only the schema fields. Never emit prose, code, individual parts, load or code claims.",
        `Families: ${grammar.familyOptions.join(", ")}. Use casework-shelves for panel bookcases and shelves for framed lumber shelving when those families are available.`,
        ...(grammar.familyOptions.includes("bench") && grammar.familyOptions.includes("workbench")
          ? ["A counter or worktop for standing tasks is a workbench. Benches and banquettes are seating."]
          : []),
        grammar.isEdit
          ? "Use revise for changes or append for new items. Keep the prior family and unspecified values. Set targetSection only for a named or numbered edit."
          : "Use create for a new design.",
        `Set family and operation. Omit unrequested fields. Optional fields: ${grammar.fields.join(", ")}.`,
        "Convert numbers and lengths to inches. Width is the full run including all sections. Bench height is the seat height; L return length is its overall footprint. Greenhouse height is eave height, with roof rise above. Sauna dimensions are clear inside. Closet bay and tower widths are clear openings, and rod height is to its center.",
        "No back means backHeight is 0. Select stock IDs only when explicitly requested. If unclear or unsupported, return family clarify, operation clarify and one short question.",
        `Context: ${JSON.stringify({ workZone: request.workZone ?? null, previousProposal: previous })}`,
      ].join("\n"),
    },
    { role: "user", content: request.prompt },
  ];
}

export async function generateIntentPlan(
  request: PlannerRequest,
  parentSignal?: AbortSignal,
  observer?: OllamaTimingObserver,
  provider: Exclude<PlannerProvider, "built-in"> = "ollama",
) {
  if (provider !== "ollama") {
    const grammar = providerIntentGrammar(request);
    const raw = await generatePlannerJson({
      provider,
      signal: parentSignal,
      messages: intentMessages(request, grammar),
      schema: grammar.format,
    });
    try {
      return wireIntentToPlan(request, raw);
    } catch {
      throw Error(
        "The AI planner returned unsupported fields, sources or design dimensions. Your workspace has not changed.",
      );
    }
  }
  const started = performance.now(),
    timeout = AbortSignal.timeout(ollamaTimeoutMs()),
    signal = parentSignal ? AbortSignal.any([parentSignal, timeout]) : timeout;
  let outcome: OllamaOutcome = "transport-error",
    status: number | null = null,
    body: unknown = null,
    phase: "transport" | "response" | "intent" = "transport";
  try {
    signal.throwIfAborted();
    const grammar = providerIntentGrammar(request);
    const response = await fetch(new URL("/api/chat", process.env.OLLAMA_URL), {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal,
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL ?? defaultOllamaModel,
        stream: false,
        format: grammar.format,
        options: { temperature: 0, seed: 0, num_ctx: 4096, num_predict: 512 },
        messages: intentMessages(request, grammar),
      }),
    });
    status = response.status;
    signal.throwIfAborted();
    if (!response.ok) {
      outcome = "http-error";
      throw Error(
        "The AI planner could not complete the request. Your workspace has not changed.",
      );
    }
    phase = "response";
    try {
      body = await response.json();
    } catch {
      signal.throwIfAborted();
      throw new OllamaResponseError(
        "invalid-response",
        "The AI planner returned unreadable response JSON.",
      );
    }
    signal.throwIfAborted();
    const raw = completedOllamaJson(body);
    phase = "intent";
    const plan = wireIntentToPlan(request, raw);
    signal.throwIfAborted();
    outcome = "success";
    return plan;
  } catch (error) {
    if (signal.aborted) {
      // AbortSignal.any retains the first cause, even if a slow transport only
      // rejects after the other signal has subsequently fired as well.
      outcome =
        signal.reason instanceof Error && signal.reason.name === "TimeoutError"
          ? "timeout"
          : "cancelled";
      throw signal.reason;
    }
    if (error instanceof OllamaResponseError) {
      outcome = error.outcome;
      throw error;
    }
    if (phase === "intent") {
      outcome = "invalid-intent";
      throw Error(
        "The AI planner returned unsupported fields, sources or design dimensions. Your workspace has not changed.",
      );
    }
    if (outcome === "http-error") throw error;
    outcome = phase === "response" ? "invalid-response" : "transport-error";
    throw Error(
      "The AI planner could not return a completed proposal. Your workspace has not changed.",
    );
  } finally {
    if (observer) {
      const receipt = ollamaTimingReceipt(
        outcome,
        performance.now() - started,
        status,
        body,
      );
      try {
        observer(receipt);
      } catch {
        /* Optional diagnostics cannot replace a planning result or failure. */
      }
    }
  }
}
