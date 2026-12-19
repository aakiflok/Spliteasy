import type { Expense } from './balances';

export type ReportOptions = {
  me: string;
  /** Inclusive YYYY-MM-DD bounds; omit for no limit. */
  from?: string;
  to?: string;
  currency: string;
  /** 'all' = everything the household spent; 'mine' = only my share of each expense. */
  scope: 'all' | 'mine';
};

export type Slice = { key: string; cents: number };
export type ItemTotal = { name: string; cents: number; count: number };

export type Report = {
  totalCents: number;
  byCategory: Slice[];
  byMonth: Slice[];
  byShop: Slice[];
  items: ItemTotal[];
  /** Share of the total (0–1) that has receipt rows behind it. */
  itemizedShare: number;
  expenseCount: number;
};

const sortDesc = (m: Map<string, number>): Slice[] =>
  [...m.entries()].map(([key, cents]) => ({ key, cents })).sort((a, b) => b.cents - a.cents);
const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

/** Currencies that appear in spending (not payments), biggest first, so the screen can pick one. */
export function spendCurrencies(expenses: Expense[]): string[] {
  const m = new Map<string, number>();
  for (const e of expenses) if (!e.is_settlement) add(m, e.currency, Math.round(e.amount * 100));
  return sortDesc(m).map((s) => s.key);
}

export function buildReport(expenses: Expense[], o: ReportOptions): Report {
  const cat = new Map<string, number>();
  const month = new Map<string, number>();
  const shop = new Map<string, number>();
  const items = new Map<string, ItemTotal>();
  let total = 0;
  let itemized = 0;
  let count = 0;

  for (const e of expenses) {
    if (e.is_settlement || e.currency !== o.currency) continue;
    if ((o.from && e.spent_on < o.from) || (o.to && e.spent_on > o.to)) continue;
    const full = Math.round(e.amount * 100);
    if (full <= 0) continue;
    let factor = 1;
    if (o.scope === 'mine') {
      const mine = e.expense_splits.find((s) => s.phone === o.me);
      if (!mine) continue;
      factor = Math.round(mine.share * 100) / full;
    }
    const part = (c: number) => Math.round(c * factor);
    const mineTotal = part(full);
    if (mineTotal === 0) continue;
    count++;
    total += mineTotal;
    add(month, e.spent_on.slice(0, 7), mineTotal);
    add(shop, e.description.trim().toLowerCase(), mineTotal);

    const rows = e.expense_items ?? [];
    if (rows.length) {
      let used = 0;
      for (const r of rows) {
        const c = part(Math.round(r.amount * 100));
        used += c;
        add(cat, r.category || 'general', c);
        const k = r.name.trim().toLowerCase();
        const cur = items.get(k) ?? { name: r.name.trim(), cents: 0, count: 0 };
        cur.cents += c;
        cur.count += 1;
        items.set(k, cur);
      }
      // Anything the rows don't explain (a misread row, a tip) stays under the expense's own category.
      const rest = mineTotal - used;
      if (rest !== 0) add(cat, e.category || 'general', rest);
      itemized += Math.min(mineTotal, used);
    } else {
      add(cat, e.category || 'general', mineTotal);
    }
  }

  return {
    totalCents: total,
    byCategory: sortDesc(cat).filter((s) => s.cents !== 0),
    byMonth: [...month.entries()].map(([key, cents]) => ({ key, cents })).sort((a, b) => a.key.localeCompare(b.key)),
    byShop: sortDesc(shop),
    items: [...items.values()].sort((a, b) => b.cents - a.cents),
    itemizedShare: total > 0 ? Math.max(0, Math.min(1, itemized / total)) : 0,
    expenseCount: count,
  };
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export type Period = 'month' | 'last' | '3m' | 'year' | 'all';
export function periodRange(p: Period, now = new Date()): { from?: string; to?: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (p === 'month') return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
  if (p === 'last') return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (p === '3m') return { from: iso(new Date(y, m - 2, 1)), to: iso(new Date(y, m + 1, 0)) };
  if (p === 'year') return { from: `${y}-01-01`, to: `${y}-12-31` };
  return {};
}
