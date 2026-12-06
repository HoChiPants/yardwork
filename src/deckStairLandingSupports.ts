import { reviewConnectionContact } from "./connectionContacts";
import type { DeckStairLandingInput } from "./deckStairLandingSchema";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";

const down: V3 = [0, -1, 0];
const touchesBelow = (upper: Piece, lower: Piece) => reviewConnectionContact(upper, lower, 0, down).state === "face-contact";

export function stairLandingSupportMembers(project: Project) {
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const wood = project.pieces.filter((piece) => !piece.offcut && !moving.has(piece.id) && isSawnFramingStock(piece.material));
  const posts = wood.filter((piece) => {
    const direction: V3 = [0, 0, 0];
    direction[stockAxes(piece).length] = 1;
    const [, y] = rotate(direction, piece.rotation);
    return Math.abs(y) > 1 - epsilon;
  });
  return { level: wood.filter(levelFloorMember), posts };
}

export function stairLandingSupportReview(project: Project, landing: Piece, input: DeckStairLandingInput) {
  if (!input.capacity) return { issues: [], lines: [] };
  const { level, posts } = stairLandingSupportMembers(project);
  const excluded = new Set([input.upperId, input.lowerId, input.landingId]);
  const lines: string[] = [], issues: string[] = [];
  for (const route of input.capacity.routes) {
    const ids = [route.joistId, ...(route.beamId ? [route.beamId] : []), route.postId];
    const members = [...ids.slice(0, -1).map((id) => level.find((piece) => piece.id === id)), posts.find(({ id }) => id === route.postId)];
    const labels = ids.map((id) => partLabel(project, id));
    lines.push(`Modeled landing bearing route · ${partLabel(project, landing.id)} → ${labels.join(" → ")}.`);
    if (new Set(ids).size !== ids.length || ids.some((id) => excluded.has(id)) || members.some((piece) => !piece)) {
      issues.push(`Choose distinct fixed framing and a vertical wood post for the route to ${labels.at(-1)}.`);
      continue;
    }
    for (const [index, member] of members.entries()) {
      const above = index === 0 ? landing : members[index - 1]!;
      if (!touchesBelow(above, member!)) issues.push(`The bearing route needs modeled face contact from ${partLabel(project, above.id)} down to ${labels[index]}.`);
    }
  }
  return { issues, lines };
}
