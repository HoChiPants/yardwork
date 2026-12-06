import { Html, Line } from "@react-three/drei";
import type { V3 } from "./model";
import { roughInKey, roughInSpanBoxes, type RoughInGeometry, type RoughInRecord } from "./roughIn";

const colors = { electrical: "#a35b06", plumbing: "#19618b", hvac: "#28715c" };
const feet = (point: V3): V3 => point.map((value) => value / 12) as V3;
type Box = Extract<RoughInGeometry, { kind: "box" }>;

function Envelope({ center, size, rotation, color }: Omit<Box, "kind"> & { color: string }) {
  return <mesh position={feet(center)} rotation={rotation} raycast={() => null}>
    <boxGeometry args={feet(size)} />
    <meshBasicMaterial color={color} wireframe transparent opacity={0.55} depthWrite={false} />
  </mesh>;
}

export function RoughInLayers({
  records, focused = [], highlight, draft,
}: {
  records: readonly RoughInRecord[];
  focused?: readonly string[];
  highlight?: V3;
  draft?: boolean;
}) {
  return <group>
    {records.map((record) => {
      const key = roughInKey(record);
      const active = focused.includes(key);
      const color = active ? "#aa351d" : colors[record.trade];
      return <group key={key}>
        {record.geometry.map((geometry, index) => {
          if (geometry.kind === "point") return <group key={index} position={feet(geometry.position)}>
            <mesh renderOrder={18} raycast={() => null}>
              <sphereGeometry args={[active ? 0.095 : 0.065, 12, 8]} />
              <meshBasicMaterial color={color} depthTest={false} depthWrite={false} />
            </mesh>
            <Html position={[0, 0.12, 0]} center zIndexRange={[40, 0]} style={{ pointerEvents: "none" }}>
              <span className="site-clearance-marker">{record.label}</span>
            </Html>
          </group>;
          if (geometry.kind === "box") return <Envelope key={index} {...geometry} color={color} />;
          if (geometry.points.length < 2) return null;
          return <group key={index}>
            <Line points={geometry.points.map(feet)} lineWidth={active ? 4 : 2.5} color={color}
              dashed={draft && record.trade === "electrical"} dashSize={0.18} gapSize={0.08}
              depthTest={false} depthWrite={false} renderOrder={17} raycast={() => null} />
            {active && geometry.diameter && roughInSpanBoxes(geometry.points, geometry.diameter).map((box, i) =>
              <Envelope key={i} {...box} color={color} />)}
          </group>;
        })}
      </group>;
    })}
    {highlight && <mesh position={feet(highlight)} renderOrder={20} raycast={() => null}>
      <sphereGeometry args={[0.12, 12, 8]} />
      <meshBasicMaterial color="#aa351d" wireframe depthTest={false} depthWrite={false} />
    </mesh>}
  </group>;
}
