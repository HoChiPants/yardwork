import { floorBearingTolerance, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { continuousJoistPatterns, floorJoistDemand } from "./floorJoistLoads";
import { formatStockLength } from "./measurement";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import type { SubfloorJoistReview } from "./subfloorJoists";

export const centerSupportScope =
  "Compares one intact sawn joist on its two outer wood seats with the same member continuous over a third seat. An unmodeled center support is assumed rigid and level at midspan. Size its bearing surface, beam, connections, posts and footing for the transferred load before building.";

const format = (value: number) => Number(value.toFixed(2));

export function floorJoistSupportOptions(project: Project, { rows, load, panelId }: SubfloorJoistReview, label?: string) {
  if (!load) return [];
  const pieces = new Map(project.pieces.map((piece) => [piece.id, piece]));
  return rows.flatMap(({ id, demand, reactionHold, uplift: ties }) => {
    if (!demand || (reactionHold && !ties?.length) || demand.wallPoints || demand.wallLines ||
      demand.ends.some(({ kind }) => kind !== "wood-seat")) return [];
    const memberIds = [panelId, id, ...demand.ends.map(({ supportId }) => supportId)];
    if (label && !memberIds.some((member) => partLabel(project, member) === label)) return [];
    const joist = pieces.get(id);
    const frame = joist && isSawnFramingStock(joist.material) && levelFloorMember(joist);
    if (!frame) return [];
    const [start, far] = [demand.ends[0], demand.ends.at(-1)!];
    const twoSeats = floorJoistDemand(frame.long, start, far, load);
    const modelCenter = demand.ends.find(({ position }) => position === "interior");
    const middle = modelCenter?.station ?? (start.station + far.station) / 2;
    const patterns = demand.continuous?.patterns ?? continuousJoistPatterns(frame.long, [start.station, middle, far.station], load);
    const maximums = [0, 1, 2].map((index) => Math.max(...patterns.map(({ reactions }) => reactions[index])));
    const uplift = Math.max(0, -Math.min(...patterns.flatMap(({ reactions }) => reactions)));
    const peakMoment = Math.max(...patterns.map((pattern) => pattern.peakMoment));
    const tieDetail = ties?.every(({ state }) => state === "within")
      ? "The modeled uplift ties are within their recorded allowables."
      : "Verify support contact before using the trial reactions.";
    return [{ id, title: `${partLabel(project, id)} · ${joist.name}`,
      single: `Two end seats · ${formatStockLength(far.station - start.station)} between seats · ${format(twoSeats.peakMoment)} lbf·ft peak bending moment · ${twoSeats.ends.map(({ force }) => format(force)).join(" / ")} lbf start and far reactions.`,
      continuous: `${modelCenter ? `Modeled interior seat ${partLabel(project, modelCenter.supportId)}` : "Hypothetical center seat"} · ${formatStockLength(middle - start.station)} and ${formatStockLength(far.station - middle)} between seats · ${format(peakMoment)} lbf·ft peak bending moment across the load patterns · separate downward reactions up to ${maximums.map(format).join(" / ")} lbf at the start, interior and far seats.`,
      uplift: uplift > floorBearingTolerance ? `A live-load pattern needs up to ${format(uplift)} lbf of uplift restraint. ${tieDetail}` : undefined }];
  });
}
