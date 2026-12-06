import { woodBearingSurfaces } from "./connectionContacts";
import { floorBearingPartitionsSchema, floorBearingPartitionLoadsSchema, type FloorBearingPartitionLoads } from "./floorBearingPartitionSchema";
import { floorBearingSeats, floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import type { JoistPointLoad, JoistWallLineLoad } from "./floorJoistLoads";
import { parallelSupportRuns, separatedPairBlocking, separatedRunPair, type ParallelSupportRun } from "./floorParallelWallSupports";
import { bindingHash } from "./ideaBindingState";
import { material, type Piece, type Project } from "./model";
import { partLabel } from "./partLabels";
import { isSubfloorPanel, subfloorReviews } from "./subfloor";
import { pieceThroughOpenings } from "./throughOpenings";

export const bearingPartitionSource = "https://codes.iccsafe.org/content/SCRC2021P1/chapter-5-floors";
export const bearingPartitionScope = "For perpendicular bearing partitions, compare the modeled wall centerline to nearby joist bearing centers under the 2021 IRC R502.4 joist-depth reference. An offset beyond that reference needs joists designed for the additional load. Parallel bearing partitions need an adequately sized support along the wall. Confirm the adopted code, actual load distribution, bearing, and connections.";

type Interval = [number, number];
type Frame = NonNullable<ReturnType<typeof levelFloorMember>>;
type Evidence = NonNullable<NonNullable<Project["floorBearingPartitions"]>[number]["evidence"]>;
type Crossing = { joistId: string; station: number; alongWall: number; depth: number; offsetIn?: number; supportId?: string };
export type FloorBearingPartitionReview = {
  sectionId: string;
  title: string;
  marked: boolean;
  panelIds: string[];
  crossings: Crossing[];
  parallelRuns: ParallelSupportRun[];
  serviceBlocking?: { run: ParallelSupportRun; joistIds: string[]; ids: string[]; widest: number; within: boolean }[];
  joistIds: string[];
  orientation: "perpendicular" | "parallel" | "mixed" | "unknown";
  evidence?: Evidence;
  signature?: string;
  caseKey?: string;
  status: "missing" | "stale" | "unavailable" | "ready";
  detail: string;
};

function matchesParallelRuns(runs: ParallelSupportRun[], load: Extract<FloorBearingPartitionLoads, { lineLoad: unknown }>["lineLoad"]) {
  return runs.length === load.runs.length && runs.every((run) => {
    const saved = load.runs.find(({ key }) => key === run.key);
    return saved && saved.shares.length === run.members.length && run.members.every(({ joistId }) => saved.shares.some((share) => share.joistId === joistId));
  });
}

function coverOnPanel(wall: Frame, panel: Frame, includeWidth: boolean): Interval | undefined {
  const center = wall.origin.clone().sub(panel.origin);
  const ends = [0, wall.long];
  for (const [axis, min, max] of [[panel.direction, 0, panel.long], [panel.across, -panel.wide / 2, panel.wide / 2]] as const) {
    const margin = includeWidth ? Math.abs(wall.across.dot(axis)) * wall.wide / 2 : 0;
    const at = center.dot(axis);
    const direction = wall.direction.dot(axis);
    if (min + margin > max - margin) return;
    if (Math.abs(direction) <= epsilon) {
      if (at < min + margin - epsilon || at > max - margin + epsilon) return;
      continue;
    }
    const left = (min + margin - at) / direction;
    const right = (max - margin - at) / direction;
    ends[0] = Math.max(ends[0], Math.min(left, right));
    ends[1] = Math.min(ends[1], Math.max(left, right));
  }
  return ends[1] - ends[0] > epsilon ? [ends[0], ends[1]] : undefined;
}

function fullyCovered(length: number, intervals: Interval[]) {
  let end = 0;
  for (const [start, stop] of [...intervals].sort((a, b) => a[0] - b[0])) {
    // A solid bottom plate remains continuous across normal sheathing joint gaps.
    if (start - end > 0.125 + epsilon) return false;
    end = Math.max(end, stop);
  }
  return length - end <= 0.125 + epsilon;
}

export function floorBearingPartitionReviews(project: Project, sectionId?: string): FloorBearingPartitionReview[] {
  const records = new Map(project.floorBearingPartitions?.map((row) => [row.sectionId, row]));
  if (!records.size && !sectionId) return [];
  const pieces = new Map(project.pieces.map((piece) => [piece.id, piece]));
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  const panels = project.pieces.filter(isSubfloorPanel).flatMap((piece) => {
    const frame = levelFloorMember(piece);
    return frame ? [{ piece, frame, top: piece.position[1] + piece.size[frame.depthAxis] / 2 }] : [];
  });
  const layouts = new Map(subfloorReviews(project, panels.map(({ piece }) => piece.id)).map(({ panelId, layout }) => [panelId, layout]));
  const joistIds = new Set([...layouts.values()].flatMap((layout) => layout?.joistIds ?? []));
  const surfaces = new Map(woodBearingSurfaces(project, joistIds).map((surface) => [surface.piece.id, surface]));
  return project.sections.flatMap((section): FloorBearingPartitionReview[] => {
    if ((sectionId ? section.id !== sectionId : !records.has(section.id)) || section.generator?.type !== "wall") return [];
    const record = records.get(section.id);
    const base = { sectionId: section.id, title: section.name, marked: !!record, evidence: record?.evidence };
    const result: FloorBearingPartitionReview = { ...base, panelIds: [], joistIds: [], crossings: [], parallelRuns: [], orientation: "unknown", status: "unavailable", detail: "" };
    const plates = section.pieceIds.flatMap((id) => {
      const piece = pieces.get(id);
      return piece && (piece.designRole === "wall-bottom-plate" || !piece.designRole && /\bbottom plate$/i.test(piece.name)) ? [piece] : [];
    });
    const plate = plates[0];
    const wall = plate && levelFloorMember(plate);
    if (plates.length !== 1 || !wall || wall.depthAxis !== 1 || !material(plate.material).wood || plate.offcut ||
      moving.has(plate.id) || plate.cutPlanes.length || pieceThroughOpenings(plate).length) return [{ ...result,
      detail: "Model one intact, fixed bottom plate before assigning its floor load." }];
    const bottom = plate.position[1] - plate.size[wall.depthAxis] / 2;
    const touching = panels.filter(({ piece, frame, top }) => Math.abs(bottom - top) <= epsilon &&
      !moving.has(piece.id) && coverOnPanel(wall, frame, false));
    result.panelIds = touching.map(({ piece }) => piece.id);
    const coverage = touching.flatMap(({ piece, frame }) => {
      const interval = layouts.get(piece.id) && !pieceThroughOpenings(piece).length ? coverOnPanel(wall, frame, true) : undefined;
      return interval ? [{ interval, joists: layouts.get(piece.id)!.joistIds }] : [];
    });
    // Keep nearby floor members visible even when sheet coverage or direction cannot qualify a transfer.
    const candidates = [...new Set(touching.flatMap(({ piece }) => layouts.get(piece.id)?.joistIds ?? []))];
    const orientations = new Set<FloorBearingPartitionReview["orientation"]>();
    const longitudinal: Piece[] = [];
    for (const joistId of candidates) {
      const joist = pieces.get(joistId);
      const frame = joist && levelFloorMember(joist);
      if (!joist || !frame || moving.has(joistId)) continue;
      const dot = Math.abs(frame.direction.dot(wall.direction));
      const alongWall = frame.origin.clone().sub(wall.origin).dot(wall.direction);
      if (dot < epsilon && alongWall >= -epsilon && alongWall <= wall.long + epsilon) {
        const station = wall.origin.clone().addScaledVector(wall.direction, alongWall).sub(frame.origin).dot(frame.direction);
        if (station < -wall.wide / 2 - epsilon || station > frame.long + wall.wide / 2 + epsilon) continue;
        result.joistIds.push(joistId);
        orientations.add("perpendicular");
        if (station < wall.wide / 2 - epsilon || station > frame.long - wall.wide / 2 + epsilon || !coverage.some(({ interval, joists }) =>
          joists.includes(joistId) && alongWall >= interval[0] - epsilon && alongWall <= interval[1] + epsilon)) continue;
        const surface = surfaces.get(joistId);
        const nearest = surface && floorBearingSeats(surface, frame, moving).filter(({ fullWidth }) => fullWidth)
          .map((seat) => ({ offsetIn: Math.abs(station - (seat.start + seat.end) / 2), supportId: seat.pieceId }))
          .sort((a, b) => a.offsetIn - b.offsetIn)[0];
        result.crossings.push({ joistId, station, alongWall, depth: joist.size[frame.depthAxis], ...nearest });
      } else if (dot >= 1 - epsilon) {
        const side = frame.origin.clone().sub(wall.origin).dot(wall.across);
        const end = alongWall + frame.direction.dot(wall.direction) * frame.long;
        if (Math.abs(side) < wall.wide / 2 + frame.wide / 2 - epsilon && Math.max(alongWall, end) > epsilon && Math.min(alongWall, end) < wall.long - epsilon) {
          result.joistIds.push(joistId);
          if (coverage.some(({ joists }) => joists.includes(joistId)) && !joist.cutPlanes.length && !pieceThroughOpenings(joist).length)
            longitudinal.push(joist);
        }
        orientations.add("parallel");
      } else if (dot >= epsilon && dot < 1 - epsilon) orientations.add("mixed");
    }
    result.orientation = orientations.size === 1 ? [...orientations][0] : orientations.size ? "mixed" : "unknown";
    result.crossings.sort((a, b) => a.alongWall - b.alongWall);
    const covered = fullyCovered(wall.long, coverage.map(({ interval }) => interval));
    if (result.orientation === "parallel") {
      result.parallelRuns = parallelSupportRuns(wall, longitudinal);
      if (!covered || result.parallelRuns.some(({ members }) => !members.length)) return [{
        ...result, joistIds: result.joistIds.length ? result.joistIds : candidates,
        detail: result.joistIds.length ? "The parallel wall needs modeled floor contact and an intact supporting line along its full length."
          : "The parallel wall has no overlapping joist line. Model a designed load transfer below the wall.",
      }];
    } else if (result.orientation !== "perpendicular" || !result.crossings.length || result.crossings.length !== result.joistIds.length || !covered)
      return [{ ...result, joistIds: result.joistIds.length ? result.joistIds : candidates,
        detail: "Model complete floor contact and unambiguous perpendicular joist crossings. Oblique runs, unsupported plate edges and openings need a separate transfer detail." }];

    const loads = new Map(project.subfloorJoistPlans?.map(({ panelId, load }) => [panelId, load]));
    const loadCases = touching.map(({ piece }) => [piece.id, loads.get(piece.id)] as const).sort(([a], [b]) => a.localeCompare(b));
    if (loadCases.some(([, load]) => !load) || new Set(loadCases.map(([, load]) =>
      JSON.stringify(load && [load.deadPsf, load.livePsf, load.basis]))).size !== 1) return [{ ...result,
      detail: "Save matching floor service load cases for every sheet directly beneath this bearing wall." }];
    const floorLoad = loadCases[0][1]!;
    result.caseKey = JSON.stringify([floorLoad.livePsf, floorLoad.deadPsf, floorLoad.basis.trim()]);
    const wallMembers = section.pieceIds.map((id) => {
      const member = pieces.get(id);
      return member && [id, member.material, member.size, member.position, member.rotation, member.cutPlanes,
        pieceThroughOpenings(member), moving.has(id)];
    });
    const signature = bindingHash([wallMembers, loadCases,
      result.crossings.map(({ joistId, station, alongWall }) => [joistId, station, alongWall, pieces.get(joistId)?.size,
        pieces.get(joistId)?.material, pieces.get(joistId)?.rotation]), project.projectCode?.siteReference,
      ...(result.orientation === "parallel" ? [result.parallelRuns,
        [...longitudinal].sort((a, b) => a.id.localeCompare(b.id)).map(({ id, material, rotation, size }) => [id, material, rotation, size])] : [])]);
    if (result.orientation === "parallel") {
      if (!record?.evidence) return [{ ...result, signature, status: "missing",
        detail: "Record the additional wall line load and the documented share carried by each joist along every run." }];
      if (!("lineLoad" in record.evidence) || signature !== record.evidence.signature || !matchesParallelRuns(result.parallelRuns, record.evidence.lineLoad))
        return [{ ...result, signature, status: "stale",
          detail: "The wall, supporting lines or service case changed. Reconfirm the longitudinal reactions." }];
      const evidence = record.evidence.lineLoad;
      const serviceBlocking = result.parallelRuns.flatMap((run) => {
        const recorded = evidence.runs.find(({ key }) => key === run.key)!;
        if (!recorded.separatedForServices) return [];
        const active = new Set(recorded.shares.filter(({ percent }) => percent > 0).map(({ joistId }) => joistId));
        const blocking = separatedPairBlocking(project, wall, run, active, moving);
        return [{ run, joistIds: [...active], ...(blocking ?? { ids: [], widest: run.to - run.from, within: false }) }];
      });
      return [{ ...result, signature, status: "ready", serviceBlocking,
        detail: "The documented line load transfers to each joist over its assigned length. Review member capacity and any separated-pair blocking and attachments." }];
    }
    if (!record?.evidence) return [{ ...result, signature, status: "missing",
      detail: "Record the documented point load at each joist crossing, including the wall weight and the gravity loads transferred from above." }];
    const recordedIds = new Set("reactions" in record.evidence ? record.evidence.reactions.map(({ joistId }) => joistId) : []);
    if (signature !== record.evidence.signature || recordedIds.size !== result.crossings.length ||
      result.crossings.some(({ joistId }) => !recordedIds.has(joistId))) return [{ ...result, signature, status: "stale",
      detail: "The wall, joists or floor load case changed. Reconfirm the documented reactions at the current crossings." }];
    return [{ ...result, signature, status: "ready", detail: "Documented bearing-wall reactions enter the modeled joist checks at the recorded crossings." }];
  });
}

export function saveFloorBearingPartition(project: Project, sectionId: string, input: FloorBearingPartitionLoads | "mark" | null): Project {
  const records = (project.floorBearingPartitions ?? []).filter((row) => row.sectionId !== sectionId);
  if (input === null) return { ...project, floorBearingPartitions: floorBearingPartitionsSchema.parse(records), guideFingerprint: null };
  const review = floorBearingPartitionReviews(project, sectionId)[0];
  if (!review) throw Error("Select a modeled wood wall before recording bearing loads.");
  if (input === "mark") records.push({ sectionId });
  else {
    const loads = floorBearingPartitionLoadsSchema.parse(input);
    if ("lineLoad" in loads) {
      if (!review.signature || review.orientation !== "parallel" || !matchesParallelRuns(review.parallelRuns, loads.lineLoad))
        throw Error("Match the documented shares to every current parallel support run.");
      for (const allocation of loads.lineLoad.runs.filter(({ separatedForServices }) => separatedForServices)) {
        const run = review.parallelRuns.find(({ key }) => key === allocation.key)!;
        const active = new Set(allocation.shares.filter(({ percent }) => percent > 0).map(({ joistId }) => joistId));
        if (!separatedRunPair(run, active))
          throw Error("Allocate load to two separated joists for each piping or vent run.");
      }
    } else {
      const covered = new Set(loads.reactions.map(({ joistId }) => joistId));
      if (!review.signature || review.orientation !== "perpendicular" || review.crossings.length !== covered.size ||
        review.crossings.some(({ joistId }) => !covered.has(joistId))) throw Error("Match the documented reactions to every current perpendicular joist crossing.");
    }
    records.push({ sectionId, evidence: { ...loads, signature: review.signature } });
  }
  return { ...project, floorBearingPartitions: floorBearingPartitionsSchema.parse(records), guideFingerprint: null,
    sections: project.sections.map((section) => section.id === sectionId ? { ...section, partitionEvidence: undefined } : section) };
}

const number = (value: number) => Number(value.toFixed(2));

export function floorBearingPartitionLines(project: Project, review: FloorBearingPartitionReview) {
  const evidence = review.evidence;
  const reactions = new Map(evidence && "reactions" in evidence ? evidence.reactions.map((row) => [row.joistId, row]) : []);
  const line = evidence && "lineLoad" in evidence ? evidence.lineLoad : undefined;
  const runs = review.parallelRuns.map(({ from, to, members, key }) => {
    const shares = review.status === "ready" ? line?.runs.find((run) => run.key === key)?.shares : undefined;
    const supports = members.map(({ joistId }) => {
      const share = shares?.find((row) => row.joistId === joistId);
      return `${partLabel(project, joistId)}${share ? ` at ${number(share.percent)}%` : ""}`;
    });
    return `${number(from)} to ${number(to)} in along the wall · ${supports.length ? supports.join(", ") : "Gap in the supporting line"}.`;
  });
  const blocking = review.serviceBlocking?.map(({ run, ids, widest, within }) =>
    `${number(run.from)} to ${number(run.to)} in · ${ids.length} full-depth nominal 2 in block${ids.length === 1 ? "" : "s"} in the separated pair. ` +
    (within ? `${number(widest)} in greatest interval including run ends. Verify blocking attachments.`
      : ids.length ? `Space full-depth blocks at no more than 48 in on center. The modeled interval including run ends is ${number(widest)} in.`
        : "Model full-depth blocking across the pair at no more than 48 in on center.")) ?? [];
  return [review.detail, ...review.crossings.map(({ joistId, station, depth, offsetIn, supportId }) => {
    const load = reactions.get(joistId);
    const recorded = load ? ` ${number(load.deadLbf)} lbf dead and ${number(load.liveLbf)} lbf live${review.status === "ready" ? "" : " in the saved detail"}.` : "";
    const offset = offsetIn === undefined ? "Locate the actual support below this crossing."
      : `${number(offsetIn)} in from the bearing center of ${partLabel(project, supportId!)} vs ${number(depth)} in joist depth${offsetIn > depth + epsilon ? " · additional joist design required" : " · within the offset reference"}.`;
    return `${partLabel(project, joistId)} · ${number(station)} in from joist start. ${offset}${recorded}`;
  }), ...(line && review.status === "ready" ? [`Uniform wall load · ${number(line.deadPlf)} lbf/ft dead and ${number(line.livePlf)} lbf/ft live.`] : []),
    ...runs, ...blocking, ...(evidence ? [`Wall reaction basis · ${evidence.source}.`] : [])];
}

export function bearingLoadsForJoist(review: FloorBearingPartitionReview, joistId: string): { points: JoistPointLoad[]; lines: JoistWallLineLoad[] } {
  const evidence = review.status === "ready" ? review.evidence : undefined;
  if (!evidence) return { points: [], lines: [] };
  if ("reactions" in evidence) {
    const crossing = review.crossings.find((row) => row.joistId === joistId);
    const reaction = evidence.reactions.find((row) => row.joistId === joistId);
    return { lines: [], points: crossing && reaction ? [{ wallId: review.sectionId, station: crossing.station, deadLbf: reaction.deadLbf, liveLbf: reaction.liveLbf }] : [] };
  }
  const { deadPlf, livePlf, runs } = evidence.lineLoad;
  return { points: [], lines: review.parallelRuns.flatMap((run) => {
    const member = run.members.find((row) => row.joistId === joistId);
    const share = runs.find(({ key }) => key === run.key)?.shares.find((row) => row.joistId === joistId);
    if (!member || !share || share.percent <= 0) return [];
    return [{ wallId: review.sectionId, start: member.start, end: member.end,
      deadPlf: deadPlf * share.percent / 100, livePlf: livePlf * share.percent / 100 }];
  }) };
}
