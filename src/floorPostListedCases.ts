import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import type { PostConnectionCase } from "./floorPostConnectionSchema";

export const postConnectionDirections = [
  ["uplift", "Uplift"],
  ["width", "Lateral along post width"],
  ["depth", "Lateral along post depth"],
] as const;

export type FloorPostConnectionCaseReview = {
  name: string;
  directions: { label: string; demand: number; limit: number | null; ratio: number | null }[];
  unity: number | null;
  state: "exceeded" | "pending" | "within";
  detail: string;
  combinedCheck?: { source: string; connectorRatio: number; anchorRatio: number; current: boolean };
};

export function comparePostConnectionCase({ name, demand, allowable, interaction }: PostConnectionCase): FloorPostConnectionCaseReview {
  const directions = postConnectionDirections.flatMap(([key, label]) => {
    const action = demand[key];
    const limit = allowable[key];
    return action ? [{ label, demand: action, limit, ratio: limit === null ? null : Math.abs(action) / limit }] : [];
  });
  const count = directions.length;
  const missing = directions.some(({ ratio }) => ratio === null);
  const individualExceedance = directions.some(({ ratio }) => ratio !== null && ratio > 1 + 1e-9);
  const unity = count > 1 && interaction === "linear" && !missing
    ? directions.reduce((total, { ratio }) => total + ratio!, 0) : null;
  const result = { name, directions, unity };
  if (individualExceedance || (unity !== null && unity > 1 + 1e-9))
    return { ...result, state: "exceeded", detail: individualExceedance
      ? "A directional action exceeds its recorded joint allowance."
      : "The documented linear interaction exceeds 100%." };
  if (missing || count === 0) return { ...result, state: "pending", detail: missing
    ? "A loaded direction lacks an applicable allowance for this joint."
    : "Enter a nonzero design action for this case." };
  if (count > 1 && unity === null)
    return { ...result, state: "pending", detail: "These actions occur together. Confirm the applicable interaction rule before clearing this case." };
  return { ...result, state: "within", detail: "Within the recorded comparison for this load case." };
}

export function compareListedPostActions(name: string, demand: { uplift: number; rated: number; unrated: number },
  capacities: { uplift: number; lateral: number }, labels: { rated: string; unrated: string }): FloorPostConnectionCaseReview {
  const loaded = [demand.uplift, demand.rated, demand.unrated].filter((value) => Math.abs(value) > epsilon).length;
  const problem = Math.abs(demand.unrated) > epsilon ? `${labels.unrated} demand needs a separate design.`
    : loaded > 1 ? "Concurrent uplift and lateral demand need a separate design." : undefined;
  const actions = [
    { label: "Uplift", demand: demand.uplift, limit: problem ? null : capacities.uplift },
    { label: labels.rated, demand: demand.rated, limit: problem ? null : capacities.lateral },
    { label: labels.unrated, demand: demand.unrated, limit: null },
  ];
  const directions = actions.filter(({ demand }) => Math.abs(demand) > epsilon).map((action) => ({ ...action,
    ratio: action.limit === null ? null : Math.abs(action.demand) / action.limit }));
  const result = { name, directions, unity: null };
  if (problem || !directions.length) return { ...result, state: "pending", detail: problem ?? "Enter a design action for this case." };
  const exceeded = directions.some(({ ratio }) => ratio !== null && ratio > 1 + 1e-9);
  return { ...result, state: exceeded ? "exceeded" : "within", detail: exceeded
    ? "The entered action exceeds the listed connector allowance." : "The entered action is within the listed connector allowance for this case." };
}
