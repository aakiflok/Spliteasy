import { addMulti, type Multi } from './money';

export type Split = { phone: string; share: number };
export type ExpenseItem = { id: string; position: number; name: string; amount: number; category: string };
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
  /** Receipt rows, when entered. Sorted by position. */
  expense_items?: ExpenseItem[];
};
export type Member = { group_id: string; phone: string; name: string };
export type Group = {
  id: string;
  name: string;
  kind: 'trip' | 'home' | 'couple' | 'other';
  currency: string;
  /** When true the group suggests the fewest possible payments; when false, each person pays whoever they owe. */
  simplify_debts: boolean;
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

/** Who owes whom directly: each pair's debts cancel out, but nobody is routed through a third person. */
export function directDebts(expenses: Expense[]): Transfer[] {
  const owed = new Map<string, number>(); // key "from|to|currency" -> cents `from` owes `to`
  for (const e of expenses) {
    for (const s of e.expense_splits) {
      if (s.phone === e.paid_by) continue;
      const k = `${s.phone}|${e.paid_by}|${e.currency}`;
      owed.set(k, (owed.get(k) ?? 0) + c(s.share));
    }
  }
  const out: Transfer[] = [];
  for (const [k, cents] of owed) {
    const [from, to, currency] = k.split('|');
    const back = owed.get(`${to}|${from}|${currency}`) ?? 0;
    // only emit the larger direction of each pair, once
    if (cents > back) out.push({ from, to, cents: cents - back, currency });
  }
  return out.sort((a, b) => b.cents - a.cents);
}

/** Suggested payments for a group, honouring its "Simplify group debts" setting. */
export function groupTransfers(expenses: Expense[], simplifyOn: boolean): Transfer[] {
  return simplifyOn ? simplify(netByPhone(expenses)) : directDebts(expenses);
}

/**
 * What I am owed / owe overall, the way the app suggests settling:
 * each group follows its own "Simplify group debts" setting, and expenses outside groups are person-to-person.
 */
export function myTotals(me: string, groups: Group[], expenses: Expense[]): { owed: Multi; owe: Multi } {
  const owed: Multi = {};
  const owe: Multi = {};
  const inGroup = new Set(groups.map((g) => g.id));
  for (const g of groups) {
    for (const t of groupTransfers(expenses.filter((e) => e.group_id === g.id), g.simplify_debts ?? true)) {
      if (t.to === me) addMulti(owed, t.currency, t.cents);
      else if (t.from === me) addMulti(owe, t.currency, -t.cents);
    }
  }
  const loose = expenses.filter((e) => !e.group_id || !inGroup.has(e.group_id));
  for (const per of Object.values(pairwise(me, loose))) {
    for (const [cur, v] of Object.entries(per)) addMulti(v > 0 ? owed : owe, cur, v);
  }
  return { owed, owe };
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
