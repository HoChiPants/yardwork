import { expect, test } from "@playwright/test";
import { CURRENT_DRAFT_KEY } from "../../src/drafts";
import { localIdeaPlan } from "../../src/planning";
import { twoSheetDrawing } from "../fixtures/twoSheetDrawing";

test("a chicken coop can be proposed, resized and applied from Workshop chat", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const composer = chat.getByRole("textbox", { name: "Message workshop chat" });
  const send = chat.getByRole("button", { name: "Send workshop message" });
  await composer.fill("Build a chicken coop");
  await send.click();
  await expect(chat.getByText(/72 × 48 in floor/)).toBeVisible();
  await expect(page.getByText("Proposal preview", { exact: true })).toBeVisible();
  await composer.fill("Make the coop 7 ft wide");
  await send.click();
  await expect(chat.getByText(/84 × 48 in floor/)).toBeVisible();
  await composer.fill("Make the ramp 5 ft long and 18 inches wide");
  await send.click();
  await expect(chat.getByText(/Ramp 60 in long × 18 in wide/)).toBeVisible();
  await composer.fill("Add a wire mesh run 8 ft long and 5 ft wide");
  await send.click();
  await expect(chat.getByText(/Attached run 96 in long × 60 in wide × 48 in high with hardware cloth/)).toBeVisible();
  await composer.fill("Move the hatch 8 inches left");
  await send.click();
  await expect(chat.getByText(/8 in left of center/)).toBeVisible();
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await expect(page.getByText("Proposal preview", { exact: true })).toBeHidden();
  const savedProject = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").project, CURRENT_DRAFT_KEY);
  await expect.poll(async () => (await savedProject())?.ideaBindings[0]?.entries[0].spec.structure.parameters)
    .toMatchObject({ width: 84, depth: 48, rampLength: 60, rampWidth: 18, runLength: 96, runWidth: 60, hatchOffset: -8 });
  const project = await savedProject();
  expect(project.sections.map(({ name }: { name: string }) => name)).toContain("Coop roof panels");
  expect(project.pieces.some(({ material }: { material: string }) => material === "mesh")).toBe(true);
  expect(project.pieces.find(({ name }: { name: string }) => name.endsWith("· ramp board")).position[0]).toBe(-8);
  expect(project.steps.some(({ title }: { title: string }) => title.includes("Cover the run with hardware cloth"))).toBe(true);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "List", exact: true }).click();
  await expect(inspector.getByRole("table").getByText("½ in hardware cloth", { exact: true })).toBeVisible();
  await chat.getByRole("button", { name: "New workshop chat" }).click();
  await composer.fill("Move the hatch 40 inches left");
  await send.click();
  await expect(chat.getByText(/room for its jambs/)).toBeVisible();
  await expect(page.getByText("Proposal preview", { exact: true })).toHaveCount(0);
  await composer.fill("Center the hatch");
  await send.click();
  await expect(page.getByText("Proposal preview", { exact: true })).toBeVisible();
  await expect(chat.getByText(/Hatch opening 14 × 16 in\./)).toBeVisible();
});

test("chat sends the chosen sheet from a PDF reference", async ({ page }) => {
  await page.goto("/");
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  await chat.getByLabel("Choose reference pictures").setInputFiles({
    name: "plan.pdf", mimeType: "application/pdf", buffer: twoSheetDrawing(),
  });
  const first = chat.getByRole("img", { name: "plan.pdf · page 1" });
  await expect(first).toBeVisible({ timeout: 20_000 });
  const firstRaster = await first.getAttribute("src");
  const field = chat.getByRole("spinbutton", { name: "PDF page for attachment 1" });
  await field.fill("2");
  await field.press("Enter");
  await expect(chat.getByRole("img", { name: "plan.pdf · page 2" })).toBeVisible();
  const prompt = "Use this sheet to build a chicken coop";
  await page.route("**/api/planner", async (route) => {
    const { images } = route.request().postDataJSON();
    expect(images).toHaveLength(1);
    expect(images[0].name).toBe("plan.pdf · page 2");
    expect(images[0].dataUrl).not.toBe(firstRaster);
    await route.fulfill({ json: { plan: localIdeaPlan({ prompt }),
      reference: { notes: "I read the second drawing sheet.", prompt } } });
  });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(prompt);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText("plan.pdf · page 2", { exact: true })).toBeVisible();
  await expect(chat.getByText(/I read the second drawing sheet/)).toBeVisible();
});

