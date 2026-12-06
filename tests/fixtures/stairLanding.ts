import type { DeckStairInput } from "../../src/deckStairSchema";
import type { DeckStairLandingInput } from "../../src/deckStairLandingSchema";
import { blank, part, type V3 } from "../../src/model";
import { ensurePartLabels } from "../../src/partLabels";

export function stairLandingFixture() {
  const empty = blank("Intermediate deck stair landing");
  const member = (name: string, stock: Parameters<typeof part>[1], size: V3, origin: V3) =>
    part(name, stock, size, origin, empty.steps[0].id, "Stair landing");
  const lower = member("Finished lower landing", "plywood", [36, 1, 48], [-18, -0.5, 0]);
  const middle = member("Finished intermediate landing", "plywood", [36, 1, 48], [78, 47.5, 0]);
  const upper = member("Finished upper deck", "plywood", [48, 1, 48], [180, 95.5, 0]);
  const lowerRim = member("Downhill landing receiver", "two-eight", [1.5, 7.25, 48], [60.75, 43.375, 0]);
  const upperRim = member("Upper deck receiver", "two-eight", [1.5, 7.25, 48], [156.75, 91.375, 0]);
  const farRim = member("Uphill landing rim", "two-eight", [1.5, 7.25, 48], [95.25, 43.375, 0]);
  const firstPost = member("Downhill landing post", "post", [3.5, 39.75, 3.5], [60.75, 19.875, 0]);
  const secondPost = member("Uphill landing post", "post", [3.5, 39.75, 3.5], [95.25, 19.875, 0]);
  const project = ensurePartLabels({ ...empty, pieces: [lower, middle, upper, lowerRim, upperRim, farRim, firstPost, secondPost] });
  const input: DeckStairLandingInput = { upperId: upper.id, landingId: middle.id, lowerId: lower.id, widthIn: 36, method: "cut",
    loads: { stairDeadPsf: 10, landingDeadPsf: 10, livePsf: 40 }, capacity: { lowerEdgeLbf: 375, upperEdgeLbf: 375, totalLbf: 1350,
      detail: "Synthetic independent frame and footing detail", source: "Synthetic platform source L-1",
      routes: [{ joistId: lowerRim.id, postId: firstPost.id }, { joistId: farRim.id, postId: secondPost.id }] } };
  const flight = (lowerId: string, upperId: string, upperSupportId: string): DeckStairInput => ({ upperId, lowerId, clearWidthIn: 36,
    risers: 7, nosingIn: 1, handrail: "Synthetic one-side rail", framing: {
      method: "cut", blankDepthIn: 11.25, blankThicknessIn: 1.5, spacingIn: 18, count: 3, spanIn: 60,
      upperSupportId, hangerLbf: 625, throatIn: 5.25, upperDetail: "Synthetic sloped hanger", bottomDetail: "Synthetic toe anchorage",
      source: "Synthetic flight source F-1",
    } });
  return { project, lower, middle, upper, lowerRim, farRim, firstPost, secondPost, input,
    lowerFlight: flight(lower.id, middle.id, lowerRim.id), upperFlight: flight(middle.id, upper.id, upperRim.id) };
}

export function fourPostStairLandingFixture() {
  const fixture = stairLandingFixture();
  const { project, input, firstPost, secondPost, lowerRim, farRim } = fixture;
  const posts = [firstPost, secondPost].flatMap((source): ReturnType<typeof part>[] => {
    const near: ReturnType<typeof part> = { ...source, position: [source.position[0], source.position[1], -18] };
    return [near, part(`${source.name} opposite side`, "post", source.size,
      [source.position[0], source.position[1], 18], source.stepId, source.assembly)];
  });
  const supported = ensurePartLabels({ ...project, pieces: [...project.pieces.filter(({ id }) => id !== firstPost.id && id !== secondPost.id), ...posts] });
  const capacity = { ...input.capacity!, routes: posts.map(({ id: postId }, index) => ({ joistId: index < 2 ? lowerRim.id : farRim.id, postId })) };
  const footings: NonNullable<typeof capacity.footings> = {
    grossAllowablePsf: 1500, concretePcf: 150, soilSource: "Synthetic site basis S-1",
    frost: { method: "below-frost", localFrostIn: 30, source: "Synthetic frost-depth basis F-2" },
    pads: posts.map(({ id: postId }) => ({ postId, widthIn: 12, lengthIn: 12, thicknessIn: 6, belowUndisturbedIn: 24,
      belowFinishedIn: 32, extraPermanentLbf: 50, postAllowableLbf: 800 })),
  };
  return { ...fixture, project: supported, input: { ...input, capacity: { ...capacity, footings } }, posts };
}

export function stairLandingConcreteFixture() {
  const fixture = fourPostStairLandingFixture();
  const { input } = fixture;
  const footings = { ...input.capacity.footings, pads: input.capacity.footings.pads.map((pad, index) => ({
    ...pad, widthIn: 24, lengthIn: 24, thicknessIn: index === 0 ? 8 : 10,
  })), concrete: {
    concretePsi: 4000, pedestalTravelIn: 8, pedestalAcrossIn: 8, aggregateIn: 0.75, bottomLayer: "travel" as const,
    travel: { size: "4" as const, count: 4 }, across: { size: "4" as const, count: 4 },
    development: { method: "documented" as const, source: "Synthetic hooked reinforcement design D-1" },
    source: "Synthetic concrete pedestal and pad detail C-1",
  } };
  return { ...fixture, input: { ...input, capacity: { ...input.capacity, footings } }, concrete: footings.concrete };
}

export function stairLandingUpliftFixture() {
  const fixture = fourPostStairLandingFixture();
  const { input, posts, project, lowerRim, farRim } = fixture;
  const inset = { ...project, pieces: project.pieces.map((piece) => {
    if (piece.id === lowerRim.id || piece.id === farRim.id)
      return { ...piece, position: [piece.id === lowerRim.id ? 72 : 84, 43.375, 0] as V3 };
    const index = posts.findIndex(({ id }) => id === piece.id);
    return index < 0 ? piece : { ...piece, position: [index < 2 ? 72 : 84, piece.position[1], index % 2 ? 8 : -8] as V3 };
  }) };
  const uplift = {
    gravityFactor: 1, source: "Synthetic adverse live-load and anchorage design U-1",
    posts: posts.map(({ id: postId }) => ({ postId, designLbf: 0, upperLbf: 450, baseLbf: 450,
      connections: "Synthetic tension-rated post cap, base and anchor", foundationSource: "Synthetic concrete and foundation design F-3",
      foundation: { method: "documented" as const, allowableLbf: 450 } })),
    transfers: [lowerRim, farRim].map(({ id: bearingId }) => ({ bearingId, designLbf: 0, allowableLbf: 450,
      source: "Synthetic landing-to-row connection schedule T-1" })),
  };
  return { ...fixture, project: inset, uplift, input: { ...input, capacity: { ...input.capacity, uplift } } };
}
