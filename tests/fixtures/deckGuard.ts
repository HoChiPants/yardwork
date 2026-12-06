import type { DeckGuardInput } from "../../src/deckGuardSchema";
import { blank, part, type V3 } from "../../src/model";
import { ensurePartLabels } from "../../src/partLabels";

export function deckGuardFixture(method: "side" | "top" = "side") {
  const empty = blank("Deck guard test");
  const member = (name: string, stock: Parameters<typeof part>[1], size: V3, origin: V3) =>
    part(name, stock, size, origin, empty.steps[0].id, "Deck");
  const decking = member("Finished decking", "plywood", [96, 0.75, 48], [0, 7.625, 23.25]);
  const rim = member("Deck rim", "two-eight", [96, 7.25, 1.5], [0, 3.625, 0]);
  const joist = member("Deck joist", "two-eight", [1.5, 7.25, 46.5], [0, 3.625, 24]);
  const post = member("Guard post", "post", [3.5, 48, 3.5], method === "side" ? [0, 24, -2.5] : [0, 32, 0]);
  const project = ensurePartLabels({ ...empty, pieces: [decking, rim, joist, post] });
  const common = { deckingId: decking.id, supportId: rim.id, heightIn: 36, downwardLbf: 250,
    detail: "Fixture only, documented post and bearing assembly", source: "Synthetic test G-1",
    routes: [{ joistId: joist.id, method: "positive" as const, detail: "Fixture only, positive rim tie and restraint" }] };
  const input: DeckGuardInput = method === "side" ? { ...common, method, tensionBelowIn: 2, compressionBelowIn: 7,
    tensionLbf: 1720, compressionLbf: 1520 } : { ...common, method, ratedHeightIn: 36, outwardLbf: 200 };
  return { project, decking, rim, joist, post, input };
}

export function deckGuardBayFixture() {
  const { project, decking, rim, joist, input: attachment } = deckGuardFixture("top");
  const member = (name: string, stock: Parameters<typeof part>[1], size: V3, origin: V3) =>
    part(name, stock, size, origin, project.steps[0].id, "Deck");
  const posts = [-25.75, 25.75].map((x) => member("Bay post", "post", [3.5, 48, 3.5], [x, 32, 0]));
  const upper = member("Top guard rail", "two-six", [48, 1.5, 3.5], [0, 43.25, 0]);
  const lower = member("Lower guard rail", "two-six", [48, 1.5, 3.5], [0, 12.25, 0]);
  const balusters = Array.from({ length: 9 }, (_, index) => member(`Baluster ${index + 1}`, "two-six", [1.5, 29.5, 1.5],
    [-19.8 + 4.95 * index, 27.75, 0]));
  const bayProject = ensurePartLabels({ ...project, pieces: [decking, rim, joist, ...posts, upper, lower, ...balusters] });
  const input = { topId: upper.id, bottomId: lower.id, deckingId: decking.id,
    postIds: posts.map(({ id }) => id) as [string, string], balusterIds: balusters.map(({ id }) => id) };
  return { project: bayProject, upper, lower, decking, posts, balusters, input, attachment };
}
