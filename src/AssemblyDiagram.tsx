import type { Piece, V3 } from "./model";
import { prepareCollisionBox } from "./solidCollision";

const projectPoint = ([x, y, z]: V3) => [x - z, (x + z) * 0.42 - y] as const;

export function AssemblyDiagram({ parts, fastener }: {
  parts: readonly { piece: Piece; label: string; context?: boolean; obstruction?: boolean }[];
  fastener?: { entry: V3; tip?: V3; progress: number };
}) {
  if (!parts.length) return null;
  const shapes = parts.flatMap(({ piece, label, context, obstruction }, index) => {
    try {
      const { vertices, faceLoops } = prepareCollisionBox(piece.size, piece.position, piece.rotation);
      return [{ label, context, obstruction, index, points: vertices.map(projectPoint), anchor: projectPoint(piece.position), faces: faceLoops ?? [] }];
    } catch {
      return [];
    }
  });
  if (!shapes.length) return null;
  const entry = fastener && projectPoint(fastener.entry);
  const tip = fastener?.tip && projectPoint(fastener.tip);
  const approach = entry && tip ? entry.map((coordinate, axis) => coordinate + (coordinate - tip[axis]) * 1.25) as [number, number] : undefined;
  const points = [...shapes.flatMap((shape) => shape.points), ...(entry ? [entry] : []), ...(approach ? [approach] : [])];
  const left = Math.min(...points.map(([x]) => x)), right = Math.max(...points.map(([x]) => x));
  const top = Math.min(...points.map(([, y]) => y)), bottom = Math.max(...points.map(([, y]) => y));
  const middle = (left + right) / 2;
  const labeled = shapes.filter(({ context }) => !context);
  const groups = [labeled.filter(({ anchor }) => anchor[0] < middle), labeled.filter(({ anchor }) => anchor[0] >= middle)];
  const width = 520, height = Math.max(170, 18 * Math.max(...groups.map((group) => group.length)) + 24);
  const scale = Math.min(376 / Math.max(right - left, 1), (height - 24) / Math.max(bottom - top, 1));
  const screen = ([x, y]: readonly [number, number]) => [width / 2 + (x - middle) * scale, height / 2 + (y - (top + bottom) / 2) * scale] as const;
  const screw = entry && tip && fastener
    ? { entry: screen(entry), tip: screen(tip), shift: entry.map((coordinate, axis) => (coordinate - tip[axis]) * scale * 1.25 * (1 - fastener.progress)) }
    : undefined;
  return <svg className="assembly-diagram" role="img"
    aria-label={fastener ? (tip ? "Saved screw path through the two labeled parts" : "Saved screw entrance on the labeled parts") : "Labeled part positions for this guide step"}
    viewBox={`0 0 ${width} ${height}`}>
    <g stroke="#6d6550" strokeWidth="1">
      {shapes.map(({ label, context, obstruction, index, points, faces }) => <g key={label} opacity={context ? 0.34 : 0.88} stroke={obstruction ? "#a83926" : undefined}>
        {faces.map((face, faceIndex) => <polygon key={faceIndex}
          fill={obstruction ? "#dc6748" : context ? "#dddccd" : (index % 2 ? "#ead0a5" : "#f4deba")} fillOpacity="0.37"
          points={face.map((vertex) => screen(points[vertex]).join(",")).join(" ")} />)}
      </g>)}
    </g>
    {groups.map((group, side) => {
      const x = side ? width - 8 : 8;
      return [...group].sort((a, b) => a.anchor[1] - b.anchor[1]).map(({ label, anchor }, index) => {
        const [targetX, targetY] = screen(anchor);
        const y = 18 + (height - 36) * ((index + 0.5) / group.length);
        return <g key={label}>
          <line x1={x + (side ? -44 : 44)} y1={y} x2={targetX} y2={targetY} stroke="#435a3e" strokeWidth="0.8" />
          <circle cx={targetX} cy={targetY} r="2" fill="#435a3e" />
          <text x={x} y={y + 4} fill="#243521" fontSize="13" fontWeight="700" textAnchor={side ? "end" : "start"}>{label}</text>
        </g>;
      });
    })}
    {screw && <g strokeLinecap="round">
      <line x1={screw.entry[0]} y1={screw.entry[1]} x2={screw.tip[0]} y2={screw.tip[1]}
        stroke="#7c351e" strokeDasharray="4 3" strokeWidth="2" />
      <g transform={`translate(${screw.shift[0]} ${screw.shift[1]})`}>
        <line x1={screw.entry[0]} y1={screw.entry[1]} x2={screw.tip[0]} y2={screw.tip[1]} stroke="#bc4f25" strokeWidth="4" />
        <circle cx={screw.entry[0]} cy={screw.entry[1]} r="4.5" fill="#bc4f25" stroke="#fffaf0" strokeWidth="1.2" />
      </g>
    </g>}
    {entry && !screw && <circle cx={screen(entry)[0]} cy={screen(entry)[1]} r="5" fill="#bc4f25" stroke="#fffaf0" strokeWidth="1.5" />}
  </svg>;
}
