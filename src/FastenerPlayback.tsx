import { Line } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { CatmullRomCurve3, Quaternion, TubeGeometry, Vector3 } from "three";
import type { V3 } from "./model";

const up = new Vector3(0, 1, 0);
const noRay = () => null;

export function FastenerPlayback({ entry, tip, diameter, progress, drilling }: {
  entry: V3; tip: V3; diameter?: number; progress: number; drilling: boolean;
}) {
  const path = useMemo(() => {
    const start = new Vector3(...entry).divideScalar(12);
    const end = new Vector3(...tip).divideScalar(12);
    const direction = end.clone().sub(start);
    const length = direction.length();
    const orientation = new Quaternion().setFromUnitVectors(up, direction.normalize());
    const radius = Math.max(0.003, Math.min(0.035, (diameter ?? (drilling ? 0.125 : 0.32)) / (drilling ? 24 : 46)));
    const turns = Math.max(3, Math.min(26, Math.ceil(length * 80)));
    const helix = Array.from({ length: turns * 12 + 1 }, (_, i) => {
      const phase = i / (turns * 12);
      return new Vector3(Math.cos(i * Math.PI / 6) * radius, length * (0.18 + phase * 0.71),
        Math.sin(i * Math.PI / 6) * radius);
    });
    return { start, end, direction, orientation, radius, length, turns,
      thread: new TubeGeometry(new CatmullRomCurve3(helix), turns * 14, radius * 0.27, 5, false) };
  }, [entry, tip, diameter, drilling]);
  useEffect(() => () => path.thread.dispose(), [path]);
  const { start, end, direction, orientation, length, radius, turns, thread } = path;
  const advance = drilling ? 1 - Math.abs(2 * progress - 1) : progress;
  const head = start.clone().addScaledVector(direction, (advance - 1) * length * 1.14);
  const spin = progress * (drilling ? 18 : turns) * Math.PI * 2;
  const shaft = radius * 0.67;
  const visibleTool = drilling || progress < 0.99;
  return <>
    <Line points={[start, end]} color="#2b858d" lineWidth={2.25} dashed dashScale={8}
      dashSize={0.12} gapSize={0.09} depthTest={false} depthWrite={false} renderOrder={20} raycast={noRay} />
    <group position={head} quaternion={orientation}>
      <group rotation={[0, spin, 0]}>
        <mesh position={[0, length * 0.465, 0]} renderOrder={22} raycast={noRay}>
          <cylinderGeometry args={[shaft, shaft, length * 0.93, 12]} />
          <meshStandardMaterial color="#65737d" metalness={0.51} roughness={0.34} depthTest={false} depthWrite={false} transparent />
        </mesh>
        <mesh position={[0, length * 0.962, 0]} renderOrder={22} raycast={noRay}>
          <coneGeometry args={[shaft, length * 0.075, 12]} />
          <meshStandardMaterial color="#7f9198" metalness={0.54} roughness={0.35} depthTest={false} depthWrite={false} transparent />
        </mesh>
        <mesh geometry={thread} renderOrder={23} raycast={noRay}>
          <meshStandardMaterial color={drilling ? "#233e4e" : "#b9c9ce"} metalness={0.46} roughness={0.38} depthTest={false} depthWrite={false} transparent />
        </mesh>
        {!drilling && <>
          <mesh position={[0, radius * 0.35, 0]} renderOrder={24} raycast={noRay}>
            <cylinderGeometry args={[radius * 0.65, radius * 1.76, radius * 0.7, 18]} />
            <meshStandardMaterial color="#92a7b2" metalness={0.35} roughness={0.42} depthTest={false} depthWrite={false} transparent />
          </mesh>
          <mesh position={[0, -0.0004, 0]} renderOrder={25} raycast={noRay}>
            <cylinderGeometry args={[radius * 0.63, radius * 0.63, radius * 0.08, 6]} />
            <meshBasicMaterial color="#233746" depthTest={false} depthWrite={false} transparent />
          </mesh>
        </>}
      </group>
      {visibleTool && <>
        <mesh position={[0, -length * 0.14, 0]} renderOrder={25} raycast={noRay}>
          <cylinderGeometry args={[radius * 0.76, radius * 1.5, length * 0.28, 9]} />
          <meshStandardMaterial color="#365b64" roughness={0.46} depthTest={false} depthWrite={false} transparent />
        </mesh>
        <mesh position={[0, -length * 0.43, 0]} renderOrder={25} raycast={noRay}>
          <cylinderGeometry args={[radius * 1.6, radius * 2.5, length * 0.29, 16]} />
          <meshStandardMaterial color="#307665" roughness={0.48} depthTest={false} depthWrite={false} transparent />
        </mesh>
      </>}
    </group>
  </>;
}

export function fastenerPlaybackBounds(entry: V3, tip: V3) {
  const start = new Vector3(...entry);
  const end = new Vector3(...tip);
  const approach = start.clone().lerp(end, -1.75);
  const padding = Math.max(1.1, start.distanceTo(end) * 0.82);
  return {
    min: approach.clone().min(end).addScalar(-padding).toArray() as V3,
    max: approach.clone().max(end).addScalar(padding).toArray() as V3,
  };
}
