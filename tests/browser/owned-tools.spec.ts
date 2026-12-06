import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { workshopToolsKey } from "../../src/workshopTools";

test("workshop tools carry from settings into proposals, guides and new projects", async ({ page }) => {
  // Seed the storage format used by the existing operation checkboxes.
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(["measure", "old-capability"]));
  }, workshopToolsKey);
  await page.route("**/api/planner", (route) => route.abort());
  await page.goto("/");

  const settings = page.getByRole("button", { name: "Project settings", exact: true }).first();
  const owned = page.getByRole("dialog", { name: "Tools you own" });
  async function openOwnedTools() {
    await settings.click();
    await page.getByRole("button", { name: "Tools you own", exact: true }).click();
  }
  await openOwnedTools();
  await owned.getByText("Operations with an unnamed tool", { exact: true }).click();
  await expect(owned.getByText("Measure and mark dimensions", { exact: true })).toBeVisible();
  await owned.getByLabel("Tool type").selectOption("Circular saw");
  await owned.getByLabel("Tool name").fill("My circular saw");
  await owned.getByRole("button", { name: "Add tool", exact: true }).click();
  await expect(owned.getByRole("list", { name: "Saved tools" })).toContainText("My circular saw");
  await owned.getByRole("button", { name: "Done", exact: true }).click();

  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  async function send(text: string) {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(text);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  }
  await send("Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in. Bin width 16 in, bin depth 12 in, bin height 12 in, bin clearance 1 in.");
  await expect(chat.getByText(/Your workshop has tools for [1-9]\d* of \d+ required operations/)).toBeVisible();
  await send("What tools do I need?");
  await expect(chat.getByText(/Cut stock to length · My circular saw on hand/)).toBeVisible();
  await expect(chat.getByText(/Measure and mark dimensions · Tool on hand/)).toBeVisible();
  await expect(chat.getByText(/no owned tool recorded/)).toBeVisible();

  const inspector = page.locator("#workshop-inspector");
  await inspector.getByRole("button", { name: "Tools", exact: true }).click();
  await expect(inspector.getByRole("heading", { name: "Tools for this proposal" })).toBeVisible();
  const crosscut = inspector.locator(".workshop-tool").filter({ hasText: "Cut stock to length" });
  await crosscut.locator("summary").click();
  await expect(crosscut.getByText("My circular saw on hand.")).toBeVisible();
  await chat.getByRole("button", { name: /^(Apply proposal|Apply reviewed changes)$/ }).click();
  await expect(page.locator(".print-guide")).toContainText("My circular saw on hand");

  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: /^Build guide/ }).click();
  expect(await readFile((await (await download).path())!, "utf8")).toContain("My circular saw on hand.");
  await page.reload();
  await openOwnedTools();
  await owned.getByRole("button", { name: "Edit My circular saw", exact: true }).click();
  await owned.getByLabel("Tool name").fill("Cordless circular saw");
  await owned.getByRole("button", { name: "Save tool", exact: true }).click();
  await owned.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator(".print-guide")).toContainText("Cordless circular saw on hand");

  await page.getByRole("button", { name: "Open project", exact: true }).click();
  await page.getByRole("dialog", { name: "Projects" }).getByRole("button", { name: "New project", exact: true }).click();
  await openOwnedTools();
  await expect(owned.getByRole("list", { name: "Saved tools" })).toContainText("Cordless circular saw");
  await owned.getByRole("button", { name: "Remove Cordless circular saw", exact: true }).click();
  await expect(owned.getByRole("list", { name: "Saved tools" })).toHaveCount(0);
});
