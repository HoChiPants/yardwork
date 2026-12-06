import { Line } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import {
  Box3, BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, MathUtils, Quaternion, ShaderMaterial, Vector3,
  type Group,
} from "three";
import { feet, fraction, type RunoffTrace, type TestFace } from "./designTestGeometry";
import { paintFacesForPiece } from "./painting";
import type { PaintFace } from "./paintPlanSchema";
import type { Piece } from "./model";
import { passesWindowOutlet, type WindowDrainageTrace } from "./windowRainDrainage";

export type TestPath = { points: Vector3[]; color: string; duration: number; splash?: boolean; weight?: number };
export type TestEffect = {
  paths: TestPath[];
  wet?: { point: Vector3; normal: Vector3 }[];
  novelty?: "tornado" | "hurricane" | "earthquake";
  center: Vector3;
  reach: number;
};

const CYCLE = 8;
const MAX_SEGMENTS = 4600;
const seam = 0.018;
const noRay = () => null;

function pathPosition(points: Vector3[], distance: number, target: Vector3) {
  for (let index = 1; index < points.length; index++) {
    const length = points[index].distanceTo(points[index - 1]);
    if (distance <= length) return target.lerpVectors(points[index - 1], points[index], length ? distance / length : 0);
    distance -= length;
  }
  return target.copy(points.at(-1)!);
}

const PAINT_VERTEX = `
varying float pass;
void main() {
  pass = uv.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;
const PAINT_FRAGMENT = `
uniform float progress;
uniform vec3 finish;
varying float pass;
void main() {
  float edge = fract(progress) * 1.013;
  float coverage = progress >= 1. ? 1. : 1. - smoothstep(edge - .012, edge, pass);
  if (progress <= 0. || coverage <= .002) discard;
  float fresh = smoothstep(edge - .06, edge, pass) * (1. - smoothstep(edge, edge + .014, pass));
  gl_FragColor = vec4(finish * mix(1., 1.35, fresh), coverage * .96);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function PaintPass({ pieces, faces, color, coats, progress, playhead }: {
  pieces: readonly Piece[]; faces: readonly PaintFace[]; color: string; coats: number;
  progress?: number; playhead?: RefObject<number>;
}) {
  const roller = useRef<Group>(null);
  const { meshes, strokes } = useMemo(() => {
    const selected = new Set(faces);
    const entries = pieces.flatMap((piece) => paintFacesForPiece(piece).filter(({ face }) => selected.has(face))
      .map((surface) => ({ piece, surface })));
    const ordered = new Map<string, number>();
    const strokes: Array<{
      center: Vector3; travel: Vector3; extent: number; orientation: Quaternion; span: number;
    } | undefined> = [];
    for (const { piece, surface } of entries) {
      const key = JSON.stringify([piece.id, surface.face, surface.normal]);
      if (!ordered.has(key)) ordered.set(key, ordered.size);
    }
    const meshes = pieces.flatMap((piece) => {
      const xyz: number[] = [], uv: number[] = [];
      for (const { surface } of entries.filter((entry) => entry.piece === piece)) {
        const { points, normal, face } = surface;
        const axis = Math.abs(normal[1]) > 0.8 ? (piece.size[0] >= piece.size[2] ? 0 : 2) : 1;
        const index = ordered.get(JSON.stringify([piece.id, face, normal]))!;
        const extent = piece.size[axis];
        if (!strokes[index] && face !== "cut edges") {
          const orientation = new Euler(...piece.rotation);
          const outward = new Vector3(...normal);
          const sweep = new Vector3().setComponent(axis, 1);
          const axle = new Vector3().crossVectors(sweep, outward).normalize();
          const width = Math.min(8, axle.toArray().reduce((sum, component, i) =>
            sum + Math.abs(component) * piece.size[i], 0) * 0.62);
          const origin = new Vector3().setComponent(normal.findIndex((value) => Math.abs(value) > 0.9),
            normal.reduce((sum, value, i) => sum + value * piece.size[i] / 2, 0));
          const center = origin.addScaledVector(outward, 0.68).applyEuler(orientation).add(new Vector3(...piece.position));
          strokes[index] = {
            center: center.divideScalar(12), travel: sweep.applyEuler(orientation),
            extent: extent / 12, span: width / 12,
            orientation: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axle.applyEuler(orientation)),
          };
        }
        function vertex(point: readonly number[]) {
          xyz.push(...point.map((value, component) => (value + normal[component] * 0.012) / 12));
          uv.push((index + MathUtils.clamp(point[axis] / extent + 0.5, 0.005, 0.995)) / ordered.size, 0);
        }
        for (let i = 1; i < points.length - 1; i++) {
          vertex(points[0]);
          vertex(points[i]);
          vertex(points[i + 1]);
        }
      }
      return xyz.length ? [{
        piece, xyz: new Float32Array(xyz), uv: new Float32Array(uv),
      }] : [];
    });
    return { meshes, strokes };
  }, [pieces, faces]);
  const paintMaterial = useMemo(() => new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { progress: { value: 0 }, finish: { value: new Color(color) } },
    vertexShader: PAINT_VERTEX, fragmentShader: PAINT_FRAGMENT,
  }), [color]);
  useEffect(() => () => paintMaterial.dispose(), [paintMaterial]);
  useFrame(() => {
    const amount = progress ?? (playhead?.current ?? 0) / CYCLE;
    const pass = MathUtils.clamp(amount, 0, 1) * coats;
    paintMaterial.uniforms.progress.value = pass;
    if (roller.current) {
      const step = (pass % 1) * strokes.length;
      const stroke = strokes[Math.floor(step)];
      roller.current.visible = !!stroke && amount > 0 && amount < 1;
      if (stroke) {
        roller.current.position.copy(stroke.center).addScaledVector(stroke.travel,
          (step % 1 - 0.5) * stroke.extent);
        roller.current.quaternion.copy(stroke.orientation);
        roller.current.scale.y = stroke.span;
      }
    }
  });
  return <>{meshes.map(({ piece, xyz, uv }) =>
    <mesh key={piece.id} position={piece.position.map((value) => value / 12) as [number, number, number]}
      rotation={piece.rotation} raycast={noRay} material={paintMaterial}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[xyz, 3]} />
        <bufferAttribute attach="attributes-uv" args={[uv, 2]} />
      </bufferGeometry>
    </mesh>)}
    <group ref={roller} visible={false}>
      <mesh raycast={noRay}><cylinderGeometry args={[0.055, 0.055, 1, 16]} />
        <meshStandardMaterial color={color} roughness={0.88} />
      </mesh>
      <mesh position={[0, 0.61, 0]} raycast={noRay}><cylinderGeometry args={[0.018, 0.018, 0.24, 10]} />
        <meshStandardMaterial color="#abb1ad" metalness={0.55} />
      </mesh>
      <mesh position={[0, 0.84, 0]} raycast={noRay}><cylinderGeometry args={[0.032, 0.035, 0.28, 10]} />
        <meshStandardMaterial color="#384640" roughness={0.75} />
      </mesh>
    </group>
  </>;
}

