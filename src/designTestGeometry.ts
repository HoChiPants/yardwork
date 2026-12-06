import { Box3, Euler, Quaternion, Ray, Triangle, Vector3 } from "three";
import { bounds } from "./engine";
import { material, type Piece, type Project, type V3 } from "./model";
import { paintFacesForPiece } from "./painting";

export type TestFace = {
  piece: Piece;
  points: Vector3[];
  normal: Vector3;
  triangles: Triangle[];
  center: Vector3;
  area: number;
  face: ReturnType<typeof paintFacesForPiece>[number]["face"];
};

const up = new Vector3(0, 1, 0);

type Solid = { box: Box3; faces: TestFace[]; wire?: (point: Vector3) => boolean };
type Branch = { box: Box3; children: Branch[] } | { box: Box3; solids: Solid[] };

function indexSolids(solids: Solid[]): Branch {
  const box = new Box3();
  for (const solid of solids) box.union(solid.box);
  if (solids.length <= 8) return { box, solids };
  const spans = box.getSize(new Vector3()).toArray();
  const axis = spans.indexOf(Math.max(...spans));
  solids.sort((a, b) => a.box.min.getComponent(axis) + a.box.max.getComponent(axis) -
    b.box.min.getComponent(axis) - b.box.max.getComponent(axis));
  const half = Math.floor(solids.length / 2);
  return { box, children: [indexSolids(solids.slice(0, half)), indexSolids(solids.slice(half))] };
}

export function testGeometry(project: Project) {
  const solids: Solid[] = [];
  const facesByPart = new Map<string, TestFace[]>();
  let envelopeCount = 0;
  for (const piece of project.pieces) {
    if (piece.offcut) continue;
    if (material(piece.material).shape) envelopeCount++;
    const rotation = new Euler(...piece.rotation);
    const origin = new Vector3(...piece.position);
    const faces = paintFacesForPiece(piece).map(({ points: local, normal, face }) => {
      const points = local.map((point) => new Vector3(...point).applyEuler(rotation).add(origin));
      const outward = new Vector3(...normal).applyEuler(rotation);
      const triangles = points.slice(2).map((point, i) => new Triangle(points[0], points[i + 1], point));
      const area = triangles.reduce((sum, triangle) => sum + triangle.getArea(), 0);
      const center = points.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(points.length);
      return { piece, points, normal: outward, triangles, center, area, face };
    });
    const { min, max } = bounds(piece);
    const solid: Solid = { box: new Box3(new Vector3(...min), new Vector3(...max)), faces };
    if (piece.material === "mesh") {
      const thin = piece.size.indexOf(Math.min(...piece.size));
      const axes = [0, 1, 2].filter((axis) => axis !== thin);
      const inverse = new Quaternion().setFromEuler(rotation).invert();
      const local = new Vector3();
      // Match the workshop's half-inch wire grid. Open cells let tracers continue.
      solid.wire = (point) => {
        local.copy(point).sub(origin).applyQuaternion(inverse);
        return axes.some((axis) => {
          const cell = (local.getComponent(axis) + piece.size[axis] / 2) / 0.5;
          return Math.abs(cell - Math.round(cell)) <= 0.0625;
        });
      };
    }
    solids.push(solid);
    facesByPart.set(piece.id, faces);
  }
  const tree = solids.length ? indexSolids(solids) : undefined;
  const box = tree?.box ?? new Box3(new Vector3(-24, 0, -24), new Vector3(24, 36, 24));
  const center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const floor = 0;
  const reach = Math.max(24, size.length());

  function cast(origin: Vector3, direction: Vector3, limit: number) {
    const ray = new Ray(origin, direction);
    const scratch = new Vector3();
    let nearest = limit;
    let hit: { face: TestFace; point: Vector3 } | undefined;
    function visit(branch: Branch) {
      const intersection = ray.intersectBox(branch.box, scratch);
      if (!intersection || !branch.box.containsPoint(origin) && intersection.distanceTo(origin) > nearest) return;
      if ("children" in branch) {
        branch.children.forEach(visit);
        return;
      }
      for (const { box, faces, wire } of branch.solids) {
        if (!ray.intersectsBox(box)) continue;
        for (const face of faces) {
          if (face.normal.dot(direction) >= -1e-7) continue;
          for (const triangle of face.triangles) {
            if (!ray.intersectTriangle(triangle.a, triangle.b, triangle.c, false, scratch)) continue;
            if (wire && !wire(scratch)) continue;
            const distance = scratch.distanceTo(origin);
            if (distance < 1e-5 || distance >= nearest) continue;
            hit = { face, point: scratch.clone() };
            nearest = distance;
          }
        }
      }
    }
    if (tree) visit(tree);
    return hit;
  }

  return { box, size, center, reach, floor, cast, facesByPart, envelopeCount };
}

export type TestGeometry = ReturnType<typeof testGeometry>;

export function windDirection(angle: number, drop: number): Vector3 {
  const radians = angle * Math.PI / 180;
  return new Vector3(Math.sin(radians) * Math.cos(drop), -Math.sin(drop), Math.cos(radians) * Math.cos(drop)).normalize();
}

