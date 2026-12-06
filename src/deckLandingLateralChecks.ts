import type { Vector3 } from "three";
import { retainedWoodFaces, touchingWoodPatches } from "./connectionContacts";
import { landingLateralForces, type BracedLandingFrame, type LandingCorner } from "./deckLandingLateralForces";
import { landingFrameLabels, type LandingFrameFace } from "./deckLandingLateralSchema";
import { landingSoilScope, reviewLandingSoilCase } from "./deckLandingSoilChecks";
import { stairLandingBearingGrid } from "./deckStairLandingFoundation";
import type { DeckStairLandingInput } from "./deckStairLandingSchema";
import { stairDimension } from "./deckStairLayout";
import type { StairSurvey } from "./deckStairSurvey";
import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { comparePostConnectionCase } from "./floorPostConnections";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";

type Capacity = NonNullable<DeckStairLandingInput["capacity"]>;
type Face = { face: LandingFrameFace; axis: "travel" | "cross"; stationIn: number; direction: Vector3; normal: Vector3; posts: [Piece, Piece] };
const dot = (point: V3, axis: Vector3) => point[0] * axis.x + point[1] * axis.y + point[2] * axis.z;
export const landingLateralScope = "Rigid landing diaphragm with four orthogonal elastic braced frames and a single two-way diagonal per face. Use documented load cases, effective stiffnesses and system allowables. Horizontal forces act at the post tops, with plan torque measured about the center of the modeled post rectangle.";

function lateralGrid(project: Project, low: StairSurvey, capacity: Capacity) {
  const surveyed = stairLandingBearingGrid(project, low, capacity);
  if (!surveyed.grid) return { error: surveyed.reason ?? "Resolve the landing bearing grid." };
  const [a, b] = surveyed.grid;
  if (a.posts.some(({ acrossIn }, index) => Math.abs(acrossIn - b.posts[index].acrossIn) > epsilon))
    return { error: "Align the four posts into a rectangle before using the orthogonal bracing comparison." };
  const x = (a.stationIn + b.stationIn) / 2, z = (a.posts[0].acrossIn + a.posts[1].acrossIn) / 2;
  const corners: LandingCorner[] = [a, b].flatMap(({ stationIn, posts }) => posts.map(({ id, acrossIn }) => ({
    id, travelIn: stationIn - x, crossIn: acrossIn - z,
  })));
  const byId = new Map(project.pieces.map((piece) => [piece.id, piece]));
  const post = (row: typeof a, i: 0 | 1) => byId.get(row.posts[i].id)!;
  const heights = corners.map(({ id }) => {
    const ys = retainedWoodFaces(byId.get(id)!).flatMap(({ points }) => points.map((point) => point[1]));
    return { bottom: Math.min(...ys), top: Math.max(...ys) };
  });
  const { top, bottom } = heights[0];
  if (top - bottom <= epsilon || heights.some((h) => Math.abs(h.top - top) > epsilon || Math.abs(h.bottom - bottom) > epsilon))
    return { error: "The rectangular braced-frame model requires four post tops at one elevation and four bases at one elevation." };
  const faces: Face[] = [
    { face: "travel-left", axis: "travel", stationIn: a.posts[1].acrossIn - z, direction: low.along, normal: low.across, posts: [post(a, 1), post(b, 1)] },
    { face: "travel-right", axis: "travel", stationIn: a.posts[0].acrossIn - z, direction: low.along, normal: low.across, posts: [post(a, 0), post(b, 0)] },
    { face: "cross-lower", axis: "cross", stationIn: a.stationIn - x, direction: low.across, normal: low.along, posts: [post(a, 0), post(a, 1)] },
    { face: "cross-upper", axis: "cross", stationIn: b.stationIn - x, direction: low.across, normal: low.along, posts: [post(b, 0), post(b, 1)] },
  ];
  return { faces, corners, top, bottom };
}