export function HeatFaces({ faces, warming }: { faces: TestFace[]; warming: boolean }) {
  const positions = useMemo(() => new Float32Array(faces.flatMap(({ triangles, normal }) =>
    triangles.flatMap(({ a, b, c }) => [a, b, c].flatMap((point) => feet(point.clone().addScaledVector(normal, 0.02)))))), [faces]);
  if (!positions.length) return null;
  return <mesh raycast={noRay}>
    <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry>
    <meshBasicMaterial color={warming ? "#e57930" : "#3ca6d6"} transparent opacity={0.33} depthWrite={false} side={DoubleSide} />
  </mesh>;
}

export function TestClock({ playing, playhead, slider, finite = false, onFinish }: {
  playing: boolean; playhead: RefObject<number>; slider: RefObject<HTMLInputElement | null>; finite?: boolean; onFinish: () => void;
}) {
  useFrame(({ invalidate }, delta) => {
    if (playing) {
      const next = playhead.current + Math.min(delta, 0.05);
      playhead.current = finite ? Math.min(CYCLE, next) : next % CYCLE;
    }
    if (slider.current) {
      slider.current.value = String(playhead.current);
    }
    if (playing && (!finite || playhead.current < CYCLE)) invalidate();
    if (playing && finite && playhead.current >= CYCLE) onFinish();
  }, -2);
  return null;
}

