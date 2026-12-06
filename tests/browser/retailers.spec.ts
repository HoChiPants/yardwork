import { expect, test } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { blank, part } from "../../src/model";

test("a saved Lowe's project retains its retailer and can switch to Home Depot", async ({ page }) => {
  const project = blank("Saved workshop");
  project.retailer = "lowes";
  project.store = "101";
  project.pieces = [part("Cut stud", "stud", [1.5, 36, 3.5], [12, 18, 12], project.steps[0].id, "Workshop")];

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Import a plan", exact: true }).click();
  await page.getByRole("dialog").locator("input[type=file]").first().setInputFiles({
    name: "previous-workshop.yardwork.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => page.evaluate((key) => {
    const draft = localStorage.getItem(key);
    const saved = draft && JSON.parse(draft).project;
    return saved && { retailer: saved.retailer, store: saved.store, pieces: saved.pieces.length };
  }, CURRENT_DRAFT_KEY)).toEqual({ retailer: "lowes", store: "101", pieces: 1 });

  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "List", exact: true }).click();
  await inspector.getByRole("button", { name: "Shopping checklist" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("list", { name: "Lowe's shopping checklist" })).toBeVisible();
  await dialog.getByLabel("Shopping retailer").selectOption("home-depot");
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await inspector.getByText("Cut lists, pricing and shopping", { exact: true }).click();
  await inspector.getByRole("button", { name: "Prepare Home Depot list", exact: true }).click();
  await expect(page.getByRole("dialog").getByText(/Lowe.s/i)).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Home Depot purchase review" })).toBeVisible();
});