function surveyBrace(face: Face, brace: Piece, stiffnessLbfPerIn: number, top: number, bottom: number) {
  const lengthAxis = stockAxes(brace).length;
  const local: V3 = [0, 0, 0];
  local[lengthAxis] = 1;
  const direction = rotate(local, brace.rotation);
  const horizontal = dot(direction, face.direction);
  if (Math.abs(dot(direction, face.normal)) > epsilon || Math.abs(horizontal) <= epsilon || Math.abs(direction[1]) <= epsilon)
    return { error: "Align the diagonal in the perimeter frame plane." };
  const contacts = face.posts.map((post) => {
    const station = dot(post.position, face.direction);
    const alongBrace = (station - dot(brace.position, face.direction)) / horizontal;
    const elevation = brace.position[1] + alongBrace * direction[1];
    const patches = touchingWoodPatches(brace, post);
    const edge = patches.some(({ outline, normal }) => {
      if (Math.abs(dot(normal, face.normal)) < 1 - epsilon) return false;
      const sides = outline.map((point, index) => {
        const next = outline[(index + 1) % outline.length], x = dot(point, face.direction);
        return (dot(next, face.direction) - x) * (elevation - point[1]) - (next[1] - point[1]) * (station - x);
      });
      return sides.every((side) => side >= -epsilon) || sides.every((side) => side <= epsilon);
    });
    return edge && Math.abs(alongBrace) <= brace.size[lengthAxis] / 2 + epsilon ? { station, elevation, postId: post.id } : undefined;
  });
  const [a, b] = contacts;
  if (!a || !b) return { error: "The diagonal needs retained side contact over both post centerlines at its modeled connection elevations." };
  const lower = a.elevation < b.elevation ? a : b, upper = lower === a ? b : a;
  if (upper.elevation - lower.elevation <= epsilon || lower.elevation < bottom - epsilon || upper.elevation > top + epsilon)
    return { error: "The diagonal connection elevations need to lie between the modeled post base and top planes." };
  const frame: BracedLandingFrame = { face: face.face, axis: face.axis, stationIn: face.stationIn, spanIn: b.station - a.station, heightIn: top - bottom,
    stiffnessLbfPerIn, directionCosine: Math.abs(horizontal), posts: [a.postId, b.postId], lowerPostId: lower.postId };
  return { frame, lowerTailIn: Math.max(0, lower.elevation - bottom), upperTailIn: Math.max(0, top - upper.elevation),
    sideOffsetIn: Math.abs(dot(brace.position, face.normal) - dot(face.posts[0].position, face.normal)) };
}

const amount = stairDimension;

