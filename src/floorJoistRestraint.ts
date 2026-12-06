import { Vector3 } from "three";
import { touchingWoodPatches } from "./connectionContacts";
import { connectorPhysicalIntent } from "./connectorIntent";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { floorJoistReference } from "./floorJoistReference";
import { floorJoistRestraintEvidenceListSchema, floorJoistRestraintInputSchema,
  type FloorJoistRestraintEvidence, type FloorJoistRestraintInput } from "./floorJoistRestraintSchema";
import { bindingHash } from "./ideaBindingState";
import { material, type Piece, type Project } from "./model";
import { partLabel } from "./partLabels";
import type { SubfloorJoistReview } from "./subfloorJoists";
import { pieceThroughOpenings } from "./throughOpenings";

export const floorJoistRestraintSource = floorJoistReference.code;
export const floorJoistRestraintScope =
  "Screens joist-end rotation restraint against the 2021 R502.7 reference. Check attachments and actual load transfer. For D₀, D₁ and D₂, also check intermediate supports. Verify any manufacturer-specific framing and bridging requirements separately.";

type Framing = { piece: Piece; frame: NonNullable<ReturnType<typeof levelFloorMember>>; center: Vector3; radius: number };
type End = "start" | "far";
type RestraintOption = { key: string; label: string; memberIds: string[]; method: "rim" | "blocking" | "other"; signature: string };
type EndRestraint = {
  key: string; joistId: string; end: End; title: string; options: RestraintOption[];
  evidence?: FloorJoistRestraintEvidence;
  state: "documented" | "inputs" | "missing" | "stale" | "alternative";
  detail: string;
};

function framedMember(piece: Piece, moving: ReadonlySet<string>): Framing | undefined {
  if (piece.offcut || moving.has(piece.id) || !material(piece.material).wood ||
    material(piece.material).stockKind !== "linear" || piece.cutPlanes.length || pieceThroughOpenings(piece).length) return;
  const frame = levelFloorMember(piece);
  if (frame) return { piece, frame, center: new Vector3(...piece.position), radius: Math.hypot(...piece.size) / 2 };
}

function candidateSignature(project: Project, joist: Piece, members: Piece[]) {
  const ids = new Set([joist.id, ...members.map(({ id }) => id)]);
  return bindingHash([
    [joist, ...members].map((piece) => [piece.id, piece.material, piece.size, piece.stockLengthAxis,
      piece.cutStock?.id, piece.rotation, piece.position.map((value, i) => value - joist.position[i])]),
    project.fastenerPlans.filter(({ head, receiver }) => ids.has(head.pieceId) && ids.has(receiver.pieceId)).map(fastenerPhysicalIntent),
    project.connectorPlans.filter(({ base, post }) => ids.has(base.pieceId) && ids.has(post.pieceId)).map(connectorPhysicalIntent),
    project.sections.flatMap(({ floorHangerPlan }) => {
      if (!floorHangerPlan) return [];
      const ends = floorHangerPlan.ends.filter(({ joistId, rimId }) => ids.has(joistId) && ids.has(rimId));
      return ends.length ? [[floorHangerPlan.productId, floorHangerPlan.flangeReach, ends.map(({ joistId, rimId }) => [joistId, rimId])]] : [];
    }),
  ]);
}

