import type { DeckLandingLateralInput } from "../../src/deckLandingLateralSchema";
import { part } from "../../src/model";
import { ensurePartLabels } from "../../src/partLabels";
import { fourPostStairLandingFixture } from "./stairLanding";

export function landingLateralFixture() {
  const fixture = fourPostStairLandingFixture();
  const { project, input, middle, posts } = fixture;
  const travelPitch = Math.atan2(31.75, 34.5), crossPitch = Math.atan2(31.75, 36);
  const braces = [
    part("Left diagonal", "stud", [Math.hypot(34.5, 31.75) + 2, 3.5, 1.5], [78, 19.875, -20.5], middle.stepId, middle.assembly, [0, 0, travelPitch]),
    part("Right diagonal", "stud", [Math.hypot(34.5, 31.75) + 2, 3.5, 1.5], [78, 19.875, 20.5], middle.stepId, middle.assembly, [0, 0, -travelPitch]),
    part("Lower edge diagonal", "stud", [Math.hypot(36, 31.75) + 2, 3.5, 1.5], [58.25, 19.875, 0], middle.stepId, middle.assembly, [0, Math.PI / 2, crossPitch]),
    part("Upper edge diagonal", "stud", [Math.hypot(36, 31.75) + 2, 3.5, 1.5], [97.75, 19.875, 0], middle.stepId, middle.assembly, [0, Math.PI / 2, -crossPitch]),
  ];
  const faces = ["travel-left", "travel-right", "cross-lower", "cross-upper"] as const;
  const lateral: DeckLandingLateralInput = {
    source: "Synthetic independent braced landing load and stiffness design LAT-1", driftLimitIn: 0.35,
    frames: braces.map(({ id: braceId }, index) => ({ braceId, face: faces[index], stiffnessLbfPerIn: 1000,
      collectorLbf: 700, tensionLbf: 400, compressionLbf: 400, tailMomentLbfIn: 2000 })),
    bases: posts.map(({ id: postId }) => ({ postId, travelLbf: 500, crossLbf: 500, upliftLbf: 500, downwardLbf: 800,
      interaction: "linear", combinedCompressionConfirmed: true, source: "Synthetic anchor and footing design B-1" })),
    cases: [{ name: "Uphill service load", travelLbf: 400, crossLbf: 0, torqueLbfIn: 0, axial: posts.map(({ id: postId }) => ({ postId, downwardLbf: 300 })) }],
  };
  return { ...fixture, braces, lateral, project: ensurePartLabels({ ...project, pieces: [...project.pieces, ...braces] }),
    input: { ...input, capacity: { ...input.capacity, lateral } } };
}

export function landingSoilFixture() {
  const fixture = landingLateralFixture();
  const { input, posts, lateral } = fixture;
  const soilLateral: DeckLandingLateralInput = { ...lateral,
    soil: { source: "Synthetic soil design SOIL-1", posts: posts.map(({ id: postId }) => ({ postId, shearHeightIn: 6,
      sliding: { method: "friction", coefficient: 0.2 } })) },
    cases: lateral.cases.map((action) => ({ ...action, axial: action.axial.map((axial) => ({ ...axial, downwardLbf: 320 })),
      soil: { padWeightFactor: 1, padActions: posts.map(({ id: postId }) => ({ postId, extraDownwardLbf: 50,
        travelMomentLbfIn: 0, crossMomentLbfIn: 0 })) } })),
  };
  return { ...fixture, lateral: soilLateral, input: { ...input, capacity: { ...input.capacity, lateral: soilLateral } } };
}
