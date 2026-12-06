import { beamResizeObstructions } from "./beamSizing";
import { woodBearingSurfaces } from "./connectionContacts";
import { bounds } from "./engine";
import { floorBearingSeats, floorBearingTolerance as epsilon, levelFloorMember } from "./floorBearingSeats";
import { isSawnFramingStock } from "./floorJoistCuts";
import { floorReceiverLoadReviews } from "./floorReceiverLoads";
import { materialFamilyVariants } from "./materialGroups";
import { formatStockLength } from "./measurement";
import { material, part, type MaterialId, type Piece, type Project, type V3 } from "./model";
import { ensurePartLabels, partLabel } from "./partLabels";
import { rotate } from "./spatial";
import { stockAxes } from "./stockAxes";
import { subfloorJoistReviews } from "./subfloorJoists";
import { pieceThroughOpenings } from "./throughOpenings";
import { reviewWoodSupport } from "./woodSupport";

const stocks = new Map<number, MaterialId>([[4, "stud"], [6, "two-six"], [8, "two-eight"], [10, "two-ten"], [12, "hd-fir-2x12-8"]]);
const label = (text: string) => `P${String(Number(text.slice(1))).padStart(3, "0")}`;
const amount = (value: number) => Number(value.toFixed(2));

export const floorCenterBeamScope = "This trial uses the saved loads and assumes level, rigid seats in contact. Check the new bearing surfaces, beam weight and strength, post caps, bases, footings and restraint before building. For a retrofit, verify how the existing floor transfers load to the new beam.";

export const floorCenterBeamExample = "Preview a 2×8 center beam under P001 on P008 and P009";

export function floorCenterBeamRequest(prompt: string) {
  const match = /^(?:(?:please|can you|could you) )*(?:preview|try|add|fit) (?:an? )?2\s*[x×]\s*(\d{1,2}) (?:cent(?:er|re)|intermediate) (?:bearing )?beam (?:under|for) (p\d{1,6}) (?:on|between) (p\d{1,6})(?: and|,)\s+(p\d{1,6})[.!?]*$/i.exec(prompt.trim());
  return match && { nominal: Number(match[1]), target: label(match[2]), first: label(match[3]), last: label(match[4]) };
}

function stockForBeam(nominal: number, length: number) {
  const example = stocks.get(nominal);
  if (!example) return;
  return [...new Set([example, ...materialFamilyVariants(example)])].map(material)
    .flatMap((stock) => {
      const [width, depth, stockLength] = [...(stock.stockSize ?? stock.size)].sort((a, b) => a - b);
      return stock.cuttable && stock.stockKind === "linear" && isSawnFramingStock(stock.id) && stockLength >= length - epsilon
        ? [{ id: stock.id, width, depth, stockLength }] : [];
    }).sort((a, b) => a.stockLength - b.stockLength)[0];
}

const axis = (index: number, piece: Piece) => rotate(([0, 1, 2].map((i) => i === index ? 1 : 0) as V3), piece.rotation);

