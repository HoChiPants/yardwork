import { Vector3 } from "three";
import { reviewConnectionContact, touchingWoodPatches } from "./connectionContacts";
import { connectorPhysicalIntent } from "./connectorIntent";
import { guardPointLoadLbf, guardSideDemand, minimumGuardHeightIn } from "./deckGuardDemand";
import { deckGuardEvidenceSchema, deckGuardInputSchema, type DeckGuardInput } from "./deckGuardSchema";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { bindingHash } from "./ideaBindingState";
import { material, type Piece, type Project, type V3 } from "./model";
import { partLabel } from "./partLabels";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { openingAxes, openingHalfSpans, pieceThroughOpenings } from "./throughOpenings";

export const deckGuardBuildingPlanning = "https://codes.iccsafe.org/content/IRC2021P1/chapter-3-building-planning";
export const deckGuardScope = "2021 IRC R301.5, R312 and R507.10 screening for a wood guard post at a level deck where the guard does not serve as a handrail. Check local adoption, the full guard including rails and infill, and the remaining deck load path before building.";
export const deckGuardMethods = "Compare a side mount with a documented tension connection and compression bearing, or a top mount with an assembly rated at the actual guard height and anchored into joists or blocking.";
const down: V3 = [0, -1, 0];
const up: V3 = [0, 1, 0];
const number = (value: number) => Number(value.toFixed(2));
const touches = (a: Piece, b: Piece, outward?: V3) => reviewConnectionContact(a, b, 0, outward).state === "face-contact";

function fixedWood(project: Project) {
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  return project.pieces.filter((piece) => !piece.offcut && !moving.has(piece.id) && material(piece.material).wood);
}

function verticalStockDirection(piece: Piece) {
  const axis: V3 = [0, 0, 0];
  axis[stockAxes(piece).length] = 1;
  return rotate(axis, piece.rotation)[1];
}

export function deckGuardParts(project: Project) {
  const wood = fixedWood(project);
  const posts = wood.filter((piece) => {
    const { length, width, thickness } = stockAxes(piece);
    return isSawnFramingStock(piece.material) && piece.size[length] >= 18 && piece.size[width] <= 12 &&
      piece.size[thickness] <= 12 && Math.abs(verticalStockDirection(piece)) > 1 - epsilon;
  });
  const level = wood.filter(levelFloorMember);
  return { posts, level, framing: level.filter(({ material }) => isSawnFramingStock(material)) };
}

export function deckGuardMemberIds(postId: string, input: DeckGuardInput) {
  return [...new Set([postId, input.deckingId, input.supportId,
    ...input.routes.flatMap(({ joistId, blockId }) => blockId ? [joistId, blockId] : [joistId])])];
}

function signatureFor(project: Project, postId: string, input: DeckGuardInput) {
  const ids = new Set(deckGuardMemberIds(postId, input));
  const members = fixedWood(project).filter(({ id }) => ids.has(id)).sort((a, b) => a.id.localeCompare(b.id)).map((piece) => [
    piece.id, piece.position, piece.rotation, piece.size, piece.material, piece.stockLengthAxis,
    piece.cutStock, piece.cutPlanes, pieceThroughOpenings(piece),
  ]);
  const fasteners = project.fastenerPlans.filter(({ head, receiver }) => ids.has(head.pieceId) && ids.has(receiver.pieceId))
    .sort((a, b) => a.id.localeCompare(b.id));
  const connectors = project.connectorPlans.filter(({ base, post }) => ids.has(base.pieceId) && ids.has(post.pieceId))
    .sort((a, b) => a.id.localeCompare(b.id));
  const { region, siteReference, buildingAuthority, codePath } = project.projectCode ?? {};
  return bindingHash([input, members, fasteners.map(fastenerPhysicalIntent), connectors.map(connectorPhysicalIntent),
    region, siteReference, buildingAuthority, codePath]);
}

