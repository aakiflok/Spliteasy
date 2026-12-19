import type { Worker } from 'tesseract.js';

/** Reads text from a receipt photo inside the browser. Nothing is uploaded; the photo never leaves the device. */
export const ocrSupported = true;

type Progress = (fraction: number, label: string) => void;
let onProgress: Progress | null = null;
let workerPromise: Promise<Worker> | null = null;

// The reader's files are served from our own site (copied by scripts/copy-ocr-assets.mjs), so there is no third-party CDN.
function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    const base = window.location.origin + '/tesseract';
    workerPromise = import('tesseract.js')
      .then(({ createWorker }) =>
        createWorker('eng', 1, {
          workerPath: `${base}/worker.min.js`,
          corePath: `${base}/core`,
          langPath: `${base}/lang`,
          logger: (m) => onProgress?.(m.progress ?? 0, m.status ?? ''),
        }),
      )
      .then(async (w) => {
        // PSM 4: one column of text with lines of varying size, which suits receipts.
        await w.setParameters({ tessedit_pageseg_mode: '4' as never, preserve_interword_spaces: '1' });
        return w;
      })
      .catch((e) => {
        workerPromise = null; // allow a retry after a failed download
        throw e;
      });
  }
  return workerPromise;
}

/** Shrinks big photos, turns them grey and stretches the contrast: the biggest cheap win for reading faded receipts. */
async function prepare(uri: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = uri;
  await img.decode();
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  const scale = Math.min(2, Math.max(0.1, 2000 / longest));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = px.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = d[i + 1] = d[i + 2] = g;
    hist[g]++;
  }
  const total = canvas.width * canvas.height;
  let lo = 0, hi = 255, acc = 0;
  while (lo < 255 && (acc += hist[lo]) < total * 0.01) lo++;
  acc = 0;
  while (hi > 0 && (acc += hist[hi]) < total * 0.01) hi--;
  const span = Math.max(hi - lo, 1);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.min(255, Math.max(0, ((d[i] - lo) * 255) / span));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(px, 0, 0);
  return canvas;
}

export async function readReceiptText(uri: string, progress?: Progress): Promise<string> {
  onProgress = progress ?? null;
  try {
    const [worker, canvas] = await Promise.all([getWorker(), prepare(uri)]);
    const { data } = await worker.recognize(canvas);
    return data.text;
  } finally {
    onProgress = null;
  }
}
