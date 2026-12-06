import { cpt44AnchorageRows, cpt44CatalogLimits, reviewCpt44PadAnchor, type Cpt44PadGeometry } from "./cpt44Anchorage";
import { cpt44Standoff } from "./concretePostBaseReference";
import { cpt44MinimumPlanLine, type footingAnchorBasis } from "./floorFootingAnchorage";
import { comparePostConnectionCase } from "./floorPostListedCases";
import type { PostWindDemand } from "./postConnectionWind";

export const cpt44AnchorOptionsScope = "The comparison screens rectangular footing details in cracked concrete for one 10-minute ASD wind case. It holds both bolt centers and the installed orientation fixed. Simultaneous actions need a documented combined-load check. Confirm anchor schedule, concrete eligibility, footing, reinforcement and bracing for the chosen detail.";

export function screenCpt44AnchorOptions(basis: NonNullable<ReturnType<typeof footingAnchorBasis>>,
  pad: Cpt44PadGeometry, demand: PostWindDemand) {
  const { catalogAnchor, f1Axis } = basis;
  const flushCorner = Math.abs(pad.widthIn / 2 - Math.abs(pad.bearingOffset?.widthIn ?? 0) - cpt44Standoff.size[0] / 2) <= 1e-6 &&
    Math.abs(pad.lengthIn / 2 - Math.abs(pad.bearingOffset?.lengthIn ?? 0) - cpt44Standoff.size[2] / 2) <= 1e-6;
  const axes = { uplift: "uplift", width: f1Axis === "width" ? "F1" : "F2", depth: f1Axis === "depth" ? "F1" : "F2" };
  return cpt44AnchorageRows.filter(({ diameter }) => diameter === null).map((row) => {
    const { uplift, f1, f2 } = cpt44CatalogLimits(row, "cracked");
    const allowable = { uplift: Math.min(uplift, cpt44Standoff.uplift), width: f1Axis === "width" ? f1 : f2, depth: f1Axis === "depth" ? f1 : f2 };
    const loads = comparePostConnectionCase({ name: "Wind case", demand, allowable, interaction: "unverified" });
    const geometry = reviewCpt44PadAnchor({ ...catalogAnchor, rowId: row.id, concrete: "cracked", embedmentIn: row.embed }, pad);
    const arrangementProblem = row.id.endsWith("-flush") && !flushCorner
      ? "This catalog row requires a flush concrete corner at two adjacent post-base faces." : undefined;
    const loadExceeds = loads.state === "exceeded";
    const simultaneous = loads.directions.length > 1;
    const candidate = !geometry.problem && !arrangementProblem && !loadExceeds;
    const nearest = geometry.governing;
    const load = (["uplift", "width", "depth"] as const).filter((axis) => demand[axis] !== 0).map((axis) =>
      `${demand[axis]} lbf ${axes[axis]} demand · ${allowable[axis]} lbf governing catalog limit.`).join(" ");
    return {
      id: row.id, title: `${row.method} · ${row.layout}`, candidate,
      catalogAnchor: candidate ? geometry.resolved : undefined,
      detail: [
        `${candidate ? simultaneous ? "Candidate for combined-load review." : "Candidate for confirmation." : "Review required."} ${load}`,
        loadExceeds && "Demand exceeds the catalog limit.",
        simultaneous && loads.state === "pending" && loads.detail,
        `${row.embed} in effective embedment · ${row.edge} in minimum edge distance.`,
        row.method === "Cast-in-place" ? "Set the anchors before the pour." : "Post-installed adhesive anchors.",
        nearest && `${Number(nearest.distance.toPrecision(5))} in nearest trial edge distance.`,
        arrangementProblem, geometry.problem,
        !arrangementProblem && geometry.minimumPlan && cpt44MinimumPlanLine(geometry.minimumPlan),
      ].filter(Boolean).join(" "),
    };
  });
}
