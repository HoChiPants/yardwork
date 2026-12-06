import { z } from "zod";

export const plannerProviderSchema = z.enum(["built-in", "ollama", "openai", "codex"]);
export type PlannerProvider = z.infer<typeof plannerProviderSchema>;

export const plannerProviderLabel = (provider: PlannerProvider) => ({
  "built-in": "Built-in presets",
  ollama: "Ollama",
  openai: "OpenAI API",
  codex: "Codex CLI",
})[provider];

export const plannerConnectionSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("built-in") }),
  z.strictObject({
    state: z.enum(["installed", "missing-model", "unreachable"]),
    model: z.string().min(1).max(128),
  }),
  z.strictObject({
    state: z.enum(["ready", "not-configured", "provider-unavailable"]),
    provider: z.enum(["ollama", "openai", "codex"]),
    model: z.string().min(1).max(128).optional(),
  }),
]);

export type PlannerConnectionStatus = z.infer<typeof plannerConnectionSchema>;

export const plannerSettingsSchema = z.strictObject({
  defaultProvider: plannerProviderSchema,
  canSetOpenAiKey: z.boolean(),
  hasEnvironmentKey: z.boolean(),
  hasSessionKey: z.boolean(),
});
