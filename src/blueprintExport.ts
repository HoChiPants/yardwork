import { blueprintViews } from "./blueprintProjection";
import type { BlueprintView } from "./blueprintDimensions";

export const drawingWidth = 340;
export const drawingHeight = 210;
export const drawingOrigin = [156, 93] as const;
const ns = "http://www.w3.org/2000/svg";
const pageWidth = 880;
const pageHeight = 680;

type SheetOptions = {
  title: string;
  proposal: boolean;
  scope: string;
  hiddenEdges: boolean;
};

function svgNode<K extends keyof SVGElementTagNameMap>(
  tag: K, attributes: Record<string, string | number> = {}, text?: string,
) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text) node.textContent = text;
  return node;
}

const printStyle = `
  text { font-family: Arial, sans-serif; fill: #26394a; }
  .blueprint-object-lines, .blueprint-hidden-lines, .blueprint-dimensions path,
  .blueprint-measurement path { fill: none; }
  .blueprint-object-lines { stroke: #1a344d; stroke-width: 1; }
  .blueprint-hidden-lines { stroke: #708398; stroke-width: .65; stroke-dasharray: 3 3; }
  .blueprint-dimensions path { stroke: #60748a; stroke-width: .8; }
  .blueprint-dimensions text { font-size: 12px; font-weight: bold; text-anchor: middle; }
  .blueprint-measurement path { stroke: #804c1e; stroke-width: 1; }
  .blueprint-measurement .blueprint-extension { stroke-width: .65; }
  .blueprint-measurement text, .blueprint-part-tag text {
    font-size: 10px; font-weight: bold; paint-order: stroke; stroke: white; stroke-width: 2.8px;
  }
  .blueprint-measurement circle, .blueprint-measurement text { fill: #804c1e; }
  .blueprint-part-tag path { fill: none; stroke: #486383; stroke-width: .8; }
  .blueprint-part-tag circle, .blueprint-part-tag text { fill: #2d4b67; }
`;

export function blueprintExportSheet(drawings: readonly SVGSVGElement[], options: SheetOptions) {
  if (!drawings.length) throw Error("Open a drawing before exporting it.");
  const page = svgNode("svg", {
    width: "11in", height: "8.5in", viewBox: `0 0 ${pageWidth} ${pageHeight}`,
    role: "img", "aria-label": `${options.title} · Blueprint`,
  });
  page.append(
    svgNode("title", {}, `${options.title} · Blueprint`),
    svgNode("style", {}, printStyle),
    svgNode("rect", { width: pageWidth, height: pageHeight, fill: "white" }),
    svgNode("rect", { x: 25, y: 25, width: 830, height: 630, fill: "none", stroke: "#8094a8" }),
  );
  const text = (x: number, y: number, size: number, label: string, bold = false) =>
    svgNode("text", { x, y, "font-size": size, "font-weight": bold ? "700" : "400" }, label);
  const rule = (y: number) => svgNode("path", { d: `M25 ${y}H855`, stroke: "#8094a8" });
  const single = drawings.length === 1;
  const title = Array.from(options.title);
  const titleLine = title.length > 60 ? title.slice(0, 59).join("") + "…" : options.title;
  page.append(
    text(44, 59, 13, options.proposal ? "Yardwork / Proposal preview" : "Yardwork / Blueprint", true),
    text(44, 90, 24, titleLine, true),
    rule(109),
  );

  const slots: Partial<Record<BlueprintView, readonly [number, number]>> = {
    top: [310, 143], left: [42, 367], front: [310, 367], right: [578, 367],
  };
  const width = single ? 784 : 262;
  const height = single ? 402 : 195;
  const [originX, originY] = drawingOrigin;
  const bounds = drawings.map((source) => source.getBBox());
  const reachX = Math.max(4, ...bounds.map(({ x, width }) => Math.max(originX - x, x + width - originX))) + 5;
  const reachY = Math.max(4, ...bounds.map(({ y, height }) => Math.max(originY - y, y + height - originY))) + 5;
  const factor = Math.min(width / (2 * reachX), height / (2 * reachY));
  const viewport = `${originX - width / factor / 2} ${originY - height / factor / 2} ${width / factor} ${height / factor}`;
  for (const source of drawings) {
    const view = source.dataset.view as BlueprintView;
    const [x, y] = single ? [48, 148] : slots[view] ?? [42, 143];
    const label = blueprintViews[view].label;
    const graphic = source.cloneNode(true) as SVGSVGElement;
    graphic.querySelectorAll("[data-preview], .blueprint-pick-point, .blueprint-part-hit").forEach((node) => node.remove());
    graphic.querySelectorAll("[data-selected], [data-highlighted]").forEach((node) => {
      node.removeAttribute("data-selected");
      node.removeAttribute("data-highlighted");
    });
    for (const [key, value] of Object.entries({ x, y: y + 12, width, height, viewBox: viewport })) {
      graphic.setAttribute(key, String(value));
    }
    page.append(text(x, y, 14, `${label} ${view === "top" || view === "bottom" ? "plan" : "elevation"}`, true), graphic);
  }
  const inchesToPageUnits = Number(drawings[0].dataset.scale) * factor;
  const ratio = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 }).format(80 / inchesToPageUnits);
  page.append(
    rule(585),
    text(44, 612, 13, options.scope, true),
    text(44, 634, 11, "All dimensions in inches"),
    text(398, 612, 12, `Print scale at 100% · 1:${ratio}`),
    text(398, 634, 11, options.hiddenEdges ? "Dashed lines show hidden edges" : "Visible edges"),
    text(750, 612, 13, "Sheet 1 of 1", true),
    text(750, 634, 11, "Letter landscape"),
  );
  return page;
}

export function downloadBlueprint(sheet: SVGSVGElement, title: string) {
  const filename = title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "yardwork";
  const body = new XMLSerializer().serializeToString(sheet);
  const url = URL.createObjectURL(new Blob([body], { type: "image/svg+xml" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filename}-blueprint.svg`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printBlueprint(sheet: SVGSVGElement, title: string) {
  document.getElementById("yardwork-blueprint-print")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "yardwork-blueprint-print";
  frame.title = "Printable blueprint";
  frame.className = "blueprint-print-frame";
  document.body.append(frame);
  try {
    const target = frame.contentDocument, printWindow = frame.contentWindow;
    if (!target || !printWindow) throw Error("The print preview could not open.");
    target.title = `${title} · Blueprint`;
    const style = target.createElement("style");
    style.textContent = "@page { size: letter landscape; margin: 0; } html, body { margin: 0; } svg { display: block; }";
    target.head.append(style);
    target.body.append(target.importNode(sheet, true));
    printWindow.addEventListener("afterprint", () => frame.remove(), { once: true });
    printWindow.print();
  } catch (error) {
    frame.remove();
    throw error;
  }
}
