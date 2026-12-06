import { expect, test } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { partLabel } from "../../src/partLabels";
import { deckGuardFixture } from "../fixtures/deckGuard";

test("Workshop Chat opens a deck guard comparison and saves a modeled joist route", async ({ page }) => {
  const { project, decking, rim, joist, post } = deckGuardFixture();
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "deck-guard.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  async function ask() {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Check deck guard post for ${partLabel(project, post.id)}`);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  }
  await ask();
  await chat.getByRole("button", { name: "Open deck guard check" }).click();
  const check = page.locator("#deck-guard-review");
  await expect(check.getByRole("combobox", { name: "Guard post", exact: true })).toHaveValue(post.id);
  await check.getByRole("combobox", { name: "Finished decking on the walking side" }).selectOption(decking.id);
  await check.getByRole("combobox", { name: "Framing directly receiving the post attachment" }).selectOption(rim.id);
  await check.getByRole("button", { name: "Find modeled joist routes" }).click();
  await check.getByRole("button", { name: `Use route to ${partLabel(project, joist.id)}` }).click();
  await expect(check.getByRole("combobox", { name: "Receiving deck joist" })).toHaveValue(joist.id);
  await check.getByLabel("Guard top above finished decking (in)").fill("36");
  await check.getByLabel("Tension center below finished decking (in)").fill("2");
  await check.getByLabel("Compression center below finished decking (in)").fill("7");
  await check.getByLabel("Documented tension allowable (lbf)").fill("1700");
  await check.getByLabel("Documented compression allowable (lbf)").fill("1520");
  await check.getByLabel("Documented downward assembly allowable (lbf)").fill("250");
  await check.getByLabel("Attachment and fastener detail").fill("Synthetic post attachment");
  await check.getByLabel("Manufacturer or engineered source and revision").fill("Synthetic source G-1");
  await check.getByLabel("Fasteners or hardware at every connection on this route").fill("Synthetic positive rim tie");
  await expect(check.getByRole("list", { name: "Deck guard comparison preview" })).toContainText("The modeled tension demand exceeds");
  await check.getByLabel("Documented tension allowable (lbf)").fill("1720");
  const save = check.getByRole("button", { name: "Save deck guard comparison" });
  await expect(save).toBeDisabled();
  await check.getByRole("checkbox", { name: /detail and allowables match/ }).check();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(check.getByRole("list", { name: "Saved deck guard comparison" })).toContainText("Tension demand 1720 lbf");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)
    .project.deckGuardEvidence?.[0]?.source, CURRENT_DRAFT_KEY)).toBe("Synthetic source G-1");
  await ask();
  await expect(chat.getByText(/Compression demand 1520 lbf/).last()).toBeVisible();
});
