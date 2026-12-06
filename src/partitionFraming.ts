import { bindingHash } from "./ideaBindingState";
import { formatPreciseInches } from "./measurement";
import { material, type Piece, type Project, type Section, type V3 } from "./model";
import { ensurePartLabels } from "./partLabels";
import { partitionFloorBackingLines } from "./partitionFloorBacking";
import { backingNailSource } from "./partitionBackingNails";
import { savedPartitionFloorNailLines } from "./partitionFloorFastening";
import { partitionNailingInputSchema, partitionNails, type PartitionNail, type PartitionNailingInput } from "./partitionNailingSchema";
import { inverseRotation, rotate } from "./spatial";
import { pieceThroughOpenings } from "./throughOpenings";
import { utahAdoptionVersions, utahSources } from "./utahCodeSources";

export const partitionIrcSource = "https://codes.iccsafe.org/content/IRC2021P2/chapter-6-wall-construction";
export const partitionReviewDate = "2026-11-23";
export const partitionSiteReview = "Check lateral restraint at both plates, attachment to the actual floor and ceiling, and any panel splices or intersecting walls.";
export const partitionMethods = [
  { label: "End nail before raising", detail: "Drive through the outside face of each plate into the stud end while that face is accessible.", count: 2, nail: "16d common, 3½ in × 0.162 in" },
  { label: "Toe nail with plates in place", detail: "Drive at an angle from the side of each stud into its plate. Confirm side access and fit at each end.", count: 4, nail: "8d common, 2½ in × 0.131 in" },
] as const;

type Evidence = NonNullable<Section["partitionEvidence"]>;
type Grade = Evidence["grade"];
type Body = { piece: Piece; min: V3; max: V3 };
type Joint = {
  studId: string;
  plateId: string;
  side: "top" | "bottom";
  gap: number;
  area: number;
  state: "full-contact" | "partial-contact" | "gap" | "overlap" | "miss";
};
const plateSides = ["top", "bottom"] as const;
export const partitionNailingMethod = { end: "End nail before raising", toe: "Toe nail with plates in place" } as const;
export const partitionNailingScope = "Confirm the applicable schedule, nail material and coating, and driving access at each plate. Plate attachment to the building is a separate connection.";
export const partitionNailingCheckId = (sectionId: string) => `partition-fastening-${sectionId}`;
export const partitionNailingStale = "The framing or project code basis changed. Recheck the saved stud-to-plate fastening plan.";

const tolerance = 1e-6;
const equal = (a: number, b: number) => Math.abs(a - b) <= tolerance;
const axes: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const isStud = (piece: Piece) => /^wall-stud-\d+$/.test(piece.designRole ?? "");
const isBottom = (piece: Piece) => piece.designRole === "wall-bottom-plate";
const isTop = (piece: Piece) => piece.designRole === "wall-top-plate";
const platePositions = (pieces: readonly Piece[]): Evidence["platePositions"] =>
  [[...pieces.find(isBottom)!.position], [...pieces.find(isTop)!.position]];
const mill = (piece: Piece) => ({ id: piece.id, material: piece.material, stockId: piece.cutStock?.id ?? null });
const evidenceStuds = (pieces: readonly Piece[]) =>
  pieces.filter(isStud).map(mill).sort((a, b) => a.id.localeCompare(b.id));

