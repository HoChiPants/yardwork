import { z } from "zod";

export const improvementGoals = [
  "Fit more in the same space",
  "Make daily tasks easier",
  "Improve access and circulation",
  "Reduce drafts, damp or wear",
  "Make upkeep easier",
] as const;

export type ImprovementGoal = typeof improvementGoals[number];

type ImprovementMetric = {
  label: string;
  unit: string;
  direction: "more" | "less";
  whole?: boolean;
};

export type ProjectImprovement = {
  goal: ImprovementGoal;
  benefit: string;
  check: string;
  metric?: ImprovementMetric;
};

export const projectImprovements: Readonly<Record<string, ProjectImprovement | undefined>> = {
  "Garage bin shelving": {
    goal: "Fit more in the same space",
    benefit: "Get bins off the floor and make each one reachable without unstacking the others.",
    check: "Count the bins you can pull out one at a time. Include handles and lids in the fit check, and open the garage door and vehicle doors with the bins in place.",
    metric: { label: "Independently reachable bins", unit: "bins", direction: "more", whole: true },
  },
  "Pull-out pantry": {
    goal: "Fit more in the same space",
    benefit: "Bring the back of a deep cabinet within reach.",
    check: "Put your usual groceries on the rollout and count the ones you can reach without removing another item. Check full travel against adjacent knobs and doors.",
    metric: { label: "Items reachable without moving others", unit: "items", direction: "more", whole: true },
  },
  "Under-stair drawers": {
    goal: "Fit more in the same space",
    benefit: "Turn unused space under the stairs into storage that comes out to you.",
    check: "Load the items you planned to store. Extend the largest drawer and walk through the adjacent space.",
  },
  "Closet insert": {
    goal: "Fit more in the same space",
    benefit: "Give long clothes, short clothes and folded items their own space.",
    check: "Measure usable rod length after subtracting the space at the ends that a hanger cannot reach. Hang your longest garment and check the floor or shelf below it.",
    metric: { label: "Usable hanging length", unit: "in", direction: "more" },
  },
  "Three-section storage banquette": {
    goal: "Fit more in the same space",
    benefit: "Add seating and storage along a wall while keeping the route past the table open.",
    check: "Seat the expected number of people, then check how much room remains to pass and whether each storage lid opens with the table in place.",
  },
  "Window seat with storage": {
    goal: "Fit more in the same space",
    benefit: "Use space below a window for a seat and storage.",
    check: "Open the window and storage lid separately. Check that trim, curtains, vents and access panels remain usable.",
  },
  "Washer and dryer countertop": {
    goal: "Make daily tasks easier",
    benefit: "Add a folding surface next to the machines.",
    check: "Measure the uninterrupted folding surface. Confirm you can reach the shutoffs and remove an appliance for service.",
    metric: { label: "Usable folding surface width", unit: "in", direction: "more" },
  },
  "Mudroom bench with shoe storage": {
    goal: "Make daily tasks easier",
    benefit: "Give shoes and wet boots a place to land clear of the entry.",
    check: "Try the busiest entry routine with your largest boots, bags and coats. Confirm that stored items and the bench leave the door swing and passage clear.",
  },
  "Drawer base cabinet": {
    goal: "Make daily tasks easier",
    benefit: "Bring heavy pots and everyday tools forward for easier access.",
    check: "Open each loaded drawer in place. Check the nearest door swings, handle clearance and whether you can see and lift the contents.",
  },
  "Workbench": {
    goal: "Make daily tasks easier",
    benefit: "Create a stable work surface with room to clamp and handle the stock you use.",
    check: "Set your largest typical workpiece on the surface and try the positions needed to clamp it. Check that the stock clears walls and tool handles.",
    metric: { label: "Clear work surface length", unit: "in", direction: "more" },
  },
  "Doorway-to-archway conversion": {
    goal: "Improve access and circulation",
    benefit: "Open up sightlines or reclaim the sweep of a swinging door where a permanent open passage works for the rooms.",
    check: "Measure clear passage at the heights and positions you actually use. Walk through with the largest item that regularly passes and account for the lower corners of the arch.",
  },
  "Pocket door": {
    goal: "Improve access and circulation",
    benefit: "Recover usable floor space in a room where a swinging door is in the way.",
    check: "Measure the narrowest clear passage with the door fully open and with nearby fixtures in normal use. Check that the pocket wall has room for the hardware and stays clear of services.",
    metric: { label: "Narrowest clear passage", unit: "in", direction: "more" },
  },
  "Threshold ramp": {
    goal: "Improve access and circulation",
    benefit: "Make a floor transition easier to cross with wheels or a cart.",
    check: "Measure the largest abrupt step left along the actual travel line. Verify that the device can cross the transition and that the ramp and landing suit the conditions at the site.",
    metric: { label: "Largest abrupt step along the route", unit: "in", direction: "less" },
  },
  "Garage bike rack": {
    goal: "Improve access and circulation",
    benefit: "Move bikes out of the parking and walking path.",
    check: "Measure the narrowest walking space with every bike parked and the car in its normal space. Take the heaviest bike off the rack and return it.",
    metric: { label: "Narrowest walking space", unit: "in", direction: "more" },
  },
  "Weatherstrip a drafty door": {
    goal: "Reduce drafts, damp or wear",
    benefit: "Close unwanted gaps around a door that still needs to swing and latch freely.",
    check: "Mark the gaps where daylight or a draft shows before work. Afterward, close and latch the door several times and recheck the same points under similar conditions.",
  },
  "Basement moisture investigation": {
    goal: "Reduce drafts, damp or wear",
    benefit: "Find where the moisture is coming from before deciding what to repair.",
    check: "Mark the wet locations and note rain and indoor conditions. Recheck those locations after comparable weather and record where moisture returns.",
  },
  "Siding repair": {
    goal: "Reduce drafts, damp or wear",
    benefit: "Restore the damaged part of the exterior and investigate how it got wet.",
    check: "Map damaged material and adjacent openings. Check the repaired area after rainfall for recurring staining or wetting.",
  },
  "Subfloor repair": {
    goal: "Reduce drafts, damp or wear",
    benefit: "Address movement or localized damage before putting down a new finish.",
    check: "Mark where the floor moves or makes noise and have its cause checked. Revisit the same points after work under ordinary foot traffic.",
  },
  "Water shutoff access": {
    goal: "Make upkeep easier",
    benefit: "Make the shutoffs easy to find and reachable when you need them.",
    check: "Find each valve with the room in normal use. Confirm there is space to reach and turn the handle, and identify what each valve controls.",
  },
  "Bathtub access panel": {
    goal: "Make upkeep easier",
    benefit: "Make future inspection and service possible without opening the finished surround.",
    check: "Remove the panel and check the reach, sightline and tool approach to the parts that may need service.",
  },
  "Mechanical equipment access enclosure": {
    goal: "Make upkeep easier",
    benefit: "Keep tools, controls and removable equipment panels reachable.",
    check: "Open each access panel and confirm the actual service actions can be done with the enclosure in place. Compare with the equipment's own service requirements.",
  },
};

