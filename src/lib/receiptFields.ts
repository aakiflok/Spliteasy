import { CATEGORIES } from '../theme';

/** What the scan-receipt function returns for one photo (see supabase/functions/scan-receipt). */
export type ScannedReceipt = {
  is_receipt: boolean;
  merchant: string;
  date: string;
  total: number;
  currency: string;
  category: string;
  /** Every row of the receipt (name + price), if they could be read. */
  items?: ReceiptItem[];
};

export type ReceiptItem = { name: string; cents: number; category: string };

/** Cleaned-up values ready to drop into the Add expense form; anything unreadable is left undefined. */
export type ReceiptFields = {
  description?: string;
  amount?: string;
  currency?: string;
  category?: string;
  spentOn?: string;
  items?: ReceiptItem[];
};

/** Validates what the model returned so a wrong or odd value never lands in the form. */
export function toFormFields(r: Partial<ScannedReceipt>, allowedCurrencies: readonly string[], today = new Date()): ReceiptFields {
  const out: ReceiptFields = {};
  const merchant = typeof r.merchant === 'string' ? r.merchant.trim() : '';
  if (merchant) out.description = merchant.slice(0, 80);
  if (typeof r.total === 'number' && Number.isFinite(r.total) && r.total > 0 && r.total < 1_000_000) out.amount = r.total.toFixed(2);
  const cur = typeof r.currency === 'string' ? r.currency.trim().toUpperCase() : '';
  if (allowedCurrencies.includes(cur)) out.currency = cur;
  if (typeof r.category === 'string' && CATEGORIES.some((c) => c.key === r.category)) out.category = r.category;
  if (typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) {
    const d = new Date(r.date + 'T12:00:00');
    const tomorrow = new Date(today.getTime() + 864e5);
    if (!Number.isNaN(d.getTime()) && d <= tomorrow && d.getFullYear() >= today.getFullYear() - 2) out.spentOn = r.date;
  }
  if (Array.isArray(r.items)) {
    const items = r.items
      .filter((i) => i && typeof i.name === 'string' && Number.isFinite(i.cents) && Math.abs(i.cents) < 100_000_000 && i.cents !== 0)
      .slice(0, 200)
      .map((i) => ({
        name: i.name.trim().slice(0, 120) || 'Item',
        cents: Math.round(i.cents),
        category: CATEGORIES.some((c) => c.key === i.category) ? i.category : 'general',
      }));
    if (items.length) out.items = items;
  }
  return out;
}
