export type ArchwayMeasurements = {
  width: number;
  height: number;
  depth: number;
  rise: number;
  shape: "circular" | "elliptical";
};

export function archwayLayout({ width, height, depth, rise, shape }: ArchwayMeasurements) {
  if (![width, height, depth, rise].every((value) => Number.isFinite(value) && value >= 0.125))
    return { error: "Enter the measured width, height, opening depth and arch rise." };
  if (Math.max(width, height, rise) > 240 || depth > 48)
    return { error: "Use measurements up to 240 in for width, height and rise, and up to 48 in for depth." };
  if (rise >= height) return { error: "The rise must be smaller than the opening height." };
  const halfSpan = width / 2;
  if (shape === "circular" && rise > halfSpan)
    return { error: "A circular arch can rise up to half its span. Choose an ellipse for a taller profile." };

  const radius = shape === "circular" ? (halfSpan ** 2 + rise ** 2) / (2 * rise) : undefined;
  const springline = height - rise;
  const profile = Array.from({ length: 49 }, (_, index) => {
    const fraction = index / 48;
    const x = halfSpan * (2 * fraction - 1);
    const top = index === 0 || index === 48 ? rise : radius === undefined
      ? rise * (1 - Math.sqrt(Math.max(0, 1 - (x / halfSpan) ** 2)))
      : x ** 2 / (radius + Math.sqrt(Math.max(0, radius ** 2 - x ** 2)));
    return `${fraction * 100}% ${100 * top / height}%`;
  });

  return {
    springline,
    radius,
    outline: `polygon(${profile.join(", ")}, 100% 100%, 0 100%)`,
  };
}