export const improvementMeasurementsSchema = z.strictObject({
  current: z.number().min(0).max(100000).optional(),
  target: z.number().min(0).max(100000).optional(),
  actual: z.number().min(0).max(100000).optional(),
});
export type ImprovementMeasurements = z.infer<typeof improvementMeasurementsSchema>;
export const homeImprovementMeasurementsSchema = z.record(z.string().min(1).max(120), improvementMeasurementsSchema);

const measurementNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
export const improvementMeasurementFields = { current: "Current", target: "Target", actual: "Measured after build" } as const;

export function compareImprovement(metric: ImprovementMetric, measurements: ImprovementMeasurements) {
  const { current, target, actual } = measurements;
  const signed = metric.direction === "more" ? 1 : -1;
  const format = (value: number) => `${measurementNumber.format(value)} ${metric.unit}`;
  const change = (amount: number) => `${amount > 0 ? "+" : ""}${format(amount)}`;
  const valid = improvementMeasurementsSchema.safeParse(measurements).success &&
    (!metric.whole || Object.values(measurements).every((value) => value === undefined || Number.isInteger(value)));
  if (!valid) return { valid, lines: [], text: undefined };

  const lines: string[] = [];
  if (current !== undefined && target !== undefined) {
    const detail = (target - current) * signed < 0 ? " · moves away from this goal" : "";
    lines.push(`Planned change ${change(target - current)}${detail}`);
  }
  if (current !== undefined && actual !== undefined) lines.push(`Measured change ${change(actual - current)}`);
  if (target !== undefined && actual !== undefined)
    lines.push((actual - target) * signed >= 0 ? "Measured result meets the target." : "Measured result falls short of the target.");

  const recorded = Object.entries(improvementMeasurementFields).flatMap(([key, label]) => {
    const value = measurements[key as keyof ImprovementMeasurements];
    return value === undefined ? [] : [`${label} ${format(value)}`];
  });
  return { valid, lines, text: recorded.length ? [metric.label, ...recorded, ...lines].join("\n") : undefined };
}
