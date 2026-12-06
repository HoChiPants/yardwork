/** Pack unbroken cuts longest-first. Each new pack contains one continuous stock length. */
export function packStockLengths(cuts: readonly number[], stockLength: number) {
  const remaining: number[] = [];
  for (const cut of [...cuts].sort((a, b) => b - a)) {
    if (cut > stockLength + 1e-7) return null;
    const stock = remaining.findIndex((length) => length >= cut - 1e-7);
    if (stock < 0) remaining.push(stockLength - cut);
    else remaining[stock] -= cut;
  }
  return remaining.length;
}
