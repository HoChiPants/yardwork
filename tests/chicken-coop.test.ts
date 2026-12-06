import assert from "node:assert/strict";
import test from "node:test";
import { assemblyStages } from "../src/assemblyStages";
import { bom, rollGuideMarkdown, validate } from "../src/engine";
import { blank } from "../src/model";
import { localIdeaPlan, previewIdeaPlan, type IdeaPlan } from "../src/planning";
import { ideaPlanSchema } from "../src/planSchema";

function parameters(plan: IdeaPlan) {
  const coop = plan.structures[0];
  assert.equal(coop?.kind, "chicken-coop");
  return coop.parameters;
}

test("coop chat upgrades an older proposal and scopes lengths to the requested feature", () => {
  const oldPlan = ideaPlanSchema.parse({
    title: "Chicken coop layout", summary: "Existing coop",
    assumptions: [], suggestions: [], questions: [], modules: [],
    structures: [{ kind: "chicken-coop", parameters: { width: 72, depth: 48, height: 48, roofRise: 16 } }],
  });
  const ramp = localIdeaPlan({ prompt: "Make the ramp 5 feet long and 18 inches wide", previousPlan: oldPlan });
  assert.deepEqual(ramp.questions, []);
  assert.equal(parameters(ramp).width, 72);
  assert.equal(parameters(ramp).rampLength, 60);
  assert.equal(parameters(ramp).rampWidth, 18);
  const widerRamp = localIdeaPlan({ prompt: "Increase the ramp width by 2 inches", previousPlan: ramp });
  assert.equal(parameters(widerRamp).rampWidth, 20);
  const hatch = localIdeaPlan({ prompt: "Make the hatch 18 in wide", previousPlan: widerRamp });
  assert.equal(parameters(hatch).hatchWidth, 18);
  assert.equal(parameters(hatch).rampWidth, 20);
  const badRamp = localIdeaPlan({ prompt: "Set the ramp length to 24 inches", previousPlan: hatch });
  assert.match(badRamp.questions[0], /longer than the floor height/);
  assert.deepEqual(badRamp.structures, hatch.structures);
  const narrow = localIdeaPlan({ prompt: "Remove the vent screens", previousPlan: hatch });
  assert.equal(parameters(narrow).vent, true);
  assert.equal(parameters(narrow).ventMesh, false);
});

test("a wire-mesh run produces fitted panels, packed rolls, and assembly stages", () => {
  const base = localIdeaPlan({ prompt: "Build a chicken coop" });
  const ramp = localIdeaPlan({ prompt: "Make the ramp 5 ft long", previousPlan: base });
  const plan = localIdeaPlan({ prompt: "Add a wire mesh run 8 ft long and 5 ft wide", previousPlan: ramp });
  assert.deepEqual(plan.questions, []);
  const p = parameters(plan);
  assert.equal(p.run, true);
  assert.equal(p.runLength, 96);
  assert.equal(p.runWidth, 60);
  const project = previewIdeaPlan(blank(), plan).project;
  assert.equal(project.pieces.filter((part) => part.name.includes("nest floor")).length, 2);
  assert.equal(project.pieces.filter(({ material }) => material === "coop-hinge").length, 4);
  assert.ok(project.pieces.some(({ name, cutPlanes }) => name.includes("seat-cut rafter") && cutPlanes.length === 3));
  assert.equal(project.pieces.find(({ name }) => name.includes("ramp board"))?.size[2], 60);
  assert.ok(project.sections.some(({ name }) => name === "Coop run top screen"));
  const cloth = bom(project).find(({ id }) => id === "mesh");
  assert.ok(cloth && cloth.quantity > 0);
  assert.equal(cloth.oversize, 0);
  assert.equal(cloth.rolls.flatMap(({ placements }) => placements).length,
    project.pieces.filter(({ material }) => material === "mesh").length);
  assert.match(rollGuideMarkdown(project), /Coop run hardware cloth/);
  assert.ok(assemblyStages(project).some(({ title }) => title.includes("Cover the run with hardware cloth")));
  assert.equal(validate(project).some(({ id }) => id === "collision"), false);
});
