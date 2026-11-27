import { toCents } from './money';

export type SplitType = 'equal' | 'exact' | 'percent' | 'shares';
export type SplitResult = { ok: true; splits: { phone: string; cents: number }[] } | { ok: false; error: string };

/** Distributes `total` across weights with the largest-remainder method so the parts always sum exactly. */
export function distribute(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const floors = raw.map(Math.floor);
  let rest = total - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; rest > 0 && k < order.length; k++, rest--) floors[order[k][1]] += 1;
  return floors;
}

/**
 * @param totalCents  expense amount
 * @param phones      people included in the split (ordered)
 * @param type        how to split
 * @param values      per-phone input for exact (amount), percent (%), shares (count); ignored for equal
 */
export function computeSplits(
  totalCents: number,
  phones: string[],
  type: SplitType,
  values: Record<string, string> = {},
): SplitResult {
  if (!Number.isFinite(totalCents) || totalCents <= 0) return { ok: false, error: 'Enter an amount' };
  if (phones.length === 0) return { ok: false, error: 'Choose at least one person' };

  if (type === 'equal') {
    const parts = distribute(totalCents, phones.map(() => 1));
    return { ok: true, splits: phones.map((p, i) => ({ phone: p, cents: parts[i] })) };
  }

  if (type === 'exact') {
    const cents = phones.map((p) => (values[p]?.trim() ? toCents(values[p]) : 0));
    if (cents.some((c) => !Number.isFinite(c) || c < 0)) return { ok: false, error: 'Check the amounts' };
    const sum = cents.reduce((a, b) => a + b, 0);
    if (sum !== totalCents) {
      const diff = (totalCents - sum) / 100;
      return { ok: false, error: diff > 0 ? `${diff.toFixed(2)} left to assign` : `${(-diff).toFixed(2)} over the total` };
    }
    return { ok: true, splits: phones.map((p, i) => ({ phone: p, cents: cents[i] })).filter((s) => s.cents > 0) };
  }

  const nums = phones.map((p) => {
    const v = values[p]?.trim();
    return v ? Number(v.replace(',', '.')) : 0;
  });
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return { ok: false, error: 'Check the numbers' };

  if (type === 'percent') {
    const sum = Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
    if (sum !== 100) return { ok: false, error: `Percentages add up to ${sum}%, need 100%` };
  } else if (nums.reduce((a, b) => a + b, 0) <= 0) {
    return { ok: false, error: 'Give at least one share' };
  }

  const parts = distribute(totalCents, nums);
  return { ok: true, splits: phones.map((p, i) => ({ phone: p, cents: parts[i] })).filter((s) => s.cents > 0) };
}
