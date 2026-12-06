import { expect, test } from "@playwright/test";
import { saveStairLanding } from "../../src/deckStairLandingChecks";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { partLabel } from "../../src/partLabels";
import { stairLandingUpliftFixture } from "../fixtures/stairLanding";

test("Workshop follows landing uplift through the base connection and foundation before saving", async ({ page }) => {
  const { project, input, uplift, upper, middle, lower } = stairLandingUpliftFixture();
  const weak = { ...uplift, posts: uplift.posts.map((post, index) => index === 0 ? { ...post, baseLbf: 200 } : post) };
  const loaded = saveStairLanding(project, upper.id, middle.id, lower.id, { ...input, capacity: { ...input.capacity, uplift: weak } });
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "landing-uplift.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(loaded)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const [base, deck, platform] = [lower, upper, middle].map(({ id }) => partLabel(loaded, id));
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Check stair landing uplift from ${base} to ${deck} via ${platform}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByRole("article", { name: `Intermediate landing ${platform}` }))
    .toContainText("uplift exceeds the documented base and concrete anchorage allowable");
  await chat.getByRole("button", { name: "Open intermediate landing planner" }).click();
  const landing = page.locator("#deck-stair-landing");
  const post = landing.getByRole("group", { name: `Uplift at ${partLabel(loaded, uplift.posts[0].postId)}`, exact: true });
  const preview = landing.getByRole("list", { name: "Intermediate landing preview" });
  await post.getByRole("spinbutton", { name: "Base and concrete anchorage allowable (lbf)" }).fill("450");
  await expect(preview).not.toContainText("uplift exceeds the documented base and concrete anchorage allowable");
  const basis = post.getByRole("combobox", { name: "Footing resistance basis" });
  await basis.selectOption("footing-weight");
  await post.getByRole("spinbutton", { name: "Effective concrete unit weight (pcf)" }).fill("150");
  await post.getByRole("spinbutton", { name: "Credited fraction of pad weight" }).fill("1");
  await expect(preview).toContainText("75 lbf effective concrete weight");
  await expect(preview).toContainText("uplift exceeds the recorded foundation resistance");
  await basis.selectOption("documented");
  await expect(preview).not.toContainText("uplift exceeds the recorded foundation resistance");
  const save = landing.getByRole("button", { name: "Save intermediate landing review" });
  await expect(save).toBeDisabled();
  await landing.getByRole("checkbox", { name: /source covers both actual flight reactions/ }).check();
  await save.click();
  const summary = landing.getByRole("list", { name: "Saved intermediate landing review" });
  await expect(summary).toContainText("450 lbf base and concrete anchorage allowable");
  await expect(summary).not.toContainText("uplift exceeds the documented base");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}")
    .project?.deckStairLandings?.[0]?.capacity?.uplift?.posts[0]?.baseLbf, CURRENT_DRAFT_KEY)).toBe(450);
});
