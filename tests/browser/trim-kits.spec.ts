import { expect, test } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { blank, part } from "../../src/model";

test("preview trim before and after, add it to the guide and reopen the Home Depot shopping row", async ({ page }, testInfo) => {
  const project = blank("Painted cabinet panel");
  project.pieces.push(part("Panel", "plywood", [30, 22, 0.75], [0, 12, 0], project.steps[0].id, "Cabinet"));
  project.store = "trim-test";
  project.inventory.push({
    material: "hd-primed-screen-mould-3274-8",
    internetNumber: "205576586",
    name: "Primed pine screen moulding",
    price: 10,
    available: 0,
    store: project.store,
    zip: project.zip,
    checkedAt: new Date().toISOString(),
    url: "https://www.homedepot.com/p/205576586",
  });
  await page.addInitScript(({ key, project }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ project, revision: 1 }));
  }, { key: CURRENT_DRAFT_KEY, project });
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "List", exact: true }).click();
  await inspector.getByRole("button", { name: "Trim kits", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Trim kits" });
  await dialog.getByRole("radio", { name: /Panel moulding/ }).check();
  await expect(dialog.getByRole("link", { name: "Check store availability" })).toHaveAttribute("href", "https://www.homedepot.com/p/205576586");
  await dialog.getByRole("button", { name: "Preview trim kit" }).click();
  await expect(dialog.getByRole("table", { name: "45° miter cuts" }).getByRole("row")).toHaveCount(5);
  await expect(dialog.locator("canvas")).toBeVisible();
  await dialog.getByRole("button", { name: "Before", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Before", exact: true })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "With trim", exact: true }).click();
  await expect(dialog.getByText(/1 piece to buy for the project/)).toBeVisible();
  await expect(dialog.getByText("Store trim-test reported 0 available. Short by 1.")).toBeVisible();
  await dialog.locator(".trim-kit-scene").screenshot({ path: testInfo.outputPath("trim-preview.png") });
  await dialog.getByRole("button", { name: "Add trim kit", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(inspector.getByRole("button", { name: "Trim kits · 1 added", exact: true })).toBeVisible();

  await inspector.getByRole("button", { name: "Guide", exact: true }).click();
  await inspector.getByRole("button", { name: "Read booklet" }).click();
  const booklet = page.getByRole("dialog", { name: "Build booklet" });
  await booklet.getByRole("button", { name: /Fit Panel moulding · Panel/ }).first().click();
  await expect(booklet.getByText(/paired 45° miters/).first()).toBeVisible();
  await booklet.getByRole("button", { name: "Close booklet" }).click();

  await page.reload({ waitUntil: "domcontentloaded" });
  await inspector.getByRole("button", { name: "List", exact: true }).click();
  await inspector.getByRole("button", { name: "Shopping checklist", exact: true }).click();
  const shopping = page.getByRole("dialog", { name: "Shopping checklist" });
  const row = shopping.getByRole("listitem").filter({ hasText: "1 piece · Primed pine screen moulding · 8 ft" });
  await expect(row.getByRole("link", { name: "Product reference" })).toHaveAttribute("href", "https://www.homedepot.com/p/205576586");
});
