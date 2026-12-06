import { hasConcurrentPostActions, postConnectionCaseLimit, postConnectionCaseSchema, type PostConnectionCase } from "./floorPostConnectionSchema";

export type PostWindDemand = PostConnectionCase["demand"];

export function parsePostWindDemand(text: string): PostWindDemand | undefined {
  const demand: PostWindDemand = { uplift: 0, width: 0, depth: 0 };
  const used = new Set<keyof PostWindDemand>();
  const terms = text.split(/,\s+(?:and\s+)?|\s+and\s+/i);
  for (const [index, term] of terms.entries()) {
    const match = /^([+-]?\d+(?:,\d{3})*(?:\.\d+)?(?:e[+-]?\d+)?) lbf (wind )?(uplift|lateral along (?:the )?(?:post )?(width|depth))$/i.exec(term);
    if (!match || (index === 0 && !match[2])) return;
    const axis = match[4]?.toLowerCase() ?? "uplift";
    if (axis !== "uplift" && axis !== "width" && axis !== "depth" || used.has(axis)) return;
    used.add(axis);
    demand[axis] = Number(match[1].replace(/,/g, ""));
  }
  const parsed = postConnectionCaseSchema.shape.demand.safeParse(demand);
  return parsed.success ? parsed.data : undefined;
}

export function postWindDescription(demand: PostWindDemand) {
  const names = { uplift: "uplift", width: "lateral along post width", depth: "lateral along post depth" };
  return (Object.keys(names) as (keyof PostWindDemand)[]).filter((axis) => demand[axis] !== 0)
    .map((axis, index) => `${demand[axis]} lbf ${index === 0 ? "wind " : ""}${names[axis]}`).join(" and ");
}

export function withCandidateWindCase(cases: PostConnectionCase[], demand: PostWindDemand) {
  if (cases.some(({ demand: existing }) => existing.uplift === demand.uplift && existing.width === demand.width && existing.depth === demand.depth))
    return cases;
  if (cases.length >= postConnectionCaseLimit) return;
  const description = hasConcurrentPostActions(demand) ? "Candidate combined wind"
    : demand.uplift ? "Candidate wind uplift" : `Candidate wind along post ${demand.width ? "width" : "depth"}`;
  const names = new Set(cases.map(({ name }) => name.toLowerCase()));
  let name = description;
  for (let index = 2; names.has(name.toLowerCase()); index++) name = `${description} ${index}`;
  return [...cases, { name, demand, allowable: { uplift: null, width: null, depth: null }, interaction: "unverified" as const }];
}