function inspectPanel(section: Section, pieces: Piece[]) {
  const studs = pieces.filter(isStud);
  const top = pieces.find(isTop);
  const bottom = pieces.find(isBottom);
  const invalid = (issue: string) => ({ issue, studs, joints: [] as Joint[], spacing: null, height: null, depth: null });
  if (!top || !bottom || studs.length < 2 || pieces.length !== studs.length + 2 ||
    pieces.filter(isTop).length !== 1 || pieces.filter(isBottom).length !== 1 ||
    new Set(pieces.map(({ id }) => id)).size !== pieces.length)
    return invalid("Restore a single top plate, a single bottom plate and the full-height studs before comparing this panel.");
  if (rotate([0, 1, 0], section.rotation).some((value, i) => !equal(value, i === 1 ? 1 : 0)))
    return invalid("Set the panel upright to compare its stud layout.");

  const inverse = inverseRotation(section.rotation);
  const body = (piece: Piece): Body => {
    const center = rotate(piece.position.map((value, i) => value - section.origin[i]) as V3, inverse);
    return {
      piece,
      min: center.map((value, i) => value - piece.size[i] / 2) as V3,
      max: center.map((value, i) => value + piece.size[i] / 2) as V3,
    };
  };
  if (pieces.some((piece) => {
    const stock = material(piece.material);
    return !stock.wood || stock.stockKind !== "linear" || piece.offcut || piece.cutPlanes.length ||
      pieceThroughOpenings(piece).length || axes.some((axis) =>
        rotate(rotate(axis, piece.rotation), inverse).some((value, i) => !equal(Math.abs(value), axis[i])));
  })) return invalid("This comparison requires aligned, unnotched solid-wood framing without bored openings.");

  const depth = studs[0].size[2];
  if ((!equal(depth, 3.5) && !equal(depth, 5.5)) ||
    studs.some(({ size }) => !equal(size[0], 1.5) || !equal(size[2], depth)) ||
    [bottom, top].some(({ size }) => !equal(size[1], 1.5) || size[2] < depth - tolerance))
    return invalid("Use consistent edgewise 2×4 or 2×6 studs and plates at least as wide as the studs.");

  const lower = body(bottom);
  const upper = body(top);
  const sorted = studs.map(body).sort((a, b) => a.min[0] - b.min[0]);
  const intervals = sorted.slice(1).map((next, i) =>
    (next.min[0] + next.max[0] - sorted[i].min[0] - sorted[i].max[0]) / 2);
  const joints = sorted.flatMap((stud) => [joint(stud, lower, "bottom"), joint(stud, upper, "top")]);
  const edgeStuds = [lower, upper].every((plate) =>
    equal(plate.min[0], sorted[0].min[0]) && equal(plate.max[0], sorted.at(-1)!.max[0]));
  const overlappingStuds = sorted.slice(1).some((stud, i) => stud.min[0] < sorted[i].max[0] - tolerance);
  const alignedStuds = sorted.every(({ min }) => equal(min[2], sorted[0].min[2]));
  const issue = overlappingStuds ? "Some studs overlap along the wall."
    : !alignedStuds ? "Bring the studs into the same wall plane before comparing the layout."
    : !edgeStuds ? "Check that each plate starts and ends at an end stud."
    : joints.some(({ state }) => state !== "full-contact") ? "Review the stud ends that miss, overlap or only partly meet a plate."
    : null;
  return { issue, studs, joints, spacing: Math.max(...intervals), height: Math.max(...studs.map(({ size }) => size[1])), depth };
}

function joint(stud: Body, plate: Body, side: Joint["side"]): Joint {
  const gap = side === "bottom" ? stud.min[1] - plate.max[1] : plate.min[1] - stud.max[1];
  const area = [0, 2].reduce((total, axis) => total * Math.max(0,
    Math.min(stud.max[axis], plate.max[axis]) - Math.max(stud.min[axis], plate.min[axis])), 1);
  const fullArea = stud.piece.size[0] * stud.piece.size[2];
  const state = area <= tolerance ? "miss" : gap > tolerance ? "gap" : gap < -tolerance ? "overlap"
    : equal(area, fullArea) ? "full-contact" : "partial-contact";
  return { studId: stud.piece.id, plateId: plate.piece.id, side, gap, area, state };
}

function codeReview(context: Project["projectCode"], grade: Grade | null, panel: ReturnType<typeof inspectPanel>) {
  const scope = utahAdoptionVersions[0];
  const reference = { state: "reference" as const, detail: "For the local comparison, record Utah, the project date, the residential code path, the building authority and the building work scope in Project code references." };
  if (context?.region !== "utah" || context.codePath !== "irc" || context.work === "unknown" ||
    !context.trades.includes("building") || !context.buildingAuthority || !context.authorityBasis || !context.projectDate)
    return reference;
  if (context.projectDate < scope.effectiveFrom || context.projectDate >= scope.effectiveUntil ||
    context.projectDate > partitionReviewDate)
    return { ...reference, detail: "Confirm the applicable edition for the project date. The Utah partition comparison covers July 1 through November 23, 2026." };
  if (panel.issue || panel.depth === null || panel.spacing === null || panel.height === null)
    return { state: "needs-input" as const, detail: "Resolve the modeled framing issues before comparing stud height and spacing." };
  if (!grade)
    return { state: "needs-input" as const, detail: "Confirm this panel’s interior nonbearing use, lateral support at both plates, and the grade stamps on the current studs." };

  const utility = grade === "utility";
  const spacingLimit = utility ? 16 : 24;
  const heightLimit = utility ? 120 : equal(panel.depth, 3.5) ? 168 : 240;
  const exceeds = panel.spacing > spacingLimit + tolerance || panel.height > heightLimit + tolerance;
  const limit = `${spacingLimit} in on center and ${heightLimit / 12} ft between lateral supports`;
  const rule = utility ? "utility-grade exception" : "grade and dimensional row";
  return {
    state: exceeds ? "discrepancy" as const : "within-limits" as const,
    detail: exceeds
      ? `Modeled stud dimensions exceed the ${rule} limits of ${limit}. Review the stud spacing, height or grade before building.`
      : `Modeled stud spacing and height are within the ${rule} limits of ${limit}.`,
  };
}

