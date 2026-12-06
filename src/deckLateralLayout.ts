import { floorBearingTolerance as epsilon } from "./floorBearingSeats";
import type { DeckLateralInput, DeckLateralMethod } from "./deckLateralSchema";

export const deckLateralMethods = {
  "floor-joists": { count: 2, minimumLbf: 1500, label: "Two or more ties into house floor framing", figure: "R507.9.2(1)" },
  "wall-framing": { count: 4, minimumLbf: 750, label: "Four or more ties into house wall framing", figure: "R507.9.2(2)" },
} as const;

type Extents = { deckStartIn: number; deckEndIn: number };
export type DeckTieSlot = { joistId: string; centerIn: number; widthIn: number };

function endStations(method: DeckLateralMethod, length: number, { deckStartIn, deckEndIn }: Extents) {
  return method === "floor-joists" ? [deckStartIn, deckEndIn] as const : [0, length] as const;
}

function within(fastener: number, start: number, end: number) {
  return fastener >= start - epsilon && fastener <= end + epsilon;
}

function coversDeck(slots: DeckTieSlot[], { deckStartIn, deckEndIn }: Extents) {
  return deckEndIn - deckStartIn > epsilon && slots.every(({ centerIn, widthIn }) =>
    within(centerIn - widthIn / 2, deckStartIn, deckEndIn) && within(centerIn + widthIn / 2, deckStartIn, deckEndIn));
}

export function proposeDeckLateralTies(slots: DeckTieSlot[], method: DeckLateralMethod, length: number, extents: Extents) {
  if (!coversDeck(slots, extents)) return [];
  const [start, end] = endStations(method, length, extents);
  const usable = slots.filter(({ centerIn }) => within(centerIn, Math.max(0, extents.deckStartIn), Math.min(length, extents.deckEndIn)))
    .sort((a, b) => a.centerIn - b.centerIn);
  const first = usable.find(({ centerIn }) => within(centerIn, start, start + 24));
  const last = usable.filter(({ centerIn }) => within(centerIn, end - 24, end)).at(-1);
  if (!first || !last || last.centerIn - first.centerIn <= epsilon) return [];
  if (method === "floor-joists") return [first, last];
  const middle = usable.filter(({ centerIn }) => centerIn > first.centerIn + epsilon && centerIn < last.centerIn - epsilon);
  const third = (last.centerIn - first.centerIn) / 3;
  const targets = [first.centerIn + third, last.centerIn - third];
  let best: [DeckTieSlot, DeckTieSlot] | undefined;
  let error = Infinity;
  for (const [i, a] of middle.slice(0, -1).entries()) for (const b of middle.slice(i + 1)) {
    if (b.centerIn - a.centerIn <= epsilon) continue;
    const distance = (a.centerIn - targets[0]) ** 2 + (b.centerIn - targets[1]) ** 2;
    if (distance < error) {
      best = [a, b];
      error = distance;
    }
  }
  return best ? [first, ...best, last] : [];
}

export function reviewDeckLateralLayout(slots: DeckTieSlot[], length: number, input: DeckLateralInput) {
  const { method, deckStartIn, deckEndIn } = input;
  const { count, minimumLbf } = deckLateralMethods[method];
  const devices = [...input.devices].sort((a, b) => a.atIn - b.atIn);
  const [start, end] = endStations(method, length, input);
  const orderedSlots = new Map(slots.map((slot) => [slot.joistId, slot]));
  const badStations = devices.filter(({ joistId, atIn }) => {
    const slot = orderedSlots.get(joistId);
    return !slot || !within(atIn, slot.centerIn - slot.widthIn / 2, slot.centerIn + slot.widthIn / 2)
      || !within(atIn, Math.max(0, deckStartIn), Math.min(length, deckEndIn));
  });
  const first = devices[0], last = devices[devices.length - 1];
  const distinctJoists = new Set(devices.map(({ joistId }) => joistId)).size;
  const intervals = devices.slice(1).map(({ atIn }, i) => atIn - devices[i].atIn);
  const issues: string[] = [];
  if (!coversDeck(slots, input))
    issues.push("Record deck ends that cover the modeled deck joists.");
  if (devices.length < count || distinctJoists < count) issues.push(`Record at least ${count} distinct joist locations.`);
  if (devices.length !== distinctJoists || intervals.some((gap) => gap <= epsilon))
    issues.push("Record each tie on a separate joist at a distinct station.");
  if (badStations.length)
    issues.push("Place every tie on its selected deck joist and within the deck and ledger limits.");
  if (devices.length < 2 || !within(first.atIn, start, start + 24) || !within(last.atIn, end - 24, end))
    issues.push(`Provide a tie within 24 in of each ${method === "floor-joists" ? "deck" : "ledger"} end.`);
  if (devices.some(({ allowableLbf }) => allowableLbf < minimumLbf - epsilon))
    issues.push(`Each tie needs at least ${minimumLbf} lbf allowable tension for the recorded installation.`);
  if (input.method === "floor-joists" && input.sheathingSpacingIn > 6 + epsilon)
    issues.push("House floor sheathing nailing along the receiving joists must be at most 6 in on center for this detail.");
  if (input.method === "wall-framing" && input.devices.some(({ penetrationIn }) => penetrationIn < 3 - epsilon))
    issues.push("Provide at least 3 in of the specified anchor screw penetration into qualifying wall framing at each tie.");
  if (input.method === "wall-framing" && !input.evenDistributionConfirmed)
    issues.push("Confirm even distribution of the wall-framing ties along the ledger for this project.");
  return { issues, intervals, leftSetbackIn: devices.length ? first.atIn - start : undefined,
    rightSetbackIn: devices.length ? end - last.atIn : undefined };
}
