import { expect, test, type Locator, type Page } from "@playwright/test";

async function activateByTab(page: Page, control: Locator) {
  await expect(control).toBeVisible();
  for (let step = 0; step < 65; step++) {
    if (await control.evaluate((node) => node === document.activeElement)) {
      await page.keyboard.press("Enter");
      return;
    }
    await page.keyboard.press("Tab");
  }
  throw Error("The control was unreachable with Tab.");
}

test("the empty 320px Workshop labels its entries and starts a keyboard design in chat", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const importPlan = page.getByRole("button", { name: "Import a plan", exact: true });
  const chat = page.getByRole("button", { name: "Design in chat", exact: true });
  const shelf = page.getByRole("button", { name: "Start a measured shelf", exact: true });
  await expect(importPlan.getByText("Import a plan", { exact: true })).toBeVisible();
  await expect(chat.getByText("Design in chat", { exact: true })).toBeVisible();
  for (const entry of [importPlan, chat, shelf]) {
    expect(await entry.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight && box.height >= 44;
    })).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await activateByTab(page, importPlan);
  const picker = page.getByRole("dialog", { name: "Import a plan" });
  await expect(picker.getByRole("button", { name: "Choose project files" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(importPlan).toBeFocused();

  const add = page.getByRole("button", { name: "Add", exact: true });
  const addTop = await add.evaluate((node) => node.getBoundingClientRect().top);
  await activateByTab(page, chat);
  expect(await add.evaluate((node) => node.getBoundingClientRect().top)).toBe(addTop);
  const composer = page.getByRole("textbox", { name: "Message workshop chat" });
  await expect(composer).toBeFocused();
  await page.keyboard.insertText("Three-section storage banquette 72 inches wide, 24 inches deep, 18 inches seat height, opening lids and no back");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /^Apply (proposal|reviewed changes)$/ })).toBeVisible();
});