function nailingSignature(context: Project["projectCode"], pieces: Piece[], input: PartitionNailingInput) {
  const shape = pieces.map(({ id, designRole, material, size, position, rotation, cutStock }) =>
    [id, designRole, material, size, position, rotation, cutStock?.id]).sort(([a], [b]) => String(a).localeCompare(String(b)));
  return bindingHash(["2021 IRC R602.3(1) item 17", input, shape, context?.region, context?.siteReference,
    context?.buildingAuthority, context?.authorityBasis, context?.codePath, context?.projectDate, context?.work]);
}

export function reviewPartitions(project: Pick<Project, "pieces" | "sections" | "projectCode" | "floorBearingPartitions">, sectionIds?: ReadonlySet<string>) {
  const bodies = new Map(project.pieces.map((piece) => [piece.id, piece]));
  const bearing = new Set(project.floorBearingPartitions?.map(({ sectionId }) => sectionId));
  return project.sections.flatMap((section) => {
    if (bearing.has(section.id)) return [];
    if (sectionIds && !sectionIds.has(section.id)) return [];
    const generator = section.generator;
    if (generator?.type !== "wall" || !generator.wallStock || generator.windowOpening || generator.doorOpening) return [];
    const pieces = section.pieceIds.flatMap((id) => bodies.get(id) ?? []);
    const panel = inspectPanel(section, pieces);
    const saved = section.partitionEvidence;
    const currentStuds = saved && new Map(evidenceStuds(panel.studs).map((stud) => [stud.id, stud]));
    const grade = !panel.issue && saved &&
      saved.sectionRotation.every((value, axis) => equal(value, section.rotation[axis])) &&
      platePositions(pieces).every((position, i) => position.every((value, axis) => equal(value, saved.platePositions[i][axis]))) &&
      saved.studs.length === currentStuds!.size &&
      saved.studs.every(({ id, material, stockId }) => {
        const stud = currentStuds!.get(id);
        return stud?.material === material && stud.stockId === stockId;
      })
      ? saved.grade : null;
    const plan = section.partitionNailing;
    const nailing = plan ? !panel.issue && plan.signature === nailingSignature(project.projectCode, pieces, plan.input)
      ? "current" as const : "stale" as const : null;
    return [{ ...panel, section, grade, nailing, code: codeReview(project.projectCode, grade, panel) }];
  });
}

export type PartitionReview = ReturnType<typeof reviewPartitions>[number];

export function savePartitionEvidence(project: Project, sectionId: string, grade: Grade | null): Project {
  const review = reviewPartitions(project, new Set([sectionId]))[0];
  if (!review || (grade && review.issue))
    throw Error("Review the current framing before recording partition evidence.");
  const pieces = project.pieces.filter(({ id }) => review.section.pieceIds.includes(id));
  const evidence = grade === null ? undefined : {
    grade, studs: evidenceStuds(review.studs), platePositions: platePositions(pieces), sectionRotation: [...review.section.rotation] as V3,
  };
  return { ...project, sections: project.sections.map((item) =>
    item.id === sectionId ? { ...item, partitionEvidence: evidence } : item) };
}

export function savePartitionNailing(project: Project, sectionId: string, draft: PartitionNailingInput | null): Project {
  const section = project.sections.find(({ id }) => id === sectionId);
  if (!section) throw Error("Choose a current wall panel.");
  const input = draft && partitionNailingInputSchema.parse(draft);
  if (input && !partitionNailingTakeoff(reviewPartitions(project, new Set([sectionId]))[0], input))
    throw Error("Resolve the stud and plate fit and choose a listed nail for each plate.");
  const pieces = input ? project.pieces.filter(({ id }) => section.pieceIds.includes(id)) : [];
  const partitionNailing = input ? { input, signature: nailingSignature(project.projectCode, pieces, input) } : undefined;
  return { ...project, sections: project.sections.map((row) => row.id === sectionId ? { ...row, partitionNailing } : row) };
}

export function partitionNailingTakeoff(review: PartitionReview | undefined, choices: Pick<PartitionNailingInput, "top" | "bottom">) {
  if (!review || review.issue || !review.joints.length || plateSides.some((side) => !partitionNails[choices[side].nail]?.[choices[side].method])) return;
  const counts = new Map<PartitionNail, number>();
  const plates = plateSides.map((side) => {
    const { method, nail } = choices[side];
    const { name, [method]: perEnd } = partitionNails[nail];
    const ends = review.joints.filter((joint) => joint.side === side).length;
    const count = perEnd * ends;
    counts.set(nail, (counts.get(nail) ?? 0) + count);
    return { side, method, nail, name, perEnd, ends, count };
  });
  return { plates, materials: [...counts].map(([nail, count]) => ({ nail, name: partitionNails[nail].name, count })) };
}

