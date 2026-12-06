import { expect, test } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { ensurePartLabels, partLabel } from "../../src/partLabels";
import { deckStairFixture } from "../fixtures/deckStair";

test("Workshop Chat lays out a deck stair and records a framing comparison with a headroom finding", async ({ page }) => {
  const { project, lower, upper, rim, overhead } = deckStairFixture();
  const withBeam = ensurePartLabels({ ...project, pieces: [...project.pieces, overhead] });
  await page.goto("/");
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "deck-stair.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(withBeam)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Plan deck stairs from ${partLabel(project, lower.id)} to ${partLabel(project, upper.id)}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/8 equal risers at 7 in/)).toBeVisible();
  await chat.getByRole("button", { name: "Open deck stair planner" }).click();
  const stair = page.locator("#deck-stair-review");
  await expect(stair.getByRole("combobox", { name: "Finished upper landing" })).toHaveValue(upper.id);
  await expect(stair.getByRole("combobox", { name: "Finished lower landing" })).toHaveValue(lower.id);
  const preview = stair.getByRole("list", { name: "Stair comparison preview" });
  await expect(preview).toContainText(`${partLabel(withBeam, overhead.id)} intrudes into the 80 in flight clearance`);
  await stair.getByRole("spinbutton", { name: "Number of equal risers" }).fill("7");
  await expect(preview).toContainText("Use at least 8 equal risers");
  await stair.getByRole("button", { name: "Use 8 risers" }).click();
  await stair.getByRole("spinbutton", { name: "Finished nosing projection (in)" }).fill("1");
  await stair.getByRole("spinbutton", { name: "Tread stock thickness (in)" }).fill("1.5");
  await stair.getByLabel("Handrail detail where required").fill("Synthetic one-side handrail detail");
  await stair.getByText("Leading-edge layout marks", { exact: true }).click();
  await expect(stair.getByRole("row", { name: /Tread 1 0 7 5\.5/ })).toBeVisible();
  await stair.getByRole("checkbox", { name: "Record an AWC stringer and hanger detail" }).check();
  await stair.getByRole("combobox", { name: "Upper structural receiver" }).selectOption(rim.id);
  await stair.getByRole("spinbutton", { name: "Horizontal span between end supports (in)" }).fill("70");
  await stair.getByRole("spinbutton", { name: "Largest stringer spacing on center (in)" }).fill("18");
  await stair.getByRole("spinbutton", { name: "Number of stringers" }).fill("3");
  await stair.getByRole("spinbutton", { name: "Minimum cut-stringer throat perpendicular to the slope (in)" }).fill("5.25");
  await stair.getByRole("spinbutton", { name: "Documented vertical allowable per sloped hanger (lbf)" }).fill("624");
  await stair.getByLabel("Upper hanger, fasteners and receiving framing").fill("Synthetic rim hanger");
  await stair.getByLabel("Bottom landing bearing and positive anchorage").fill("Synthetic toe anchor detail");
  await stair.getByLabel("Applicable detail and product source").fill("Synthetic detail S-1");
  await expect(preview).toContainText("below the 625 lbf vertical minimum");
  await stair.getByRole("spinbutton", { name: "Documented vertical allowable per sloped hanger (lbf)" }).fill("625");
  const save = stair.getByRole("button", { name: "Save deck stair comparison" });
  await expect(save).toBeDisabled();
  await stair.getByRole("checkbox", { name: /source matches this flight/ }).check();
  await save.click();
  await expect(stair.getByRole("list", { name: "Saved stair review" })).toContainText("unresolved layout or framing checks");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)
    .project.deckStairFlights?.[0]?.framing.source, CURRENT_DRAFT_KEY)).toBe("Synthetic detail S-1");
});
