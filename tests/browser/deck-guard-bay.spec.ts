import { expect, test } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { partLabel } from "../../src/partLabels";
import { deckGuardBayFixture } from "../fixtures/deckGuard";

test("Workshop Chat measures a guard bay, lays out balusters and saves the assembly checks", async ({ page }) => {
  const { project, upper, lower, balusters } = deckGuardBayFixture();
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "deck-guard-bay.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Check deck guard infill for ${partLabel(project, upper.id)}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/An even layout uses 9 balusters cut to 29.5 in/)).toBeVisible();
  await chat.getByRole("button", { name: "Open guard bay review" }).click();
  const bay = page.locator("#deck-guard-bay-review");
  await expect(bay.getByRole("combobox", { name: "Top rail", exact: true })).toHaveValue(upper.id);
  await expect(bay.getByRole("combobox", { name: "Lower rail", exact: true })).toHaveValue(lower.id);
  const preview = bay.getByRole("list", { name: "Guard bay preview" });
  await expect(preview).toContainText("can pass a 4 in sphere");
  await bay.getByRole("button", { name: "Use all modeled balusters" }).click();
  await expect(preview).toContainText("largest modeled sphere 3.5 in");
  await expect(bay.getByText(/9 balusters at 29.5 in cut length leave 3.45 in/)).toBeVisible();
  await bay.getByRole("checkbox", { name: `${partLabel(project, balusters[0].id)} · ${balusters[0].name}` }).uncheck();
  await expect(preview).toContainText("can pass a 4 in sphere");
  await bay.getByRole("button", { name: "Use all modeled balusters" }).click();
  await bay.getByRole("checkbox", { name: "Record documented rail and infill capacities" }).check();
  await bay.getByLabel("Maximum documented clear span (in)").fill("48");
  await bay.getByLabel("Documented rail outward allowable (lbf)").fill("200");
  await bay.getByLabel("Documented rail downward allowable (lbf)").fill("200");
  await bay.getByLabel("Documented normal infill allowable over 1 ft² (lbf)").fill("40");
  await bay.getByLabel("Fastening detail", { exact: true }).fill("Synthetic rail and infill fastening");
  await bay.getByLabel("Assembly source and revision").fill("Synthetic assembly R-7");
  await expect(preview).toContainText("below the normal infill load over 1 ft²");
  await bay.getByLabel("Documented normal infill allowable over 1 ft² (lbf)").fill("50");
  const save = bay.getByRole("button", { name: "Save guard bay review" });
  await expect(save).toBeDisabled();
  await bay.getByRole("checkbox", { name: /documented assembly matches these parts/ }).check();
  await save.click();
  const saved = bay.getByRole("list", { name: "Saved guard bay review" });
  await expect(saved).toContainText("largest modeled sphere 3.5 in");
  await expect(saved).toContainText("needs a current guard-post attachment comparison into the deck joists");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)
    .project.deckGuardBays?.[0]?.capacity.source, CURRENT_DRAFT_KEY)).toBe("Synthetic assembly R-7");
});
