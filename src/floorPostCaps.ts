import { woodBearingSurfaces } from "./connectionContacts";
import { floorBearingSeats, floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import type { ListedPostCap, ListedPostCapModel, PostConnectionCase } from "./floorPostConnectionSchema";
import type { FloorPostConnectionCaseReview, FloorPostConnectionReview } from "./floorPostConnections";
import { compareListedPostActions } from "./floorPostListedCases";
import { formatPreciseInches } from "./measurement";
import type { Piece, Project, V3 } from "./model";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { pieceThroughOpenings } from "./throughOpenings";
import { isPressureTreated } from "./treatedWood";

export const floorPostCapSource = "https://icc-es.org/wp-content/uploads/report-directory/ESR-3096.pdf#page=14";
export const floorPostCapRevision = "ESR-3096 Table 15 · January 2026";
export const floorPostCapScope = "ESR-3096 Table 15 (January 2026) screens isolated uplift and along-beam lateral actions at 10-minute ASD duration (CD = 1.6). Confirm the exact cap, dry-service wood with specific gravity of at least 0.50, sustained temperature at or below 100°F, full screw installation, and actual load basis. Check joint moment, beam and post strength, bracing, and the onward load path separately. Verify the engineered design and local approval required for IRC use under the report.";

const models = [
  { model: "PC44-16", location: "continuous", uplift: 730, lateral: 1260 },
  { model: "PC44", location: "continuous", uplift: 1930, lateral: 1600 },
  { model: "EPC44-16", location: "end", uplift: 890, lateral: 1105 },
  { model: "EPC44", location: "end", uplift: 1150, lateral: 1785 },
] as const satisfies readonly { model: ListedPostCapModel; location: "continuous" | "end"; uplift: number; lateral: number }[];
type Cap = (typeof models)[number];

const amount = (value: number) => Number(value.toPrecision(5));
const close = (a: number, b: number) => Math.abs(a - b) <= epsilon;
const axis = (index: number, piece: Piece) => {
  const local: V3 = [0, 0, 0];
  local[index] = 1;
  return rotate(local, piece.rotation);
};

type CapOption = { model: ListedPostCapModel; fit: boolean; recordable: boolean; detail: string };
type CapJoint = Pick<FloorPostConnectionReview, "jointKey" | "signature" | "postId" | "otherId" | "eccentricUplift">;

function postCapGeometry(project: Project, joint: CapJoint) {
  const post = project.pieces.find(({ id, offcut }) => id === joint.postId && !offcut);
  const beam = project.pieces.find(({ id, offcut }) => id === joint.otherId && !offcut);
  if (!joint.jointKey.startsWith("top/") || !joint.signature || !post || !beam)
    return { problem: "Resolve the fixed beam-to-post bearing before screening a post cap." };
  if ([post, beam].some((piece) => piece.cutPlanes.length || pieceThroughOpenings(piece).length || !isSawnFramingStock(piece.material)))
    return { problem: "This screen covers intact rectangular sawn members. Verify an attachment detail for other shapes and stock." };
  const frame = levelFloorMember(beam);
  const postAxes = stockAxes(post);
  if (!frame || !close(Math.abs(axis(postAxes.length, post)[1]), 1))
    return { problem: "This screen needs a level beam on a vertical post." };
  const along = ([x, , z]: V3) => frame.direction.x * x + frame.direction.z * z;
  const across = ([x, , z]: V3) => frame.across.x * x + frame.across.z * z;
  const localWidth = axis(postAxes.width, post), localDepth = axis(postAxes.thickness, post);
  if (!close(Math.max(Math.abs(along(localWidth)), Math.abs(along(localDepth))), 1))
    return { problem: "Align the post faces with the beam flanges before using the listed cap geometry." };
  if (![post.size[postAxes.width], post.size[postAxes.thickness], frame.wide].every((n) => close(n, 3.5)))
    return { problem: `The Table 15 models screened here fit a nominal 4×4 beam width and post. The modeled beam is ${formatPreciseInches(frame.wide)} wide and the post section is ${formatPreciseInches(post.size[postAxes.width])} × ${formatPreciseInches(post.size[postAxes.thickness])}.` };
  if (beam.size[frame.depthAxis] < 3.5 - epsilon || post.size[postAxes.length] < 3.75 - epsilon)
    return { problem: "The modeled wood needs room for the 3½ in beam flange and the 3¾ in post flange in Figure 15." };
  const offset = post.position.map((value, index) => value - beam.position[index]) as V3;
  const fromStart = frame.long / 2 + along(offset);
  if (!close(across(offset), 0) || joint.eccentricUplift)
    return { problem: "The beam is off-center or carries eccentric uplift at this joint. Check the complete connection for moment transfer." };
  const [surface] = woodBearingSurfaces(project, new Set([beam.id]));
  const seat = surface && floorBearingSeats(surface, frame, new Set()).find(({ pieceId }) => pieceId === post.id);
  if (!seat?.fullWidth || !close(seat.inches, 3.5))
    return { problem: "This joint needs retained bearing across the full post top for the screened cap details." };

  return { length: frame.long, nearEnd: Math.min(fromStart, frame.long - fromStart),
    treated: [post, beam].some(({ material }) => isPressureTreated(material)),
    beamAxes: { widthAlong: along(localWidth), depthAlong: along(localDepth), widthAcross: across(localWidth), depthAcross: across(localDepth) } };
}

type CapGeometry = Exclude<ReturnType<typeof postCapGeometry>, { problem: string }>;
const treatedHold = "Verify the cap and screw compatibility and capacity for this treated stock before applying the table values.";

function capFitProblem(geometry: CapGeometry, { location }: Cap) {
  // Figure 15 depicts the EPC flange starting at the beam end and the PC flange centered over the post.
  if (location === "end") return close(geometry.nearEnd, 1.75) && geometry.length >= 7.375 - epsilon ? undefined
    : "The EPC detail needs a beam end flush with the outside post face and room for the 7⅜ in beam flange.";
  return geometry.nearEnd >= 5.5 - epsilon ? undefined : "The PC detail needs a continuous beam with room for the centered 11 in beam flange.";
}

export function listedPostCapDetail(model: ListedPostCapModel) {
  const cap = models.find((row) => row.model === model)!;
  return `${model} · SD10112 screws · ${cap.location === "end" ? 4 : 6} in each beam flange and 4 in each post flange`;
}

function capCaseActions({ uplift, width, depth }: PostConnectionCase["demand"], axes: CapGeometry["beamAxes"]) {
  return { uplift, parallel: width * axes.widthAlong + depth * axes.depthAlong, transverse: width * axes.widthAcross + depth * axes.depthAcross };
}

function listedCapCase({ name, demand }: PostConnectionCase, cap: Cap, axes: CapGeometry["beamAxes"]): FloorPostConnectionCaseReview {
  const { uplift, parallel, transverse } = capCaseActions(demand, axes);
  return compareListedPostActions(name, { uplift, rated: parallel, unrated: transverse }, cap,
    { rated: "Along-beam lateral", unrated: "Cross-beam lateral" });
}

export function reviewListedPostCap(project: Project, joint: CapJoint, record: ListedPostCap, cases: readonly PostConnectionCase[]):
  { problem: string } | { cases: FloorPostConnectionCaseReview[] } {
  if (record.reportRevision !== floorPostCapRevision)
    return { problem: "The post cap report revision changed. Confirm the applicable listing again." };
  const geometry = postCapGeometry(project, joint);
  if (geometry.problem !== undefined) return { problem: geometry.problem };
  const cap = models.find(({ model }) => model === record.model)!;
  const problem = capFitProblem(geometry, cap) ?? (geometry.treated ? treatedHold : undefined);
  return problem ? { problem } : { cases: cases.map((row) => listedCapCase(row, cap, geometry.beamAxes)) };
}

export function reviewFloorPostCaps(project: Project, joint: FloorPostConnectionReview): { problem: string } | { options: CapOption[] } {
  const geometry = postCapGeometry(project, joint);
  if (geometry.problem !== undefined) return { problem: geometry.problem };
  const cases = joint.evidence && joint.evidence.signature === joint.signature ? joint.evidence.cases : [];
  const noCase = "Record design actions at this joint to compare demand. Floor gravity reactions alone do not establish a wind or seismic design case.";
  const options = models.map((cap) => {
    const { model, location, uplift, lateral } = cap;
    const problem = capFitProblem(geometry, cap);
    if (problem) return { model, fit: false, recordable: false, detail: problem };
    const fasteners = `SD10112 screws · ${location === "end" ? 4 : 6} in each beam flange and 4 in each post flange.`;
    if (geometry.treated) return { model, fit: true, recordable: false, detail: `${fasteners} ${treatedHold}` };
    const checks = cases.map(({ name, demand }) => {
      const { parallel, transverse } = capCaseActions(demand, geometry.beamAxes);
      if (Math.abs(transverse) > epsilon) return `${name}. ${amount(Math.abs(transverse))} lbf across the beam requires a separate lateral detail.`;
      if (demand.uplift > epsilon && Math.abs(parallel) > epsilon)
        return `${name}. Concurrent uplift and lateral demand require a separate design. The Table 15 limits apply to isolated actions.`;
      const action = demand.uplift > epsilon ? "uplift" : "along-beam lateral";
      const force = demand.uplift > epsilon ? demand.uplift : Math.abs(parallel);
      const limit = demand.uplift > epsilon ? uplift : lateral;
      const ratio = force / limit;
      return `${name}. If this case uses the listed load basis, ${amount(force)} lbf ${action} is ${amount(ratio * 100)}% of the table allowance${ratio > 1 + 1e-9 ? " and exceeds it" : ""}.`;
    });
    const modeled = joint.uplift > epsilon ? `${amount(joint.uplift)} lbf modeled beam uplift requires its own applicable allowance.` : "";
    return { model, fit: true, recordable: true, detail: [fasteners, `Table 15 · ${uplift} lbf isolated uplift · ${lateral} lbf isolated along-beam lateral.`, modeled,
      ...(checks.length ? checks : [noCase])].filter(Boolean).join(" ") };
  }).sort((a, b) => Number(b.fit) - Number(a.fit));
  return { options };
}
