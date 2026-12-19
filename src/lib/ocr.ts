/** Native apps don't read receipts yet; the website does (see ocr.web.ts). */
export const ocrSupported = false;

export async function readReceiptText(_uri: string, _onProgress?: (fraction: number, label: string) => void): Promise<string> {
  throw new Error('Receipt reading is only available on the website.');
}
