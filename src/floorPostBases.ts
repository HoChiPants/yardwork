import { woodBearingSurfaces } from "./connectionContacts";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { hasConcurrentPostActions, type ListedPostBase, type ListedPostBaseModel, type PostBaseFlangeNormal, type PostConnectionCase } from "./floorPostConnectionSchema";
import type { FloorPostConnectionCaseReview, FloorPostConnectionReview } from "./floorPostConnections";
import { compareListedPostActions, comparePostConnectionCase } from "./floorPostListedCases";
import { formatPreciseInches } from "./measurement";
import type { Piece, Project, V3 } from "./model";
import { partLabel } from "./partLabels";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { pieceThroughOpenings } from "./throughOpenings";
import { isPressureTreated } from "./treatedWood";
import { aba44Standoff, concretePostBaseForMaterial, concretePostBaseForModel, cpt44Standoff, type ConcretePostBase } from "./concretePostBaseReference";
import { concreteStandoffMatches, concreteStandoffObstruction } from "./concretePostStandoff";
import { reviewCpt44CatalogAnchor, reviewCpt44PadAnchor } from "./cpt44Anchorage";
import { footingGeometrySignature } from "./floorFootingChecks";
import type { PostWindDemand } from "./postConnectionWind";

export const floorPostBaseSource = "https://icc-es.org/wp-content/uploads/report-directory/ESR-3096.pdf#page=13";
export const floorPostBaseProduct = "https://www.strongtie.com/postbases_capsandbases/bc_base/p/bc";
export const floorPostBaseRevision = "ESR-3096 Table 13 · January 2026";
export const floorPostBaseScope = "The BCO base fastens a top-supported post to wood. ESR-3096 Table 13 covers isolated uplift and lateral force perpendicular to the flanges at 10-minute ASD duration (CD = 1.6). Verify screw seating, dry-service wood, upper restraint and the supporting member’s attachment to the foundation separately.";

const baseModels = [
  { model: "BC40", post: 3.5, plateAcross: 3.5625, plateAlong: 3.25, height: 2.25, uplift: 805, lateral: 770 },
  { model: "BC60", post: 5.5, plateAcross: 5.5, plateAlong: 5.5, height: 3, uplift: 680, lateral: 920 },
] as const satisfies readonly { model: ListedPostBaseModel; post: number; plateAcross: number; plateAlong: number; height: number; uplift: number; lateral: number }[];
type BaseModel = (typeof baseModels)[number];
type BaseJoint = Pick<FloorPostConnectionReview, "jointKey" | "signature" | "postId" | "otherId">;
export function currentConcreteBaseFooting(project: Project, joint: BaseJoint) {
  if (joint.jointKey !== "base" || !joint.signature || !joint.otherId) return;
  const footing = project.floorFootingEvidence?.find(({ postId }) => postId === joint.postId);
  if (footing?.signature === footingGeometrySignature(project, joint.postId, joint.otherId)) return footing;
}
const treatedHold = "Confirm compatibility and capacity for this treated wood in a documented project detail before applying the table values.";
const close = (a: number, b: number) => Math.abs(a - b) <= epsilon;

function localAxis(piece: Piece, index: number) {
  const local: V3 = [0, 0, 0];
  local[index] = 1;
  return rotate(local, piece.rotation);
}

function baseGeometry(project: Project, joint: BaseJoint) {
  const post = project.pieces.find(({ id, offcut }) => id === joint.postId && !offcut);
  const support = project.pieces.find(({ id, offcut }) => id === joint.otherId && !offcut);
  if (joint.jointKey !== "base" || !joint.signature || !post) return { problem: "Resolve a fixed post and its bearing before checking its base." };
  if (!support) return { problem: "The Table 13 bases attach to a modeled supporting wood member. A base on concrete needs its own connector and anchor detail." };
  if ([post, support].some((piece) => piece.cutPlanes.length || pieceThroughOpenings(piece).length || !isSawnFramingStock(piece.material)))
    return { problem: "This screen covers intact rectangular sawn wood at the post and supporting member." };
  const axes = stockAxes(post), frame = levelFloorMember(support);
  if (!frame || !close(Math.abs(localAxis(post, axes.length)[1]), 1))
    return { problem: "Use a vertical post and a level supporting member with horizontal grain below the base." };
  if (support.size[frame.depthAxis] < 1.5 - epsilon)
    return { problem: "The supporting wood needs thickness for the full 1½ in SD10112 screw length." };
  const area = post.size[axes.width] * post.size[axes.thickness];
  const [surface] = woodBearingSurfaces(project, new Set([post.id]));
  if (!surface?.contacts.some(({ pieceId, area: bearing }) => pieceId === support.id && close(bearing, area)))
    return { problem: "This screen needs retained bearing over the full post footprint on one wood member." };
  return { post, support, axes, frame, treated: [post, support].some(({ material }) => isPressureTreated(material)) };
}

