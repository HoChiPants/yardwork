import { z } from "zod";
import type { PlannerConnectionStatus, PlannerProvider } from "../src/plannerConnectionSchema";
import {
  checkCodexLogin, checkOpenAiModel, codexEnabled, defaultOllamaModel, defaultPlannerProvider,
  hasOpenAiKey, openAiModel,
} from "./plannerProvider";

const modelsSchema = z.object({
  models: z.array(z.object({ name: z.string().optional(), model: z.string().optional() })),
});

function modelTag(name: string) {
  const tag = name.slice(name.lastIndexOf("/") + 1).includes(":") ? name : `${name}:latest`;
  return tag.toLowerCase().replace(/^registry\.ollama\.ai\//, "").replace(/^library\//, "");
}

function publicModel(model: string) {
  return /^[\w./:-]{1,128}$/.test(model) && !model.startsWith("sk-") ? model : "Configured model";
}

export async function plannerConnectionStatus(
  signal: AbortSignal,
  provider: PlannerProvider = defaultPlannerProvider(),
): Promise<PlannerConnectionStatus> {
  if (provider === "built-in") return { state: "built-in" };
  const probe = AbortSignal.any([signal, AbortSignal.timeout(2500)]);
  if (provider === "openai" || provider === "codex") {
    const model = provider === "openai" ? publicModel(openAiModel()) : undefined;
    const configured = provider === "openai" ? hasOpenAiKey() : codexEnabled();
    if (!configured) return { state: "not-configured", provider, model };
    try {
      const ready = provider === "openai" ? await checkOpenAiModel(probe) : await checkCodexLogin(probe);
      return { state: ready ? "ready" : "provider-unavailable", provider, model };
    } catch {
      return { state: "provider-unavailable", provider, model };
    }
  }
  const host = process.env.OLLAMA_URL;
  if (!host) return { state: "not-configured", provider };
  const configuredModel = process.env.OLLAMA_MODEL ?? defaultOllamaModel;
  const model = publicModel(configuredModel);
  try {
    const response = await fetch(new URL("/api/tags", host), {
      signal: probe,
      redirect: "error",
    });
    if (!response.ok) return { state: "unreachable", model };
    const { models } = modelsSchema.parse(await response.json());
    const modelName = modelTag(configuredModel);
    const installed = models.some(({ name, model }) =>
      [name, model].some((listed) => listed && modelTag(listed) === modelName));
    return { state: installed ? "installed" : "missing-model", model };
  } catch {
    return { state: "unreachable", model };
  }
}
