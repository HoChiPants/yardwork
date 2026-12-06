import { pressureAt, solveCompressionPlane } from "./compressionContact";

type Vector = [number, number, number];
type Point = [number, number];

const corners: readonly Point[] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
function edgeContact(ex: number, ey: number) {
  const localCorners = corners.map(([x, y]) => [
    (1 - x * Math.sign(ex || 1)) / 2,
    (1 - y * Math.sign(ey || 1)) / 2,
  ]);
  const widthMajor = Math.abs(ex) >= Math.abs(ey);
  const major = Math.max(Math.abs(ex), Math.abs(ey));
  const minor = Math.min(Math.abs(ex), Math.abs(ey));
  if (minor >= 0.5) {
    // A triangular wedge has its pressure-weighted centroid a quarter of each side from the high corner.
    const a = 2 * (1 - Math.abs(ex));
    const b = 2 * (1 - Math.abs(ey));
    const contactFraction = (a * b) / 2;
    return {
      contactFraction,
      cornerRatios: localCorners.map(
        ([x, y]) => (Math.max(0, 1 - x / a - y / b) * 3) / contactFraction,
      ),
    };
  }

  // For two loaded corners the contact strip spans v=0..1 and u=0..a(1-kv).
  // The normalized pressure is proportional to 1-u/a-kv. Solve its minor-axis centroid for k first.
  const minorCentroid = (1 - minor) / 2;
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 50; iteration++) {
    const k = (low + high) / 2;
    const forceIntegral = 1 - k + (k * k) / 3;
    if ((0.5 - (2 * k) / 3 + (k * k) / 4) / forceIntegral > minorCentroid)
      low = k;
    else high = k;
  }
  const k = (low + high) / 2;
  const forceIntegral = 1 - k + (k * k) / 3;
  const majorMomentIntegral = 1 - 1.5 * k + k * k - k ** 3 / 4;
  const a = (1.5 * (1 - major) * forceIntegral) / majorMomentIntegral;
  if (a > 1) return;
  const contactFraction = a * (1 - k / 2);
  const cornerRatios = localCorners.map(([x, y]) => {
    const [u, v] = widthMajor ? [x, y] : [y, x];
    return (Math.max(0, 1 - u / a - k * v) * 2) / (a * forceIntegral);
  });
  return { contactFraction, cornerRatios };
}

type PressureResult =
  | {
      status: "full-contact" | "partial-contact";
      contactFraction: number;
      cornerPsi: number[];
      peakPsi: number;
      eccentricityIn: Point;
    }
  | { status: "outside-footprint" | "unresolved" };

/** Rigid rectangle with a uniform, linear compression-only response. Coordinates run from -1 to +1 along each side. */
export function rectangularCompressionPressure(
  widthIn: number,
  lengthIn: number,
  grossLbf: number,
  widthMomentLbfIn: number,
  lengthMomentLbfIn: number,
): PressureResult {
  const eccentricityIn: Point = [
    widthMomentLbfIn / grossLbf,
    lengthMomentLbfIn / grossLbf,
  ];
  const ex = (2 * eccentricityIn[0]) / widthIn;
  const ey = (2 * eccentricityIn[1]) / lengthIn;
  const averagePsi = grossLbf / (widthIn * lengthIn);
  if (
    !(widthIn > 0 && lengthIn > 0 && grossLbf > 0) ||
    ![ex, ey, averagePsi].every(Number.isFinite)
  )
    return { status: "unresolved" };
  if (Math.abs(ex) >= 1 || Math.abs(ey) >= 1)
    return { status: "outside-footprint" };
  const initial: Vector = [1, 3 * ex, 3 * ey];
  const hasFullContact =
    Math.abs(initial[1]) + Math.abs(initial[2]) <= 1 + 1e-12;
  const planeSolution = (coefficients: Vector, contactFraction: number) => ({
    contactFraction,
    cornerRatios: corners.map((point) =>
      Math.max(0, pressureAt(coefficients, point)),
    ),
  });
  const pentagonSolution = () => {
    // The pressure ratios integrate over a normalized rectangle of area four.
    const plane = solveCompressionPlane([corners], [4, 4 * ex, 4 * ey], initial);
    return plane && planeSolution(plane.coefficients, plane.contacts[0].area / 4);
  };
  const solution = hasFullContact
    ? planeSolution(initial, 1)
    : (edgeContact(ex, ey) ?? pentagonSolution());
  if (!solution) return { status: "unresolved" };
  const cornerPsi = solution.cornerRatios.map((ratio) => ratio * averagePsi);
  if (!cornerPsi.every(Number.isFinite)) return { status: "unresolved" };
  return {
    status: hasFullContact ? "full-contact" : "partial-contact",
    contactFraction: solution.contactFraction,
    cornerPsi,
    peakPsi: Math.max(...cornerPsi),
    eccentricityIn,
  };
}