test("a mixed cabinet grid can be planned and revised through chat", async ({ page }) => {
  await page.goto("/");
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  async function send(prompt: string) {
    await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(prompt);
    await chat.getByRole("button", { name: "Send workshop message" }).click();
  }
  await send("Build a 2 column, 3 row cabinet grid. Put doors in the top row, drawers in the middle row, and doors with drawers inside in the bottom row.");
  const form = chat.getByRole("form", { name: "Cabinet grid" });
  await expect(form.getByRole("combobox", { name: "Cabinet 1.1", exact: true })).toHaveValue("door");
  await expect(form.getByRole("combobox", { name: "Cabinet 2.1", exact: true })).toHaveValue("drawers");
  await expect(form.getByRole("combobox", { name: "Cabinet 3.1", exact: true })).toHaveValue("inside");
  await send("Preview cabinets");
  await expect(chat.getByText(/4 doors and 8 drawers/)).toBeVisible();
  await send("Set cabinet 1.2 to drawers");
  await expect(chat.getByText(/3 doors and 10 drawers/)).toBeVisible();
  await chat.getByRole("button", { name: "Apply proposal", exact: true }).click();
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").project?.motionPlans?.length,
    CURRENT_DRAFT_KEY)).toBe(13);
});

test("reference pictures are previewed and sent with the prompt, and history keeps the filename", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    context.fillText("64 in wide × 52 in deep", 20, 30);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  await chat.getByLabel("Choose reference pictures").setInputFiles(["first.jpg", "coop-sketch.jpg"].map((name) =>
    ({ name, mimeType: "image/jpeg", buffer: Buffer.from(jpeg, "base64") })));
  await expect(chat.getByRole("img", { name: "coop-sketch.jpg" })).toBeVisible();
  await chat.getByRole("button", { name: "Remove first.jpg" }).click();
  await expect(chat.getByRole("img", { name: "first.jpg" })).toHaveCount(0);
  const prompt = "Build a chicken coop from this drawing";
  await page.route("**/api/planner", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ prompt, images: [
      { name: "coop-sketch.jpg", dataUrl: expect.stringMatching(/^data:image\/jpeg;base64,\/9j\//) },
    ] });
    const design = `${prompt}\nRaised chicken coop with a 64-inch-wide by 52-inch-deep floor`;
    await route.fulfill({ json: { plan: localIdeaPlan({ prompt: design }),
      reference: { notes: "The drawing labels the floor 64 in wide and 52 in deep.", prompt: design } } });
  });
  await chat.getByRole("textbox", { name: "Message workshop chat" }).fill(prompt);
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/From your picture\s+The drawing labels the floor/)).toBeVisible();
  await expect(chat.getByText("coop-sketch.jpg", { exact: true })).toBeVisible();
  await expect(chat.getByText(/64 × 52 in floor/)).toBeVisible();
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").project?.workspaceChats?.[0]?.messages[0]?.imageNames,
    CURRENT_DRAFT_KEY)).toEqual(["coop-sketch.jpg"]);
});

test("dictation appends editable text and waits for Send", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: class {
      onstart?: () => void;
      onresult?: (result: unknown) => void;
      onend?: () => void;
      start() { this.onstart?.(); }
      stop() {
        this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "a chicken coop" } }] });
        this.onend?.();
      }
      abort() { this.onend?.(); }
    } });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const chat = page.getByRole("complementary", { name: "Workshop chat" });
  const composer = chat.getByRole("textbox", { name: "Message workshop chat" });
  await composer.fill("Build");
  await chat.getByRole("button", { name: "Start dictation" }).click();
  await expect(chat.getByText("Listening…")).toBeVisible();
  await chat.getByRole("button", { name: "Stop dictation" }).click();
  await expect(composer).toHaveValue("Build a chicken coop");
  await expect(chat.getByLabel("Conversation")).toHaveCount(0);
  await composer.fill("Build a 5 ft wide chicken coop");
  await chat.getByRole("button", { name: "Send workshop message" }).click();
  await expect(chat.getByText(/60 × 48 in floor/)).toBeVisible();
});
