import { expect, test } from "@playwright/test";
import { saveStairLanding } from "../../src/deckStairLandingChecks";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { partLabel } from "../../src/partLabels";
import { landingLateralFixture, landingSoilFixture } from "../fixtures/landingLateral";

test("Workshop compares landing braces and saves forward and reversed lateral cases", async ({ page }) => {
  const { project, input, lateral, upper, middle, lower, posts } = landingLateralFixture();
  const weak = { ...lateral, frames: lateral.frames.map((frame, i) => i === 0 ? { ...frame, tensionLbf: 200 } : frame) };
  const loaded = saveStairLanding(project, upper.id, middle.id, lower.id, { ...input, capacity: { ...input.capacity, lateral: weak } });
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "landing-bracing.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(loaded)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const [base, deck, platform] = [lower, upper, middle].map(({ id }) => partLabel(loaded, id));
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Check stair landing bracing from ${base} to ${deck} via ${platform}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByRole("article", { name: `Intermediate landing ${platform}` })).toContainText("brace tension exceeds the documented assembly allowable");
  await chat.getByRole("button", { name: "Open intermediate landing planner" }).click();
  const landing = page.locator("#deck-stair-landing");
  const preview = landing.getByRole("list", { name: "Intermediate landing preview" });
  const left = landing.getByRole("group", { name: "Left side facing uphill", exact: true });
  await left.getByRole("spinbutton", { name: "Brace and connections tension allowable (lbf)" }).fill("400");
  await expect(preview).not.toContainText("brace tension exceeds the documented assembly allowable");
  await landing.getByRole("group", { name: "Lateral load case 1", exact: true }).getByRole("button", { name: "Add reversed lateral directions" }).click();
  const reversed = landing.getByRole("group", { name: "Lateral load case 2", exact: true });
  await expect(reversed.getByRole("spinbutton", { name: "Force uphill (lbf, signed)" })).toHaveValue("-400");
  await expect(preview).toContainText("needs its concurrent gravity action");
  for (const { id } of posts) await reversed.getByRole("spinbutton", { name: `${partLabel(loaded, id)} concurrent axial force, positive downward (lbf)` }).fill("300");
  await expect(preview).not.toContainText("needs its concurrent gravity action");
  await expect(preview).toContainText("Left side facing uphill · 200 lbf frame shear");
  const save = landing.getByRole("button", { name: "Save intermediate landing review" });
  await expect(save).toBeDisabled();
  await landing.getByRole("checkbox", { name: /source covers both actual flight reactions/ }).check();
  await save.click();
  const saved = landing.getByRole("list", { name: "Saved intermediate landing review" });
  await expect(saved).toContainText("Uphill service load reversed · -400 lbf along travel");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}")
    .project?.deckStairLandings?.[0]?.capacity?.lateral?.cases.length, CURRENT_DRAFT_KEY)).toBe(2);
});

test("Workshop flags soil pressure and sliding and saves a revised simultaneous load case", async ({ page }) => {
  const { project, input, upper, middle, lower } = landingSoilFixture();
  const loaded = saveStairLanding(project, upper.id, middle.id, lower.id, input);
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "landing-soil.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(loaded)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const [base, deck, platform] = [lower, upper, middle].map(({ id }) => partLabel(loaded, id));
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Check stair landing sliding from ${base} to ${deck} via ${platform}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  const answer = chat.getByRole("article", { name: `Intermediate landing ${platform}` });
  await expect(answer).toContainText("peak bearing exceeds the documented site allowable");
  await expect(answer).toContainText("sliding demand exceeds the documented resistance basis");
  await chat.getByRole("button", { name: "Open intermediate landing planner" }).click();

  const landing = page.locator("#deck-stair-landing");
  const preview = landing.getByRole("list", { name: "Intermediate landing preview" });
  await expect(landing.getByRole("checkbox", { name: "Compare soil contact and sliding" })).toBeChecked();
  const load = landing.getByRole("group", { name: "Lateral load case 1", exact: true });
  const weight = load.getByRole("spinbutton", { name: "Effective footing self-weight factor (0–1)" });
  await expect(weight).toHaveValue("1");
  await weight.fill("");
  await expect(preview).toContainText("needs the effective footing self-weight factor");
  await weight.fill("0.6");
  await load.getByRole("spinbutton", { name: "Force uphill (lbf, signed)" }).fill("80");
  await expect(preview).toContainText("45 lbf pad self-weight");
  await expect(preview).toContainText("100% pad in compression");
  await expect(preview).not.toContainText("sliding demand exceeds");
  await expect(preview).not.toContainText("peak bearing exceeds");
  await landing.getByRole("checkbox", { name: /source covers both actual flight reactions/ }).check();
  await landing.getByRole("button", { name: "Save intermediate landing review" }).click();
  await expect(landing.getByRole("list", { name: "Saved intermediate landing review" })).toContainText("45 lbf pad self-weight");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}")
    .project?.deckStairLandings?.[0]?.capacity?.lateral?.cases[0]?.soil?.padWeightFactor, CURRENT_DRAFT_KEY)).toBe(0.6);
});
