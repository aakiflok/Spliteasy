/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Expense } from '../src/lib/balances';
import { buildReport, periodRange, spendCurrencies } from '../src/lib/reports';

const ex = (o: Partial<Expense> & { id: string; amount: number }): Expense => ({
  group_id: 'g', description: 'Shop', currency: 'CAD', paid_by: '+1', split_type: 'equal', category: 'general',
  is_settlement: false, spent_on: '2026-12-05', notes: null, created_by: null, created_at: '', expense_splits: [], ...o,
});
const half = (a: number) => [{ phone: 'me', share: a / 2 }, { phone: 'you', share: a / 2 }];

test('itemised expenses are split across item categories; the rest stays under the expense category', () => {
  const e = ex({
    id: '1', amount: 20, category: 'groceries', expense_splits: half(20),
    expense_items: [
      { id: 'a', position: 1, name: 'Milk', amount: 5, category: 'groceries' },
      { id: 'b', position: 2, name: 'Soap', amount: 7, category: 'shopping' },
    ],
  });
  const r = buildReport([e], { me: 'me', currency: 'CAD', scope: 'all' });
  assert.equal(r.totalCents, 2000);
  assert.deepEqual(Object.fromEntries(r.byCategory.map((s) => [s.key, s.cents])), { groceries: 1300, shopping: 700 });
  assert.equal(r.items[0].name, 'Soap');
  assert.ok(Math.abs(r.itemizedShare - 0.6) < 1e-9);
});

test('my share scales items; settlements and other currencies are ignored; periods filter', () => {
  const a = ex({ id: '1', amount: 20, category: 'food', expense_splits: [{ phone: 'me', share: 5 }, { phone: 'you', share: 15 }] });
  const pay = ex({ id: '2', amount: 50, is_settlement: true, expense_splits: half(50) });
  const usd = ex({ id: '3', amount: 9, currency: 'USD', expense_splits: half(9) });
  const old = ex({ id: '4', amount: 10, spent_on: '2026-10-01', expense_splits: half(10) });
  const mine = buildReport([a, pay, usd, old], { me: 'me', currency: 'CAD', scope: 'mine', ...periodRange('month', new Date(2026, 11, 19)) });
  assert.equal(mine.totalCents, 500);
  assert.deepEqual(spendCurrencies([a, pay, usd]), ['CAD', 'USD']);
});
