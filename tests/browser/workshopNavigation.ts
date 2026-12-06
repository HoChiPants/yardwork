import type { Page } from "@playwright/test";

export async function openAssemblies(page: Page) {
  const showInspector = page.getByRole("button", { name: "Show inspector", exact: true });
  if (await showInspector.isVisible()) await showInspector.click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Tools", exact: true }).click();
  const manage = inspector.getByRole("button", { name: "Manage assemblies", exact: true });
  if (!await manage.isVisible()) await inspector.getByText("Workspace tools", { exact: true }).click();
  await manage.click();
}