function hasAttachmentNotch(post: Piece, fromY: number, toY: number) {
  const { length, width, thickness } = stockAxes(post);
  if ([width, thickness].some((axis) => Math.abs(post.size[axis] - 3.5) > epsilon)) return false;
  const sign = Math.sign(verticalStockDirection(post));
  const local = [fromY, toY].map((y) => (y - post.position[1]) * sign);
  const low = post.size.map((size) => -size / 2);
  const high = post.size.map((size) => size / 2);
  low[length] = Math.max(low[length], Math.min(...local));
  high[length] = Math.min(high[length], Math.max(...local));
  if (low[length] > high[length]) return false;
  if (post.cutPlanes.some(({ normal, constant }) => {
    const removed = normal.reduce((sum, n, axis) => sum + n * (n >= 0 ? high[axis] : low[axis]), 0) > constant + epsilon;
    return removed && Math.hypot(normal[width], normal[thickness]) > epsilon;
  })) return true;
  return pieceThroughOpenings(post).some((opening) => {
    const axes = openingAxes(opening.axis);
    const half = openingHalfSpans(opening);
    const vertical = axes.indexOf(length);
    if (vertical !== -1 && (opening.center[vertical] + half[vertical] <= low[length] + epsilon ||
      opening.center[vertical] - half[vertical] >= high[length] - epsilon)) return false;
    return axes.some((axis, index) => axis !== length && Math.abs(opening.center[index]) + half[index] > high[axis] + epsilon);
  });
}

function connectionRoutes(input: DeckGuardInput, post: Piece, deck: Piece, support: Piece, framing: Piece[], project: Project) {
  const issues: string[] = [];
  const used = new Set<string>();
  const excluded = new Set([post.id, deck.id, support.id]);
  for (const { joistId, blockId, method } of input.routes) {
    const label = partLabel(project, joistId);
    const joist = framing.find(({ id }) => id === joistId);
    const block = framing.find(({ id }) => id === blockId);
    if (!joist || excluded.has(joistId) || used.has(joistId) || (blockId && (!block || blockId === joistId || excluded.has(blockId)))) {
      issues.push(`Select a distinct fixed adjacent joist and, when used, a separate modeled block for ${label}.`);
      continue;
    }
    used.add(joistId);
    if (!touches(joist, deck, up)) issues.push(`${label} needs modeled bearing against the selected decking.`);
    if (block ? !touches(support, block) || !touches(block, joist) : !touches(support, joist))
      issues.push(`Restore face contact along the modeled framing route to ${label}.`);
    if (method === "end-grain-withdrawal") issues.push(`Document positive attachment to ${label} to transfer load and restrain framing rotation. End-grain withdrawal alone is insufficient.`);
  }
  return issues;
}

export function modeledGuardRoutes(project: Project, deckingId: string, supportId: string) {
  const { level, framing } = deckGuardParts(project);
  const deck = level.find(({ id }) => id === deckingId);
  const support = framing.find(({ id }) => id === supportId);
  if (!deck || !support || deck.id === support.id || !touches(deck, support, down)) return [];
  const candidates = framing.filter(({ id }) => id !== deckingId && id !== supportId);
  const direct = candidates.filter((piece) => touches(support, piece));
  const directIds = new Set(direct.map(({ id }) => id));
  return candidates.flatMap<{ joistId: string; blockId?: string }>((piece) => {
    if (!touches(piece, deck, up)) return [];
    if (directIds.has(piece.id)) return [{ joistId: piece.id }];
    return direct.filter((block) => touches(block, piece)).map(({ id: blockId }) => ({ joistId: piece.id, blockId }));
  }).slice(0, 12);
}

