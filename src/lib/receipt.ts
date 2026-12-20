import * as ImagePicker from 'expo-image-picker';
import { ocrSupported, readReceiptText } from './ocr';
import type { ScannedReceipt } from './receiptFields';
import { parseReceiptText } from './receiptText';

export { toFormFields, type ReceiptFields, type ScannedReceipt } from './receiptFields';

/** Receipt scanning reads the photo in the browser, so it is only offered on the website. */
export const canScanReceipts = ocrSupported;

/** Opens the camera or photo library. The photo is only held in memory while it is read; it is never saved or uploaded. */
export async function pickReceiptPhoto(source: 'camera' | 'library'): Promise<{ uri: string } | { error: string } | null> {
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false, cameraType: ImagePicker.CameraType.back };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled) return null;
  const uri = res.assets[0]?.uri;
  return uri ? { uri } : { error: 'Couldn’t open that photo.' };
}

/** How trustworthy a reading looks: rows that add up to the total beat rows that don't, then more rows beat fewer. */
export function readingScore(r: ScannedReceipt): number {
  const items = r.items ?? [];
  if (!items.length) return 0;
  const sum = items.reduce((a, i) => a + i.cents, 0);
  const consistent = r.total > 0 && Math.abs(sum - Math.round(r.total * 100)) <= 1;
  return (consistent ? 1000 : 0) + items.length;
}

export async function scanReceipt(
  uri: string,
  formCurrency: string,
  onProgress?: (fraction: number, label: string) => void,
): Promise<{ receipt?: ScannedReceipt; error?: string }> {
  try {
    // Fast pass first: flat, clear receipts are done in a second or two.
    const quick = parseReceiptText(await readReceiptText(uri, onProgress, 'simple'), formCurrency);
    if (readingScore(quick) >= 1000) return { receipt: quick };
    // Otherwise take the slower, more careful pass and keep whichever reading looks better.
    const deep = parseReceiptText(await readReceiptText(uri, onProgress, 'deep'), formCurrency);
    // A total printed on the receipt (quick pass) is better evidence than one made up from rows that may be misread.
    if (readingScore(deep) > readingScore(quick)) return { receipt: { ...deep, merchant: quick.merchant || deep.merchant, total: readingScore(deep) >= 1000 ? deep.total : quick.total || deep.total } };
    // Keep the quick reading's rows, but fill in a shop/date/total only the careful pass found.
    return { receipt: { ...quick, merchant: quick.merchant || deep.merchant, date: quick.date || deep.date, total: quick.total || deep.total } };
  } catch (e) {
    console.warn('receipt scan failed', e);
    return { error: 'Couldn’t read that receipt. Check your connection for the first scan, or fill it in by hand.' };
  }
}
