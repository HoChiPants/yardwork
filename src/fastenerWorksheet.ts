import type { FastenerPlan } from "./fasteningSchema";
import type { ReviewedFastenerLocation } from "./fastenings";
import { formatPreciseInches } from "./measurement";
import type { Piece } from "./model";

const axes = [0, 1, 2] as const;
const names = ["X", "Y", "Z"] as const;
const epsilon = 1e-6;

/** A blank's axes survive moving and rotating it in the model. Only square entries get edge offsets. */
export function pilotWorksheet(head: Piece, plan: FastenerPlan, locations: readonly ReviewedFastenerLocation[]) {
  const marks = locations.flatMap(({ location }) => location.entranceLocal && location.driveLocal ? [{
    label: `${plan.label}/${location.label}`,
    entry: location.entranceLocal,
    drive: location.driveLocal,
  }] : []);
  const normals = marks.map(({ entry, drive }) => axes.find((axis) => {
    const sign = Math.sign(entry[axis]);
    return Math.abs(Math.abs(entry[axis]) - head.size[axis] / 2) <= epsilon &&
      Math.abs(drive[axis] + sign) <= epsilon &&
      axes.every((other) => axis === other || Math.abs(drive[other]) <= epsilon);
  }));
  const normal = normals[0], sign = normal === undefined ? 0 : Math.sign(marks[0].entry[normal]);
  if (normal !== undefined && !head.cutPlanes.length && !head.roundOpenings?.length && !head.rectangularOpenings?.length &&
      normals.every((axis, index) => axis === normal && Math.sign(marks[index].entry[normal]) === sign)) {
    const [x, y] = axes.filter((axis) => axis !== normal);
    const facePoints = marks.map(({ label, entry }) => ({
      label, x: entry[x] + head.size[x] / 2, y: entry[y] + head.size[y] / 2,
    }));
    return {
      basis: `Enter the ${sign > 0 ? "+" : "−"}${names[normal]} face of the head-side part. Mark the part’s local axes before turning it over. Measure from the two edges named below.`,
      columns: [`From −${names[x]} edge`, `From −${names[y]} edge`],
      rows: facePoints.map(({ label, x, y }) => ({ label, values: [formatPreciseInches(x), formatPreciseInches(y)] })),
      face: { width: head.size[x], height: head.size[y], xAxis: names[x], yAxis: names[y],
        name: `${sign > 0 ? "+" : "−"}${names[normal]}`,
        reverseX: sign !== (normal === 1 ? -1 : 1), points: facePoints },
    };
  }
  return {
    face: undefined,
    basis: "Measure from the center of the head-side blank along its local axes. Transfer the entered direction before drilling.",
    columns: ["Local X", "Local Y", "Local Z", "Drive X / Y / Z (unit vector)"],
    rows: marks.map(({ label, entry, drive }) => ({
      label, values: [...entry.map(formatPreciseInches), drive.map((value) => Number(value.toFixed(5))).join(" / ")],
    })),
  };
}

export type PilotWorksheet = ReturnType<typeof pilotWorksheet>;