type BaseGeometry = Exclude<ReturnType<typeof baseGeometry>, { problem: string }>;

function orientations({ post, support, axes, frame }: BaseGeometry, model: BaseModel): PostBaseFlangeNormal[] {
  if (![post.size[axes.width], post.size[axes.thickness]].every((dimension) => close(dimension, model.post)) ||
    post.size[axes.length] < model.height - epsilon) return [];
  const [widthAxis, depthAxis] = [localAxis(post, axes.width), localAxis(post, axes.thickness)];
  const dx = post.position[0] - support.position[0], dz = post.position[2] - support.position[2];
  const axesToCheck = [[frame.direction, frame.long], [frame.across, frame.wide]] as const;
  return (["width", "depth"] as const).filter((normal) => axesToCheck.every(([direction, length]) => {
    const width = normal === "width" ? model.plateAcross : Math.max(model.plateAlong, model.post);
    const depth = normal === "depth" ? model.plateAcross : Math.max(model.plateAlong, model.post);
    const projection = (axis: V3) => Math.abs(direction.x * axis[0] + direction.z * axis[2]);
    const extent = (projection(widthAxis) * width + projection(depthAxis) * depth) / 2;
    return Math.abs(direction.x * dx + direction.z * dz) + extent <= length / 2 + epsilon;
  }));
}

const axisName = (axis: PostBaseFlangeNormal) => `post ${axis}`;
const baseFasteners = "6 SD10112 into the post and 4 SD10112 into the supporting wood";
export function listedPostBaseDetail(record: { model: "ABA44" } | { model: "CPT44Z"; f1Axis?: PostBaseFlangeNormal } |
  Pick<Extract<ListedPostBase, { model: "BC40" | "BC60" }>, "model" | "flangeNormal">) {
  if (record.model === "ABA44") return "ABA44 · 6 SD9112 into the post · 1 in standoff · ½ in anchor with specified washer";
  if (record.model === "CPT44Z") return "CPT44Z · three supplied ½ × 2¾ in dowels · 1 in standoff · two ½ in anchors" +
    (record.f1Axis ? ` · F1 along post ${record.f1Axis}` : "");
  return `${record.model} · ${baseFasteners} · flanges perpendicular to ${axisName(record.flangeNormal)}`;
}

export function concretePostBaseListing(reference: ConcretePostBase) {
  const basis = reference.model === "ABA44"
    ? `Table 16 · ${reference.uplift} lbf isolated uplift at CD = 1.6 · ${reference.download.toLocaleString("en-US")} lbf downward at the listed durations. Table 16 supplies no lateral allowance.`
    : `Catalog connector limits at CD = 1.6 · ${reference.uplift.toLocaleString("en-US")} lbf isolated uplift · ${reference.f1} lbf F1 · ${reference.f2} lbf F2. ${reference.compressionReport} lists ${reference.download.toLocaleString("en-US")} lbf compression at CD = 1.0. Resolve the installed direction and actual anchor layout.`;
  return `${listedPostBaseDetail(reference)}. ${basis}`;
}

export function screenConcreteBaseWind(reference: ConcretePostBase, { direction, magnitude }: {
  direction: "uplift" | "lateral"; magnitude: number;
}) {
  if (direction === "uplift") {
    const exceeded = magnitude > reference.uplift;
    return { candidate: !exceeded, detail: exceeded
      ? `${magnitude} lbf exceeds the ${reference.uplift.toLocaleString("en-US")} lbf uplift connector limit.`
      : `${magnitude} lbf is within the isolated uplift connector limit. Verify the concrete anchor and footing for that demand.` };
  }
  if (reference.model === "ABA44")
    return { candidate: false, detail: "The Table 16 detail needs a separate lateral load path for this wind case." };
  const candidate = magnitude <= Math.max(reference.f1, reference.f2);
  if (!candidate) return { candidate, detail: `${magnitude} lbf exceeds the connector limits in both rated directions.` };
  if (magnitude > Math.min(reference.f1, reference.f2))
    return { candidate, detail: `${magnitude} lbf is within the F2 limit only. Check that the connector can be installed with F2 along the load and verify the anchorage.` };
  return { candidate, detail: `${magnitude} lbf is within each isolated connector limit. Confirm the actual load direction and verify the anchorage.` };
}

