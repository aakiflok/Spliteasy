import type { ReceiptItem, ScannedReceipt } from './receiptFields';

/**
 * Turns the raw text read from a receipt photo into the fields for an expense.
 * Receipts are messy, so every guess is checked later (receiptFields.toFormFields) and shown to the user to confirm.
 */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const AMOUNT = /(?<![\d.,])(\d{1,3}(?:[.,\s]\d{3})+[.,]\d{2}|\d+[.,]\d{2})(?![\d])/g;

/** "1,234.56" "1.234,56" "32,14" "32.14" -> 1234.56 / 1234.56 / 32.14 / 32.14 */
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/\s/g, '');
  const m = s.match(/^(.*)[.,](\d{2})$/);
  if (!m) return null;
  const whole = m[1].replace(/[.,]/g, '');
  if (!/^\d+$/.test(whole)) return null;
  return Number(`${whole}.${m[2]}`);
}

function amountsIn(line: string): number[] {
  return [...line.matchAll(AMOUNT)].map((m) => parseAmount(m[1])).filter((n): n is number => n !== null && n > 0);
}

const NOT_A_TOTAL = /sub\s*-?\s*total|total\s*(tax|taxes|savings|saved|discount|items?|qty|points)|tax\s*total|items?\s*total|you\s*saved|savings/i;
const TENDER = /\b(cash|change|tendered|tender|rounding)\b/i;

/** The amount the person actually paid. */
export function findTotal(lines: string[]): number | null {
  let best: { rank: number; at: number; value: number } | null = null;
  lines.forEach((line, i) => {
    if (NOT_A_TOTAL.test(line) || TENDER.test(line)) return;
    let rank = 0;
    if (/grand\s*total|total\s*due|amount\s*due|balance\s*due|total\s*payable|net\s*total|bill\s*total|total\s*amount/i.test(line)) rank = 3;
    else if (/\btotal\b/i.test(line)) rank = 2;
    else if (/\b(amount|total)\s*paid\b|\byou\s*paid\b/i.test(line)) rank = 1;
    if (!rank) return;
    // the amount is on this line, or alone on the next one (columns are often read separately)
    const nums = amountsIn(line);
    const next = nums.length ? nums : amountsIn(lines[i + 1] ?? '');
    if (!next.length) return;
    const value = next[next.length - 1];
    if (!best || rank > best.rank || (rank === best.rank && i >= best.at)) best = { rank, at: i, value };
  });
  if (best) return (best as { value: number }).value;
  // No "total" word found: fall back to the largest amount, ignoring cash/change lines.
  const all = lines.filter((l) => !TENDER.test(l) && !NOT_A_TOTAL.test(l)).flatMap(amountsIn);
  return all.length ? Math.max(...all) : null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const valid = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100;
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const fullYear = (y: number) => (y < 100 ? 2000 + y : y);

/** Finds the purchase date. `dayFirst` decides 03/04/2026 (true = 3 April, false = March 4). */
export function findDate(text: string, dayFirst = false): string | null {
  let m = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m && valid(+m[1], +m[2], +m[3])) return iso(+m[1], +m[2], +m[3]);

  m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/);
  if (m) {
    const a = +m[1], b = +m[2], y = fullYear(+m[3]);
    let day = dayFirst ? a : b;
    let mon = dayFirst ? b : a;
    if (mon > 12 && day <= 12) [day, mon] = [mon, day]; // only one reading is possible
    if (valid(y, mon, day)) return iso(y, mon, day);
  }

  const name = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
  m = text.match(new RegExp(`\\b${name}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'i'));
  if (m) {
    const mon = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    if (valid(+m[3], mon, +m[2])) return iso(+m[3], mon, +m[2]);
  }
  m = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+${name}[\\s,-]+(\\d{4})\\b`, 'i'));
  if (m) {
    const mon = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
    if (valid(+m[3], mon, +m[1])) return iso(+m[3], mon, +m[1]);
  }
  return null;
}

const SKIP_NAME = /receipt|invoice|tax|gst|hst|vat|www\.|http|tel\b|phone|thank|welcome|store\s*#|cashier|order\s*#|table|^\W*\d/i;