export function previewFloorCenterBeam(project: Project, { nominal, target, first, last }: NonNullable<ReturnType<typeof floorCenterBeamRequest>>) {
  const current = ensurePartLabels(project);
  const byLabel = new Map(current.partLabels.map(({ label, partId }) => [label, partId]));
  const pieces = new Map(project.pieces.filter(({ offcut }) => !offcut).map((piece) => [piece.id, piece]));
  const targetId = byLabel.get(target);
  const supportA = pieces.get(byLabel.get(first) ?? "");
  const supportB = pieces.get(byLabel.get(last) ?? "");
  const moving = new Set(project.motionPlans?.flatMap(({ memberIds }) => memberIds));
  if (!stocks.has(nominal)) return { problem: "Choose 2×4, 2×6, 2×8, 2×10 or 2×12 sawn stock for the trial beam." };
  if (!supportA || !supportB || supportA.id === supportB.id || [supportA, supportB].some((piece) =>
    moving.has(piece.id) || !isSawnFramingStock(piece.material) || pieceThroughOpenings(piece).length || piece.cutPlanes.length ||
    Math.abs(axis(stockAxes(piece).length, piece)[1]) < 1 - epsilon))
    return { problem: "Name two distinct, fixed, upright sawn wood supports with intact top faces." };

  const a = bounds(supportA), b = bounds(supportB);
  const dx = supportB.position[0] - supportA.position[0], dz = supportB.position[2] - supportA.position[2];
  const separation = Math.hypot(dx, dz);
  if (separation <= epsilon || Math.abs(a.max[1] - b.max[1]) > epsilon)
    return { problem: "The supports need separate centers with their tops at the same elevation." };
  const direction: V3 = [dx / separation, 0, dz / separation];
  const halfLength = (piece: Piece) => piece.size.reduce((sum, size, i) => {
    const basis = axis(i, piece);
    return sum + size * Math.abs(basis[0] * direction[0] + basis[2] * direction[2]) / 2;
  }, 0);
  const firstHalf = halfLength(supportA), lastHalf = halfLength(supportB);
  if (separation - firstHalf - lastHalf <= epsilon) return { problem: "The two support footprints need a clear span between them." };
  const length = separation + firstHalf + lastHalf;
  const stock = stockForBeam(nominal, length);
  if (!stock) return { problem: `The ${formatStockLength(length)} trial beam exceeds the available one-piece 2×${nominal} stock lengths.` };
  const seatY = (a.max[1] + b.max[1]) / 2;
  const reach = (separation + lastHalf - firstHalf) / 2;

  const wood = reviewWoodSupport(project);
  if ([supportA, supportB].some(({ id }) => !wood.get(id)?.onFloor && !wood.get(id)?.next))
    return { problem: "Trace both supports to the modeled floor before routing the joist loads through them." };
  const before = subfloorJoistReviews(project, wood);
  const focused = before.flatMap(({ panelId, rows }) => rows.flatMap(({ id, demand, reactionHold }) =>
    (panelId === targetId || id === targetId) && demand?.ends.length === 2 && !reactionHold &&
    demand.ends.every(({ kind }) => kind === "wood-seat") ? [{ id, key: `${panelId}/${id}`, demand }] : []));
  const joist = focused.flatMap(({ id }) => pieces.get(id) ?? []).find((piece) => {
    const frame = levelFloorMember(piece);
    return frame && Math.abs(frame.direction.dot({ x: direction[0], y: 0, z: direction[2] })) <= epsilon &&
      Math.abs(bounds(piece).min[1] - (seatY + stock.depth)) <= epsilon;
  });
  if (!focused.length) return { problem: "Choose a floor sheet or intact joist with a saved load case on two current outer wood seats." };
  if (!joist) return { problem: `A 2×${nominal} on these supports does not meet a target joist at a perpendicular, level bearing face. Check the support line and the height from the support tops to the joist underside.` };

  const beam = { ...part(`Interior floor beam · 2×${nominal}`, stock.id, [length, stock.depth, stock.width],
    [supportA.position[0] + direction[0] * reach, seatY + stock.depth / 2, supportA.position[2] + direction[2] * reach],
    joist.stepId, joist.assembly, [0, -Math.atan2(dz, dx), 0]), stockLengthAxis: 0 as const };
  const candidate = ensurePartLabels({ ...current, pieces: [...current.pieces, beam], guideFingerprint: null });
  const obstruction = beamResizeObstructions(candidate, [beam.id]);
  if (obstruction) return { problem: obstruction };
  const [surface] = woodBearingSurfaces(candidate, new Set([beam.id]));
  const seats = surface ? floorBearingSeats(surface, levelFloorMember(beam)!, moving) : [];
  if (seats.length !== 2 || seats.some(({ pieceId, fullWidth }) => !fullWidth || (pieceId !== supportA.id && pieceId !== supportB.id)))
    return { problem: "The beam needs two distinct retained bearing patches covering its width on the named supports." };

  const after = subfloorJoistReviews(candidate);
  const focusByCase = new Map(focused.map(({ key, demand }) => [key, demand]));
  const comparisons = after.flatMap(({ panelId, rows, load }) => rows.flatMap((row) => {
    const id = `${panelId}/${row.id}`;
    const interior = row.demand?.ends.find(({ supportId, position }) => supportId === beam.id && position === "interior");
    const prior = focusByCase.get(id);
    if (!interior || !prior || !row.demand?.continuous) return [];
    return [{ id, panelId, memberId: row.id, title: `${partLabel(candidate, row.id)} · ${load?.basis}`,
      detail: `Peak joist bending changes from ${amount(prior.peakMoment)} to ${amount(row.demand.peakMoment)} lbf·ft. ` +
        (row.reactionHold ? `${row.reactionHold} Onward load transfer is held.` : `Interior seat receives up to ${amount(interior.force)} lbf downward.`) }];
  }));
  if (!comparisons.length) return { problem: "This beam does not form a distinct third seat under the selected loaded joists. Check that it crosses between their existing outer supports." };
  const receivers = floorReceiverLoadReviews(candidate, after).filter(({ pieceId }) => pieceId === beam.id);
  return { project: candidate, beam, supports: [supportA.id, supportB.id], comparisons, receivers };
}