export function evaluateDeckGuard(project: Project, postId: string, input: DeckGuardInput) {
  const { posts, level, framing } = deckGuardParts(project);
  const post = posts.find(({ id }) => id === postId);
  const deck = level.find(({ id }) => id === input.deckingId);
  const support = framing.find(({ id }) => id === input.supportId);
  const { heightIn, downwardLbf } = input;
  const issues: string[] = [];
  const comparisons = [`Guard top ${number(heightIn)} in above decking · separate ${guardPointLoadLbf} lbf outward and downward cases · ${number(guardPointLoadLbf * heightIn)} lbf·in outward moment at deck surface.`,
    `Downward assembly demand ${guardPointLoadLbf} lbf · recorded allowable ${number(downwardLbf)} lbf.`];
  if (heightIn < minimumGuardHeightIn - epsilon) issues.push(`The recorded height is below ${minimumGuardHeightIn} in for a required level-deck guard under 2021 IRC R312.1.2.`);
  if (downwardLbf < guardPointLoadLbf) issues.push("The downward assembly allowable is below the point-load demand.");
  if (!post || !deck || !support || new Set([post.id, deck.id, support.id]).size !== 3)
    return { comparisons, issues: [...issues, "Select a fixed upright wood post, a level decking member and separate sawn framing beneath the decking."], unavailable: true };
  if (!touches(deck, support, down)) issues.push("The decking needs modeled bearing against the selected support.");
  const depth = deck.size[levelFloorMember(deck)!.depthAxis];
  const deckTop = deck.position[1] + depth / 2;
  if (input.method === "top") {
    const throughDeck: Piece = { ...post, position: [post.position[0], post.position[1] - depth, post.position[2]] };
    if (!touches(post, deck, down) || !touches(throughDeck, support, down))
      issues.push("The post needs bearing on the decking with the selected framing under its footprint. Document anchorage into that framing.");
    if (hasAttachmentNotch(post, deckTop, deckTop + epsilon)) issues.push("A modeled notch at the nominal 4×4 post attachment conflicts with 2021 IRC R507.10.2.");
    comparisons.push(`Outward assembly demand ${guardPointLoadLbf} lbf · recorded allowable ${number(input.outwardLbf)} lbf at up to ${number(input.ratedHeightIn)} in.`);
    if (input.outwardLbf < guardPointLoadLbf) issues.push("The outward assembly allowable is below the point-load demand.");
    if (heightIn > input.ratedHeightIn + epsilon) issues.push("The guard height is above the documented assembly's applicability limit.");
  } else {
    const supportDepth = support.size[levelFloorMember(support)!.depthAxis];
    if (hasAttachmentNotch(post, support.position[1] - supportDepth / 2, support.position[1] + supportDepth / 2))
      issues.push("A modeled notch at the nominal 4×4 post attachment conflicts with 2021 IRC R507.10.2.");
    const patches = touchingWoodPatches(post, support).filter(({ normal }) => Math.abs(normal[1]) <= epsilon);
    const face = patches.reduce<(typeof patches)[number] | undefined>((largest, patch) =>
      !largest || patch.area > largest.area ? patch : largest, undefined);
    if (!face) {
      issues.push("Model a vertical retained contact face between the side-mounted post and its support.");
    } else {
      const normal = new Vector3(...face.normal);
      const plane = normal.dot(new Vector3(...face.center));
      const intervals = patches.filter((patch) => normal.dot(new Vector3(...patch.normal)) > 1 - epsilon &&
        Math.abs(normal.dot(new Vector3(...patch.center)) - plane) < epsilon).map(({ outline }) => {
        const heights = outline.map((point) => point[1]);
        return [Math.min(...heights), Math.max(...heights)];
      });
      const deckSide = new Vector3(...deck.position).sub(new Vector3(...post.position)).dot(normal);
      const outside = deckSide > 0;
      if ([input.tensionBelowIn, input.compressionBelowIn].some((below) =>
        !intervals.some(([fromY, toY]) => deckTop - below >= fromY - epsilon && deckTop - below <= toY + epsilon)))
        issues.push("Both recorded force centers need to fall within the height of the modeled post-to-support contact.");
      const demand = guardSideDemand(heightIn, input.tensionBelowIn, input.compressionBelowIn, outside);
      if (Math.abs(deckSide) <= epsilon) issues.push("Choose a decking member on the occupied side of the guard so the outward direction is clear.");
      else if (!demand) issues.push(`The centers have no resisting moment arm for this ${outside ? "exterior" : "interior"} side mount. Check the order and separation of the force centers.`);
      else {
        comparisons.push(`${outside ? "Exterior" : "Interior"} side mount · ${number(demand.armIn)} in between force centers.`,
          `Tension demand ${number(demand.tensionLbf)} lbf · recorded allowable ${number(input.tensionLbf)} lbf.`,
          `Compression demand ${number(demand.compressionLbf)} lbf · recorded allowable ${number(input.compressionLbf)} lbf.`);
        if (demand.tensionLbf > input.tensionLbf + epsilon) issues.push("The modeled tension demand exceeds the recorded connection allowable.");
        if (demand.compressionLbf > input.compressionLbf + epsilon) issues.push("The modeled compression demand exceeds the recorded bearing allowable.");
      }
    }
  }
  return { comparisons, issues: [...issues, ...connectionRoutes(input, post, deck, support, framing, project)], unavailable: false };
}

