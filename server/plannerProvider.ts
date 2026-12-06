import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Request } from "express";
import { z } from "zod";
import { plannerProviderSchema, type PlannerProvider } from "../src/plannerConnectionSchema";
import { completedOllamaJson, OllamaResponseError } from "./ollamaResponse";
import { toOllamaSchema } from "./ollamaSchema";
import { ollamaTimeoutMs } from "./ollamaTimeout";
import { jpegDataPrefix, type PlannerImage } from "../src/plannerImages";

export { plannerProviderLabel } from "../src/plannerConnectionSchema";

export const defaultOllamaModel = "qwen2.5:3b";
const openAiEndpoint = "https://api.openai.com/v1";
const loopback = new Set(["127.0.0.1", "::1", "[::1]", "localhost"]);
const codexExecutable = () => process.env.YARDWORK_CODEX_BIN ?? "codex";
export const codexEnabled = () => process.env.YARDWORK_CODEX_ENABLED === "1";
const environmentKey = () => process.env.OPENAI_API_KEY?.trim() || undefined;
class PlannerProviderError extends Error {}
let sessionKey: string | undefined;

export const openAiModel = () => process.env.YARDWORK_OPENAI_MODEL ?? "gpt-5-mini";

export function defaultPlannerProvider(): PlannerProvider {
  const explicit = plannerProviderSchema.safeParse(process.env.YARDWORK_AI_PROVIDER);
  return explicit.success ? explicit.data : process.env.OLLAMA_URL ? "ollama" : "built-in";
}

export function plannerProviderForRequest(req: Request): PlannerProvider {
  const requested = plannerProviderSchema.safeParse(req.headers?.["x-yardwork-planner"]);
  return requested.success ? requested.data : defaultPlannerProvider();
}

function localSettingsRequest(req: Request) {
  if (!loopback.has(process.env.HOST ?? "127.0.0.1")) return false;
  const peer = req.socket.remoteAddress?.replace(/^::ffff:/, "") ?? "";
  if (!loopback.has(peer)) return false;
  try {
    return loopback.has(new URL(`http://${req.headers.host ?? ""}`).hostname);
  } catch {
    return false;
  }
}

export function plannerSettings(req: Request) {
  const canSetOpenAiKey = localSettingsRequest(req);
  return {
    defaultProvider: defaultPlannerProvider(),
    canSetOpenAiKey,
    hasEnvironmentKey: !!environmentKey(),
    hasSessionKey: canSetOpenAiKey && !!sessionKey,
  };
}

export const openAiKeyInput = z.strictObject({
  key: z.string().trim().regex(/^sk-[\x21-\x7e]{10,397}$/, "Enter an OpenAI API key.").nullable(),
});

export function setPlannerSessionKey(req: Request, key: string | null) {
  if (!localSettingsRequest(req)) return false;
  sessionKey = key ?? undefined;
  return true;
}

export function hasOpenAiKey() {
  return !!(sessionKey ?? environmentKey());
}

async function openAiRequest(endpoint: string, init: RequestInit) {
  const key = sessionKey ?? environmentKey();
  if (!key) throw new PlannerProviderError("The AI planner needs an OpenAI API key. Add one in the AI settings.");
  return fetch(openAiEndpoint + endpoint, {
    ...init,
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    redirect: "error",
  });
}

export async function checkOpenAiModel(signal: AbortSignal) {
  const response = await openAiRequest(`/models/${encodeURIComponent(openAiModel())}`, { signal });
  void response.body?.cancel().catch(() => {});
  return response.ok;
}

const localCodexOptions = [
  "--ignore-user-config",
  "--disable", "apps",
  "--disable", "plugins",
  "--disable", "remote_plugin",
  "--disable", "hooks",
  "--disable", "shell_tool",
  "--disable", "unified_exec",
  "--disable", "computer_use",
  "--disable", "browser_use",
  "--disable", "in_app_browser",
  "--disable", "image_generation",
  "--disable", "multi_agent",
  "--disable", "memories",
  "--disable", "goals",
  "-c", 'web_search="disabled"',
  "-c", "mcp_servers={}",
  "-c", "project_doc_max_bytes=0",
  "-c", 'developer_instructions="Return only the requested Yardwork proposal as JSON. Do not use tools or interact with the machine."',
];

