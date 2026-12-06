import { applyCommand, blank, parsePrompt } from "../../src/model";

export function measuredMaterialWall() {
  const command = parsePrompt("Build a wall 12 ft wide and 8 ft tall");
  return applyCommand(blank("Measured material wall"), {
    ...command, wallStock: "stud-12", doorOpening: { width: 28, height: 80, offset: 0, floor: 0 },
  });
}

export function measuredWindowWall() {
  const command = parsePrompt("Build a wall 12 ft wide and 8 ft tall");
  return applyCommand(blank("Measured siding window wall"), {
    ...command, windowOpening: { width: 84, height: 48, sill: 32, offset: 6, stock: "stud-12" },
  });
}
