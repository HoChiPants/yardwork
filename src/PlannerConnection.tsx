import { useEffect, useState, useSyncExternalStore } from "react";
import { z } from "zod";
import {
  plannerConnectionSchema, plannerProviderLabel, plannerProviderSchema, plannerSettingsSchema,
  type PlannerConnectionStatus,
} from "./plannerConnectionSchema";
import { plannerPreference, savePlannerPreference, subscribePlannerPreference } from "./plannerPreference";
import { browserWorkshop, workshopRequest } from "./workshopTransport";
import "./PlannerConnection.css";

type Status = PlannerConnectionStatus | { state: "checking" | "failed" };

function statusMessage(status: Status) {
  switch (status.state) {
    case "checking": return "Checking AI provider…";
    case "installed": return `Ollama · ${status.model} is installed.`;
    case "missing-model": return `Install ${status.model} in Ollama, then check again.`;
    case "unreachable": return "Couldn’t check Ollama. Check that the local service is running.";
    case "failed": return "Couldn’t check the AI provider. Try again.";
    case "built-in": return "Built-in planning presets.";
    case "ready":
      return status.provider === "codex" ? "Codex CLI is signed in." : `OpenAI API · ${status.model} is available.`;
    case "provider-unavailable":
      return status.provider === "codex"
        ? "Couldn’t check Codex. Run codex login on the Yardwork machine."
        : "OpenAI API couldn’t verify the key and model. Check the credentials and model access.";
    case "not-configured":
      switch (status.provider) {
        case "ollama": return "Set OLLAMA_URL and OLLAMA_MODEL on the Yardwork server.";
        case "codex": return "Run codex login and start Yardwork with YARDWORK_CODEX_ENABLED=1.";
        case "openai": return "Enter an OpenAI API key or set OPENAI_API_KEY on the Yardwork server.";
      }
  }
}

export function PlannerConnection({ onUnavailableChange, settings = true }: {
  onUnavailableChange?: (unavailable: boolean) => void;
  settings?: boolean;
}) {
  const preference = useSyncExternalStore(subscribePlannerPreference, plannerPreference, () => null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<Status>({ state: "checking" });
  const [configuration, setConfiguration] = useState<z.infer<typeof plannerSettingsSchema> | null>(null);
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [keyError, setKeyError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    if (settings && !browserWorkshop) void (async () => {
      try {
        const response = await workshopRequest("/api/planner/settings", { signal: controller.signal });
        if (!response.ok) return;
        const result = plannerSettingsSchema.parse(await response.json());
        if (!controller.signal.aborted) setConfiguration(result);
      } catch {
        /* Connection status remains available independently of configuration. */
      }
    })();
    return () => controller.abort();
  }, [settings, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus({ state: "checking" });
    async function check() {
      try {
        const response = await workshopRequest("/api/planner/connection", {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw Error("Connection status unavailable.");
        const result = plannerConnectionSchema.parse(await response.json());
        if (!controller.signal.aborted) {
          setStatus(result);
          onUnavailableChange?.(["missing-model", "unreachable", "not-configured", "provider-unavailable"].includes(result.state));
        }
      } catch {
        if (!controller.signal.aborted) {
          setStatus({ state: "failed" });
          onUnavailableChange?.(true);
        }
      }
    }
    void check();
    return () => controller.abort();
  }, [attempt, onUnavailableChange, preference]);

  async function updateApiKey(next: string | null) {
    setSaving(true);
    setKeyError("");
    try {
      const response = await workshopRequest("/api/planner/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: next }),
      });
      if (!response.ok) throw Error("Couldn’t update the API key. Check that it is valid and Yardwork is open on localhost.");
      setConfiguration(plannerSettingsSchema.parse(await response.json()));
      setAttempt((value) => value + 1);
    } catch (error) {
      setKeyError(error instanceof Error ? error.message : "Couldn’t update the API key.");
    } finally {
      setKey("");
      setSaving(false);
    }
  }

  const provider = preference ?? configuration?.defaultProvider;
  return <div className="planner-connection">
    {settings && !browserWorkshop && <label className="field">
      AI provider
      <select value={preference ?? ""} onChange={(event) => {
        const value = plannerProviderSchema.safeParse(event.target.value);
        savePlannerPreference(value.success ? value.data : null);
      }}>
        <option value="">Server default{configuration ? ` (${plannerProviderLabel(configuration.defaultProvider)})` : ""}</option>
        {plannerProviderSchema.options.map((option) => <option key={option} value={option}>{plannerProviderLabel(option)}</option>)}
      </select>
    </label>}
    <span role="status">{statusMessage(status)}</span>
    {!browserWorkshop && <button type="button" className="text-button" disabled={status.state === "checking"} onClick={() => {
      setStatus({ state: "checking" });
      setAttempt((value) => value + 1);
    }}>Check model again</button>}
    {settings && provider === "openai" && configuration?.canSetOpenAiKey && <div className="planner-api-key">
      <label className="field">
        OpenAI API key
        <input type="password" placeholder={configuration.hasSessionKey || configuration.hasEnvironmentKey ? "API key configured" : "sk-…"}
          autoComplete="off" spellCheck={false} value={key}
          onChange={(event) => setKey(event.target.value)} disabled={saving} />
      </label>
      <p className="small-note">The key is kept on the Yardwork server until it restarts. Set OPENAI_API_KEY on the server to keep it across restarts.</p>
      <button type="button" className="text-button" disabled={saving || !key.trim()} onClick={() => void updateApiKey(key)}>Set API key</button>
      {configuration.hasSessionKey && <button type="button" className="text-button" disabled={saving} onClick={() => void updateApiKey(null)}>Clear session key</button>}
      {keyError && <p role="alert">{keyError}</p>}
    </div>}
  </div>;
}
