import { expect, test } from "@playwright/test";
import { saveStairLanding } from "../../src/deckStairLandingChecks";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { partLabel } from "../../src/partLabels";
import { fourPostStairLandingFixture, stairLandingConcreteFixture } from "../fixtures/stairLanding";

test("Workshop checks each landing footing using the modeled post reactions and site allowables", async ({ page }) => {
  const { project, input, upper, middle, lower, posts } = fourPostStairLandingFixture();
  const { footings: _, ...capacity } = input.capacity;
  const loaded = saveStairLanding(project, upper.id, middle.id, lower.id, { ...input, capacity });
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "stair-footings.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(loaded)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const [base, deck, platform] = [lower, upper, middle].map(({ id }) => partLabel(loaded, id));
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Check stair landing footings from ${base} to ${deck} via ${platform}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByRole("article", { name: `Intermediate landing ${platform}` })).toContainText("337.5 lbf with full uniform load");
  await chat.getByRole("button", { name: "Open intermediate landing planner" }).click();
  const landing = page.locator("#deck-stair-landing");
  await landing.getByRole("checkbox", { name: "Compare individual centered footings" }).check();
  const soil = landing.getByRole("spinbutton", { name: "Site gross soil allowable (psf)" });
  await soil.fill("300");
  await landing.getByLabel("Soil bearing source").fill("Synthetic soil review");
  await landing.getByRole("spinbutton", { name: "Local required frost depth (in)" }).fill("30");
  await landing.getByLabel("Frost depth or permitted alternative source").fill("Synthetic site frost basis");
  for (const post of posts) {
    const pad = landing.getByRole("group", { name: `Footing under ${partLabel(loaded, post.id)}`, exact: true });
    await pad.getByRole("spinbutton", { name: "Pad dimension along stair travel (in)" }).fill("12");
    await pad.getByRole("spinbutton", { name: "Pad dimension across stair travel (in)" }).fill("12");
    await pad.getByRole("spinbutton", { name: "Concrete pad thickness (in)" }).fill("6");
    await pad.getByRole("spinbutton", { name: "Bottom below undisturbed ground (in)" }).fill("24");
    await pad.getByRole("spinbutton", { name: "Bottom below finished grade (in)" }).fill("32");
    await pad.getByRole("spinbutton", { name: "Other permanent weight through this post (lbf)" }).fill("50");
    await pad.getByRole("spinbutton", { name: "Documented post and connector gravity allowable (lbf)" }).fill("800");
  }
  const preview = landing.getByRole("list", { name: "Intermediate landing preview" });
  await expect(preview).toContainText("footing gross pressure exceeds the documented soil allowance");
  await soil.fill("1500");
  await expect(preview).not.toContainText("footing gross pressure exceeds the documented soil allowance");
  const save = landing.getByRole("button", { name: "Save intermediate landing review" });
  await expect(save).toBeDisabled();
  await landing.getByRole("checkbox", { name: /source covers both actual flight reactions/ }).check();
  await save.click();
  const summary = landing.getByRole("list", { name: "Saved intermediate landing review" });
  await expect(summary).toContainText("1500 psf · Synthetic soil review");
  await expect(summary).toContainText("75 lbf pad weight");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}")
    .project?.deckStairLandings?.[0]?.capacity?.footings?.pads.length, CURRENT_DRAFT_KEY)).toBe(4);
});

test("Workshop checks concrete depth and compares straight and documented bar development", async ({ page }) => {
  const { project, input, upper, middle, lower, posts } = stairLandingConcreteFixture();
  const loaded = saveStairLanding(project, upper.id, middle.id, lower.id, input);
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "landing-concrete.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(loaded)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const [base, deck, platform] = [lower, upper, middle].map(({ id }) => partLabel(loaded, id));
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Check stair landing concrete from ${base} to ${deck} via ${platform}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByRole("article", { name: `Intermediate landing ${platform}` })).toContainText("effective depth is below the 6 in ACI minimum");
  await chat.getByRole("button", { name: "Open intermediate landing planner" }).click();

  const landing = page.locator("#deck-stair-landing");
  const preview = landing.getByRole("list", { name: "Intermediate landing preview" });
  const footing = landing.getByRole("group", { name: `Footing under ${partLabel(loaded, posts[0].id)}`, exact: true });
  await footing.getByRole("spinbutton", { name: "Concrete pad thickness (in)" }).fill("10");
  await expect(preview).not.toContainText("effective depth is below");
  const development = landing.getByRole("combobox", { name: "Reinforcement development" });
  await development.selectOption("straight");
  await expect(preview).toContainText("straight bars lack full development");
  await development.selectOption("documented");
  await expect(preview).not.toContainText("straight bars lack full development");
  await expect(preview).toContainText("Two-way punching shear");
  await landing.getByRole("checkbox", { name: /source covers both actual flight reactions/ }).check();
  await landing.getByRole("button", { name: "Save intermediate landing review" }).click();
  const saved = landing.getByRole("list", { name: "Saved intermediate landing review" });
  await expect(saved).toContainText("Synthetic hooked reinforcement design D-1");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}")
    .project?.deckStairLandings?.[0]?.capacity?.footings?.pads?.map((pad: { thicknessIn: number }) => pad.thicknessIn), CURRENT_DRAFT_KEY)).toEqual([10, 10, 10, 10]);
});