export function sampleTestRays(model: TestGeometry, direction: Vector3, rain: boolean, frame = model) {
  const cross = new Vector3().crossVectors(direction, up).normalize();
  if (cross.lengthSq() < 0.001) cross.set(1, 0, 0);
  const vertical = new Vector3().crossVectors(cross, direction).normalize();
  const spread = (axis: Vector3) => Math.max(10, new Vector3(Math.abs(axis.x), Math.abs(axis.y), Math.abs(axis.z)).dot(frame.size) / 2 + 8);
  const across = spread(cross);
  const height = spread(vertical);
  const distance = frame.reach * 1.15;
  return Array.from({ length: 144 }, (_, i) => {
    const x = ((i % 12 + 0.2 + fraction(i, 17) * 0.6) / 12 * 2 - 1) * across;
    const y = ((Math.floor(i / 12) + 0.2 + fraction(i, 39) * 0.6) / 12 * 2 - 1) * height;
    const start = frame.center.clone().addScaledVector(cross, x).addScaledVector(vertical, y).addScaledVector(direction, -distance);
    const limit = rain ? (model.floor - start.y) / direction.y : distance * 2;
    const hit = limit > 0 ? model.cast(start, direction, limit) : undefined;
    return { start, end: hit?.point ?? start.clone().addScaledVector(direction, Math.max(0, limit)), hit };
  }).filter(({ start, end }) => start.distanceToSquared(end) > 0.1);
}

export function fraction(index: number, seed = 1) {
  const n = Math.sin((index + 1) * 127.1 + seed * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

type RunoffDestination = { kind: "ground" } | { kind: "part"; piece: TestFace["piece"] };
export type RunoffTrace = { points: Vector3[]; destination: RunoffDestination };

export function runoffPath(model: TestGeometry, impact: Vector3, face: TestFace): {
  points: Vector3[]; destination?: RunoffDestination; landingFace?: TestFace;
} {
  const downhill = face.normal.clone().multiplyScalar(face.normal.y).sub(up);
  if (downhill.lengthSq() < 0.0001) return { points: [impact] };
  downhill.normalize();
  let point = impact;
  let surface = face;
  const path = [impact];
  for (let split = 0; split < 16; split++) {
    const distance = Math.min(...surface.points.map((a, i) => {
      const edge = surface.points[(i + 1) % surface.points.length].clone().sub(a);
      const inward = new Vector3().crossVectors(surface.normal, edge);
      // through-opening faces and clipped stock can use either winding.
      if (inward.dot(surface.center.clone().sub(a)) < 0) inward.negate();
      const speed = inward.dot(downhill);
      return speed < -1e-7 ? Math.max(0, inward.dot(point.clone().sub(a))) / -speed : Infinity;
    }));
    if (!Number.isFinite(distance)) return { points: path };
    const edge = point.clone().addScaledVector(downhill, distance);
    if (edge.y <= model.floor) {
      path.push(point.clone().addScaledVector(downhill, (model.floor - point.y) / downhill.y));
      return { points: path, destination: { kind: "ground" } };
    }
    path.push(edge);
    const nextOrigin = edge.clone().addScaledVector(downhill, 0.025).addScaledVector(face.normal, 0.04);
    const adjacent = model.cast(nextOrigin, face.normal.clone().negate(), 0.08);
    if (adjacent?.face.piece.id === face.piece.id && adjacent.face !== surface &&
        adjacent.face.normal.dot(face.normal) > 0.999) {
      point = adjacent.point;
      surface = adjacent.face;
      continue;
    }
    const drip = edge.clone().addScaledVector(downhill, 0.03);
    const landing = model.cast(drip, up.clone().negate(), drip.y - model.floor);
    path.push(landing?.point ?? drip.setY(model.floor));
    return {
      points: path,
      landingFace: landing?.face,
      destination: landing ? { kind: "part", piece: landing.face.piece } : { kind: "ground" },
    };
  }
  return { points: path };
}

export function aimWater(model: TestGeometry, partId: string, offsetX: number, offsetZ: number) {
  const target = model.facesByPart.get(partId);
  const box = target ? new Box3().setFromPoints(target.flatMap(({ points }) => points)) : model.box;
  const center = box.getCenter(new Vector3());
  const span = box.getSize(new Vector3());
  center.x += offsetX * span.x / 200;
  center.z += offsetZ * span.z / 200;
  const height = Math.max(8, Math.min(48, model.reach / 3));
  const origin = center.clone().setY(Math.max(box.max.y, model.floor) + height);
  const direction = up.clone().negate();
  const radius = Math.max(0.25, Math.min(4, Math.max(span.x, span.z) / 16));
  return Array.from({ length: 24 }, (_, index) => {
    const angle = fraction(index, 7) * Math.PI * 2;
    const spread = index === 0 ? 0 : Math.sqrt(fraction(index)) * radius;
    const start = origin.clone().add(new Vector3(Math.cos(angle) * spread, 0, Math.sin(angle) * spread));
    const hit = model.cast(start, direction, start.y - model.floor);
    return { start, end: hit?.point ?? start.clone().setY(model.floor), hit };
  });
}

export function heatTransfer(areaInches: number, inside: number, outside: number, rValue: number) {
  return areaInches / 144 * (inside - outside) / rValue;
}

export function ventilationHeatTransfer(cfm: number, inside: number, outside: number, recoveryPercent: number) {
  const airDensity = 0.075; // lb/ft³
  const specificHeat = 0.24; // BTU/(lb · °F)
  return airDensity * specificHeat * 60 * cfm * (inside - outside) * (1 - recoveryPercent / 100);
}

export function feet(point: Vector3): V3 {
  return point.toArray().map((value) => value / 12) as V3;
}
