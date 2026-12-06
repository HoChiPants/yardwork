export function wholePurchaseUnits(required: number, extraPercent: number, perUnit: number) {
  if (![required, extraPercent, perUnit].every(Number.isFinite) || required <= 0 || extraPercent < 0 || perUnit <= 0) return undefined;
  const ratio = required * (1 + extraPercent / 100) / perUnit;
  const units = Math.max(1, Math.ceil(ratio - Number.EPSILON * Math.max(1, ratio) * 4));
  return Number.isSafeInteger(units) ? units : undefined;
}
