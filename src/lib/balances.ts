import { addMulti, type Multi } from './money';

export type Split = { phone: string; share: number };
export type Expense = {
  id: string;
  group_id: string | null;
  description: string;
  amount: number;
  currency: string;
  paid_by: string;
  split_type: 'equal' | 'exact' | 'percent' | 'shares';
  category: string;
  is_settlement: boolean;
  spent_on: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  expense_splits: Split[];
};
export type Member = { group_id: string; phone: string; name: string };
export type Group = {
  id: string;
  name: string;
  kind: 'trip' | 'home' | 'couple' | 'other';
  currency: string;
  created_by: string | null;
  created_at: string;
  group_members: Member[];
};

const c = (n: number) => Math.round(Number(n) * 100);

/** Net position of every phone across the given expenses (positive = is owed). */
export function netByPhone(expenses: Expense[]): Record<string, Multi> {
  const out: Record<string, Multi> = {};
  for (const e of expenses) {
    (out[e.paid_by] ??= {});
    addMulti(out[e.paid_by], e.currency, c(e.amount));
    for (const s of e.expense_splits) {
      (out[s.phone] ??= {});
      addMulti(out[s.phone], e.currency, -c(s.share));
    }
  }
  return out;
}

/** Direct balance between `me` and each other person. Positive = they owe me. */
export function pairwise(me: string, expenses: Expense[]): Record<string, Multi> {
  const out: Record<string, Multi> = {};
  for (const e of expenses) {
    if (e.paid_by === me) {
      for (const s of e.expense_splits) {
        if (s.phone === me) continue;
        addMulti((out[s.phone] ??= {}), e.currency, c(s.share));
      }
    } else {
      const mine = e.expense_splits.find((s) => s.phone === me);
      if (mine) addMulti((out[e.paid_by] ??= {}), e.currency, -c(mine.share));
    }
  }
  return out;
}

export type Transfer = { from: string; to: string; cents: number; currency: string };

/** Greedy debt simplification: fewest transfers that settle everyone, per currency. */
export function simplify(net: Record<string, Multi>): Transfer[] {
  const currencies = new Set(Object.values(net).flatMap((m) => Object.keys(m)));
  const out: Transfer[] = [];
  for (const cur of currencies) {
    const debtors: [string, number][] = [];
    const creditors: [string, number][] = [];
    for (const [p, m] of Object.entries(net)) {
      const v = m[cur] ?? 0;
      if (v <= -1) debtors.push([p, -v]);
      else if (v >= 1) creditors.push([p, v]);
    }
    debtors.sort((a, b) => b[1] - a[1]);
    creditors.sort((a, b) => b[1] - a[1]);
    let i = 0;
    let j = 0;
    while (i < debtors.length && j < creditors.length) {
      const amt = Math.min(debtors[i][1], creditors[j][1]);
      out.push({ from: debtors[i][0], to: creditors[j][0], cents: amt, currency: cur });
      debtors[i][1] -= amt;
      creditors[j][1] -= amt;
      if (debtors[i][1] < 1) i++;
      if (creditors[j][1] < 1) j++;
    }
  }
  return out;
}

/** What an expense means for `me`: positive = I lent, negative = I borrowed. */
export function myImpact(e: Expense, me: string): { paid: number; share: number; net: number } {
  const paid = e.paid_by === me ? c(e.amount) : 0;
  const share = c(e.expense_splits.find((s) => s.phone === me)?.share ?? 0);
  return { paid, share, net: paid - share };
}

export function involves(e: Expense, phone: string) {
  return e.paid_by === phone || e.expense_splits.some((s) => s.phone === phone);
}
