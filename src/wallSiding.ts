import { formatStockLength } from "./measurement";
import type { Project, Section } from "./model";
import { packStockLengths } from "./stockLengths";
import { sidingFinishTrim, sidingJChannel, sidingPanels, sidingSavedPurchaseIssue, sidingStarter, sidingTrimLength } from "./sidingProductEvidence";
import { wallProductMatches } from "./wallProductEvidence";
import { wholePurchaseUnits } from "./wholePurchaseUnits";

type Rect = { x: number; y: number; width: number; height: number };
type Segment = { x1: number; x2: number; y1: number; y2: number };
export const wallSidingScope = "Use the course map to estimate stock and plan the field layout. Confirm wall face, substrate, weather barrier, flashing, corner treatment, temperature clearances, laps and fastening against the actual assembly and Ply Gem instructions.";
const configuredLap = 1;
const total = (lengths: readonly number[]) => lengths.reduce((sum, length) => sum + length, 0);
const inside = (length: number, stock: number, lap = 0) => {
  const count = Math.max(1, Math.ceil((length - lap) / (stock - lap)));
  return Array.from({ length: count }, (_, index) => Math.min(stock, length - index * (stock - lap)));
};

export function reviewWallSiding(wall: Section, plan = wall.wallSiding) {
  const profile = plan && sidingPanels.find(({ product }) => wallProductMatches(plan.panel, product));
  const command = wall.generator;
  if (!plan || !profile || command?.type !== "wall" || !wallProductMatches(plan.starter, sidingStarter) ||
      !wallProductMatches(plan.jChannel, sidingJChannel) || !wallProductMatches(plan.finishTrim, sidingFinishTrim)) return;
  const { width, height, doorOpening: door, windowOpening: window } = command;
  const xFromOffset = (offset: number, opening: number) => width / 2 + offset - opening / 2;
  const openings = [
    ...(door ? [{ kind: "door" as const, x: xFromOffset(door.offset ?? 0, door.width), y: 0, width: door.width, height: door.height + (door.floor ?? 0) }] : []),
    ...(window ? [{ kind: "window" as const, x: xFromOffset(window.offset ?? 0, window.width), y: window.sill, width: window.width, height: window.height }] : []),
  ].map((opening) => plan.face === "front" ? opening : { ...opening, x: width - opening.x - opening.width }).sort((a, b) => a.x - b.x);
  if (openings.some(({ x, y, width: span, height: rise }) => x < 0 || y < 0 || x + span > width || y + rise > height)) return;
  const courses: Rect[] = [];
  const panelCuts: number[] = [];
  const surrounds: Segment[] = [
    { x1: 0, x2: 0, y1: 0, y2: height },
    { x1: width, x2: width, y1: 0, y2: height },
  ];
  const topFinish: Segment[] = [{ x1: 0, x2: width, y1: height, y2: height }];
  const starter: Segment[] = [];

  function runs(y: number, top: number) {
    const gaps = openings.filter((opening) => opening.y <= y && opening.y + opening.height >= top);
    const edges = [0, ...gaps.flatMap(({ x, width }) => [x, x + width]), width];
    return edges.flatMap((x, index) => index % 2 === 0 && edges[index + 1] > x ? [[x, edges[index + 1]] as const] : []);
  }
  for (let y = 0; y < height; y += profile.exposure) {
    const top = Math.min(height, y + profile.exposure);
    for (const [x, right] of runs(y, top)) {
      let cursor = x;
      for (const cut of inside(right - x, profile.length, configuredLap)) {
        courses.push({ x: cursor, y, width: cut, height: top - y });
        panelCuts.push(cut);
        cursor += cut - configuredLap;
      }
    }
  }
  for (const [x1, x2] of runs(0, Number.EPSILON)) starter.push({ x1, x2, y1: 0, y2: 0 });
  for (const { kind, x, y, width: w, height: h } of openings) {
    surrounds.push({ x1: x, x2: x, y1: y, y2: y + h }, { x1: x + w, x2: x + w, y1: y, y2: y + h },
      { x1: x, x2: x + w, y1: y + h, y2: y + h });
    if (kind === "window") {
      const sill = { x1: x, x2: x + w, y1: y, y2: y };
      surrounds.push(sill);
      topFinish.push(sill);
    }
  }
  const net = (width * height - total(openings.map((opening) => opening.width * opening.height))) / 144;
  return { wall, plan, width, height, net, openings, courses, panelCuts, profile, starter, surrounds, topFinish };
}
type SidingReview = NonNullable<ReturnType<typeof reviewWallSiding>>;
const feet = (area: number) => `${+area.toFixed(2)} sq ft`;
const segmentLength = ({ x1, x2, y1, y2 }: Segment) => Math.hypot(x2 - x1, y2 - y1);
const trimCuts = (segments: Segment[]) => segments.flatMap((segment) => inside(segmentLength(segment), sidingTrimLength));

