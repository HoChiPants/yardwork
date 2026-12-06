import { expect, test } from "@playwright/test";
import { subfloorPanel } from "../../src/bottomPlateSealReference";
import { blank, part, projectSchema, type V3 } from "../../src/model";

test("trace opening loads into shared beams and find crossing framing in the cut preview", async ({ page }) => {
  await page.goto("/");
  const base = blank();
  const step = base.steps[0].id;
  const sheet = {
    ...part("Opening floor sheet", subfloorPanel.id, [40, 0.703, 90], [0, 22.8515, 0], step, "Floor"),
    rectangularOpenings: [{ axis: 1, center: [0, 0], spans: [20, 18] }],
  };
  const axisX: V3 = [0, Math.PI / 2, 0];
  const frame = [-1, 1].flatMap((sign) => [
    part("Header", "two-eight", [1.5, 7.25, 20], [sign * 9.75, 18.875, 0], step, "Floor"),
    { ...part("Trimmer", "two-eight", [1.5, 7.25, 80], [0, 18.875, sign * 10.75], step, "Floor"), rotation: axisX },
    { ...part("Interrupted joist", "two-eight", [1.5, 7.25, 29.5], [sign * 25.25, 18.875, 0], step, "Floor"), rotation: axisX },
    part("Shared receiving beam", "two-eight", [1.5, 7.25, 160], [sign * 39.25, 11.625, 20], step, "Floor"),
    ...[-58.25, 98.25].map((z) => part("Post", "post", [3.5, 8, 3.5], [sign * 39.25, 4, z], step, "Floor")),
  ]);
  const ordinary = part("Adjacent floor sheet", subfloorPanel.id, [32, 0.703, 42], [0, 22.8515, 68], step, "Floor");
  const joists = [48, 66, 88].map((z) => ({
    ...part("Ordinary joist", "two-eight", [1.5, 7.25, 80], [0, 18.875, z], step, "Floor"), rotation: axisX,
  }));
  const project = projectSchema.parse({ ...base, pieces: [sheet, ...frame, ordinary, ...joists],
    subfloorJoistPlans: [{ panelId: ordinary.id, reference: null,
      load: { livePsf: 40, deadPsf: 10, widthIn: 24, basis: "Test service load basis" } }] });
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "floor-opening.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(dialog).toHaveCount(0);

  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Check floor opening framing");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  const reviewLink = chat.getByRole("button", { name: "Open framing review", exact: true });
  await reviewLink.click();
  const review = page.getByRole("region", { name: "Floor opening framing", exact: true });
  await expect(review).toContainText("Header 1. 20 in clear span · 1 modeled ply.");
  await expect(review.getByRole("list", { name: "Opening framing connections" })).toContainText("Header 1 to trimmer 1");
  const loads = review.getByRole("region", { name: "Opening load transfer" });
  await loads.getByRole("spinbutton", { name: "Unfactored live load (psf)" }).fill("40");
  await loads.getByRole("spinbutton", { name: "Unfactored dead load including joists (psf)" }).fill("10");
  await loads.getByRole("spinbutton", { name: "Loaded width per interrupted joist (in)" }).fill("18");
  await loads.getByRole("textbox", { name: "Load and width source" }).fill("Test service load basis");
  await loads.getByRole("checkbox", { name: /normal-duration dead plus floor occupancy/ }).check();
  await loads.getByRole("checkbox", { name: /checked the service loads and tributary width/ }).check();
  await loads.getByRole("button", { name: "Save and calculate opening loads" }).click();
  const results = loads.getByRole("list", { name: "Saved opening load results" });
  await expect(results).toContainText("Header 1 receives 89.78 lbf");
  await expect(results).toContainText("Trimmer 1 receives 89.78 lbf");
  const beams = page.getByRole("region", { name: "Loads on receiving members" });
  await expect(beams).toContainText("1184.38 lbf from 6 floor reactions, including opening loads");
  const beam = beams.locator("details.workshop-check-card").first();
  await beam.locator("summary").first().click();
  await expect(beam.getByText(/by opening trimmer transfer/).first()).toBeVisible();
  await loads.getByText("Record opening joint allowance", { exact: true }).click();
  await loads.getByRole("spinbutton", { name: "Allowable downward load (lbf)" }).fill("40");
  await loads.getByRole("textbox", { name: "Connection capacity source" }).fill("Test joint detail 1");
  await loads.getByRole("checkbox", { name: /detail covers these members or plies/ }).check();
  await loads.getByRole("button", { name: "Save joint allowance" }).click();
  await expect(results).toContainText("exceeds the recorded 40 lbf allowance");
  await review.getByRole("button", { name: "Header 1 to trimmer 1", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Header 1 to trimmer 1", exact: true })).toBeVisible();
  await reviewLink.click();

  await review.getByRole("button", { name: /Inspect sheet P/ }).click();
  await page.getByRole("button", { name: "Cut / resize stock", exact: true }).click();
  await dialog.getByRole("button", { name: "Rectangular cut", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Rectangular cut", exact: true }).selectOption("0");
  const preview = dialog.getByRole("region", { name: "Proposed floor opening framing" });
  await expect(preview).toContainText("above the recorded 40 lbf allowance");
  const cutLength = dialog.getByRole("spinbutton", { name: "Cut size along Z", exact: true });
  await cutLength.fill("45");
  await expect(cutLength).toHaveValue("45");
  await expect(preview).toContainText("Framing crosses the opening");
  await expect(preview).toContainText("Framing conflict");
});
