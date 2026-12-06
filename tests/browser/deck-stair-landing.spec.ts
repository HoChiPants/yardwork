import { expect, test } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { partLabel } from "../../src/partLabels";
import { stairLandingFixture } from "../fixtures/stairLanding";

test("Workshop Chat proposes a stair landing and saves the modeled split and bearing routes", async ({ page }) => {
  const { project, upper, lower, middle, lowerRim, farRim, firstPost, secondPost } = stairLandingFixture();
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "intermediate-stair-landing.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Plan split deck stairs from ${partLabel(project, lower.id)} to ${partLabel(project, upper.id)}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByRole("article", { name: "Cut stringer placement" })).toContainText("54.545 to 90.545 in along the run");
  await chat.getByRole("button", { name: "Open intermediate landing planner" }).click();
  const landing = page.locator("#deck-stair-landing");
  await expect(landing.getByRole("list", { name: "Intermediate landing placements" })).toContainText("above the lower finish");
  await landing.getByRole("combobox", { name: "Finished intermediate landing" }).selectOption(middle.id);
  const preview = landing.getByRole("list", { name: "Intermediate landing preview" });
  await expect(preview).toContainText("1350 lbf combined");
  await landing.getByRole("button", { name: "Review lower flight" }).click();
  const flight = page.locator("#deck-stair-review");
  await expect(flight.getByRole("combobox", { name: "Finished upper landing" })).toHaveValue(middle.id);
  await expect(flight.getByRole("combobox", { name: "Finished lower landing" })).toHaveValue(lower.id);
  await expect(flight.getByRole("spinbutton", { name: "Number of equal risers" })).toHaveValue("7");
  await landing.getByRole("checkbox", { name: "Record landing support capacities" }).check();
  await landing.getByRole("spinbutton", { name: "Documented lower flight receiving edge allowable (lbf)" }).fill("375");
  await landing.getByRole("spinbutton", { name: "Documented upper flight bearing edge allowable (lbf)" }).fill("375");
  const total = landing.getByRole("spinbutton", { name: "Documented total landing and foundation allowable (lbf)" });
  await total.fill("1349");
  for (const [index, [rim, post]] of [[lowerRim, firstPost], [farRim, secondPost]].entries()) {
    const route = landing.getByRole("group", { name: `Landing bearing route ${index + 1}` });
    await route.getByRole("combobox", { name: "Framing directly under the landing" }).selectOption(rim.id);
    await route.getByRole("combobox", { name: "Bearing post" }).selectOption(post.id);
  }
  await landing.getByLabel("Framing, anchorage and footing detail").fill("Synthetic frame and footing details");
  await landing.getByLabel("Landing design source and revision").fill("Synthetic landing source L-1");
  await expect(preview).toContainText("combined uniform gravity demand exceeds");
  await total.fill("1350");
  const save = landing.getByRole("button", { name: "Save intermediate landing review" });
  await expect(save).toBeDisabled();
  await landing.getByRole("checkbox", { name: /source covers both actual flight reactions/ }).check();
  await save.click();
  const saved = landing.getByRole("list", { name: "Saved intermediate landing review" });
  await expect(saved).toContainText("Modeled landing bearing route");
  await expect(saved).toContainText("Upper flight needs a current stair framing and clearance comparison");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)
    .project.deckStairLandings?.[0]?.capacity.source, CURRENT_DRAFT_KEY)).toBe("Synthetic landing source L-1");
});