export function DesignParticles({ effect, playhead }: { effect: TestEffect; playhead: RefObject<number> }) {
  const geometry = useMemo(() => {
    const buffer = new BufferGeometry();
    buffer.setAttribute("position", new BufferAttribute(new Float32Array(MAX_SEGMENTS * 6), 3));
    buffer.setAttribute("color", new BufferAttribute(new Float32Array(MAX_SEGMENTS * 6), 3));
    return buffer;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const paths = useMemo(() => effect.paths.filter(({ points }) => points.length > 1).map((path, index) => ({
    ...path, phase: fraction(index, 34),
    length: path.points.slice(1).reduce((sum, point, i) => sum + point.distanceTo(path.points[i]), 0),
    color: new Color(path.color),
  })), [effect]);
  const scratch = useMemo(() => ({
    head: new Vector3(), tail: new Vector3(), begin: new Vector3(), end: new Vector3(),
    lateral: new Vector3(), tint: new Color(), rain: new Color("#5cd7ef"), wind: new Color("#c7efe3"),
    dust: new Color("#ab9272"), flash: new Color("#faf0b4"),
  }), []);
  useFrame(() => {
    const time = playhead.current;
    const position = geometry.getAttribute("position") as BufferAttribute;
    const color = geometry.getAttribute("color") as BufferAttribute;
    let count = 0;
    const { head, tail, begin, end, lateral, tint, rain, wind, dust, flash } = scratch;
    function line(a: Vector3, b: Vector3, shade: Color, light = 1) {
      if (count >= MAX_SEGMENTS * 2) return;
      position.setXYZ(count, a.x / 12, a.y / 12, a.z / 12);
      position.setXYZ(count + 1, b.x / 12, b.y / 12, b.z / 12);
      tint.copy(shade).multiplyScalar(light);
      color.setXYZ(count, tint.r, tint.g, tint.b);
      color.setXYZ(count + 1, shade.r, shade.g, shade.b);
      count += 2;
    }
    for (const [index, path] of paths.entries()) {
      const cycles = Math.max(1, Math.round(CYCLE / path.duration));
      const phase = (path.phase + time * cycles / CYCLE) % 1;
      const flow = path.splash ? 0.73 : 1;
      if (phase <= flow) {
        const distance = phase / flow * path.length;
        const trail = Math.min(path.length * 0.2, path.weight ?? 7);
        pathPosition(path.points, Math.max(0, distance - trail), tail);
        pathPosition(path.points, distance, head);
        line(tail, head, path.color, 0.28);
      } else {
        const s = (phase - flow) / (1 - flow);
        head.copy(path.points.at(-1)!);
        const radius = (path.weight ?? 5) * 0.23;
        for (let i = 0; i < 4; i++) {
          const angle = i * (Math.PI / 2) + fraction(index) * Math.PI * 2;
          lateral.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
          begin.copy(head).addScaledVector(lateral, s);
          end.copy(head).addScaledVector(lateral, s + 0.28);
          begin.y += Math.sin(s * Math.PI) * radius + seam;
          end.y += Math.sin(Math.min(1, s + 0.2) * Math.PI) * radius + seam;
          line(begin, end, path.color, 1 - s * 0.7);
        }
      }
    }
    for (const { point, normal } of effect.wet ?? []) {
      lateral.set(normal.y, -normal.x, 0);
      if (lateral.lengthSq() < 0.001) lateral.set(0, 1, 0);
      const width = Math.min(1.1, effect.reach * 0.012);
      begin.copy(point).addScaledVector(normal, 0.04).addScaledVector(lateral.normalize(), -width);
      end.copy(begin).addScaledVector(lateral, width * 2);
      line(begin, end, rain, 0.6);
    }
    if (effect.novelty) {
      const radius = effect.reach * (effect.novelty === "hurricane" ? 0.7 : 0.24);
      const vortex = effect.novelty === "tornado";
      const tremor = effect.novelty === "earthquake";
      for (let i = 0; i < 360; i++) {
        const layer = fraction(i, 6);
        const circles = Math.round((vortex ? 6 : 3) / (0.6 + layer));
        const angle = (fraction(i, 2) + time * circles / CYCLE) * Math.PI * 2;
        const span = radius * (vortex ? (0.13 + layer ** 1.35) : (0.16 + fraction(i, 7) * 0.84));
        const height = tremor ? Math.sin((time / CYCLE * 6 + layer) * Math.PI * 2) ** 2 * effect.reach * 0.025 : layer * effect.reach * 0.8;
        const drift = vortex ? Math.sin(time * Math.PI / 4) * radius * 0.45 : 0;
        begin.set(effect.center.x + drift + Math.cos(angle) * span, height, effect.center.z + Math.sin(angle) * span);
        end.set(effect.center.x + drift + Math.cos(angle + 0.13) * span, height + (vortex ? span * 0.07 : -span * 0.07),
          effect.center.z + Math.sin(angle + 0.13) * span);
        line(begin, end, tremor || vortex ? dust : wind, 0.72);
      }
      if (tremor) for (let i = 0; i < 64; i++) {
        const span = ((time * 0.5 + Math.floor(i / 16) * 0.23) % 1) * radius * 3.1;
        const angle = i * Math.PI / 8;
        begin.set(effect.center.x + Math.cos(angle) * span, 0.3, effect.center.z + Math.sin(angle) * span);
        end.set(effect.center.x + Math.cos(angle + Math.PI / 8) * span, 0.3, effect.center.z + Math.sin(angle + Math.PI / 8) * span);
        line(begin, end, flash, 0.5);
      }
    }
    geometry.setDrawRange(0, count);
    position.needsUpdate = true;
    color.needsUpdate = true;
  }, -1);
  return <lineSegments geometry={geometry} frustumCulled={false} raycast={noRay}>
    <lineBasicMaterial vertexColors transparent opacity={0.85} depthWrite={false} toneMapped={false} />
  </lineSegments>;
}

export function ShakeModel({ group, playhead, enabled, reach }: {
  group: RefObject<Group | null>; playhead: RefObject<number>; enabled: boolean; reach: number;
}) {
  useFrame(() => {
    if (!group.current) return;
    const t = playhead.current;
    group.current.position.set(enabled ? Math.sin(t / CYCLE * Math.PI * 82) * Math.min(0.13, reach / 1200) : 0, 0,
      enabled ? Math.sin(t / CYCLE * Math.PI * 104) * Math.min(0.09, reach / 1400) : 0);
  });
  useEffect(() => () => { group.current?.position.set(0, 0, 0); }, [group]);
  return null;
}

export function RainRunoff({ traces, windows }: {
  traces: readonly RunoffTrace[];
  windows: readonly WindowDrainageTrace[];
}) {
  const paths = useMemo(() => {
    const band = (group: readonly { points: Vector3[] }[], color: string) => {
      const stride = Math.ceil(group.length / 10);
      const lines: number[] = [];
      const tips: number[] = [];
      for (const { points } of group.filter((_, index) => index % stride === 0)) {
        for (let i = 1; i < points.length; i++) lines.push(...feet(points[i - 1]), ...feet(points[i]));
        tips.push(...feet(points[points.length - 1]));
      }
      return { lines: new Float32Array(lines), tips: new Float32Array(tips), color };
    };
    return [
      band(traces.filter(({ destination }) => destination.kind === "ground"), "#18568d"),
      band(traces.filter(({ destination }) => destination.kind === "part"), "#007f78"),
      band(windows.filter(passesWindowOutlet), "#6942a6"),
      band(windows.filter((trace) => !passesWindowOutlet(trace)), "#b64a10"),
    ];
  }, [traces, windows]);
  return paths.map(({ lines, tips, color }) => lines.length > 0 && <group key={color}>
    <lineSegments renderOrder={14} raycast={noRay}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[lines, 3]} /></bufferGeometry>
      <lineBasicMaterial color={color} depthTest={false} depthWrite={false} transparent opacity={0.78} />
    </lineSegments>
    <points renderOrder={15} raycast={noRay}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[tips, 3]} /></bufferGeometry>
      <pointsMaterial color={color} size={5} sizeAttenuation={false} depthTest={false} depthWrite={false} />
    </points>
  </group>);
}

