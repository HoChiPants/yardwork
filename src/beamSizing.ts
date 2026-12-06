import { rectangularBearingDemand } from "./bearingMemberDesign";
import { bounds } from "./engine";
import { floorBearingTolerance, levelFloorMember } from "./floorBearingSeats";
import { inspectGravityBearing } from "./gravityBearing";
import {
  gravityBearingCaseNameSchema,
  type GravityBearingCase,
} from "./gravityBearingSchema";
import { homeDepotTreatedLumber } from "./homeDepotTreatedLumber";
import { materialFamilyVariants } from "./materialGroups";
import {
  material,
  type Material,
  type MaterialId,
  type Piece,
  type Project,
  type V3,
} from "./model";
import { ensurePartLabels, partLabel } from "./partLabels";
import { prepareCollisionSolid, solidOverlap } from "./solidCollision";
import { stockAxes } from "./stockAxes";
import { pieceThroughOpenings } from "./throughOpenings";

export const beamSizingSource =
  "https://web-media.awc.org/wp-content/uploads/2021/10/17210145/AWC_NDS2024-Supplement_20231129_AWCWebsite_Section-Properties.pdf";
export const beamSizingScope =
  "Section comparison only. Uses the applied project’s saved forces, including the previous member weight, and holds both reaction lines fixed. Deflection uses the recorded modulus of elasticity where available. Review the replacement’s weight, grade, adjustments, bearing, restraints and connections before use.";

const tolerance = floorBearingTolerance;
const dimensions = [
  { nominal: 4, framing: "stud", treated: "hd-treated-2x4-8" },
  { nominal: 6, framing: "two-six", treated: "hd-treated-2x6-8" },
  { nominal: 8, framing: "two-eight", treated: "hd-treated-2x8-8" },
  { nominal: 10, framing: "two-ten" },
  { nominal: 12, framing: "hd-fir-2x12-8" },
] satisfies { nominal: number; framing: MaterialId; treated?: MaterialId }[];
const treatedStock = new Set<MaterialId>([
  "treated",
  ...homeDepotTreatedLumber.map(({ materialId }) => materialId),
]);
const nominalLabel = (depth: number) => `2 × ${depth}`;
const stockSize = (stock: Material) =>
  [...(stock.stockSize ?? stock.size)].sort((a, b) => a - b);
const show = (value: number) => Number(value.toPrecision(5));

type SectionDemand = ReturnType<typeof rectangularBearingDemand>;
type BeamOption = {
  nominal: number;
  material: MaterialId;
  depth: number;
  label: string;
  demand: SectionDemand;
};
type BeamSizingResult =
  | { problem: string }
  | {
      piece: Piece;
      entry: GravityBearingCase;
      current: SectionDemand;
      options: BeamOption[];
    };

