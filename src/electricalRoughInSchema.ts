import { z } from "zod";
import { wallProductEvidence } from "./wallProductEvidence";

const name = z.string().trim().min(1).max(80).regex(/^[^\r\n]+$/, "Use a single-line name.");
const inch = z.number().finite().min(-12000).max(12000);
const position = z.tuple([inch, inch, inch]);
const id = z.uuid();
const geometryKey = z.string().min(1).max(80);

export const electricalDeviceKinds = {
  receptacle: "Receptacle",
  switch: "Switch",
  light: "Light",
  junction: "Junction",
  equipment: "Equipment connection",
  panel: "Panel connection",
} as const;
export const electricalDeviceKind = z.enum(["receptacle", "switch", "light", "junction", "equipment", "panel"]);
const anchor = z.strictObject({
  kind: z.enum(["part", "section"]),
  id,
  local: position,
  geometryKey,
});
const device = z.strictObject({
  id, label: name, kind: electricalDeviceKind, position,
  anchor: anchor.optional(),
  products: z.strictObject({
    box: wallProductEvidence.refine(({ role }) => role === "electrical-box"),
    device: wallProductEvidence.refine(({ role }) => role === "electrical-device"),
    plate: wallProductEvidence.refine(({ role }) => role === "electrical-plate"),
    face: z.enum(["front", "back"]),
  }).optional(),
});
const endpoint = z.strictObject({ deviceId: id, position });
const route = z.strictObject({
  id, label: name, circuitId: id,
  endpoints: z.tuple([endpoint, endpoint]),
  waypoints: z.array(position).max(64),
  cable: name,
  stock: wallProductEvidence.refine(({ role }) => role === "electrical-cable").optional(),
  allowance: z.number().finite().min(0).max(12000),
  diameter: z.number().finite().min(0.01).max(24).optional(),
}).refine(({ endpoints }) => endpoints[0].deviceId !== endpoints[1].deviceId, "Choose two different endpoint devices.");
const circuit = z.strictObject({ id, name });
const fieldReview = z.strictObject({
  id, routeId: id, routeLabel: name, geometryKey, at: z.iso.datetime(),
  length: z.number().finite().nonnegative(),
  points: z.array(position).min(2).max(66),
  note: z.string().trim().max(600),
  confirmed: z.boolean(),
  findings: z.array(z.string().min(1).max(260)).max(2001),
}).refine(({ confirmed, note }) => confirmed || !!note, "Enter a field observation or confirm the recorded site review.");

function unique<T extends { id: string }>(records: T[]) {
  return new Set(records.map(({ id }) => id)).size === records.length;
}

// Missing references remain readable so checks can display the deleted endpoint or anchor.
export const electricalRoughInSchema = z.strictObject({
  devices: z.array(device).max(100).refine(unique, "Use one entry per device."),
  circuits: z.array(circuit).max(100).refine(unique, "Use one entry per circuit.").refine(
    (entries) => new Set(entries.map(({ name }) => name.toLowerCase())).size === entries.length,
    "Give each circuit a different name.",
  ),
  routes: z.array(route).max(100).refine(unique, "Use one entry per route."),
  fieldReviews: z.array(fieldReview).max(500).refine(unique, "Use one entry per recorded review."),
}).refine(({ devices, routes }) => unique([...devices, ...routes]), "Use distinct IDs for devices and cable routes.");
export type ElectricalRoughIn = z.infer<typeof electricalRoughInSchema>;
export type ElectricalDevice = z.infer<typeof device>;
export type ElectricalRoute = z.infer<typeof route>;
