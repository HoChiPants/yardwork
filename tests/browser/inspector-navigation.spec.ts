import { expect, test, type Locator, type Page } from "@playwright/test";

function button(root: Page | Locator, name: string) {
  return root.getByRole("button", { name, exact: true });
}

async function enter(page: Page, control: Locator) {
  await control.focus();
  await page.keyboard.press("Enter");
}

async function expectNoPageOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
}

test("the phone inspector keeps focus through nested dialogs and a return from the canvas", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await button(page, "Start a measured shelf").click();
  await button(page, "Preview shelf").click();
  await page.getByRole("button", { name: /^Apply (proposal|reviewed changes)$/ }).click();

  const launcher = page.locator("[data-inspector-launcher]");
  const inspector = page.locator("#workshop-inspector");
  await enter(page, launcher);
  await expect(button(inspector, "Checks")).toBeFocused();
  await expect(button(inspector, "Checks")).toHaveAttribute("aria-pressed", "true");
  const expand = button(inspector, "Expand inspector");
  await enter(page, expand);
  await expect(button(inspector, "Back to workspace")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(expand).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(inspector).toBeHidden();
  await expect(launcher).toBeFocused();

  const fit = button(page, "Fit & assembly");
  const back = button(inspector, "Back to workspace");
  await enter(page, fit);
  await expect(back).toBeFocused();
  await enter(page, button(inspector, "List"));
  const shop = button(inspector, "Shopping checklist");
  await enter(page, shop);
  const shopping = page.getByRole("dialog", { name: "Shopping checklist" });
  await expect(shopping).toBeVisible();
  await expect(inspector).toHaveAttribute("data-inspector-focused", "true");
  await expect(button(shopping, "Close dialog")).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await shopping.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  await expectNoPageOverflow(page);
  await page.keyboard.press("Escape");
  await expect(shopping).toBeHidden();
  await expect(button(inspector, "List")).toHaveAttribute("aria-pressed", "true");
  await expect(shop).toBeFocused();

  await enter(page, button(inspector, "Guide"));
  const read = button(inspector, "Read booklet");
  await enter(page, read);
  const booklet = page.getByRole("dialog", { name: "Build booklet" });
  await expect(booklet).toBeVisible();
  await expect.poll(() => booklet.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(booklet).toBeHidden();
  await expect(read).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(inspector).toBeHidden();
  await expect(fit).toBeFocused();

  await page.keyboard.press("Enter");
  await enter(page, button(inspector, "Fixture rough-in").first());
  const fixture = page.getByRole("dialog", { name: "Fixture rough-in" });
  await expect(fixture).toBeVisible();
  await expect(inspector).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(fixture).toBeHidden();
  const resume = button(page, "Return to inspector");
  await expect(resume).toBeVisible();
  await enter(page, resume);
  await expect(back).toBeFocused();
  await expect(button(inspector, "Checks")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(inspector).toBeHidden();
  await expect(fit).toBeFocused();
  await expectNoPageOverflow(page);
});