export function beamSizingRequest(prompt: string) {
  const text = prompt.trim().replace(/[.!?]+$/, "");
  const compare =
    /^(?:please )?(?:compare|show) (?:the )?beam (?:sizes|size options) for (p\d{1,6})(?: in case (.+))?$/i.exec(
      text,
    );
  const preview =
    /^(?:please )?(?:preview|try) (?:an? )?2\s*[x×]\s*(\d{1,2})(?: beam)? for (p\d{1,6})(?: in case (.+))?$/i.exec(
      text,
    );
  if (!compare && !preview) return null;
  const label = `P${String(Number((compare?.[1] ?? preview![2]).slice(1))).padStart(3, "0")}`;
  const name = (compare?.[2] ?? preview?.[3])?.replace(
    /^["'‘’“”]|["'‘’“”]$/g,
    "",
  );
  const parsed =
    name === undefined
      ? undefined
      : gravityBearingCaseNameSchema.safeParse(name);
  if (parsed && !parsed.success) return { label, caseError: true as const };
  return {
    label,
    caseName: parsed?.data,
    nominalDepth: preview ? Number(preview[1]) : undefined,
  };
}

function stockFamily(piece: Piece) {
  return dimensions.find(
    ({ framing, treated }) =>
      materialFamilyVariants(framing).includes(piece.material) ||
      (treated && materialFamilyVariants(treated).includes(piece.material)),
  );
}

function deeperStock(piece: Piece, length: number, depth: number) {
  const treated = treatedStock.has(piece.material);
  const original = stockFamily(piece);
  if (!original) return [];
  return dimensions.flatMap(({ nominal, ...family }) => {
    const example = treated ? family.treated : family.framing;
    if (!example || nominal <= original.nominal) return [];
    const stocks = [
      example,
      ...materialFamilyVariants(example).filter((id) => id !== example),
    ]
      .map(material)
      .map((stock) => ({ stock, dimensions: stockSize(stock) }))
      .filter(
        ({ dimensions: [thickness, stockDepth, stockLength] }) =>
          Math.abs(thickness - 1.5) <= tolerance &&
          stockDepth > depth + tolerance &&
          stockLength >= length - tolerance,
      )
      .sort((a, b) => a.dimensions[2] - b.dimensions[2]);
    const best = stocks[0];
    return best
      ? [{ nominal, material: best.stock.id, depth: best.dimensions[1] }]
      : [];
  });
}

export function compareBearingBeamSizes(
  project: Project,
  label: string,
  caseName?: string,
): BeamSizingResult {
  const labeled = ensurePartLabels(project);
  const id = labeled.partLabels.find((row) => row.label === label)?.partId;
  const piece = labeled.pieces.find((row) => row.id === id && !row.offcut);
  if (!piece)
    return {
      problem: `Choose a current beam by its part label. ${label} is unavailable.`,
    };
  const cases = (labeled.gravityBearingCases ?? [])
    .filter((entry) => entry.pieceId === piece.id)
    .sort((a, b) => (a.caseName ?? "").localeCompare(b.caseName ?? ""));
  const { entry, geometry, review } = inspectGravityBearing(
    labeled,
    piece.id,
    undefined,
    caseName ?? cases[0]?.caseName,
  );
  if (
    !entry?.memberDesign ||
    !review ||
    !("memberActions" in review) ||
    !review.memberActions ||
    "problem" in geometry ||
    !geometry.member
  )
    return {
      problem:
        `Save or reconfirm a sawn-member check with two resolved bearing reactions for ${label}${caseName ? ` in case ${caseName}` : ""}. ${review?.lines.at(-1) ?? ""}`.trim(),
    };
  const { long, wide, depth } = geometry.member;
  if (Math.abs(wide - 1.5) > tolerance || depth <= wide || !stockFamily(piece))
    return {
      problem: `${label} needs a single edgewise 2-by framing board for this stock comparison.`,
    };
  const { memberActions } = review;
  const modulus = entry.memberDesign.modulusPsi;
  const options = deeperStock(piece, long, depth).map((option) => ({
    ...option,
    label: nominalLabel(option.nominal),
    demand: rectangularBearingDemand(
      memberActions,
      wide,
      option.depth,
      modulus,
    ),
  }));
  if (!options.length)
    return {
      problem: `The catalog has no deeper matching framing stock long enough for the ${show(long)} in member.`,
    };
  return {
    piece,
    entry,
    options,
    current: rectangularBearingDemand(memberActions, wide, depth, modulus),
  };
}

export function beamSizingDemandLine(demand: SectionDemand) {
  return [
    `${show(demand.bendingPsi)} psi peak bending`,
    `${show(demand.shearPsi)} psi peak shear`,
    demand.flexuralDeflectionIn === undefined
      ? undefined
      : `${show(demand.flexuralDeflectionIn)} in flexural deflection at recorded E`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function previewBearingBeamSize(
  project: Project,
  pieceId: string,
  option: BeamOption,
) {
  const piece = project.pieces.find(
    ({ id, offcut }) => id === pieceId && !offcut,
  );
  const frame = piece && levelFloorMember(piece);
  if (
    !piece ||
    !frame ||
    piece.cutStock ||
    piece.cutPlanes.length ||
    pieceThroughOpenings(piece).length
  )
    throw Error(
      "Use a level intact beam without a recorded cut source. Stock assignments, openings and shaped cuts need review before replacement.",
    );
  const [thickness, stockDepth, stockLength] = stockSize(
    material(option.material),
  );
  if (
    !stockFamily(piece) ||
    treatedStock.has(piece.material) !== treatedStock.has(option.material) ||
    Math.abs(frame.wide - thickness) > tolerance ||
    frame.long > stockLength + tolerance ||
    stockDepth !== option.depth
  )
    throw Error(
      "The replacement must fit the current beam’s length, width and framing stock family.",
    );
  const size = [...piece.size] as V3;
  size[frame.depthAxis] = option.depth;
  const replacement: Piece = {
    ...piece,
    size,
    material: option.material,
    stockLengthAxis: stockAxes(piece).length,
  };
  const yShift = bounds(piece).min[1] - bounds(replacement).min[1];
  replacement.position = [
    piece.position[0],
    piece.position[1] + yShift,
    piece.position[2],
  ];
  return {
    ...project,
    pieces: project.pieces.map((part) =>
      part.id === piece.id ? replacement : part,
    ),
    guideFingerprint: null,
  };
}

export function beamResizeObstructions(
  project: Project,
  ids: readonly string[],
) {
  const active = project.pieces.filter(({ offcut }) => !offcut);
  const revised = new Set(ids);
  const blockers = new Set<string>();
  for (const beam of active.filter(({ id }) => revised.has(id))) {
    const solid = prepareCollisionSolid(beam);
    if (!solid)
      return `Review the retained geometry of ${partLabel(project, beam.id)} before applying the beam edit.`;
    for (const piece of active) {
      if (
        piece.id === beam.id ||
        ["fastener", "connector"].includes(material(piece.material).stockKind)
      )
        continue;
      const box = bounds(piece);
      if (
        !box.min.every(
          (value, axis) =>
            solid.bounds.max[axis] > value + 0.01 &&
            box.max[axis] > solid.bounds.min[axis] + 0.01,
        )
      )
        continue;
      try {
        const obstruction = prepareCollisionSolid(piece);
        if (!obstruction || solidOverlap(solid, obstruction))
          blockers.add(partLabel(project, piece.id));
      } catch {
        blockers.add(partLabel(project, piece.id));
      }
    }
  }
  if (blockers.size)
    return `The beam needs clearance at ${[...blockers].slice(0, 5).join(", ")}. Resolve the overlap or review the modeled envelopes before applying.`;
}