export function partitionNailingLines(takeoff: NonNullable<ReturnType<typeof partitionNailingTakeoff>>) {
  return [...takeoff.plates.map(({ side, method, name, ends, perEnd, count }) =>
    `${side === "top" ? "Top" : "Bottom"} plate · ${partitionNailingMethod[method]} · ${ends} stud ends × ${perEnd} · ${count} nails · ${name}.`),
    `Nail takeoff · ${takeoff.materials.map(({ name, count }) => `${count} × ${name}`).join(" + ")}.`];
}

export function savedPartitionNailingLines(review: PartitionReview) {
  const plan = review.section.partitionNailing;
  if (!plan) return [];
  const takeoff = review.nailing === "current" && partitionNailingTakeoff(review, plan.input);
  return takeoff ? [...partitionNailingLines(takeoff), `Applicability and access · ${plan.input.basis}`] : [partitionNailingStale];
}

export function partitionSummary(review: PartitionReview) {
  const { studs, spacing, height, depth, joints } = review;
  if (spacing === null || height === null || depth === null) return review.issue;
  const contact = joints.filter(({ state }) => state === "full-contact").length;
  return `${studs.length} 2×${equal(depth, 3.5) ? 4 : 6} studs · ${formatPreciseInches(spacing)} maximum on center · ${formatPreciseInches(height)} longest stud · ${contact} of ${joints.length} stud ends meet a plate across the full end face.`;
}

export function partitionJointText(joint: Joint) {
  switch (joint.state) {
    case "full-contact": return "Full modeled end contact";
    case "partial-contact": return `Partial contact over ${Number(joint.area.toFixed(3))} in²`;
    case "gap": return `${formatPreciseInches(joint.gap)} gap`;
    case "overlap": return `${formatPreciseInches(-joint.gap)} overlap`;
    case "miss": return "Stud end misses the plate";
  }
}

export function partitionGuideRows(project: Project) {
  const reviews = reviewPartitions(project);
  if (!reviews.length && !project.sections.some(({ partitionNailing, partitionFloorFastening, partitionFloorBacking }) =>
    partitionNailing || partitionFloorFastening || partitionFloorBacking?.length)) return [];
  const labels = new Map(ensurePartLabels(project).partLabels.map(({ partId, label }) => [partId, label]));
  const reviewed = new Set(reviews.map(({ section }) => section.id));
  return [...reviews.map((review) => ({
    name: review.section.name,
    id: review.section.id,
    detail: [partitionSummary(review), review.spacing !== null && review.issue, review.code.detail].filter(Boolean).join(" "),
    joints: review.joints.filter(({ state }) => state !== "full-contact").map((row) =>
      `${labels.get(row.studId)} to ${labels.get(row.plateId)} (${row.side}) · ${partitionJointText(row)}`),
    nailing: [...savedPartitionNailingLines(review), ...savedPartitionFloorNailLines(project, review), ...partitionFloorBackingLines(project, review.section)],
  })), ...project.sections.filter(({ id, partitionNailing, partitionFloorFastening, partitionFloorBacking }) =>
    (partitionNailing || partitionFloorFastening || partitionFloorBacking?.length) && !reviewed.has(id)).map((section) =>
    ({ id: section.id, name: section.name, detail: "Reclassify the saved partition fastening plans for the current framing.",
      joints: [], nailing: partitionFloorBackingLines(project, section) }))];
}

export function partitionFramingMarkdown(project: Project) {
  const rows = partitionGuideRows(project);
  if (!rows.length) return "";
  const safe = (name: string) => name.replace(/[\r\n]/g, " ").replace(/[\\`*_{}\[\]<>|]/g, "\\$&");
  return [
    "", "", "## Interior partition framing", "",
    ...rows.flatMap(({ name, detail, joints, nailing }) => [
      `- **${safe(name)}** · ${detail}`,
      ...joints.map((line) => `  - ${line}`),
      ...nailing.map((line) => `  - ${safe(line)}`),
    ]),
    "", "Examples from 2021 IRC Table R602.3(1), item 17. Confirm the schedule’s applicability for the project.",
    ...partitionMethods.map(({ label, detail, count, nail }) => `- ${label} · ${count} nails per stud end (${nail}). ${detail}`),
    "", partitionSiteReview, "",
    `[2021 IRC Chapter 6](${partitionIrcSource}) · [Utah IRC amendments](${utahSources.irc.url}) · [Local amendments](${utahSources.local.url})`,
    ...(project.sections.some(({ partitionFloorBacking }) => partitionFloorBacking?.some(({ endNails }) => endNails?.length))
      ? [`[2018 NDS Chapter 12 backing nail geometry](${backingNailSource})`] : []),
    "",
  ].join("\n");
}
