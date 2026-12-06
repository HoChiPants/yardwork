import { drywallCompound, drywallCompoundScope } from "./drywallReference";
import type { Project, Section } from "./model";
import { drywallFaceCutBounds, wallDrywallFit } from "./wallDrywall";
import { wholePurchaseUnits } from "./wholePurchaseUnits";

export const squareFeet = (value: number) => `${Number(value.toFixed(2))} sq ft`;
export const compoundQuarts = (value: number) => `${Number(value.toFixed(2))} qt`;

export function drywallFinishArea(project: Project, section: Section) {
  const { current, parts } = wallDrywallFit(project, section);
  if (!current || !parts.length) return null;
  const panelBlankArea = parts.reduce((sum, sheet) => sum + sheet.size[0] * sheet.size[2], 0) / 144;
  const openingWaste = parts.reduce((sum, sheet) => sum + drywallFaceCutBounds(sheet)
    .reduce((cuts, [[left, right], [bottom, top]]) => cuts + (right - left) * (top - bottom), 0), 0) / 144;
  const netArea = panelBlankArea - openingWaste;
  const plan = section.wallDrywall;
  const wall = project.sections.find(({ id }) => id === plan?.wallId)?.generator;
  const openingDeduction = wall && plan?.floorGap !== undefined
    ? wall.width * (wall.height - plan.floorGap) / 144 - netArea : undefined;
  return { panelBlankArea, openingWaste, netArea, openingDeduction };
}

export function drywallCompoundQuantity(netArea: number) {
  const quarts = netArea * drywallCompound.gallonsPerThousandSquareFeet * 4 / 1000;
  return {
    quarts,
    withAllowance: quarts * (1 + drywallCompound.allowancePercent / 100),
    required: wholePurchaseUnits(quarts, drywallCompound.allowancePercent, drywallCompound.packageQuarts) ?? 0,
  };
}

export function drywallCompoundTakeoff(project: Project) {
  const sections = project.sections.filter(({ wallDrywall }) => wallDrywall?.compound);
  if (!sections.length) return null;
  const areas = sections.map((section) => drywallFinishArea(project, section));
  if (areas.some((area) => area === null)) return { netArea: null, required: null };
  const netArea = areas.reduce((sum, area) => sum + (area?.netArea ?? 0), 0);
  return { netArea, ...drywallCompoundQuantity(netArea) };
}

export function drywallAreaLines(project: Project, section: Section) {
  const area = drywallFinishArea(project, section);
  if (!area) return [];
  return [
    `${squareFeet(area.netArea)} of installed gypsum · ${squareFeet(area.openingWaste)} of offcuts at openings`,
    ...(area.openingDeduction === undefined ? [] : [`${squareFeet(area.openingDeduction)} deducted for rough openings`]),
    ...(section.wallDrywall?.compound ? [
      `${compoundQuarts(drywallCompoundQuantity(area.netArea).withAllowance)} of compound for this face including 10% extra`,
      drywallCompoundScope,
    ] : []),
  ];
}
