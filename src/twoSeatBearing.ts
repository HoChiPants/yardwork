import { solveCompressionPlane } from "./compressionContact";
import type { Point2 } from "./convexHull";
import type { TwoSeatBearingInput } from "./gravityBearingSchema";
import { bindingHash } from "./ideaBindingState";
import { formatPreciseInches } from "./measurement";
import type { WoodBearingRectangle } from "./woodBearingPressure";

export const twoSeatBearingScope =
  "Applies to a rigid member on two separate, level bearing seats with the same linear compression stiffness per unit area. Record why the stiffness assumption and adjusted allowables apply. Verify beam flexibility, rotation, actual contact and other load paths.";
export const twoSeatBearingSource =
  "https://hephaestus.nup.ac.cy/items/97a47b33-7c5c-4c78-bb46-4ab68d35dbfc";

export type WoodBearingSeat = {
  supportId: string;
  label: string;
  outline: Point2[];
  rectangle: WoodBearingRectangle;
};

export type TwoSeatBearingGeometry = {
  seats: [WoodBearingSeat, WoodBearingSeat];
  signature: string;
};

export function twoSeatBearingGeometry(
  seats: WoodBearingSeat[],
): TwoSeatBearingGeometry | undefined {
  if (seats.length !== 2 || seats[0].supportId === seats[1].supportId) return;
  const [a, b] = [...seats].sort((first, second) =>
    first.supportId.localeCompare(second.supportId),
  );
  const separate = [
    a.rectangle.u,
    a.rectangle.v,
    b.rectangle.u,
    b.rectangle.v,
  ].some(([x, z]) => {
    const first = a.outline.map(([px, pz]) => px * x + pz * z);
    const second = b.outline.map(([px, pz]) => px * x + pz * z);
    return (
      Math.max(...first) < Math.min(...second) - 1e-6 ||
      Math.max(...second) < Math.min(...first) - 1e-6
    );
  });
  if (separate)
    return {
      seats: [a, b],
      signature: bindingHash([
        a.supportId,
        a.rectangle.signature,
        b.supportId,
        b.rectangle.signature,
      ]),
    };
}

export function validTwoSeatAllowables(
  geometry: TwoSeatBearingGeometry | undefined,
  input: TwoSeatBearingInput,
) {
  return (
    !!geometry &&
    geometry.seats.every(({ supportId }) =>
      input.seats.some((seat) => seat.supportId === supportId),
    )
  );
}

export type SeatReaction = {
  supportId: string;
  lbf: number;
  x: number;
  z: number;
};

/** Integrates one shared pressure plane on both seat outlines and preserves the two force moments. */
export function twoSeatBearingPressure(
  geometry: TwoSeatBearingGeometry,
  total: number,
  point: Point2,
  input: TwoSeatBearingInput,
  current: boolean,
) {
  const unresolved = (issue: string) => ({
    state: "pressure-review" as const,
    lines: [issue],
  });
  if (!current || !validTwoSeatAllowables(geometry, input))
    return unresolved(
      "Reconfirm the two bearing allowables for these supports, grain directions and code basis.",
    );
  const all = geometry.seats.flatMap(({ outline }) => outline);
  const xs = all.map(([x]) => x),
    zs = all.map(([, z]) => z);
  const centerX = (Math.max(...xs) + Math.min(...xs)) / 2,
    centerZ = (Math.max(...zs) + Math.min(...zs)) / 2;
  const halfX = Math.max(...xs) - centerX,
    halfZ = Math.max(...zs) - centerZ;
  // Solve at unit force in normalized X and Z, then convert forces and stresses once.
  const patches = geometry.seats.map(({ outline }) =>
    outline.map(([x, z]): Point2 => [
      (x - centerX) / halfX,
      (z - centerZ) / halfZ,
    ]),
  );
  const equilibrium = solveCompressionPlane(patches, [
    1,
    (point[0] - centerX) / halfX,
    (point[1] - centerZ) / halfZ,
  ]);
  if (!equilibrium)
    return unresolved(
      "The compression-only solution did not converge. Review the bearing geometry and load placement.",
    );
  const areaScale = halfX * halfZ;
  const force = (value: number) => Number(value.toPrecision(6));
  const reactions: SeatReaction[] = [];
  let exceeded = false,
    partial = false;
  const lines = [`Two-seat compression model · ${input.source}.`];
  for (const [index, seat] of geometry.seats.entries()) {
    const {
      reactions: [share, momentX, momentZ],
      peak,
      area,
    } = equilibrium.contacts[index];
    const { loadedPsi, supportPsi } = input.seats.find(
      ({ supportId }) => supportId === seat.supportId,
    )!;
    const peakPsi = (peak * total) / areaScale;
    const contactFraction = Math.min(
      1,
      (area * areaScale) / (seat.rectangle.width * seat.rectangle.length),
    );
    if (share <= 1e-9) {
      partial = true;
      lines.push(
        `${seat.label} · 0 lbf compression. This seat unloads under the modeled case.`,
      );
      continue;
    }
    const lbf = total * share;
    const x = centerX + (halfX * momentX) / share,
      z = centerZ + (halfZ * momentZ) / share;
    reactions.push({ supportId: seat.supportId, lbf, x, z });
    lines.push(
      `${seat.label} · ${force(lbf)} lbf reaction at X ${formatPreciseInches(x)}, Z ${formatPreciseInches(z)} · ${force(peakPsi)} psi peak · ${force(100 * contactFraction)}% in compression. Adjusted allowables ${loadedPsi} psi in the loaded member and ${supportPsi} psi in the support.`,
    );
    const loadedExceeded = peakPsi > loadedPsi * (1 + 1e-10),
      supportExceeded = peakPsi > supportPsi * (1 + 1e-10);
    if (loadedExceeded || supportExceeded) {
      exceeded = true;
      lines.push(
        `${seat.label} exceeds the entered bearing allowable for ${loadedExceeded && supportExceeded ? "both members" : loadedExceeded ? "the loaded member" : "the support"}.`,
      );
    }
    if (contactFraction < 1 - 1e-9) {
      partial = true;
      lines.push(
        `${seat.label} has partial contact. Review rotation and restraint before carrying this reaction down.`,
      );
    }
  }
  const state = exceeded
    ? "pressure-exceeded"
    : partial
      ? "pressure-review"
      : "inside";
  return { state, lines, ...(state === "inside" && { reactions }) } as const;
}
