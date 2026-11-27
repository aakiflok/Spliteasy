export const CURRENCIES = ['CAD', 'USD', 'INR', 'GBP', 'EUR', 'AED', 'AUD'] as const;

/** Parses "12.5" / "12,50" / "$12" into integer cents; NaN when invalid. */
export function toCents(input: string | number): number {
  if (typeof input === 'number') return Math.round(input * 100);
  const s = input.replace(/[^0-9.,-]/g, '').replace(',', '.');
  if (!s || s === '.' || s === '-') return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

export const fromCents = (c: number) => Math.round(c) / 100;

const fmtCache = new Map<string, Intl.NumberFormat>();
export function money(cents: number, currency = 'CAD'): string {
  let f = fmtCache.get(currency);
  if (!f) {
    try {
      f = new Intl.NumberFormat(undefined, { style: 'currency', currency });
    } catch {
      f = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    fmtCache.set(currency, f);
  }
  return f.format(Math.abs(cents) / 100);
}

/** Balance per currency, in cents. Positive = owed to you. */
export type Multi = Record<string, number>;

export function addMulti(m: Multi, currency: string, cents: number) {
  m[currency] = (m[currency] ?? 0) + cents;
  if (Math.abs(m[currency]) < 1) delete m[currency];
}

export const isZero = (m: Multi) => Object.values(m).every((v) => Math.abs(v) < 1);

/** "$20.00 + ₹500.00" using absolute values of entries with the given sign. */
export function formatMulti(m: Multi, sign: 1 | -1 | 0 = 0): string {
  return Object.entries(m)
    .filter(([, v]) => (sign === 0 ? Math.abs(v) >= 1 : Math.sign(v) === sign))
    .map(([c, v]) => money(v, c))
    .join(' + ');
}
