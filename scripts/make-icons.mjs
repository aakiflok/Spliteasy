// Draws the SplitEasy app icons (PNG) so no binary files need to live in the repo.
// Usage: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const TEAL = [15, 157, 122];
const ORANGE = [226, 98, 43];
const WHITE = [255, 255, 255];

/** Colour at a point in unit space (0..1), or null for transparent. */
function shade(u, v, { rounded, inset, scale, bg, mono, solid }) {
  if (solid) return bg;
  if (scale !== 1) { u = 0.5 + (u - 0.5) / scale; v = 0.5 + (v - 0.5) / scale; }
  const col = shadeUnit(u, v, { rounded, inset, bg });
  return mono && col ? WHITE : col;
}

function shadeUnit(u, v, { rounded, inset, bg }) {
  if (rounded) {
    const r = 0.22, cx = Math.min(Math.max(u, r), 1 - r), cy = Math.min(Math.max(v, r), 1 - r);
    if ((u - cx) ** 2 + (v - cy) ** 2 > r * r) return null;
  }
  const c = 0.5, R = 0.3 - inset;
  const dx = u - c, dy = v - c;
  const d = Math.hypot(dx, dy);
  // orange coin, bottom-right of the disc
  const ox = c + R * 0.62, oy = c + R * 0.62, rr = 0.075;
  const od = Math.hypot(u - ox, v - oy);
  if (od <= rr - 0.02) return ORANGE;
  if (od <= rr) return bg;
  // white disc split by a diagonal teal gap
  if (d <= R && Math.abs(dx + dy) / Math.SQRT2 > 0.05) return WHITE;
  return bg;
}

function icon(size, opts = {}) {
  const o = { rounded: true, inset: 0, opaque: false, scale: 1, bg: TEAL, mono: false, solid: false, ...opts };
  const png = new PNG({ width: size, height: size });
  const SS = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const col = shade((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size, o);
          if (col) { r += col[0]; g += col[1]; b += col[2]; a += 1; }
        }
      }
      const i = (y * size + x) * 4;
      const n = SS * SS;
      if (o.opaque) {
        // composite over teal so no transparency remains
        png.data[i] = Math.round((r + TEAL[0] * (n - a)) / n);
        png.data[i + 1] = Math.round((g + TEAL[1] * (n - a)) / n);
        png.data[i + 2] = Math.round((b + TEAL[2] * (n - a)) / n);
        png.data[i + 3] = 255;
      } else {
        png.data[i] = a ? Math.round(r / a) : 0;
        png.data[i + 1] = a ? Math.round(g / a) : 0;
        png.data[i + 2] = a ? Math.round(b / a) : 0;
        png.data[i + 3] = Math.round((a / n) * 255);
      }
    }
  }
  return PNG.sync.write(png);
}

mkdirSync('public', { recursive: true });
mkdirSync('assets', { recursive: true });
const out = {
  'public/icon-192.png': icon(192),
  'public/icon-512.png': icon(512),
  'public/icon-maskable-512.png': icon(512, { rounded: false, inset: 0.06, opaque: true }),
  'public/apple-touch-icon.png': icon(180, { rounded: false, opaque: true }),
  'public/favicon.png': icon(32),
  'assets/favicon.png': icon(48),
  'assets/icon.png': icon(1024, { rounded: false, opaque: true }),
  // Android adaptive icon: the system masks the 108dp canvas, so keep the art inside the central 66dp.
  'assets/android-icon-background.png': icon(512, { rounded: false, opaque: true, solid: true }),
  'assets/android-icon-foreground.png': icon(512, { rounded: false, scale: 0.8, bg: null }),
  'assets/android-icon-monochrome.png': icon(432, { rounded: false, scale: 0.8, bg: null, mono: true }),
  'assets/splash-icon.png': icon(1024, { rounded: true }),
};
for (const [file, buf] of Object.entries(out)) writeFileSync(file, buf);
console.log('icons written:', Object.keys(out).join(', '));