export function reviewLandingLateral(project: Project, low: StairSurvey, capacity: Capacity, supportIssues: readonly string[]) {
  const input = capacity.lateral;
  if (!input) return { issues: [], lines: [] };
  if (supportIssues.length) return { issues: ["Resolve the modeled bearing routes before comparing lateral bracing."], lines: [] };
  const envelope = lateralGrid(project, low, capacity);
  if (!envelope.faces) return { issues: [envelope.error ?? "Model four aligned support posts."], lines: [] };
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const braces = project.pieces.filter((piece) => !piece.offcut && !moving.has(piece.id) && isSawnFramingStock(piece.material));
  const issues: string[] = [], lines: string[] = [landingLateralScope, `Lateral design basis · ${input.source}.`];
  const frames = envelope.faces.flatMap((face) => {
    const detail = input.frames.find(({ face: name }) => name === face.face)!;
    const brace = braces.find(({ id }) => id === detail.braceId);
    const name = landingFrameLabels[face.face];
    if (!brace) {
      issues.push(`${name} needs its recorded fixed sawn diagonal.`);
      return [];
    }
    const surveyed = surveyBrace(face, brace, detail.stiffnessLbfPerIn, envelope.top, envelope.bottom);
    if (!surveyed.frame) {
      issues.push(`${name} · ${surveyed.error}`);
      return [];
    }
    lines.push(`${name} · ${partLabel(project, brace.id)} · ${detail.stiffnessLbfPerIn} lbf/in effective stiffness · ${amount(surveyed.upperTailIn)} in above the upper brace connection, ${amount(surveyed.lowerTailIn)} in below the lower connection and ${amount(surveyed.sideOffsetIn)} in side offset from the post plane.`);
    return [{ ...surveyed, detail }];
  });
  if (issues.length) return { issues, lines };
  if (input.soil) {
    lines.push(landingSoilScope, `Soil-plane transfer and sliding basis · ${input.soil.source}.`);
    if (capacity.footings) lines.push(`Gross soil bearing basis · ${capacity.footings.soilSource}.`);
  }
  for (const action of input.cases) {
    const result = landingLateralForces(frames.map(({ frame }) => frame), envelope.corners, action);
    if (!result) {
      issues.push(`${action.name} cannot be resolved with the recorded bracing stiffness and layout.`);
      continue;
    }
    lines.push(`${action.name} · ${action.travelLbf} lbf along travel · ${action.crossLbf} lbf across · ${action.torqueLbfIn} lbf·in plan torque · ${amount(result.maxDriftIn)} in peak corner displacement · ${amount(result.twist * 180 / Math.PI)}° twist.`);
    if (result.maxDriftIn > input.driftLimitIn + epsilon) issues.push(`${action.name} exceeds the documented ${input.driftLimitIn} in corner displacement limit.`);
    for (const force of result.frames) {
      const { detail, upperTailIn, lowerTailIn, sideOffsetIn } = frames.find(({ frame }) => frame.face === force.face)!;
      const name = landingFrameLabels[force.face];
      const shear = Math.abs(force.shearLbf), axial = Math.abs(force.diagonalLbf);
      const mode = force.diagonalLbf >= 0 ? "tension" : "compression";
      const tail = shear * Math.max(upperTailIn, lowerTailIn);
      lines.push(`${action.name} · ${name} · ${amount(shear)} lbf frame shear · ${amount(axial)} lbf brace ${mode} · ${amount(tail)} lbf·in peak post-end moment · ${amount(shear * sideOffsetIn)} lbf·in local side-mount torsion for the connection detail.`);
      if (shear > detail.collectorLbf + epsilon) issues.push(`${action.name} · ${name} shear exceeds the documented diaphragm transfer allowable.`);
      if (axial > (mode === "tension" ? detail.tensionLbf : detail.compressionLbf) + epsilon)
        issues.push(`${action.name} · ${name} brace ${mode} exceeds the documented assembly allowable.`);
      if (tail > detail.tailMomentLbfIn + epsilon) issues.push(`${action.name} · ${name} post-end moment exceeds the documented allowance.`);
    }
    for (const base of result.bases) {
      const rating = input.bases.find(({ postId }) => postId === base.postId);
      const label = partLabel(project, base.postId);
      const uplift = Math.max(-base.netDownLbf, 0);
      const shears = Math.max(Math.abs(base.travelLbf), Math.abs(base.crossLbf));
      const loaded = shears > epsilon || uplift > epsilon || base.netDownLbf > epsilon;
      const hasAxial = action.axial.some(({ postId }) => postId === base.postId);
      if (loaded) lines.push(`${action.name} · ${label} base · ${amount(base.travelLbf)} lbf travel shear · ${amount(base.crossLbf)} lbf cross shear · ${amount(base.netDownLbf)} lbf net downward (negative indicates uplift).`);
      if (!loaded) continue;
      if (!rating) {
        issues.push(`${action.name} · ${label} needs documented combined post-base and foundation allowances.`);
        continue;
      }
      if (!hasAxial) issues.push(`${action.name} · ${label} needs its concurrent gravity action for the combined base comparison.`);
      if (base.netDownLbf > rating.downwardLbf + epsilon) issues.push(`${action.name} · ${label} compression exceeds the documented base and foundation allowable.`);
      if (base.netDownLbf > epsilon && shears > epsilon && !rating.combinedCompressionConfirmed)
        issues.push(`${action.name} · ${label} needs documentation for concurrent compression and shear at the base and foundation.`);
      if (shears > epsilon || uplift > epsilon) {
        const compared = comparePostConnectionCase({ name: action.name, demand: { uplift: uplift > epsilon ? uplift : 0,
          width: Math.abs(base.travelLbf) > epsilon ? base.travelLbf : 0, depth: Math.abs(base.crossLbf) > epsilon ? base.crossLbf : 0 },
          allowable: { uplift: rating.upliftLbf, width: rating.travelLbf, depth: rating.crossLbf },
          interaction: rating.interaction === "linear" ? "linear" : "unverified" });
        if (compared.state !== "within") issues.push(`${action.name} · ${label} base and foundation · ${compared.detail}`);
        if (compared.unity !== null) lines.push(`${action.name} · ${label} documented linear base interaction ${amount(compared.unity * 100)}% · ${rating.source}.`);
      }
    }
    if (input.soil) {
      const soil = reviewLandingSoilCase(project, capacity.footings, input.soil, action, result.bases);
      issues.push(...soil.issues);
      lines.push(...soil.lines);
    }
  }
  return { issues, lines };
}
