import type { Point2 } from "./convexHull";

type Vector = [number, number, number];

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const pressureAt = ([c, a, b]: Vector, [x, y]: Point2) =>
  c + a * x + b * y;

function compressionPolygon(corners: readonly Point2[], coefficients: Vector) {
  const polygon: Point2[] = [];
  corners.forEach((point, index) => {
    const next = corners[(index + 1) % corners.length];
    const herePressure = pressureAt(coefficients, point);
    const nextPressure = pressureAt(coefficients, next);
    if (herePressure >= 0) polygon.push(point);
    if (herePressure * nextPressure < 0) {
      const fraction = herePressure / (herePressure - nextPressure);
      polygon.push([
        point[0] + fraction * (next[0] - point[0]),
        point[1] + fraction * (next[1] - point[1]),
      ]);
    }
  });
  return polygon;
}

function patchIntegrals(corners: readonly Point2[], coefficients: Vector) {
  const polygon = compressionPolygon(corners, coefficients);
  const matrix: [Vector, Vector, Vector] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 1; i < polygon.length - 1; i++) {
    const [a, b, c] = [polygon[0], polygon[i], polygon[i + 1]];
    const area =
      Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) /
      2;
    // Three-point triangle quadrature is exact for products of affine terms.
    for (const vertex of [a, b, c]) {
      const basis: Vector = [
        1,
        (a[0] + b[0] + c[0] + 3 * vertex[0]) / 6,
        (a[1] + b[1] + c[1] + 3 * vertex[1]) / 6,
      ];
      for (let row = 0; row < 3; row++) {
        for (let column = 0; column < 3; column++)
          matrix[row][column] += (basis[row] * basis[column] * area) / 3;
      }
    }
  }
  const reactions: Vector = [
    dot(matrix[0], coefficients),
    dot(matrix[1], coefficients),
    dot(matrix[2], coefficients),
  ];
  return {
    matrix,
    reactions,
    area: matrix[0][0],
    peak: Math.max(
      0,
      ...corners.map((point) => pressureAt(coefficients, point)),
    ),
  };
}

function compressionIntegrals(
  patches: readonly (readonly Point2[])[],
  coefficients: Vector,
) {
  const contacts = patches.map((patch) => patchIntegrals(patch, coefficients));
  const matrix: [Vector, Vector, Vector] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const reactions: Vector = [0, 0, 0];
  for (const contact of contacts)
    for (const row of [0, 1, 2] as const) {
      reactions[row] += contact.reactions[row];
      for (const col of [0, 1, 2] as const)
        matrix[row][col] += contact.matrix[row][col];
    }
  return { matrix, reactions, contacts };
}

function solveSymmetric(
  matrix: [Vector, Vector, Vector],
  rhs: Vector,
): Vector | undefined {
  const [[a, b, c], [, d, e], [, , f]] = matrix;
  if (!(a > 0)) return;
  const second = d - (b * b) / a;
  if (!(second > 0)) return;
  const cross = e - (b * c) / a;
  const third = f - (c * c) / a - (cross * cross) / second;
  if (!(third > 0)) return;
  const yForce = rhs[1] - (b * rhs[0]) / a;
  const z = (rhs[2] - (c * rhs[0]) / a - (cross * yForce) / second) / third;
  const y = (yForce - cross * z) / second;
  return [(rhs[0] - b * y - c * z) / a, y, z];
}

/** Solves force and biaxial moment equilibrium for uniform compression-only stiffness on disjoint patches. */
export function solveCompressionPlane(
  patches: readonly (readonly Point2[])[],
  target: Vector,
  initial?: Vector,
) {
  // The gradient of the pressure-squared energy is the force and moment residual.
  let coefficients =
    initial ??
    solveSymmetric(compressionIntegrals(patches, [1, 0, 0]).matrix, target);
  if (!coefficients?.every(Number.isFinite)) return;
  let current = compressionIntegrals(patches, coefficients);
  for (let iteration = 0; iteration < 80; iteration++) {
    const residual: Vector = [
      target[0] - current.reactions[0],
      target[1] - current.reactions[1],
      target[2] - current.reactions[2],
    ];
    const residualSize = Math.max(...residual.map(Math.abs));
    if (residualSize < 1e-10)
      return { coefficients, contacts: current.contacts };
    const correction = solveSymmetric(current.matrix, residual);
    if (!correction?.every(Number.isFinite)) return;

    const energy =
      dot(coefficients, current.reactions) / 2 - dot(coefficients, target);
    const descent = dot(residual, correction);
    let accepted = false;
    for (let scale = 1; scale >= 2 ** -20; scale /= 2) {
      const trial: Vector = [
        coefficients[0] + scale * correction[0],
        coefficients[1] + scale * correction[1],
        coefficients[2] + scale * correction[2],
      ];
      const next = compressionIntegrals(patches, trial);
      const nextEnergy = dot(trial, next.reactions) / 2 - dot(trial, target);
      // Near equilibrium, subtracting nearly identical energies can hide a useful Newton step.
      const newResidual = Math.max(
        ...target.map((force, index) =>
          Math.abs(force - next.reactions[index]),
        ),
      );
      if (
        nextEnergy <=
          energy -
            0.0001 * scale * descent +
            Number.EPSILON * (1 + Math.abs(energy)) * 16 ||
        (residualSize < 1e-6 && newResidual < residualSize / 2)
      ) {
        coefficients = trial;
        current = next;
        accepted = true;
        break;
      }
    }
    if (!accepted) return;
  }
}