export function TestRoutes({ paths, stopped, markers, markerColor }: {
  paths: TestPath[]; stopped?: boolean; markers?: Vector3[]; markerColor?: string;
}) {
  return <>
    {paths.map(({ points, color }, i) => <Line key={i} points={points.map(feet)} color={color}
      lineWidth={2} dashed={stopped} dashSize={0.17} gapSize={0.12}
      opacity={0.75} transparent depthTest={false} depthWrite={false} raycast={noRay} />)}
    {markers?.map((point, index) => <mesh key={index} position={feet(point)} renderOrder={13} raycast={noRay}>
      <sphereGeometry args={[0.14, 12, 8]} />
      <meshBasicMaterial color={markerColor} depthTest={false} depthWrite={false} />
    </mesh>)}
  </>;
}

export function TestTarget({ faces }: { faces: TestFace[] }) {
  const frame = useMemo(() => {
    if (!faces.length) return null;
    const box = new Box3().setFromPoints(faces.flatMap(({ points }) => points));
    return { center: feet(box.getCenter(new Vector3())), size: feet(box.getSize(new Vector3())) };
  }, [faces]);
  if (!frame) return null;
  return <mesh position={frame.center} raycast={noRay}>
    <boxGeometry args={frame.size} />
    <meshBasicMaterial color="#2a8798" opacity={0.3} wireframe transparent depthWrite={false} />
  </mesh>;
}
