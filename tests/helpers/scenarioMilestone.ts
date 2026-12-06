import { generateBuildGuide } from "../../src/guide";
import { blank, part } from "../../src/model";
import { saveOpeningFlashing } from "../../src/openingFlashing";
import { applyIdeaPlan, localIdeaPlan } from "../../src/planning";

export function shelfWithSetupRail() {
  const plan = localIdeaPlan({
    prompt: "Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in. Bin width 16 in, bin depth 12 in, bin height 12 in, bin clearance 1 in.",
  });
  const shelfProject = generateBuildGuide(applyIdeaPlan(blank("Garage bin shelving"), plan));
  const shelf = shelfProject.pieces.find(({ designRole }) => designRole === "shelf-1")!;
  const setupRail = part("Temporary setup rail", "stud", [18, 1.5, 3.5],
    [0, shelf.position[1] + 4, 0], shelfProject.steps[0].id, "Temporary setup rail");
  const staged = generateBuildGuide({ ...shelfProject, pieces: [...shelfProject.pieces, setupRail] });
  const railStepId = staged.pieces.find(({ id }) => id === setupRail.id)!.stepId;
  const steps = staged.steps.filter(({ id }) => id !== railStepId);
  steps.splice(steps.findIndex(({ id }) => id === shelf.stepId), 0, staged.steps.find(({ id }) => id === railStepId)!);
  return { project: generateBuildGuide({ ...staged, steps }), shelf, setupRail };
}

export function shedWithDripTray() {
  const project = blank("Shed window awning");
  const stepId = project.steps[0].id;
  const wall = part("Window wall", "plywood", [72, 48, 0.75], [0, 24, 0], stepId, "Shed");
  wall.rectangularOpenings = [{ axis: 2, center: [0, 5], spans: [25, 23] }];
  const awning = part("Sloped window awning", "plywood", [42, 0.75, 20], [0, 42, 9], stepId, "Shed", [Math.PI / 9, 0, 0]);
  const dripTray = part("Drip tray", "plywood", [44, 0.75, 7], [0, 8, 19], stepId, "Shed");
  const side = part("Shed side frame", "plywood", [0.75, 48, 28], [36, 24, 9], stepId, "Shed");
  project.pieces = [wall, awning, dripTray, side];
  return { project, dripTray, movedZ: 8 };
}

export function shedWithWindowDrainage() {
  const { project, dripTray } = shedWithDripTray();
  const stepId = project.steps[0].id;
  const awning = project.pieces.find(({ name }) => name === "Sloped window awning")!;
  awning.position = [0, 39.75, 10.6];
  awning.rotation = [-Math.PI / 9, 0, 0];
  awning.size = [24, 0.75, 20];
  dripTray.position = [0, 8, 2.5];
  dripTray.size = [44, 0.75, 3];

  const sill = part("Window rough sill", "stud", [25, 1.5, 7.25], [0, 16.75, -2.25], stepId, "Window opening");
  const left = part("Left window jamb", "stud", [1.5, 23, 7.25], [-13.25, 29, -2.25], stepId, "Window opening");
  const right = part("Right window jamb", "stud", [1.5, 23, 7.25], [13.25, 29, -2.25], stepId, "Window opening");
  const head = part("Window rough head", "stud", [25, 1.5, 7.25], [0, 41.25, -2.25], stepId, "Window opening");
  const stop = part("Sill outlet stop", "plywood", [24, 0.75, 0.75], [-24, 17.85, 1.875], stepId, "Window opening");
  project.pieces.push(sill, left, right, head, stop);
  const members = { sill: sill.id, jambA: left.id, jambB: right.id, head: head.id };
  const flashed = saveOpeningFlashing(project, members, {
    unit: "window", exterior: "positive", sheathing: 0,
    frameDepth: 2.5, faceLap: 2, jambReturn: 6, tapeWidth: 6,
    pan: { kind: "slope" }, drainage: { kind: "open" },
  });
  return { project: flashed, sill, stop, dripTray };
}
