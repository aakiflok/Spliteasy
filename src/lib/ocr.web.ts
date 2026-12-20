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
        // PSM 6: one uniform block of text (checked on real crumpled receipts: far better than PSM 4 once cropped).
        await w.setParameters({ tessedit_pageseg_mode: '6' as never, preserve_interword_spaces: '1' });
        return w;
      })
      .catch((e) => {
        workerPromise = null; // allow a retry after a failed download
        throw e;
      });
  }
  return workerPromise;
}

type Box = { x: number; y: number; w: number; h: number };

/** Finds the bright paper in a photo (receipts are usually held against something dark). */
function findPaper(img: HTMLImageElement): Box {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const full = { x: 0, y: 0, w: W, h: H };
  const k = 400 / Math.max(W, H);
  const cw = Math.max(1, Math.round(W * k));
  const ch = Math.max(1, Math.round(H * k));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, cw, ch);
  const d = ctx.getImageData(0, 0, cw, ch).data;
  const g = new Uint8Array(cw * ch);
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) {
    g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    hist[g[i]]++;
  }
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let wB = 0, sB = 0, best = 0, th = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = g.length - wB;
    if (!wF) break;
    sB += t * hist[t];
    const mB = sB / wB, mF = (sum - sB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; th = t; }
  }
  const cols = new Float32Array(cw);
  const rows = new Float32Array(ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (g[y * cw + x] > th) { cols[x]++; rows[y]++; }
  const cmax = Math.max(...cols) / ch;
  const rmax = Math.max(...rows) / cw;
  if (!(cmax > 0.2)) return full;
  let x1 = 0, x2 = cw - 1, y1 = 0, y2 = ch - 1;
  while (x1 < x2 && cols[x1] / ch < cmax * 0.45) x1++;
  while (x2 > x1 && cols[x2] / ch < cmax * 0.45) x2--;
  while (y1 < y2 && rows[y1] / cw < rmax * 0.25) y1++;
  while (y2 > y1 && rows[y2] / cw < rmax * 0.25) y2--;
  const pad = 6;
  x1 = Math.max(0, x1 - pad); y1 = Math.max(0, y1 - pad);
  x2 = Math.min(cw - 1, x2 + pad); y2 = Math.min(ch - 1, y2 + pad);
  const box = { x: Math.round(x1 / k), y: Math.round(y1 / k), w: Math.round((x2 - x1) / k), h: Math.round((y2 - y1) / k) };
  // If we found something tiny, it wasn't the paper: read the whole photo instead.
  return box.w < W * 0.2 || box.h < H * 0.2 ? full : box;
}

/** Cuts out one piece, enlarges small text, and turns it into clean black-on-white (uneven light is evened out). */
function prepare(img: HTMLImageElement, box: Box, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(box.w * scale));
  canvas.height = Math.max(1, Math.round(box.h * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
  const w = canvas.width;
  const h = canvas.height;
  const px = ctx.getImageData(0, 0, w, h);
  const d = px.data;
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
  // Adaptive threshold: a pixel is "ink" if it is clearly darker than the average around it.
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let r = 0;
    for (let x = 0; x < w; x++) {
      r += gray[y * w + x];
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + r;
    }
  }
  const R = Math.max(8, Math.round(Math.min(w, h) / 25));
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - R), yb = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - R), xb = Math.min(w, x + R + 1);
      const mean = (I[yb * (w + 1) + xb] - I[ya * (w + 1) + xb] - I[yb * (w + 1) + xa] + I[ya * (w + 1) + xa]) / ((xb - xa) * (yb - ya));
      const v = gray[y * w + x] < mean * 0.85 ? 0 : 255;
      const j = (y * w + x) * 4;
      d[j] = d[j + 1] = d[j + 2] = v;
      d[j + 3] = 255;
    }
  }
  ctx.putImageData(px, 0, 0);
  return canvas;
}

/** Quick pass for clean photos: shrink, grey, stretch contrast. */
async function prepareSimple(img: HTMLImageElement): Promise<HTMLCanvasElement> {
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
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.min(255, Math.max(0, ((d[i] - lo) * 255) / span));
  ctx.putImageData(px, 0, 0);
  return canvas;
}

const norm = (l: string) => l.replace(/[^a-z0-9]/gi, '').toLowerCase();
/** Same product line read twice (in the overlap between slices) often differs by a letter, so match on name start + price. */
const lineKey = (l: string) => {
  const price = [...l.matchAll(/\d+[.,]\d{2}(?!\d)/g)].pop()?.[0];
  const word = l.replace(/^[^A-Za-z]*(?:\d{5,}\s*)?/, '').replace(/[^A-Za-z]/g, '').slice(0, 5).toLowerCase();
  return price && word.length >= 4 ? `${word}|${price}` : '';
};
const sameLine = (a: string, b: string) => {
  if (norm(a).length > 3 && norm(a) === norm(b)) return true;
  const k = lineKey(a);
  return !!k && k === lineKey(b);
};

/**
 * 'simple' is fast and best for flat, clear receipts. 'deep' crops to the paper, enlarges, evens out the light and
 * reads long receipts in slices; it is slower but copes with crumpled, curved or distant photos.
 */
export async function readReceiptText(uri: string, progress?: Progress, mode: 'simple' | 'deep' = 'deep'): Promise<string> {
  onProgress = progress ?? null;
  try {
    const img = new Image();
    img.src = uri;
    await img.decode();
    const worker = await getWorker();
    if (mode === 'simple') {
      await worker.setParameters({ tessedit_pageseg_mode: '4' as never });
      return (await worker.recognize(await prepareSimple(img))).data.text;
    }
    await worker.setParameters({ tessedit_pageseg_mode: '6' as never });
    const paper = findPaper(img);
    // Make the text big enough to read, but never blow a photo up past ~4000px.
    const scale = Math.min(2.5, Math.max(1, 1900 / paper.w), 4000 / Math.max(paper.w, paper.h));
    // Long, narrow receipts curve and tilt along their length; reading them in slices keeps each line straight.
    const slices = paper.h / paper.w > 1.6 ? Math.min(14, Math.max(1, Math.round(paper.h / (paper.w * 0.2)))) : 1;
    const overlap = Math.round((paper.h / slices) * 0.2);
    let text = '';
    let prev: string[] = [];
    for (let i = 0; i < slices; i++) {
      const y0 = Math.max(paper.y, Math.round(paper.y + (i * paper.h) / slices - (i ? overlap : 0)));
      const y1 = Math.min(paper.y + paper.h, Math.round(paper.y + ((i + 1) * paper.h) / slices + overlap));
      onProgress = progress ? (f, label) => progress((i + f) / slices, label) : null;
      const { data } = await worker.recognize(prepare(img, { ...paper, y: y0, h: y1 - y0 }, scale));
      const lines = data.text.split('\n').filter((l) => l.trim());
      // The overlap reads some lines twice: keep each only once.
      text += lines.filter((l) => !prev.slice(-8).some((p) => sameLine(p, l))).join('\n') + '\n';
      prev = lines;
    }
    return text;
  } finally {
    onProgress = null;
  }
}
