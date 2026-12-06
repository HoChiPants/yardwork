import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Request } from "express";
import { generatePlannerJson, plannerProviderForRequest, plannerSettings, setPlannerSessionKey } from "../server/plannerProvider";
import { plannerConnectionStatus } from "../server/plannerConnection";

const proposal = { family: "bench", operation: "create", width: 60 };
const messages = [{ role: "user", content: "Plan a 60 inch bench." }] as const;
const schema = { type: "object", properties: { width: { type: "number" } } };
const loopbackRequest = {
  headers: { host: "localhost:4173", "x-yardwork-planner": "openai" },
  socket: { remoteAddress: "127.0.0.1" },
} as unknown as Request;

test("the selected OpenAI provider uses the server key and rejects incomplete responses", async () => {
  const originalFetch = globalThis.fetch;
  const original = { ...process.env };
  const secret = "sk-fixture-test-key-not-real";
  let completed = true;
  try {
    delete process.env.OPENAI_API_KEY;
    delete process.env.HOST;
    delete process.env.OLLAMA_URL;
    delete process.env.YARDWORK_AI_PROVIDER;
    delete process.env.YARDWORK_OPENAI_MODEL;
    const external = { ...loopbackRequest, headers: { host: "example.test" } } as Request;
    assert.equal(plannerProviderForRequest(loopbackRequest), "openai");
    assert.equal(plannerProviderForRequest({} as Request), "built-in");
    assert.equal(setPlannerSessionKey(external, secret), false);
    assert.equal(setPlannerSessionKey(loopbackRequest, secret), true);
    const settings = plannerSettings(loopbackRequest);
    assert.equal(settings.hasSessionKey, true);
    assert.ok(!JSON.stringify(settings).includes(secret));
    globalThis.fetch = async (url, init) => {
      assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${secret}`);
      assert.equal(init?.redirect, "error");
      if (url === "https://api.openai.com/v1/models/gpt-5-mini") {
        assert.equal(init?.body, undefined);
        return new Response("{}");
      }
      assert.equal(url, "https://api.openai.com/v1/responses");
      const body = JSON.parse(String(init?.body));
      assert.equal(body.store, false);
      assert.equal(body.text.format.type, "json_object");
      assert.ok(body.input.some((message: { role: string; content: string }) =>
        message.role === "system" && message.content.includes(JSON.stringify(schema))));
      assert.deepEqual(body.input.at(-1), messages[0]);
      return Response.json({
        status: completed ? "completed" : "incomplete",
        output: [{ type: "message", status: "completed", role: "assistant",
          content: [{ type: "output_text", text: JSON.stringify(proposal) }] }],
      });
    };
    const options = { provider: "openai" as const, messages: [...messages], schema };
    assert.deepEqual(await plannerConnectionStatus(new AbortController().signal, "openai"), {
      state: "ready", provider: "openai", model: "gpt-5-mini",
    });
    assert.deepEqual(await generatePlannerJson(options), proposal);
    completed = false;
    await assert.rejects(() => generatePlannerJson(options), /could not return a completed JSON proposal/);
    assert.equal(setPlannerSessionKey(loopbackRequest, null), true);
    await assert.rejects(() => generatePlannerJson(options), /needs an OpenAI API key/);
  } finally {
    globalThis.fetch = originalFetch;
    setPlannerSessionKey(loopbackRequest, null);
    for (const name of ["OPENAI_API_KEY", "YARDWORK_OPENAI_MODEL", "HOST", "OLLAMA_URL", "YARDWORK_AI_PROVIDER"]) {
      if (original[name] === undefined) delete process.env[name];
      else process.env[name] = original[name];
    }
  }
});

test("Codex uses the signed-in CLI with isolated JSON proposal sessions", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "yardwork-codex-test-"));
  const binary = path.join(directory, "codex-fixture");
  const original = { ...process.env };
  try {
    await writeFile(binary, `#!/usr/bin/env node
const assert = require("node:assert/strict");
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args[0] === "login") {
  assert.deepEqual(args, ["login", "status"]);
  process.exit(0);
}
assert.ok(process.cwd().includes("yardwork-codex-"));
assert.equal(process.env.OPENAI_API_KEY, undefined);
for (const flag of ["--ignore-user-config", "--ephemeral", "--json", "read-only", "never", "mcp_servers={}", "shell_tool"]) {
  assert.ok(args.includes(flag), flag);
}
const payload = JSON.parse(fs.readFileSync(0, "utf8"));
const tool = payload.some((message) => message.content === "Emit a tool event.");
console.log(JSON.stringify({ type: "item.completed", item: tool
  ? { type: "command_execution" }
  : { type: "agent_message", text: JSON.stringify(${JSON.stringify(proposal)}) } }));
console.log(JSON.stringify({ type: "turn.completed" }));
`, { mode: 0o700 });
    process.env.YARDWORK_CODEX_BIN = binary;
    process.env.YARDWORK_CODEX_ENABLED = "1";
    process.env.OPENAI_API_KEY = "sk-fixture-test-key-not-real";
    assert.deepEqual(await plannerConnectionStatus(new AbortController().signal, "codex"), {
      state: "ready", provider: "codex", model: undefined,
    });
    const options = { provider: "codex" as const, messages: [...messages], schema };
    assert.deepEqual(await generatePlannerJson(options), proposal);
    await assert.rejects(
      () => generatePlannerJson({ ...options, messages: [{ role: "user", content: "Emit a tool event." }] }),
      /could not return a completed JSON proposal/,
    );
  } finally {
    for (const name of ["OPENAI_API_KEY", "YARDWORK_CODEX_BIN", "YARDWORK_CODEX_ENABLED"]) {
      if (original[name] === undefined) delete process.env[name];
      else process.env[name] = original[name];
    }
    await rm(directory, { force: true, recursive: true });
  }
});
