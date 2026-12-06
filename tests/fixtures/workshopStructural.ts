import { addFastenerLocation, makeFastenerPlan, saveFastenerPlan } from "../../src/fastenings";
import { blank, part, type Project, type V3 } from "../../src/model";
import { ensurePartLabels } from "../../src/partLabels";
import { saveSubfloorJoists } from "../../src/subfloorJoists";
import { subfloorPanel } from "../../src/bottomPlateSealReference";

export function workshopScrewFixture() {
  const empty = blank("Saved screw joint");
  const head = part("Face board", "plywood", [8, 8, 0.75], [0, 4, 0], empty.steps[0].id, "Mock joint");
  const receiver = part("Receiver board", "plywood", [8, 8, 0.75], [0, 4, -0.75], empty.steps[0].id, "Mock joint");
  const project = ensurePartLabels({ ...empty, pieces: [head, receiver] });
  const plan = addFastenerLocation(makeFastenerPlan(project, head.id, receiver.id));
  plan.locations[0].entranceLocal = [0, 0, 0.375];
  plan.locations[0].driveLocal = [0, 0, -1];
  plan.measurements = { surfaceToTipDepth: 1.1, pilotDiameter: 0.1, pilotDepth: 1.2,
    basis: "Synthetic face joint for the Workshop preview", measuredAt: "2026-11-16T18:00:00Z" };
  return { project: saveFastenerPlan(project, plan), head, receiver, plan };
}

export function workshopSupportFixture() {
  const empty = blank("Stacked wood members");
  const step = empty.steps[0].id;
  const bearing = part("Floor bearing", "two-six", [8, 1.5, 5.5], [0, 0.75, 0], step, "Support");
  const above = part("Supported member", "two-six", [8, 1.5, 5.5], [0, 2.25, 0], step, "Support");
  const spare = part("Spare board", "two-six", [8, 1.5, 5.5], [0, 0.75, 16], step, "Stock");
  const project = ensurePartLabels({ ...empty, pieces: [bearing, above, spare] });
  return { project, bearing, above, spare };
}

export function workshopCenterBeamFixture(deadPsf = 20) {
  const empty = blank("Floor with room for an interior beam");
  const step = empty.steps[0].id;
  const thickness = subfloorPanel.size[1];
  const panel = { ...part("Subfloor", subfloorPanel.id, [subfloorPanel.size[0], thickness, 41.5],
    [0, 22.5 + thickness / 2, 0], step, "Floor"), stockLengthAxis: 2 as const };
  const joists = [-20, 0, 20].map((z) => part("Floor joist", "two-eight", [96, 7.25, 1.5], [0, 18.875, z], step, "Floor"));
  const outer = [-47.25, 47.25].map((x) => part("Outer beam", "two-eight", [1.5, 7.25, 51.5], [x, 11.625, 0], step, "Floor"));
  const posts = [-47.25, 47.25, 0].flatMap((x) => [-24, 24].map((z) =>
    part("Support post", "post", [3.5, 8, 3.5], [x, 4, z], step, "Bearing")));
  const model = ensurePartLabels({ ...empty, pieces: [panel, ...joists, ...outer, ...posts] });
  const project = saveSubfloorJoists(model, panel.id, { load: { livePsf: 40, deadPsf, widthIn: 20, basis: "Synthetic saved floor service loads" } });
  return { project, panel, joists, supports: posts.slice(-2) };
}

export function workshopPostCapFixture() {
  const fixture = workshopCenterBeamFixture();
  const { project, panel, supports } = fixture;
  const height = 11.75;
  const stepId = panel.stepId;
  const middle = part("Interior post", "four-four", [3.5, height, 3.5], [0, height / 2, 0], stepId, "Bearing");
  const beam = { ...part("Nominal 4×4 beam", "four-four", [3.5, 3.5, 51.5], [0, height + 1.75, 0], stepId, "Floor"), stockLengthAxis: 2 as const };
  const extended = ensurePartLabels({ ...project, pieces: [...project.pieces.map((piece) => supports.some(({ id }) => id === piece.id)
    ? { ...piece, material: "four-four" as const, size: [3.5, height, 3.5] as V3, position: [0, height / 2, piece.position[2]] as V3 }
    : piece), middle, beam] });
  return { ...fixture, project: extended, beam, middle, end: supports[0] };
}

export function workshopWoodPostBaseFixture() {
  const fixture = workshopPostCapFixture();
  const { project, end } = fixture;
  const pads = new Map(project.pieces.filter(({ assembly }) => assembly === "Bearing").map((post) => [post.id,
    part("Horizontal wood support", "two-six", [5.5, 1.5, 10], [post.position[0], 0.75, post.position[2]], post.stepId, "Sill")]));
  const raised = project.pieces.map((piece) => ({ ...piece, position: [piece.position[0], piece.position[1] + 1.5, piece.position[2]] as V3 }));
  return { ...fixture, project: ensurePartLabels({ ...project, pieces: [...raised, ...pads.values()] }), support: pads.get(end.id)! };
}

export function workshopBeamDiagonalFixture(project: Project, beam: Project["pieces"][number], sideSign: 1 | -1 = 1) {
  const high = beam.position[1];
  const low = high - 8;
  const z = beam.position[2] + 15;
  const side = beam.position[0] + sideSign * beam.size[0] / 2;
  const anchor = part("Lower brace timber", "four-four", [3.5, 3.5, 8], [side + sideSign * 6, low - 1.75, z], beam.stepId, "Bracing");
  const brace = {
    ...part("Diagonal brace", "stud", [15, 3.5, 1.5], [side + sideSign * 3, (high + low) / 2, z], beam.stepId, "Bracing"),
    stockLengthAxis: 0 as const,
    rotation: [0, 0, Math.atan2(4, -sideSign * 3)] as V3,
    cutPlanes: [{ normal: [0.6, sideSign * 0.8, 0] as V3, constant: 3 }, { normal: [-0.8, sideSign * 0.6, 0] as V3, constant: 4 }],
  };
  return { project: ensurePartLabels({ ...project, pieces: [...project.pieces, anchor, brace] }), brace, anchor };
}
