// Copies the in-browser receipt reader (Tesseract.js) into public/tesseract so the site serves it itself:
// no third-party CDN, and it works offline once cached. Run by `npm run build:web`.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const out = 'public/tesseract';
mkdirSync(join(out, 'core'), { recursive: true });
mkdirSync(join(out, 'lang'), { recursive: true });

copyFileSync('node_modules/tesseract.js/dist/worker.min.js', join(out, 'worker.min.js'));
// Only the LSTM cores are needed (the reader uses the LSTM engine); Tesseract.js picks the fastest one the device supports.
for (const f of readdirSync('node_modules/tesseract.js-core')) {
  if (f.endsWith('lstm.wasm.js')) copyFileSync(join('node_modules/tesseract.js-core', f), join(out, 'core', f));
}
const lang = 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz';
if (!existsSync(lang)) throw new Error('English language data missing: run npm install');
copyFileSync(lang, join(out, 'lang', 'eng.traineddata.gz'));
console.log('OCR assets copied to', out);