export function screenSignedConcreteBaseWind(reference: ConcretePostBase, demand: PostWindDemand) {
  const lateral = demand.width !== 0 || demand.depth !== 0;
  if (!lateral) return { ...screenConcreteBaseWind(reference, { direction: "uplift", magnitude: demand.uplift }), axes: [] as PostBaseFlangeNormal[] };
  const uplift = demand.uplift > 0 ? screenConcreteBaseWind(reference, { direction: "uplift", magnitude: demand.uplift }) : undefined;
  if (reference.model === "ABA44") return { candidate: false, axes: [] as PostBaseFlangeNormal[],
    detail: ["The Table 16 detail needs a separate lateral load path for this wind case.", uplift?.candidate === false && uplift.detail].filter(Boolean).join(" ") };
  const orientations = (["width", "depth"] as const).map((axis) => {
    const limits = axis === "width" ? { width: reference.f1, depth: reference.f2 } : { width: reference.f2, depth: reference.f1 };
    const exceeds = (["width", "depth"] as const).filter((direction) => Math.abs(demand[direction]) > limits[direction]);
    return { axis, fits: !exceeds.length, line: `F1 along post ${axis} · ${exceeds.length
      ? `${exceeds.map((direction) => `${demand[direction]} lbf along ${direction} exceeds ${limits[direction]} lbf`).join(" and ")}.`
      : "The lateral actions are within their directional connector limits."}` };
  });
  const axes = orientations.filter(({ fits }) => fits).map(({ axis }) => axis);
  const candidate = axes.length > 0 && uplift?.candidate !== false;
  return { candidate, axes, detail: [
    ...orientations.map(({ line }) => line),
    uplift && (uplift.candidate ? `${demand.uplift} lbf uplift is within its directional connector limit.` : uplift.detail),
    candidate && (hasConcurrentPostActions(demand) ? "Simultaneous actions require a documented combined-load check for the connector and anchor group." : "Verify the concrete anchor and footing for this action."),
  ].filter(Boolean).join(" ") };
}

type BaseOption = { model: ListedPostBaseModel; fit: boolean; recordable: boolean; flangeNormals: PostBaseFlangeNormal[]; detail: string };
export function reviewFloorPostBases(project: Project, joint: BaseJoint): { problem: string } | { options: BaseOption[] } {
  const reference = concretePostBaseForMaterial(project.pieces.find(({ id }) => id === joint.otherId)?.material);
  if (reference) {
    const problem = concreteBaseProblem(project, joint, reference);
    if (problem) return { problem };
    return { options: [{ model: reference.model, fit: true, recordable: true, flangeNormals: [],
      detail: `${concretePostBaseListing(reference)} Confirm the actual anchor and foundation separately.` }] };
  }
  const geometry = baseGeometry(project, joint);
  if (geometry.problem !== undefined) return { problem: geometry.problem };
  return { options: baseModels.map((model) => {
    const flangeNormals = orientations(geometry, model);
    const fit = flangeNormals.length > 0;
    const recordable = fit && !geometry.treated;
    const detail = !fit ? `Needs a ${formatPreciseInches(model.post)} square post, room for the post flanges, and full plate footprint on the supporting wood.`
      : [`${baseFasteners}.`,
        `Support ${partLabel(project, geometry.support.id)} covers the modeled plate footprint with flanges perpendicular to ${flangeNormals.map(axisName).join(" or ")}.`,
        geometry.treated ? treatedHold : `Table 13 · ${model.uplift} lbf isolated uplift · ${model.lateral} lbf isolated lateral perpendicular to the flanges.`].join(" ");
    return { model: model.model, fit, recordable, flangeNormals, detail };
  }).sort((first, second) => Number(second.fit) - Number(first.fit)) };
}

