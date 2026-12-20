/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findDate, findTotal, parseAmount, parseReceiptItems, parseReceiptText } from '../src/lib/receiptText';

test('amounts in different formats', () => {
  assert.equal(parseAmount('32.14'), 32.14);
  assert.equal(parseAmount('32,14'), 32.14);
  assert.equal(parseAmount('1,234.56'), 1234.56);
  assert.equal(parseAmount('1.234,56'), 1234.56);
  assert.equal(parseAmount('1 234.56'), 1234.56);
});

const GROCERY = `NO FRILLS
Store #1234  416-555-0192
123 Main St Toronto ON
2026-12-17 18:42
MILK 2L                 4.99
BREAD                   3.14
CHICKEN                18.20
SUBTOTAL               26.33
HST 13%                 3.42
TOTAL                  29.75
VISA DEBIT             29.75
THANK YOU`;

test('grocery receipt: merchant, total (not subtotal), date, category', () => {
  const r = parseReceiptText(GROCERY);
  assert.equal(r.merchant, 'No Frills');
  assert.equal(r.total, 29.75);
  assert.equal(r.date, '2026-12-17');
  assert.equal(r.category, 'groceries');
  assert.equal(r.is_receipt, true);
});

test('restaurant bill: grand total beats subtotal and tip suggestions, month-name date', () => {
  const r = parseReceiptText(`Pai Northern Thai Kitchen
Dec 15, 2026  7:31 PM
Pad Thai 19.00
Spring rolls 9.50
Subtotal 28.50
HST 3.71
Tip 5.00
Grand Total $37.21
Suggested tip 18%: 5.13`);
  assert.equal(r.merchant, 'Pai Northern Thai Kitchen');
  assert.equal(r.total, 37.21);
  assert.equal(r.date, '2026-12-15');
  assert.equal(r.category, 'food');
});

test('Indian bill: rupees, day-first dates, total on the next line', () => {
  const r = parseReceiptText(`BOMBAY GROCERS
Date: 05/11/2026
Rice 5kg ₹ 640.00
Total
₹ 1,240.50
Cash 1,500.00
Change 259.50`, 'INR');
  assert.equal(r.currency, 'INR');
  assert.equal(r.total, 1240.5);
  assert.equal(r.date, '2026-11-05');
});

test('ambiguous slash dates follow the currency; impossible readings are swapped', () => {
  assert.equal(findDate('03/04/2026', false), '2026-03-04');
  assert.equal(findDate('03/04/2026', true), '2026-04-03');
  assert.equal(findDate('25/12/2026', false), '2026-12-25');
  assert.equal(findDate('12/25/26', true), '2026-12-25');
  assert.equal(findDate('17 Dec 2026', false), '2026-12-17');
});

test('no total word: falls back to the biggest amount but ignores cash and change', () => {
  assert.equal(findTotal(['Coffee 3.50', 'Muffin 4.25', 'Cash 20.00', 'Change 12.25']), 4.25);
});

test('junk text is not treated as a receipt', () => {
  const r = parseReceiptText('hello there\n\n');
  assert.equal(r.total, 0);
});

test('reads item rows, discounts and tax so they add up to the total', () => {
  const lines = ['COSTCO', '1234567 KIRKLAND MILK 2L   6.99 A', ' 2 @ 3.49', '7654321 BREAD  3.49', 'COUPON SAVINGS   1.00-', 'SUBTOTAL  9.48', 'HST 13%   1.23', 'TOTAL  10.71', 'VISA  10.71'];
  const items = parseReceiptItems(lines);
  assert.deepEqual(items.map((i) => i.cents), [699, 349, -100, 123]);
  assert.equal(items.reduce((a, i) => a + i.cents, 0), 1071);
  assert.equal(items.at(-1)?.name, 'Tax');
});

test('a payment line is not counted as an item, and weighed produce keeps its name', () => {
  const bulk = parseReceiptText(['Bulk Barn 618', 'Date: 12/20/2026', 'COCONUT UNSWEET SHRED   $6.63 D', '0.445 kg @ $14.89 /kg', 'Sub-Total:   $6.63', 'Total Amount:   $6.63', 'MCARD  $6.63', 'Total Tendered:   $6.63'].join('\n'));
  assert.equal(bulk.total, 6.63);
  assert.deepEqual(bulk.items?.map((i) => i.cents), [663]);

  const nf = parseReceiptText(['NOFRILLS', '4011 BANANA', '1.155 kg @ $1.52/kg  MRJ 1.76', "(2)06476734305 LG WHT EGGS 18'S MRJ 13.96", '2 @ $6.98', '06680010145 NLSN MILK 6% MRJ 8.99', 'TOTAL 24.71'].join('\n'));
  assert.deepEqual(nf.items?.map((i) => [i.name, i.cents]), [['Banana', 176], ["Lg Wht Eggs 18'S", 1396], ['Nlsn Milk 6%', 899]]);
});
