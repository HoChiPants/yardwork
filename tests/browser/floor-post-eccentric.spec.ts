import { expect, test } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { saveFloorBeamEvidence } from "../../src/floorBeamChecks";
import { floorReceiverLoadReviews } from "../../src/floorReceiverLoads";
import { part, projectSchema, type V3 } from "../../src/model";
import { partLabel } from "../../src/partLabels";
import { saveSubfloorJoists, subfloorJoistReviews } from "../../src/subfloorJoists";

test("review an eccentric wood post and documented soil bearing reactions", async ({ page }) => {
  await page.goto("/");
  const sample = projectSchema.parse(await (await page.request.get("/examples/flooring/subfloor.yardwork.json")).json());
  const step = sample.steps[0].id;
  const panelId = sample.subfloorChecks![0];
  const pieces = sample.pieces.map((piece) => ({
    ...piece,
    position: [piece.position[0], piece.position[1] + 15.25, piece.position[2]] as V3,
    ...(piece.name.startsWith("Joist ") ? { size: [1.5, 7.25, 120] as V3, cutStock: null } : {}),
  }));
  const posts = [-59.25, 59.25].flatMap((x) => {
    pieces.push(part("Receiving beam", "two-eight", [1.5, 7.25, 74], [x, 11.625, 0], step, "Bearing"));
    return [-35.25, 35.25].map((z) => part("Sawn bearing post", "post", [3.5, 8, 3.5], [x + 0.25, 4, z], step, "Bearing"));
  });
  let draft = saveSubfloorJoists({ ...sample, pieces: [...pieces, ...posts] }, panelId, {
    load: { livePsf: 40, deadPsf: 10, widthIn: 24, basis: "Test occupancy loads" },
  });
  for (const beam of floorReceiverLoadReviews(draft, subfloorJoistReviews(draft))) {
    draft = saveFloorBeamEvidence(draft, beam, {
      stock: "Test sawn beam", source: "Test beam design", bendingPsi: 1800, shearPsi: 200, modulusPsi: 1600000, weightPlf: 3,
    });
  }
  const label = partLabel(draft, posts[0].id);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import a plan", exact: true }).click();
  await dialog.locator("input[type=file]").first().setInputFiles({
    name: "eccentric-post.yardwork.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(draft)),
  });
  await expect(dialog).toHaveCount(0);
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Check post eccentricity for ${label}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await chat.getByRole("button", { name: "Open floor post check", exact: true }).click();
  const post = page.getByRole("region", { name: "Floor post compression and buckling" }).locator("details.workshop-check-card[open]");
  const results = post.getByRole("list", { name: "Post compression comparison" });
  await expect(results).toContainText("The reactions land off center");
  await post.getByRole("textbox", { name: "Post species and grade stamp" }).fill("Test sawn post");
  await post.getByRole("spinbutton", { name: "Adjusted compression before column stability (psi)", exact: true }).fill("1000");
  await post.getByRole("spinbutton", { name: "Adjusted stability modulus E′min (psi)", exact: true }).fill("450000");
  await post.getByRole("spinbutton", { name: "Effective length for buckling along section width (in)" }).fill("8");
  await post.getByRole("spinbutton", { name: "Effective length for buckling along section depth (in)" }).fill("8");
  await post.getByRole("spinbutton", { name: "Post self-weight (lbf)", exact: true }).fill("2");
  await post.getByRole("textbox", { name: "Post design and restraint source" }).fill("Test restrained sawn post");
  await post.getByRole("checkbox", { name: /values apply to the installed single sawn wood post/ }).check();
  const save = post.getByRole("button", { name: "Save post design values", exact: true });
  await expect(save).toBeDisabled();
  await post.getByRole("spinbutton", { name: "Adjusted bending for width offset (psi)" }).fill("800");
  await post.getByRole("checkbox", { name: /values apply to the installed single sawn wood post/ }).check();
  await save.click();
  await expect(results).toContainText("NDS compression–bending interaction");
  await expect(results).toContainText("within the compression and bending limits");
  await post.getByText("Check isolated footing and soil bearing", { exact: true }).click();
  const footing = post.getByRole("list", { name: "Footing and soil comparison" });
  const saveFooting = post.getByRole("button", { name: "Save footing and soil inputs", exact: true });
  await expect(footing).toContainText("Verify footing pressure and moment transfer");
  await expect(saveFooting).toBeDisabled();
  for (const [name, value] of [
    ["Footing width (in)", "24"], ["Footing length (in)", "24"], ["Footing thickness (in)", "12"],
    ["Bearing contact width (in)", "3.5"], ["Bearing contact length (in)", "3.5"], ["Concrete unit weight (lb/ft³)", "150"],
    ["Documented gross allowable soil pressure (psf)", "1500"], ["Bearing contact offset along width (in)", "1"],
    ["Bearing contact offset along length (in)", "0"], ["Dead only axial reaction (lbf)", "400"],
    ["Dead only moment across width (lbf·in)", "1200"], ["Dead only moment across length (lbf·in)", "-600"],
    ["Dead plus live axial reaction (lbf)", "1800"], ["Dead plus live moment across width (lbf·in)", "2400"],
  ]) await post.getByRole("spinbutton", { name, exact: true }).fill(value);
  await post.getByRole("textbox", { name: "Footing and soil source", exact: true }).fill("Test soil and footing records");
  await post.getByRole("textbox", { name: "Footing reaction and transfer source", exact: true }).fill("Test service reaction detail S-2");
  await post.getByRole("combobox", { name: "Footing location and depth method" }).selectOption("interior");
  const confirmFooting = post.getByRole("checkbox", { name: /documented service reactions, bearing offset/ });
  await confirmFooting.check();
  await expect(saveFooting).toBeDisabled();
  await post.getByRole("spinbutton", { name: "Dead plus live moment across length (lbf·in)", exact: true }).fill("1200");
  await confirmFooting.check();
  await saveFooting.click();
  await expect(footing).toContainText("within the soil pressure and dimensional limits checked");
  await expect(footing).toContainText("Dead plus live · 825 psf peak vs 1500 psf documented allowable · 100% of footing in compression");
  await expect(footing).toContainText("Test service reaction detail S-2");
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Check footing under ${label}`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat).toContainText("Dead plus live · 825 psf peak");

  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(`Is ${label} structurally sound?`);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  const audit = chat.getByRole("region", { name: `Construction review for ${label}` });
  await expect(audit.getByRole("button", { name: "Open all checks" })).toBeVisible();
  await audit.getByRole("button", { name: "Open code references" }).click();
  await expect(page.locator("#project-code-references")).toHaveAttribute("open", "");

  await chat.locator(".workshop-chat-targets summary").click();
  await chat.getByRole("group", { name: "Parts to edit" }).getByRole("button", { name: new RegExp(`^${label}\\b`) }).click();
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("Move the selected post 6 inches along X");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  const impact = chat.getByRole("region", { name: "Whole-build review" });
  await expect(impact).toBeVisible();
  const lostFooting = impact.getByRole("article", { name: `Footing under ${label}`, exact: true });
  await expect(lostFooting).toContainText("no longer reaches this comparison");
  await impact.getByRole("button", { name: "Open affected floor check" }).first().click();
  const stages = page.getByRole("region", { name: "Floor load path" }).getByRole("list", { name: "Floor load path checks" });
  await expect(stages.locator("li:focus")).toHaveCount(1);
  await lostFooting.getByRole("button", { name: "Review revised load path" }).click();
  await expect(stages).toBeVisible();
  const savedPostX = () => page.evaluate(({ key, id }) => {
    const { project } = JSON.parse(localStorage.getItem(key)!) as { project: typeof draft };
    return project.pieces.find((piece) => piece.id === id)?.position[0];
  }, { key: CURRENT_DRAFT_KEY, id: posts[0].id });
  expect(await savedPostX()).toBe(posts[0].position[0]);
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill("What changed structurally?");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(impact).toBeVisible();
  await chat.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(chat.getByRole("button", { name: "Apply proposal" })).toHaveCount(0);
  expect(await savedPostX()).toBe(posts[0].position[0]);
});