export function reviewListedPostBase(project: Project, joint: BaseJoint, record: ListedPostBase, cases: readonly PostConnectionCase[]):
  { problem: string } | { cases: FloorPostConnectionCaseReview[] } {
  const concrete = concretePostBaseForModel(record.model);
  const revision = concrete?.revision ?? floorPostBaseRevision;
  if (record.reportRevision !== revision) return { problem: "The post base report revision changed. Confirm the applicable listing again." };
  if (record.supportId !== joint.otherId) return { problem: "The supporting member changed. Confirm the post base and its attachment again." };
  if (record.model === "ABA44") {
    const problem = concreteBaseProblem(project, joint, aba44Standoff);
    if (problem) return { problem };
    return { cases: cases.map(({ name, demand }) => compareListedPostActions(name, {
      uplift: demand.uplift, rated: 0, unrated: Math.hypot(demand.width, demand.depth),
    }, { uplift: Math.min(aba44Standoff.uplift, record.anchorUpliftLbf), lateral: 0 },
    { rated: "Lateral", unrated: "Lateral resultant" })) };
  }
  if (record.model === "CPT44Z") {
    const problem = concreteBaseProblem(project, joint, cpt44Standoff);
    if (problem) return { problem };
    const evidence = record.catalogAnchor;
    const pad = evidence?.padCenters ? currentConcreteBaseFooting(project, joint) : undefined;
    if (evidence?.padCenters && !pad) return { problem: "Reconfirm the recorded rectangular footing before using its dimensions for CPT44Z anchorage." };
    const matchedPad = evidence && pad ? reviewCpt44PadAnchor(evidence, pad) : undefined;
    if (matchedPad && (matchedPad.problem || matchedPad.resolved?.edgeIn !== evidence?.edgeIn || matchedPad.resolved?.thicknessIn !== evidence?.thicknessIn))
      return { problem: matchedPad.problem ?? "Reconfirm the calculated edge distance and concrete thickness from the current pad." };
    const anchor = evidence ? reviewCpt44CatalogAnchor(evidence) : undefined;
    if (anchor?.problem !== undefined) return { problem: anchor.problem };
    const widthIsF1 = record.f1Axis === "width";
    const limit = (catalog: number, anchor: number | null) => anchor === null ? null : Math.min(catalog, anchor);
    const catalog = {
      uplift: cpt44Standoff.uplift,
      width: widthIsF1 ? cpt44Standoff.f1 : cpt44Standoff.f2,
      depth: widthIsF1 ? cpt44Standoff.f2 : cpt44Standoff.f1,
    };
    const allowable = {
      uplift: limit(catalog.uplift, anchor?.uplift ?? record.anchorUpliftLbf),
      width: limit(catalog.width, widthIsF1 ? anchor?.f1 ?? record.anchorF1Lbf : anchor?.f2 ?? record.anchorF2Lbf),
      depth: limit(catalog.depth, widthIsF1 ? anchor?.f2 ?? record.anchorF2Lbf : anchor?.f1 ?? record.anchorF1Lbf),
    };
    return { cases: cases.map((row) => {
      const result = comparePostConnectionCase({ ...row, allowable, interaction: "unverified" });
      if (result.state === "pending" && comparePostConnectionCase({ ...row, allowable: catalog, interaction: "unverified" }).state === "exceeded")
        return { ...result, state: "exceeded", detail: "A directional action exceeds its catalog connector limit." };
      return result;
    }) };
  }
  const geometry = baseGeometry(project, joint);
  if (geometry.problem !== undefined) return { problem: geometry.problem };
  const model = baseModels.find(({ model }) => model === record.model)!;
  if (!orientations(geometry, model).includes(record.flangeNormal))
    return { problem: "The selected base or flange orientation does not fit the modeled post and supporting wood." };
  if (geometry.treated) return { problem: treatedHold };
  const otherAxis = record.flangeNormal === "width" ? "depth" : "width";
  return { cases: cases.map(({ name, demand }) => compareListedPostActions(name, {
    uplift: demand.uplift, rated: demand[record.flangeNormal], unrated: demand[otherAxis],
  }, model, { rated: `Lateral perpendicular to flanges (${axisName(record.flangeNormal)})`, unrated: "Lateral along the flanges" })) };
}

function concreteBaseProblem(project: Project, joint: BaseJoint, reference: ConcretePostBase) {
  const base = project.pieces.find(({ id }) => id === joint.otherId), post = project.pieces.find(({ id }) => id === joint.postId);
  if (joint.jointKey !== "base" || !joint.signature || !base || base.material !== reference.material || !post ||
    !concreteStandoffMatches(base, post) || concreteStandoffObstruction(project, base))
    return `Restore the modeled ${reference.model} standoff and full contact with the post before using its rated limits.`;
  if (reference.model === "CPT44Z" && post.size[stockAxes(post).length] < reference.postEngagementIn)
    return "The modeled post is too short for the CPT44Z knife plate.";
  if (isPressureTreated(post.material)) return treatedHold;
}
