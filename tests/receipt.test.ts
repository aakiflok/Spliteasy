/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toFormFields } from '../src/lib/receiptFields';

const today = new Date('2026-12-19T12:00:00');
const CUR = ['CAD', 'USD', 'INR'];

test('a clean scan fills every field', () => {
  const f = toFormFields({ merchant: ' No Frills ', date: '2026-12-17', total: 32.1, currency: 'cad', category: 'groceries' }, CUR, today);
  assert.deepEqual(f, { description: 'No Frills', amount: '32.10', currency: 'CAD', category: 'groceries', spentOn: '2026-12-17' });
});

test('unreadable or odd values are left out, not guessed', () => {
  const f = toFormFields({ merchant: '', date: '17/12/2026', total: 0, currency: 'XYZ', category: 'weird' }, CUR, today);
  assert.deepEqual(f, {});
});

test('future or very old dates are ignored', () => {
  assert.equal(toFormFields({ date: '2027-03-01' }, CUR, today).spentOn, undefined);
  assert.equal(toFormFields({ date: '2019-03-01' }, CUR, today).spentOn, undefined);
  assert.equal(toFormFields({ date: '2026-12-20' }, CUR, today).spentOn, '2026-12-20'); // up to tomorrow (time zones)
});

test('absurd totals are ignored', () => {
  assert.equal(toFormFields({ total: 5_000_000 }, CUR, today).amount, undefined);
  assert.equal(toFormFields({ total: Number.NaN }, CUR, today).amount, undefined);
});
