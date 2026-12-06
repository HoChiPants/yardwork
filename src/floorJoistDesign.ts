import { connectorPhysicalIntent } from "./connectorIntent";
import { fastenerPhysicalIntent } from "./fastenerIntent";
import { floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { floorJoistDesignEvidenceListSchema, type FloorJoistDesignEvidence, type FloorJoistDesignInput } from "./floorJoistDesignSchema";
import { joistMemberDemand, type JoistBearingStations } from "./floorJoistElastic";
import { floorJoistCaseMemberKey } from "./floorJoistSeatChecks";
import { floorServiceCaseKey } from "./floorReceiverLoads";
import { bindingHash } from "./ideaBindingState";
import type { Piece, Project } from "./model";
import { partLabel } from "./partLabels";
import type { SubfloorJoistReview } from "./subfloorJoists";
import type { SubfloorJoistLoad } from "./subfloorSchema";
import { pieceThroughOpenings } from "./throughOpenings";

export const floorJoistDesignSource = "https://awc.org/wp-content/uploads/2021/10/AWC_NDS2018-withCommentary_20200827_AWCWebsite_Chapter04.pdf";
export const floorJoistDesignScope = "Checks elastic bending, rectangular-section shear and live-load flexural deflection for an intact sawn joist under the recorded vertical loads. Backing live loads vary independently by block. The calculation uses fixed seat locations and covers short-term flexure. Confirm both compression-edge restraints, adjusted design values, local requirements and the rest of the load path.";

type JoistRow = SubfloorJoistReview["rows"][number];
type JoistCheck = { label: string; pattern: string; demand: number; limit: number; unit: "psi" | "in"; exceeded: boolean; span?: number };
export type FloorJoistDesignReview = {
  joistId: string;
  title: string;
  evidence?: FloorJoistDesignEvidence;
  continuous: boolean;
  wallLoaded: boolean;
  canRecord?: true;
  status: "missing" | "stale" | "unavailable" | "conflict" | "exceeded" | "within";
  detail: string;
  checks?: JoistCheck[];
};

function joistGeometry(piece: Piece | undefined, row: JoistRow) {
  if (!piece || piece.offcut || !isSawnFramingStock(piece.material) || !row.demand || row.reactionHold) return;
  const frame = levelFloorMember(piece);
  if (!frame) return;
  const [start, second, far] = row.demand.ends;
  const seats: JoistBearingStations = far ? [start.station, second.station, far.station] : [start.station, second.station];
  if (seats.some((station, i) => station < 0 || station > frame.long || i > 0 && station - seats[i - 1] <= epsilon)) return;
  return { seats, length: frame.long, width: frame.wide, depth: piece.size[frame.depthAxis] };
}

function designSignature(project: Project, piece: Piece, row: JoistRow, load: SubfloorJoistLoad) {
  const radius = Math.hypot(...piece.size) / 2;
  const neighbors = project.pieces.filter((part) => !part.offcut &&
    Math.hypot(...part.position.map((x, i) => x - piece.position[i])) <= radius + Math.hypot(...part.size) / 2 + epsilon);
  const ids = new Set(neighbors.map(({ id }) => id));
  const code = project.projectCode;
  return bindingHash([
    neighbors.sort((a, b) => a.id.localeCompare(b.id)).map((part) => [part.id, part.material, part.stockLengthAxis, part.cutStock?.id,
      part.size, part.position, part.rotation, part.cutPlanes, pieceThroughOpenings(part)]),
    row.demand?.ends.map((seat) => [seat.kind, seat.supportId, seat.station, seat.kind === "wood-seat" ? seat.area : seat.model]),
    row.demand?.wallPoints,
    ...(row.demand?.wallLines?.length ? [row.demand.wallLines] : []),
    project.fastenerPlans.filter(({ head, receiver }) => ids.has(head.pieceId) || ids.has(receiver.pieceId)).map(fastenerPhysicalIntent),
    project.connectorPlans.filter(({ base, post }) => ids.has(base.pieceId) || ids.has(post.pieceId)).map(connectorPhysicalIntent),
    project.motionPlans?.filter(({ memberIds }) => memberIds.some((id) => ids.has(id))),
    [load.deadPsf, load.livePsf, load.widthIn, load.basis],
    code && [code.region, code.siteReference, code.projectDate, code.buildingAuthority, code.codePath],
  ]);
}

export function reviewFloorJoistDesigns(project: Project, { load, rows }: SubfloorJoistReview,
  conflicts?: ReadonlySet<string>): FloorJoistDesignReview[] {
  if (!load) return [];
  const caseKey = floorServiceCaseKey(load);
  const recorded = new Map(project.floorJoistDesignEvidence?.filter((record) => record.caseKey === caseKey).map((row) => [row.joistId, row]));
  const pieces = new Map(project.pieces.map((piece) => [piece.id, piece]));
  return rows.flatMap((row): FloorJoistDesignReview[] => {
    const joistId = row.id;
    const title = `Joist ${partLabel(project, joistId)} strength and deflection`;
    const evidence = recorded.get(joistId);
    const continuous = !!row.demand?.continuous;
    const wallLoaded = !!(row.demand?.wallPoints?.length || row.demand?.wallLines?.length);
    const piece = pieces.get(joistId);
    const geometry = joistGeometry(piece, row);
    if (!geometry && !evidence && !continuous) return [];
    const base = { joistId, title, continuous, wallLoaded, evidence };
    if (conflicts?.has(floorJoistCaseMemberKey(caseKey, joistId))) return [{ ...base, status: "conflict",
      detail: "Reconcile the different tributary widths saved for this joist in the same load case." }];
    if (!geometry || !piece) return [{ ...base, status: "unavailable",
      detail: row.reactionHold ?? row.loadIssue ?? "The joist needs intact sawn stock, an applicable load case and supported seat geometry for this calculation." }];
    const current = { ...base, canRecord: true as const };
    if (!evidence) return [{ ...current, status: "missing",
      detail: "Record the joist grade, adjustment and bracing basis, allowable bending and shear, and adjusted modulus of elasticity." }];
    if (evidence.signature !== designSignature(project, piece, row, load)) return [{ ...current, status: "stale",
      detail: "The joist, supports, nearby framing, site or loading changed. Reconfirm the design values and restraint." }];

    const { length, seats, width, depth } = geometry;
    const demand = joistMemberDemand(length, seats, load, row.demand?.wallPoints, row.demand?.wallLines);
    const sectionModulus = width * depth ** 2 / 6;
    const rigidity = evidence.modulusPsi * width * depth ** 3 / 12;
    const candidate: Omit<JoistCheck, "exceeded">[] = [
      { label: "Sagging bending stress", pattern: demand.positive.pattern, demand: demand.positive.value / sectionModulus,
        limit: evidence.positiveBendingPsi, unit: "psi" },
      { label: "Hogging bending stress", pattern: demand.negative.pattern, demand: demand.negative.value / sectionModulus,
        limit: evidence.negativeBendingPsi, unit: "psi" },
      { label: "Peak horizontal shear stress", pattern: demand.shear.pattern, demand: 1.5 * demand.shear.value / (width * depth),
        limit: evidence.shearPsi, unit: "psi" },
      ...demand.liveDeflection.map(({ value, pattern, span }, i) => ({
        label: `Live-load flexural deflection${demand.liveDeflection.length > 1 ? ` in ${i === 0 ? "start" : "far"} span` : ""}`,
        pattern, demand: value / rigidity, span, limit: span / 360, unit: "in" as const,
      })),
    ];
    const checks = candidate.map((check) => ({ ...check, exceeded: check.demand > check.limit }));
    if (checks.some(({ demand }) => !Number.isFinite(demand))) return [{ ...current, status: "unavailable",
      detail: "The calculated demand could not be resolved. Review the input dimensions and loading." }];
    const exceeded = checks.some((check) => check.exceeded);
    return [{ ...current, checks, status: exceeded ? "exceeded" : "within", detail: exceeded
      ? "The calculated demand exceeds at least one joist design limit."
      : "Calculated bending, shear and available live-load deflection are within the recorded limits." }];
  });
}

export function saveFloorJoistDesign(project: Project, review: SubfloorJoistReview, joistId: string, input: FloorJoistDesignInput | null,
  conflicts?: ReadonlySet<string>) {
  const { load } = review;
  if (!load) throw Error("Save the joist load case before recording design values.");
  const caseKey = floorServiceCaseKey(load);
  const records = (project.floorJoistDesignEvidence ?? []).filter((row) => row.joistId !== joistId || row.caseKey !== caseKey);
  if (input) {
    const piece = project.pieces.find(({ id }) => id === joistId);
    const row = review.rows.find(({ id }) => id === joistId);
    if (!row || !piece || !joistGeometry(piece, row) || conflicts?.has(floorJoistCaseMemberKey(caseKey, joistId)))
      throw Error("Resolve the joist, modeled supports and load case before recording design values.");
    records.push({ ...input, joistId, caseKey, signature: designSignature(project, piece, row, load) });
  }
  return { ...project, floorJoistDesignEvidence: floorJoistDesignEvidenceListSchema.parse(records), guideFingerprint: null };
}

const format = (value: number) => Number(value.toPrecision(5));

export function floorJoistDesignLines({ detail, evidence, checks }: FloorJoistDesignReview) {
  return [detail, ...(evidence ? [`Joist design basis · ${evidence.stock} · ${evidence.source} · E ${format(evidence.modulusPsi)} psi.`] : []),
    ...(checks ?? []).map(({ label, pattern, demand, limit, unit, exceeded, span }) =>
      `${label} · ${format(demand)} ${unit} demand · ${format(limit)} ${unit} ${span === undefined ? "adjusted allowable" : `L/360 over ${format(span)} in between seats`} · ${pattern} · ${exceeded ? "Exceeds limit" : "Within limit"}.`)];
}
