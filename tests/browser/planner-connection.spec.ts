import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
});

test("workshop chat falls back to the local planner when the selected model is unavailable", async ({ page }) => {
  const remotePlans: string[] = [];
  await page.route("**/api/planner", (route) => {
    remotePlans.push(route.request().postDataJSON().prompt);
    return route.fulfill({ status: 502, json: { error: "Model unavailable." } });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const idea = "A 60 inch wide storage banquette with a lift-up lid";
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(idea);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/used Yardwork’s local planner/)).toBeVisible();
  await expect(chat.getByRole("button", { name: "Apply proposal" })).toBeEnabled();
  await expect(chat.getByRole("combobox")).toHaveCount(0);
  expect(remotePlans).toEqual([idea]);
});

test("wall and floor templates remain available when the local model is unreachable", async ({ page }) => {
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { ok: true, ai: "ollama", catalog: false } }));
  await page.route("**/api/planner/connection", (route) =>
    route.fulfill({ json: { state: "unreachable", model: "qwen2.5:3b" } }));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Assemblies", exact: true }).click();
  await page.getByRole("button", { name: /Framed wall.*Configure wall/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".planner-connection").getByRole("status")).toContainText("Couldn’t check Ollama");
  const request = page.waitForRequest((request) =>
    new URL(request.url()).pathname === "/api/assistant" && request.method() === "POST");
  await dialog.getByRole("button", { name: "Use built-in template", exact: true }).click();
  expect((await request).postDataJSON().builtIn).toBe(true);
  await expect(dialog.getByText(/Local command parser · Review the dimensioned template/)).toBeVisible();
});

test("project settings remember the provider and clear the API key input", async ({ page }) => {
  let hasSessionKey = false;
  const key = "sk-test-key-browser-fixture";
  await page.route("**/api/planner/settings", (route) => {
    if (route.request().method() === "PUT") {
      const payload = route.request().postDataJSON();
      expect(payload.key).toBe(hasSessionKey ? null : key);
      hasSessionKey = !!payload.key;
    }
    return route.fulfill({
      json: { defaultProvider: "built-in", canSetOpenAiKey: true, hasEnvironmentKey: false, hasSessionKey },
    });
  });
  await page.route("**/api/planner/connection", (route) => {
    const provider = route.request().headers()["x-yardwork-planner"];
    return route.fulfill({
      json: provider === "openai"
        ? { state: hasSessionKey ? "ready" : "not-configured", provider, model: "gpt-5-mini" }
        : { state: "built-in" },
    });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const open = () => page.getByRole("button", { name: "Project settings", exact: true }).first().click();
  await open();
  const form = page.getByRole("dialog").locator(".planner-connection");
  const provider = form.getByRole("combobox", { name: "AI provider" });
  const field = form.getByLabel("OpenAI API key");
  await provider.selectOption("openai");
  await expect(form.getByRole("status")).toContainText("Enter an OpenAI API key");
  await field.fill(key);
  await form.getByRole("button", { name: "Set API key" }).click();
  await expect(field).toBeEmpty();
  await expect(form.getByRole("status")).toHaveText("OpenAI API · gpt-5-mini is available.");
  expect(await page.evaluate((value) => JSON.stringify(localStorage).includes(value), key)).toBe(false);
  await page.reload({ waitUntil: "domcontentloaded" });
  await open();
  await expect(provider).toHaveValue("openai");
  await form.getByRole("button", { name: "Clear session key" }).click();
  await expect(form.getByRole("status")).toContainText("Enter an OpenAI API key");
});
