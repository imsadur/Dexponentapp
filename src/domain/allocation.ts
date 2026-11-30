/** Target weights for an Index DTF's assets, in percent. */
export type Weighted = { asset: string; weight: number };

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Sets one asset's weight and spreads the rest across the other assets in proportion to their
 * current weights (equally if they're all at zero), so the total stays at 100%.
 */
export function setWeight<T extends Weighted>(allocations: T[], index: number, weight: number): T[] {
  if (!allocations[index]) return allocations;
  const target = round1(Math.min(100, Math.max(0, Number.isFinite(weight) ? weight : 0)));
  if (allocations.length === 1) return [{ ...allocations[0], weight: 100 }];
  const others = allocations.map((a, i) => ({ a, i })).filter(({ i }) => i !== index);
  const othersTotal = others.reduce((sum, { a }) => sum + Math.max(0, a.weight), 0);
  const remaining = round1(100 - target);
  const next = allocations.map((a) => ({ ...a }));
  next[index].weight = target;
  others.forEach(({ a, i }) => {
    const share = othersTotal > 0 ? Math.max(0, a.weight) / othersTotal : 1 / others.length;
    next[i].weight = round1(remaining * share);
  });
  // Put any rounding remainder on the largest other asset so the total is exactly 100.
  const drift = round1(100 - next.reduce((sum, a) => sum + a.weight, 0));
  if (drift !== 0) {
    const largest = others.reduce((best, cur) => (next[cur.i].weight > next[best.i].weight ? cur : best));
    next[largest.i].weight = round1(Math.max(0, next[largest.i].weight + drift));
  }
  return next;
}