type Evidence = NonNullable<Project["deckGuardEvidence"]>[number];
type Review = {
  status: "missing" | "stale" | "unavailable" | "exceeded" | "within";
  detail: string;
  evidence?: Evidence;
  result?: ReturnType<typeof evaluateDeckGuard>;
};

export function reviewDeckGuard(project: Project, postId: string): Review {
  const evidence = project.deckGuardEvidence?.find((row) => row.postId === postId);
  if (!evidence) return { status: "missing", detail: "Choose side or top mounting and document the allowable loads and the connection to adjacent joists." };
  const { signature, postId: id, ...input } = evidence;
  if (signature !== signatureFor(project, id, input)) return { evidence, status: "stale", detail: "The modeled framing, fastener plans or project code settings changed. Reconfirm the attachment." };
  const result = evaluateDeckGuard(project, postId, input);
  if (result.unavailable) return { evidence, result, status: "unavailable", detail: "Model the required members to review this attachment." };
  return { evidence, result, status: result.issues.length ? "exceeded" : "within", detail: result.issues.length
    ? "The recorded attachment has unresolved checks."
    : "The recorded attachment is within the entered allowables and the modeled framing routes meet the contact checks." };
}

export function saveDeckGuard(project: Project, postId: string, input: DeckGuardInput | null): Project {
  const records = (project.deckGuardEvidence ?? []).filter((row) => row.postId !== postId);
  if (input) {
    if (!deckGuardParts(project).posts.some(({ id }) => id === postId)) throw Error("Choose a current fixed upright wood post.");
    const parsed = deckGuardInputSchema.parse(input);
    records.push({ ...parsed, postId, signature: signatureFor(project, postId, parsed) });
  }
  return { ...project, deckGuardEvidence: deckGuardEvidenceSchema.parse(records), guideFingerprint: null };
}

export function deckGuardLines(project: Project, { detail, evidence, result }: Review) {
  if (!evidence) return [detail];
  return [detail, `${evidence.method === "side" ? "Side-mounted" : "Top-mounted"} to ${partLabel(project, evidence.supportId)} through the recorded framing detail.`,
    ...result?.comparisons ?? [], ...result?.issues ?? [],
    `Attachment and source · ${evidence.detail} · ${evidence.source}.`,
    ...evidence.routes.map(({ joistId, blockId, detail: route }) => `Framing route · ${partLabel(project, evidence.supportId)} → ${blockId ? `${partLabel(project, blockId)} → ` : ""}${partLabel(project, joistId)} · ${route}.`)];
}

export function deckGuardGuideLines(project: Project) {
  if (!project.deckGuardEvidence?.length) return [];
  return [deckGuardScope, ...project.deckGuardEvidence.flatMap(({ postId }) => [
    `Guard post ${partLabel(project, postId)}.`, ...deckGuardLines(project, reviewDeckGuard(project, postId)),
  ])];
}
