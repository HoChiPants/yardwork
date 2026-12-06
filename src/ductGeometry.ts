import { Euler, Quaternion, Vector3 } from "three";
import type { V3 } from "./model";

export type DuctEnvelope = { center: V3; size: V3; rotation: V3 };

export function straightDuctEnvelope({ start, end }: { start: V3; end: V3 }, width: number) {
  const a = new Vector3(...start);
  const b = new Vector3(...end);
  const length = a.distanceTo(b);
  const rotation = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(
    new Vector3(0, 1, 0), b.clone().sub(a).normalize(),
  ));
  return {
    length,
    center: a.lerp(b, 0.5).toArray(),
    size: [width, length, width] as V3,
    rotation: [rotation.x, rotation.y, rotation.z] as V3,
  };
}