export function findMerchant(lines: string[]): string {
  for (const raw of lines.slice(0, 8)) {
    const line = raw.replace(/[^A-Za-z0-9&'’.,\- ]/g, ' ').replace(/\s+/g, ' ').trim();
    const letters = (line.match(/[A-Za-z]/g) ?? []).length;
    if (line.length < 3 || line.length > 40 || letters < 3 || letters / line.length < 0.6) continue;
    if (SKIP_NAME.test(line) || /\d{3}[-.\s]\d{3,4}/.test(line)) continue;
    const upper = (line.match(/[A-Z]/g) ?? []).length;
    return upper / letters > 0.8 ? line.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : line;
  }
  return '';
}

const CATEGORY_WORDS: [string, RegExp][] = [
  ['groceries', /grocer|supermarket|no frills|nofrills|freshco|loblaw|sobeys|metro\b|walmart supercentre|costco|food basics|farm boy|t&t|bombay|halal|mart\b|kirana|bazaar|market/i],
  ['food', /restaurant|cafe|café|coffee|pizza|sushi|burger|grill|kitchen|diner|bistro|bakery|tim hortons|mcdonald|starbucks|subway|kfc|dine|eatery|bar\b|pub\b/i],
  ['transport', /uber|lyft|taxi|ttc|presto|parking|petro|esso|shell\b|gas station|fuel|petrol/i],
  ['utilities', /hydro|electric|water\s*bill|wifi|internet|rogers|bell\b|telus|fido|enbridge|utility|utilities|broadband/i],
  ['fun', /cinema|cineplex|movie|theatre|theater|tickets?|concert|bowling|arcade/i],
  ['shopping', /home depot|homedepot|canadian tire|ikea|dollarama|shoppers|best buy|amazon|winners|pharmacy|rona|hardware|walmart/i],
];

export function guessCategory(text: string): string {
  for (const [cat, re] of CATEGORY_WORDS) if (re.test(text)) return cat;
  return 'general';
}

function guessCurrency(text: string): string {
  if (/₹|\brs\.?\s*\d|\binr\b/i.test(text)) return 'INR';
  if (/£|\bgbp\b/i.test(text)) return 'GBP';
  if (/€|\beur\b/i.test(text)) return 'EUR';
  if (/\baed\b|dirham/i.test(text)) return 'AED';
  if (/\bcad\b/i.test(text)) return 'CAD';
  if (/\busd\b/i.test(text)) return 'USD';
  return ''; // "$" alone could be CAD, USD, AUD...: keep whatever the form already has
}

const DAY_FIRST_CURRENCIES = ['INR', 'GBP', 'EUR', 'AED', 'AUD', 'SGD', 'PKR', 'BDT', 'SAR'];

const TOTAL_LINE = /\b(sub\s*-?\s*total|total|amount\s*due|balance\s*due|grand\s*total)\b/i;
const TAX_LINE = /\b(hst|gst|pst|qst|vat|sales\s*tax|tax)\b/i;
const NOISE_LINE = /\b(visa|master\s*card|mastercard|amex|debit|credit|interac|card|cash|change|tender(ed)?|approval|auth(orization)?|ref(erence)?|trans(action)?|terminal|cashier|clerk|server|table|invoice|receipt|phone|tel|store\s*#?|thank|survey|points?|member|balance|rounding|tip|gratuity)\b/i;
const DISCOUNT_LINE = /\b(discount|coupon|promo|savings?|offer|reduction|member\s*price)\b/i;
const QTY_ONLY = /^\s*\(?\d+(?:[.,]\d+)?\s*(?:@|x|×|kg|lb|lbs|g|ea|each|\/)/i;

/** Reads "NAME ........ 4.99" rows from the part of the receipt above the total. */
export function parseReceiptItems(lines: string[], fallbackCategory = 'general'): ReceiptItem[] {
  const stop = lines.findIndex((l) => /\b(sub\s*-?\s*total|total|amount\s*due|grand\s*total)\b/i.test(l) && amountsIn(l).length > 0 && !NOT_A_TOTAL_ITEMS.test(l));
  const body = stop > 0 ? lines.slice(0, stop) : lines;
  const grand = lines.findIndex((l) => /\b(total|amount\s*due|grand\s*total)\b/i.test(l) && !/sub\s*-?\s*total/i.test(l) && !NOT_A_TOTAL_ITEMS.test(l) && amountsIn(l).length > 0);
  const taxZone = grand > 0 ? lines.slice(0, grand) : body;
  const items: ReceiptItem[] = [];
  let taxCents = 0;
  for (const raw of taxZone) {
    if (!TAX_LINE.test(raw)) continue;
    const nums = [...raw.matchAll(AMOUNT)];
    const v = nums.length ? parseAmount(nums[nums.length - 1][1]) : null;
    if (v && v > 0 && !/\bsales\b.*\bitem/i.test(raw)) taxCents += Math.round(v * 100);
  }
  for (const raw of body) {
    const line = raw.replace(/[|_]+/g, ' ').trim();
    const nums = [...line.matchAll(AMOUNT)];
    if (!nums.length) continue;
    const last = nums[nums.length - 1];
    const value = parseAmount(last[1]);
    if (value === null || value <= 0) continue;
    const before = line.slice(0, last.index).trim();
    const after = line.slice(last.index! + last[0].length).trim();
    const negative = /^-/.test(after) || /-\s*$/.test(before) || /\bCR\b/i.test(after) || DISCOUNT_LINE.test(before);
    const cents = Math.round(value * 100) * (negative ? -1 : 1);
    if (TAX_LINE.test(before)) continue;
    if (NOISE_LINE.test(before) || TOTAL_LINE.test(before) || QTY_ONLY.test(before)) continue;
    const name = before
      .replace(/^\s*\d{4,}\s+/, '') // product code
      .replace(/[$€£₹]/g, '')
      .replace(/\s+\d+(?:[.,]\d+)?\s*(?:@|x|×)\s*[\d.,]*\s*$/i, '') // trailing "2 @ 3.49"
      .replace(/[\s.\-:*]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if ((name.match(/[A-Za-z\u00C0-\u024F]/g) ?? []).length < 2) continue;
    if (/\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(name)) continue; // a date line
    const title = name === name.toUpperCase() ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : name;
    const cat = guessCategory(name);
    items.push({ name: title.slice(0, 120), cents, category: cat === 'general' ? fallbackCategory : cat });
  }
  if (items.length && taxCents > 0) items.push({ name: 'Tax', cents: taxCents, category: 'general' });
  return items;
}
const NOT_A_TOTAL_ITEMS = /total\s*(tax|taxes|savings|saved|discount|items?|qty|points)|tax\s*total|items?\s*total|you\s*saved/i;

export function parseReceiptText(text: string, formCurrency = 'CAD'): ScannedReceipt {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const currency = guessCurrency(text);
  const dayFirst = DAY_FIRST_CURRENCIES.includes(currency || formCurrency);
  const total = findTotal(lines);
  const merchant = findMerchant(lines);
  const date = findDate(text, dayFirst) ?? '';
  const category = guessCategory(text);
  const items = parseReceiptItems(lines, category);
  return {
    is_receipt: total !== null || merchant !== '',
    merchant,
    date,
    total: total ?? 0,
    currency,
    category,
    items,
  };
}
