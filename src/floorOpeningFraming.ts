import { Vector3 } from "three";
import { touchingWoodPatches, woodBearingSurfaces } from "./connectionContacts";
import { floorBearingSeats, floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { floorHangerCapacityText, floorHangerPlanReviews } from "./floorHangerPlans";
import { isSawnFramingStock } from "./floorJoistCuts";
import { floorJoistReference } from "./floorJoistReference";
import { floorOpeningExceeded, floorOpeningLoadLines, reviewFloorOpeningLoad, type FloorOpeningLoadReview,
  type OpeningLoadJoint, type OpeningLoadMember } from "./floorOpeningLoads";
import { formatPreciseInches as dim } from "./measurement";
import { material, type Piece, type Project, type V3 } from "./model";
import { partLabel } from "./partLabels";
import { prepareCollisionBox, prepareCollisionSolid, solidOverlap } from "./solidCollision";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { isSubfloorBlank } from "./subfloor";
import { subfloorReference } from "./subfloorReference";
import { openingAxes, pieceThroughOpenings } from "./throughOpenings";

export const floorOpeningSource = floorJoistReference.code;
export const floorOpeningScope =
  "2021 Seattle Residential Code R502.10 and Figure R502.2. The model shows geometry and recorded joint details. Verify actual gravity loads, built-up member fastening, supports, diaphragm details and the locally adopted code before cutting joists.";
export const floorOpeningHold = "Resolve the opening framing review before cutting floor framing.";
export const floorOpeningCheckId = (id: string) => `floor-opening-${id}`;

type Axis = 0 | 1;
type Side = 0 | 1;
type Interval = [number, number];
type Member = OpeningLoadMember & { depth: number };
type Check = { label: string; detail: string; state: "conflict" | "review" | "matched"; ids: string[] };
type Joint = OpeningLoadJoint & { label: string; detail: string };
export type FloorOpeningReview = {
  id: string; panelId: string; title: string; memberIds: string[]; checks: Check[]; joints: Joint[];
  state: "conflict" | "review" | "layout" | "bay";
  load: FloorOpeningLoadReview;
};

const axes: Axis[] = [0, 1];
const sides: Side[] = [0, 1];
const other = (axis: Axis): Axis => axis === 0 ? 1 : 0;
const opposite = (side: Side): Side => side === 0 ? 1 : 0;
const covers = (outer: Interval, inner: Interval) => outer[0] <= inner[0] + epsilon && outer[1] >= inner[1] - epsilon;
const gap = (a: number, b: number) => Math.abs(a - b);
const same = (a: number, b: number) => gap(a, b) <= epsilon;
const length = ([from, to]: Interval) => to - from;
const overlap = (a: Interval, b: Interval) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
const pairKey = (from: string, to: string) => `${from}/${to}`;
const isFraming = (piece: Piece) => !piece.offcut && material(piece.material).wood && material(piece.material).stockKind === "linear";
const splitSpan = 48;
const hangerSpan = 72;
const singleTrimmerReach = 36;

export const floorOpeningStatus: Record<FloorOpeningReview["state"], string> = {
  conflict: "Framing conflict", review: "Framing needs review", layout: "Framing geometry matched", bay: "Cut between modeled joists",
};

/** Start with the real sheathing opening and derive all four frame edges in its local horizontal axes. */
export function floorOpeningReviews(project: Project, panelId?: string): FloorOpeningReview[] {
  const panels = project.pieces.filter((piece) => (!panelId || piece.id === panelId) && isSubfloorBlank(piece) &&
    piece.rectangularOpenings?.some(({ source }) => !source));
  if (!panels.length) return [];
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const framingPieces = project.pieces.filter(isFraming);
  const framing = framingPieces.flatMap((piece) => {
    const frame = levelFloorMember(piece);
    if (!frame) return [];
    const depth = piece.size[frame.depthAxis];
    return [{ piece, frame, depth, top: piece.position[1] + depth / 2,
      intact: !piece.cutPlanes.length && !pieceThroughOpenings(piece).length && !moving.has(piece.id) }];
  });
  const hangerPairs = new Map(floorHangerPlanReviews(project).flatMap(({ rows }) => rows.flatMap(({ end, issue, capacity }) =>
    !issue ? [[pairKey(end.joistId, end.rimId), capacity] as const] : [])));
  const fastenerPairs = new Set(project.fastenerPlans.flatMap(({ head, receiver }) =>
    [pairKey(head.pieceId, receiver.pieceId), pairKey(receiver.pieceId, head.pieceId)]));

  return panels.flatMap((panel) => {
    const thickness = stockAxes(panel).thickness;
    const plane = openingAxes(thickness);
    const directions = plane.map((axis) => {
      const unit: [number, number, number] = [0, 0, 0];
      unit[axis] = 1;
      return new Vector3(...rotate(unit, panel.rotation));
    });
    const panelBottom = panel.position[1] - panel.size[thickness] / 2;
    const origin = new Vector3(...panel.position);
    const members: Member[] = framing.flatMap(({ piece, frame, depth, top, intact }) => {
      if (!same(top, panelBottom)) return [];
      const axis = axes.find((i) => Math.abs(frame.direction.dot(directions[i])) >= 1 - epsilon);
      if (axis === undefined) return [];
      const offset = new Vector3(...piece.position).sub(origin);
      const limits = axes.map((i): Interval => {
        const center = offset.dot(directions[i]);
        const half = (i === axis ? frame.long : frame.wide) / 2;
        return [center - half, center + half];
      }) as Member["limits"];
      return [{ piece, axis, limits, depth, frame, intact, forward: frame.direction.dot(directions[axis]) > 0 }];
    });
    const modeled = new Set(members.map(({ piece }) => piece.id));
    const otherSolids = framingPieces.filter(({ id }) => !modeled.has(id)).flatMap((piece) => {
      const solid = prepareCollisionSolid(piece);
      return solid && solid.bounds.max[1] > panelBottom - 0.125 + epsilon && solid.bounds.min[1] < panelBottom - epsilon
        ? [{ piece, solid }] : [];
    });

    return panel.rectangularOpenings!.flatMap((opening, index): FloorOpeningReview[] => {
      if (opening.source || opening.axis !== thickness) return [];
      const limits = axes.map((i): Interval =>
        [opening.center[i] - opening.spans[i] / 2, opening.center[i] + opening.spans[i] / 2]) as [Interval, Interval];
      const title = `${partLabel(project, panel.id)} · Opening ${index + 1} · ${opening.spans.map(dim).join(" × ")}`;
      const checks: Check[] = [], joints: Joint[] = [];
      const ids = new Set([panel.id]);
      const add = (state: Check["state"], label: string, detail: string, pieces: Member[] = []) => {
        const memberIds = pieces.map(({ piece }) => piece.id);
        memberIds.forEach((id) => ids.add(id));
        checks.push({ label, detail, state, ids: memberIds });
      };
      const finish = (state: FloorOpeningReview["state"], load = reviewFloorOpeningLoad(project, panel, index)): FloorOpeningReview[] =>
        [{ id: `${panel.id}/${index}`, panelId: panel.id, title, memberIds: [...ids], checks, joints, state, load }];
      if (moving.has(panel.id) || axes.some((i) => limits[i][0] <= -panel.size[plane[i]] / 2 + epsilon ||
          limits[i][1] >= panel.size[plane[i]] / 2 - epsilon)) {
        add("review", "Opening perimeter", "Review the full perimeter across adjoining sheets or moving parts. This check needs one enclosed opening in a fixed sheet.");
        return finish("review");
      }

      const crossing = members.filter(({ limits: bounds }) => axes.every((i) => overlap(bounds[i], limits[i]) > epsilon));
      if (crossing.length) add("conflict", "Framing crosses the opening",
        `The opening overlaps ${crossing.map(({ piece }) => partLabel(project, piece.id)).join(", ")}. Route around the framing or design the headers, trimmers and transfers before cutting a member.`, crossing);
      const bladeSize: V3 = [0.125, 0.125, 0.125];
      axes.forEach((i) => { bladeSize[plane[i]] = opening.spans[i]; });
      const location = origin.clone().addScaledVector(directions[0], opening.center[0])
        .addScaledVector(directions[1], opening.center[1]).setY(panelBottom - 0.0625);
      const cut = prepareCollisionBox(bladeSize, location.toArray(), panel.rotation);
      const irregular = otherSolids.filter(({ solid }) => solidOverlap(cut, solid, epsilon));
      if (irregular.length) {
        irregular.forEach(({ piece }) => ids.add(piece.id));
        add("conflict", "Framing at the cut edge",
          `${irregular.map(({ piece }) => partLabel(project, piece.id)).join(", ")} intersects the opening below the sheet. Verify the skewed or offset framing in section.`);
      }
      const runs = axes.map((axis) => sides.map((side) => edgePlies(members, limits, axis, side)));
      const stubGroups = axes.map((axis) => sides.map((side) => {
        const header = runs[other(axis)][side];
        const face = header.at(-1)?.limits[axis][side] ?? limits[axis][side];
        return members.filter((m) => m.axis === axis && covers(limits[other(axis)], m.limits[other(axis)]) &&
          (side === 0 ? m.limits[axis][0] < face - epsilon : m.limits[axis][1] > face + epsilon) &&
          // A nearly aligned stub is worth inspecting even if it stops short of the receiving face.
          gap(m.limits[axis][opposite(side)], face) <= 3.5 + epsilon);
      }));
      const axisEvidence = axes.filter((axis) => crossing.some((m) => m.axis === axis) || stubGroups[axis].some((stubs) => stubs.length));
      if (axisEvidence.length !== 1) {
        const bay = !irregular.length && !axisEvidence.length && axes.some((axis) => length(limits[other(axis)]) <= subfloorReference.maxSpacing &&
          betweenUncutJoists(members, limits, axis));
        if (bay) {
          add("matched", "Continuous joist bay", "The cut lies between continuous joists. Verify support for the sheathing edges and the opening's intended use.");
          return finish("bay");
        }
        add("review", "Joist direction", "Model the interrupted joists and their end framing so the header and trimmer directions can be identified.");
        return finish(crossing.length || irregular.length ? "conflict" : "review");
      }

      const axis = axisEvidence[0], across = other(axis);
      const headers = runs[across], trimmers = runs[axis], stubs = stubGroups[axis];
      const span = length(limits[across]);
      const trimmerMembers = trimmers.flat();
      const bearing = woodBearingSurfaces(project, new Set(trimmerMembers.map(({ piece }) => piece.id)));
      const supportSpans = new Map(bearing.map((surface) => {
        const member = trimmerMembers.find(({ piece }) => piece.id === surface.piece.id)!;
        const seats = floorBearingSeats(surface, member.frame, moving).filter(({ fullWidth, inches }) =>
          fullWidth && inches >= floorJoistReference.woodSeat - epsilon);
        // Compare the face of a full-width, modeled end bearing on each end.
        const start = seats.find((seat) => same(seat.start, 0));
        const far = seats.find((seat) => same(seat.end, member.frame.long));
        const bounds = member.limits[axis];
        const clear = start && far && start.end < far.start - epsilon
          ? member.forward ? [bounds[0] + start.end, bounds[0] + far.start] : [bounds[1] - far.start, bounds[1] - start.end]
          : undefined;
        return [member.piece.id, clear] as const;
      }));
      const comparisonMembers = stubs.flat();

      sides.forEach((side) => {
        const trimmer = trimmers[side];
        const header = headers[side];
        const minimum = span > splitSpan + epsilon ? 2 : 1;
        const headerLabel = `Header ${side + 1}`, trimmerLabel = `Trimmer ${side + 1}`;
        if (header.length < minimum) add("conflict", headerLabel,
          `${dim(span)} clear span. Model ${minimum === 2 ? "two adjacent header plies for spans over 48 in" : "the header across the opening"}.`, header);
        else if (header.length !== minimum || !matchingPlySizes(header) || (minimum === 1 && header.some((ply) =>
          comparisonMembers.some((stub) => !same(ply.depth, stub.depth) || !same(ply.frame.wide, stub.frame.wide)))))
          add("review", headerLabel, "Verify the header cross section against the interrupted joists and check any built-up member design.", [...header, ...comparisonMembers]);
        else add("matched", headerLabel, `${dim(span)} clear span · ${header.length} modeled ${header.length === 1 ? "ply" : "plies"}.`, header);

        const supported = trimmer.length >= minimum && matchingPlySizes(trimmer);
        const seats = trimmer.map(({ piece }) => supportSpans.get(piece.id));
        if (trimmer.length < minimum) add("conflict", trimmerLabel,
          `Model ${minimum === 2 ? "two continuous adjacent trimmer plies for a header span over 48 in" : "the continuous trimmer along the opening"}.`, trimmer);
        else if (!supported || seats.some((seat) => !seat)) add("review", trimmerLabel,
          "Verify that the trimmer plies transfer load into sound end bearings or documented hangers.", trimmer);
        else add("matched", trimmerLabel, `${trimmer.length} modeled ${trimmer.length === 1 ? "ply has" : "plies have"} full-width wood bearing at both ends.`, trimmer);

        if (trimmer.length === 1 && seats[0]) {
          const [from, to] = seats[0];
          for (const end of sides) {
            const head = headers[end][0];
            if (!head || !stubs[end].length) continue;
            const [a, b] = head.limits[axis];
            const distance = Math.max(0, Math.min(b - from, to - a));
            add(distance > singleTrimmerReach + epsilon ? "conflict" : "matched",
              `${trimmerLabel} bearing distance to header ${end + 1}`,
              `${dim(distance)} from the bearing face to the far edge of the header · 36 in comparison for a single trimmer carrying a single header.`, [...trimmer, head]);
          }
          if (stubs.every((rows) => rows.length)) add("review", trimmerLabel,
            "Two headers deliver joist reactions to this single trimmer. Check their combined effects and connection capacities.", trimmer);
        }
      });

      function joint(from: Member, to: Member, label: string, requiredHanger = false) {
        ids.add(from.piece.id);
        ids.add(to.piece.id);
        const key = pairKey(from.piece.id, to.piece.id);
        const fullEnd = touchingWoodPatches(from.piece, to.piece).some(({ area, normal }) =>
          Math.abs(new Vector3(...normal).dot(from.frame.direction)) > 1 - epsilon &&
          same(area, from.depth * from.frame.wide));
        const hanger = hangerPairs.get(key);
        const detail = !fullEnd ? "The modeled end lacks full contact. Check fit and the listed hanger's allowable gap."
          : hanger ? `A current hanger fit is recorded. ${floorHangerCapacityText(hanger)} Verify the actual reaction and installed fasteners.`
          : requiredHanger ? "Record a compatible hanger for the header-to-trimmer connection over a 72 in span."
          : fastenerPairs.has(key) ? "A fastener plan exists. Verify the detail and capacity for this load transfer."
          : "Full end contact is modeled. Record the hanger or other applicable load-transfer detail.";
        joints.push({ from: from.piece.id, to: to.piece.id, label, detail, contact: fullEnd, hanger });
        if (!fullEnd || !hanger || "issue" in hanger) add("review", label, detail, [from, to]);
      }

      sides.forEach((side) => {
        const header = headers[side], trimmer = trimmers[side];
        for (const ply of header) for (const end of sides) if (trimmers[end][0])
          joint(ply, trimmers[end][0], `Header ${side + 1} to trimmer ${end + 1}`, span > hangerSpan + epsilon);
        const outside = header.at(-1);
        if (outside) for (const stub of stubs[side]) joint(stub, outside, `Interrupted joist ${partLabel(project, stub.piece.id)} to header ${side + 1}`);
        if (header.length > 1 || trimmer.length > 1) add("review", "Built-up member design",
          "Verify that the plies are fastened to transfer reactions and that the combined section is adequate for the actual loads.", [...header, ...trimmer]);
      });
      if (!comparisonMembers.length) add("review", "Interrupted joists", "Show the interrupted joist ends after checking the framing design. A crossing joist is still modeled.", crossing);
      if ([...headers.flat(), ...trimmers.flat(), ...comparisonMembers].some((member) => !member.intact))
        add("review", "Member shape or movement", "Confirm fixed, intact framing or provide a design for the altered members.");
      if ([...headers.flat(), ...trimmers.flat(), ...comparisonMembers].some(({ piece }) => !isSawnFramingStock(piece.material)))
        add("review", "Framing material", "Verify the framing stock. Engineered lumber and other systems need their applicable opening and connection details.");
      const load = reviewFloorOpeningLoad(project, panel, index, {
        axis, span: limits[across], headers, trimmers, stubs, joints, blocked: crossing.length > 0 || irregular.length > 0,
      });
      for (const { supportId } of load.solution?.bearings ?? []) ids.add(supportId);
      if (load.issue) add("review", "Saved load case", load.issue);
      for (const transfer of floorOpeningExceeded(load)) {
        transfer.toIds.forEach((id) => ids.add(id));
        add("conflict", transfer.label, `Opening load alone delivers ${Number(transfer.force.toFixed(2))} lbf, above the recorded ${transfer.allowance} lbf allowance.`);
      }
      const state = checks.some(({ state }) => state === "conflict") ? "conflict"
        : checks.some(({ state }) => state === "review") ? "review" : "layout";
      return finish(state, load);
    });
  });
}

function edgePlies(members: Member[], limits: [Interval, Interval], axis: Axis, side: Side) {
  const across = other(axis);
  const aligned = members.filter((member) => member.axis === axis && covers(member.limits[axis], limits[axis]));
  const plies: Member[] = [];
  let edge = limits[across][side];
  // Walk outward through contiguous plies. Stop at ambiguity instead of counting overlapping stock.
  for (;;) {
    const touching = aligned.filter((member) => !plies.includes(member) && same(member.limits[across][opposite(side)], edge));
    if (touching.length !== 1) return plies;
    const ply = touching[0];
    plies.push(ply);
    edge = ply.limits[across][side];
  }
}

function matchingPlySizes(plies: Member[]) {
  return plies.length > 0 && plies.every((member) =>
    same(member.depth, plies[0].depth) && same(member.frame.wide, plies[0].frame.wide));
}

function betweenUncutJoists(members: Member[], limits: [Interval, Interval], axis: Axis) {
  const across = other(axis);
  const joists = members.filter((m) => m.axis === axis && m.intact && covers(m.limits[axis], limits[axis]));
  const low = joists.filter((m) => m.limits[across][1] <= limits[across][0] + epsilon)
    .sort((a, b) => b.limits[across][1] - a.limits[across][1])[0];
  const high = joists.filter((m) => m.limits[across][0] >= limits[across][1] - epsilon)
    .sort((a, b) => a.limits[across][0] - b.limits[across][0])[0];
  return low && high && (high.limits[across][0] + high.frame.wide / 2) -
    (low.limits[across][1] - low.frame.wide / 2) <= subfloorReference.maxSpacing + epsilon;
}

export function floorOpeningReviewLines(review: FloorOpeningReview) {
  return [
    `${review.title} · ${floorOpeningStatus[review.state]}.`,
    ...review.checks.map(({ label, detail }) => `${label}. ${detail}`),
    ...review.joints.filter(({ label, detail }) => !review.checks.some((check) => check.label === label && check.detail === detail))
      .map(({ label, detail }) => `${label}. ${detail}`),
    ...floorOpeningLoadLines(review.load),
  ];
}

export function floorOpeningGuideLines(project: Project, reviews = floorOpeningReviews(project)) {
  return reviews.length ? [floorOpeningScope, ...reviews.flatMap(floorOpeningReviewLines)] : [];
}

export function floorOpeningHoldIds(reviews: FloorOpeningReview[]) {
  return new Set(reviews.filter(({ state }) => state !== "bay").flatMap(({ memberIds }) => memberIds));
}