export function floorJoistRestraintChecks(project: Project, reviews: readonly SubfloorJoistReview[]) {
  const joistIds = new Set(reviews.flatMap(({ rows }) => rows.map(({ id }) => id)));
  const byPanel = new Map<string, EndRestraint[]>();
  if (!joistIds.size) return byPanel;
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const framing = project.pieces.flatMap((piece) => framedMember(piece, moving) ?? []);
  const byId = new Map(framing.map((member) => [member.piece.id, member]));
  const evidence = new Map(project.floorJoistRestraintEvidence?.map((record) => [`${record.joistId}/${record.end}`, record]));
  const patches = new Map<string, ReturnType<typeof touchingWoodPatches>>();
  const contact = (joist: Framing, cross: Framing) => {
    if (joist.center.distanceToSquared(cross.center) > (joist.radius + cross.radius + epsilon) ** 2) return [];
    const key = `${joist.piece.id}/${cross.piece.id}`;
    let result = patches.get(key);
    if (!result) {
      result = touchingWoodPatches(joist.piece, cross.piece);
      patches.set(key, result);
    }
    return result;
  };
  const dot = (normal: number[], direction: Vector3) => normal[0] * direction.x + normal[1] * direction.y + normal[2] * direction.z;
  const cache = new Map<string, EndRestraint[]>();
  for (const review of reviews) {
    const checks = review.rows.flatMap(({ id, ends }): EndRestraint[] => {
      const cached = cache.get(id);
      if (cached) return cached;
      const joist = byId.get(id);
      const results = (["start", "far"] as const).map((end, index): EndRestraint => {
        const key = `${id}/${end}`;
        const title = `${partLabel(project, id)} · ${end === "start" ? "Start" : "Far"} end`;
        const saved = evidence.get(key);
        const base = { key, joistId: id, end, title, evidence: saved };
        if (!joist) return { ...base, options: [], state: saved ? "stale" : "missing",
          detail: "A fixed rectangular solid-lumber joist is needed for this geometry check. Verify its applicable restraint detail." };
        const { piece, frame } = joist;
        const depth = piece.size[frame.depthAxis];
        const far = index === 1;
        const length = frame.long;
        const stations = ends[index]?.inches ?? 0;
        const options: RestraintOption[] = [];
        for (const cross of framing) {
          if (cross === joist || Math.abs(frame.direction.dot(cross.frame.direction)) > epsilon) continue;
          const contacts = contact(joist, cross);
          const endContact = contacts.some(({ normal, area }) =>
            (far ? 1 : -1) * dot(normal, frame.direction) >= 1 - epsilon && Math.abs(area - frame.wide * depth) <= epsilon);
          if (endContact) {
            options.push({
              key: `rim/${cross.piece.id}`, label: `Full-depth rim or header ${partLabel(project, cross.piece.id)}`,
              method: "rim", memberIds: [cross.piece.id], signature: candidateSignature(project, piece, [cross.piece]),
            });
            continue;
          }
          const thickness = cross.frame.wide;
          if (thickness < 1.5 - epsilon || Math.abs(cross.piece.size[cross.frame.depthAxis] - depth) > epsilon)
            continue;
          const offset = cross.center.clone().sub(frame.origin);
          const center = offset.dot(frame.direction);
          const atBearing = far ? center + thickness / 2 >= length - stations - epsilon && center - thickness / 2 < length - epsilon
            : center - thickness / 2 <= stations + epsilon && center + thickness / 2 > epsilon;
          if (!atBearing) continue;
          const sign = Math.sign(offset.dot(frame.across));
          const fullSide = (a: Framing, direction: Vector3, side: number) => contact(a, cross).some(({ normal, area }) =>
            side * dot(normal, direction) >= 1 - epsilon && Math.abs(area - thickness * depth) <= epsilon);
          if (!fullSide(joist, frame.across, sign)) continue;
          const neighbor = framing.find((candidate) => candidate !== joist && joistIds.has(candidate.piece.id) &&
            Math.abs(candidate.frame.direction.dot(frame.direction)) >= 1 - epsilon &&
            fullSide(candidate, frame.across, -sign));
          if (!neighbor) continue;
          options.push({
            key: `blocking/${cross.piece.id}/${neighbor.piece.id}`,
            label: `Full-depth blocking ${partLabel(project, cross.piece.id)} to ${partLabel(project, neighbor.piece.id)}`,
            method: "blocking", memberIds: [cross.piece.id, neighbor.piece.id],
            signature: candidateSignature(project, piece, [cross.piece, neighbor.piece]),
          });
        }
        const matched = options.length > 0;
        options.push({ key: "other", label: "Separately designed restraint detail", method: "other", memberIds: [],
          signature: candidateSignature(project, piece, []) });
        const current = saved && options.find(({ key, signature }) => key === saved.optionKey && signature === saved.signature);
        if (saved && !current) return { ...base, options, state: "stale",
          detail: "The modeled restraint or joint plans changed. Confirm the current attachment and source again." };
        if (current?.method === "other") return { ...base, options, state: "alternative",
          detail: "A separate restraint detail is recorded. Verify its applicability and installation." };
        if (current) return { ...base, options, state: "documented",
          detail: `${current.label}. The attachment detail is recorded for this geometry.` };
        if (matched) return { ...base, options, state: "inputs",
          detail: `${options[0].label} matches the modeled geometry. Record the attachment detail.` };
        return { ...base, options, state: "missing",
          detail: "No full-depth rim attachment or nominal 2 in solid blocking layout was found here. Model the restraint or record a separately designed detail." };
      });
      cache.set(id, results);
      return results;
    });
    byPanel.set(review.panelId, checks);
  }
  return byPanel;
}

export function saveFloorJoistRestraint(project: Project, row: EndRestraint, input: FloorJoistRestraintInput | null) {
  const records = (project.floorJoistRestraintEvidence ?? []).filter(({ joistId, end }) => joistId !== row.joistId || end !== row.end);
  if (input) {
    const parsed = floorJoistRestraintInputSchema.parse(input);
    const option = row.options.find(({ key }) => key === parsed.optionKey);
    if (!option) throw Error("Choose a current joist-end restraint detail before saving.");
    records.push({ ...parsed, joistId: row.joistId, end: row.end, signature: option.signature });
  }
  return { ...project, floorJoistRestraintEvidence: floorJoistRestraintEvidenceListSchema.parse(records), guideFingerprint: null };
}

export type FloorJoistEndRestraint = EndRestraint;

export function floorJoistRestraintLine({ title, detail, evidence }: FloorJoistEndRestraint) {
  return `${title}. ${detail}${evidence ? ` Restraint basis · ${evidence.source}.` : ""}`;
}
