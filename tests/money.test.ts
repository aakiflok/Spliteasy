/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { directDebts, groupTransfers, myTotals, netByPhone, pairwise, simplify, type Expense } from '../src/lib/balances';
import { toE164 } from '../src/lib/phone';
import { computeSplits, distribute } from '../src/lib/split';

const A = '+14165550001';
const B = '+14165550002';
const C = '+919876543210';

const exp = (paid_by: string, amount: number, splits: [string, number][], currency = 'CAD'): Expense => ({
  id: Math.random().toString(36),
  group_id: 'g',
  description: 'x',
  amount,
  currency,
  paid_by,
  split_type: 'exact',
  category: 'general',
  is_settlement: false,
  spent_on: '2026-11-27',
  notes: null,
  created_by: null,
  created_at: '2026-11-27T00:00:00Z',
  expense_splits: splits.map(([phone, share]) => ({ phone, share })),
});

test('distribute always sums to the total', () => {
  for (const total of [1, 100, 1000, 9999, 12345]) {
    for (const w of [[1, 1, 1], [1, 2], [3, 3, 3, 1], [33.3, 33.3, 33.4]]) {
      assert.equal(distribute(total, w).reduce((a, b) => a + b, 0), total);
    }
  }
});

test('equal split of $100 three ways', () => {
  const r = computeSplits(10000, [A, B, C], 'equal');
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.splits.map((s) => s.cents), [3334, 3333, 3333]);
});

test('exact split must match total', () => {
  assert.equal(computeSplits(5000, [A, B], 'exact', { [A]: '20', [B]: '20' }).ok, false);
  const r = computeSplits(5000, [A, B], 'exact', { [A]: '20', [B]: '30' });
  assert.ok(r.ok);
});

test('percent split needs 100%', () => {
  assert.equal(computeSplits(1000, [A, B], 'percent', { [A]: '50', [B]: '40' }).ok, false);
  const r = computeSplits(1000, [A, B], 'percent', { [A]: '70', [B]: '30' });
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.splits.map((s) => s.cents), [700, 300]);
});

test('shares split', () => {
  const r = computeSplits(9000, [A, B, C], 'shares', { [A]: '2', [B]: '1', [C]: '0' });
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.splits, [{ phone: A, cents: 6000 }, { phone: B, cents: 3000 }]);
});

test('pairwise and net balances', () => {
  // A paid 90 split 3 ways; B paid 30 split with A.
  const list = [exp(A, 90, [[A, 30], [B, 30], [C, 30]]), exp(B, 30, [[A, 15], [B, 15]])];
  const pw = pairwise(A, list);
  assert.deepEqual(pw[B], { CAD: 1500 }); // B owes A 30 - 15
  assert.deepEqual(pw[C], { CAD: 3000 });
  const net = netByPhone(list);
  assert.deepEqual(net[A], { CAD: 4500 });
  assert.deepEqual(net[B], { CAD: -1500 });
  assert.deepEqual(net[C], { CAD: -3000 });
});

test('simplify settles everyone with minimal transfers', () => {
  // A→B 10, B→C 10 should collapse to A→C 10
  const list = [exp(B, 10, [[A, 10]]), exp(C, 10, [[B, 10]])];
  const t = simplify(netByPhone(list));
  assert.deepEqual(t, [{ from: A, to: C, cents: 1000, currency: 'CAD' }]);
});

test('settlement zeroes the balance', () => {
  const list = [exp(A, 40, [[A, 20], [B, 20]]), { ...exp(B, 20, [[A, 20]]), is_settlement: true }];
  assert.deepEqual(pairwise(A, list)[B] ?? {}, {});
});

test('multi-currency kept separate', () => {
  const list = [exp(A, 20, [[B, 20]], 'CAD'), exp(B, 500, [[A, 500]], 'INR')];
  assert.deepEqual(pairwise(A, list)[B], { CAD: 2000, INR: -50000 });
});

test('phone normalisation', () => {
  assert.equal(toE164('(416) 555-1234', 'CA'), '+14165551234');
  assert.equal(toE164('+91 98765 43210', 'CA'), '+919876543210');
  assert.equal(toE164('0091 98765 43210', 'CA'), '+919876543210');
  assert.equal(toE164('12', 'CA'), null);
});

test('direct debts keep each pair separate and cancel opposites', () => {
  // A owes B 10, B owes C 10: without simplifying, A still pays B and B pays C.
  const list = [exp(B, 10, [[A, 10]]), exp(C, 10, [[B, 10]])];
  const t = directDebts(list);
  assert.equal(t.length, 2);
  assert.ok(t.some((x) => x.from === A && x.to === B && x.cents === 1000));
  assert.ok(t.some((x) => x.from === B && x.to === C && x.cents === 1000));
  // opposite debts between the same pair net off
  const both = [exp(B, 30, [[A, 30]]), exp(A, 10, [[B, 10]])];
  assert.deepEqual(directDebts(both), [{ from: A, to: B, cents: 2000, currency: 'CAD' }]);
});

test('groupTransfers follows the simplify setting', () => {
  const list = [exp(B, 10, [[A, 10]]), exp(C, 10, [[B, 10]])];
  assert.equal(groupTransfers(list, true).length, 1);
  assert.equal(groupTransfers(list, false).length, 2);
});

test('overall totals follow each group simplify setting', () => {
  // A paid for B and C; B paid for A. Pairwise A is owed by C (20) and B (10) minus B's own 5 = mixed per person.
  const list = [exp(A, 30, [[B, 15], [C, 15]]), exp(B, 20, [[A, 10], [C, 10]]), exp(C, 10, [[A, 10]])];
  const g = (simplify_debts: boolean) => [{ id: 'g', name: 'G', kind: 'home' as const, currency: 'CAD', simplify_debts, created_by: null, created_at: '', group_members: [] }];
  // A is net +30 -10 -10 = +10 owed overall; simplified shows only the net, never owed+owe.
  const on = myTotals(A, g(true), list);
  assert.deepEqual(on.owed, { CAD: 1000 });
  assert.deepEqual(on.owe, {});
  // direct mode keeps each person's own debt: owed by B 5 net, owed by C 15, but A owes C 10 -> net per pair
  const off = myTotals(A, g(false), list);
  assert.equal((off.owed.CAD ?? 0) + (off.owe.CAD ?? 0), 1000);
});