function codexEnvironment() {
  const allowed = ["HOME", "USERPROFILE", "PATH", "CODEX_HOME", "APPDATA", "LOCALAPPDATA", "SystemRoot", "LANG", "LC_ALL", "TMPDIR", "TMP", "TEMP"];
  return Object.fromEntries(allowed.map((name) => [name, process.env[name]]));
}

function codexRun(args: string[], signal: AbortSignal, input?: string, cwd?: string) {
  return new Promise<string>((resolve, reject) => {
    const process = execFile(codexExecutable(), args, {
      signal,
      cwd,
      env: codexEnvironment(),
      maxBuffer: 1024 * 1024,
      killSignal: "SIGKILL",
      windowsHide: true,
    }, (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
    process.stdin?.on("error", () => {});
    process.stdin?.end(input);
  });
}

export async function checkCodexLogin(signal: AbortSignal) {
  if (!codexEnabled()) return false;
  await codexRun(["login", "status"], signal, undefined, tmpdir());
  return true;
}

const completionError = "The AI planner could not return a completed JSON proposal. Your workspace has not changed.";

function jsonObject(text: string): unknown {
  const payload: unknown = JSON.parse(text);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw Error(completionError);
  return payload;
}

async function openAiJson(messages: PlannerMessage[], schema: object, signal: AbortSignal, maxTokens: number, images: readonly PlannerImage[]) {
  const input = schemaMessages(messages, schema).map((message) =>
    message.role === "user" && images.length ? {
      role: message.role,
      content: [{ type: "input_text", text: message.content },
        ...images.map(({ dataUrl }) => ({ type: "input_image", image_url: dataUrl, detail: "high" }))],
    } : message);
  const response = await openAiRequest("/responses", {
    method: "POST",
    signal,
    body: JSON.stringify({
      model: openAiModel(),
      input,
      text: { format: { type: "json_object" } },
      store: false,
      max_output_tokens: Math.max(maxTokens, 2048),
    }),
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new PlannerProviderError("The OpenAI API rejected the request. Check the AI planner connection and available quota.");
  }
  const body = z.object({
    status: z.literal("completed"),
    output: z.array(z.object({
      type: z.string(),
      role: z.string().optional(),
      status: z.string().optional(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
    })),
  }).parse(await response.json());
  const output = body.output.filter(({ type }) => type !== "reasoning");
  if (
    output.length !== 1 || output[0].type !== "message" || output[0].role !== "assistant" ||
    output[0].status !== "completed" || output[0].content?.length !== 1 ||
    output[0].content[0].type !== "output_text" || !output[0].content[0].text
  ) throw Error(completionError);
  return jsonObject(output[0].content[0].text);
}

function schemaMessages(messages: PlannerMessage[], schema: object): PlannerMessage[] {
  return [
    ...messages.filter(({ role }) => role === "system"),
    { role: "system", content: `Return only one JSON object matching this schema: ${JSON.stringify(schema)}` },
    ...messages.filter(({ role }) => role !== "system"),
  ];
}

async function codexJson(messages: PlannerMessage[], schema: object, signal: AbortSignal, images: readonly PlannerImage[]) {
  if (!codexEnabled()) throw new PlannerProviderError("The AI planner needs Codex enabled on the Yardwork server.");
  const directory = await mkdtemp(path.join(tmpdir(), "yardwork-codex-"));
  try {
    signal.throwIfAborted();
    const imageArgs: string[] = [];
    for (const [index, { dataUrl }] of images.entries()) {
      const filename = path.join(directory, `reference-${index + 1}.jpg`);
      await writeFile(filename, Buffer.from(dataUrl.slice(jpegDataPrefix.length), "base64"), { mode: 0o600, signal });
      imageArgs.push("--image", filename);
    }
    const model = process.env.YARDWORK_CODEX_MODEL;
    const args = [
      "--ask-for-approval", "never", "exec", ...localCodexOptions,
      "--sandbox", "read-only", "--ephemeral", "--skip-git-repo-check", "--json",
      ...(model ? ["--model", model] : []), ...imageArgs, "--", "-",
    ];
    const stdout = await codexRun(args, signal, JSON.stringify(schemaMessages(messages, schema)), directory);
    const events = stdout.trim().split("\n").map((line) => JSON.parse(line));
    if (
      events.at(-1)?.type !== "turn.completed" ||
      events.some((event) => event.type === "error" || event.type === "turn.failed" ||
        (event.type?.startsWith("item.") && !["reasoning", "agent_message"].includes(event.item?.type)))
    ) throw Error(completionError);
    const answers = events.filter((event) => event.type === "item.completed" && event.item?.type === "agent_message");
    if (answers.length !== 1 || typeof answers[0].item.text !== "string") throw Error(completionError);
    return jsonObject(answers[0].item.text);
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

export type PlannerMessage = { role: "system" | "user"; content: string };
export async function generatePlannerJson({
  provider, messages, schema, signal: parentSignal, contextTokens = 4096, maxTokens = 512, images = [],
}: {
  provider: Exclude<PlannerProvider, "built-in">;
  messages: PlannerMessage[];
  schema: Record<string, unknown>;
  signal?: AbortSignal;
  contextTokens?: number;
  maxTokens?: number;
  images?: readonly PlannerImage[];
}): Promise<unknown> {
  const timeout = AbortSignal.timeout(ollamaTimeoutMs());
  const signal = parentSignal ? AbortSignal.any([parentSignal, timeout]) : timeout;
  try {
    signal.throwIfAborted();
    const raw = provider === "ollama" ? await ollamaJson(messages, schema, signal, contextTokens, maxTokens, images)
      : provider === "openai" ? await openAiJson(messages, schema, signal, maxTokens, images)
      : await codexJson(messages, schema, signal, images);
    signal.throwIfAborted();
    return raw;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof PlannerProviderError || error instanceof OllamaResponseError) throw error;
    throw Error(completionError);
  }
}

async function ollamaJson(messages: PlannerMessage[], schema: Record<string, unknown>, signal: AbortSignal, contextTokens: number, maxTokens: number, images: readonly PlannerImage[]) {
  if (!process.env.OLLAMA_URL) throw new PlannerProviderError("The AI planner needs an Ollama server URL.");
  const model = process.env.OLLAMA_MODEL ?? defaultOllamaModel;
  if (images.length) {
    const info = await fetch(new URL("/api/show", process.env.OLLAMA_URL), {
      method: "POST", headers: { "content-type": "application/json" }, signal,
      body: JSON.stringify({ model }),
    });
    const capabilities = info.ok ? z.object({ capabilities: z.array(z.string()) }).safeParse(await info.json()) : null;
    if (!capabilities?.success || !capabilities.data.capabilities.includes("vision"))
      throw new PlannerProviderError("This Ollama model can’t read images. Choose a vision model, Codex, or OpenAI.");
  }
  const response = await fetch(new URL("/api/chat", process.env.OLLAMA_URL), {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify({
      model,
      stream: false,
      format: toOllamaSchema(schema),
      options: { temperature: 0, seed: 0, num_ctx: contextTokens, num_predict: maxTokens },
      messages: messages.map((message) => message.role === "user" && images.length
        ? { ...message, images: images.map(({ dataUrl }) => dataUrl.slice(jpegDataPrefix.length)) }
        : message),
    }),
  });
  if (!response.ok) throw new PlannerProviderError("The AI planner could not complete the request. Your workspace has not changed.");
  return completedOllamaJson(await response.json());
}