export function sidingMaterialOrders(reviews: readonly SidingReview[], references?: Project["homeDepotReferences"]) {
  if (!reviews.length) return [];
  const orders = [
    ...sidingPanels.flatMap((profile) => {
      const walls = reviews.filter((review) => review.profile.product.id === profile.product.id);
      if (!walls.length) return [];
      const physical = total(walls.map(({ panelCuts, plan }) =>
        wholePurchaseUnits(packStockLengths(panelCuts, profile.length) ?? 0, plan.extraPercent, 1) ?? 0));
      const adjustedArea = total(walls.map(({ net, plan }) => net * (1 + plan.extraPercent / 100)));
      return [{ product: profile.product,
        required: Math.max(Math.ceil(physical / profile.piecesPerCarton), Math.ceil(adjustedArea / profile.coverage)),
        basis: `${feet(adjustedArea)} with waste allowance · ${physical} panel blanks incl. allowance · ${profile.piecesPerCarton} panels / ${profile.coverage} sq ft per carton`,
      }];
    }),
    ...([[sidingStarter, "starter"], [sidingJChannel, "surrounds"], [sidingFinishTrim, "topFinish"]] as const)
      .map(([product, key]) => {
        const cuts = trimCuts(reviews.flatMap((review) => review[key]));
        return { product, required: packStockLengths(cuts, sidingTrimLength) ?? 0,
          basis: `${cuts.length} modeled ${cuts.length === 1 ? "cut" : "cuts"} · ${formatStockLength(total(cuts))} total · 150 in per piece` };
      }),
  ];
  return orders.map((order) => {
    const issue = sidingSavedPurchaseIssue(references, order.product);
    return { ...order, required: issue ? null : order.required, issue };
  });
}

export function sidingReviews(project: Project) {
  return project.sections.flatMap((section) => {
    const review = reviewWallSiding(section);
    return review ? [review] : [];
  });
}
export function sidingGuideLines(review: SidingReview, references?: Project["homeDepotReferences"]) {
  return [
    `${review.wall.name} · ${review.plan.face} face · ${feet(review.net)} net coverage · ${feet(review.width * review.height / 144 - review.net)} opening deduction · ${review.plan.extraPercent}% extra panels`,
    `${review.profile.exposure} in exposure per panel · 1 in planning lap where a run is spliced. Confirm field temperature, seam staggering and the required lap before cutting.`,
    ...(review.openings.some(({ kind }) => kind === "window") ? [
      "The window estimate includes J-channel at the head, jambs and sill, plus separate undersill trim. Confirm built-in channels, miters and laps before cutting.",
    ] : []),
    wallSidingScope,
    ...sidingMaterialOrders([review], references).map(({ product, required, basis, issue }) =>
      issue ? `${product.name} · ${issue}` : `${required} × ${product.name} · ${basis}`),
  ];
}
