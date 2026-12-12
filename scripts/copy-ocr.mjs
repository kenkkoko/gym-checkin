// Copies the open-source OCR files (Tesseract.js worker, its WebAssembly core and the language data)
// into public/tesseract so the site serves them itself instead of loading them from a CDN.
import { cpSync, mkdirSync, readdirSync } from 'node:fs'
const out = 'public/tesseract'
mkdirSync(`${out}/core`, { recursive: true })
mkdirSync(`${out}/lang`, { recursive: true })
cpSync('node_modules/tesseract.js/dist/worker.min.js', `${out}/worker.min.js`)
for (const f of readdirSync('node_modules/tesseract.js-core')) {
  if (/^tesseract-core.*lstm\.(wasm\.js|js|wasm)$/.test(f)) cpSync(`node_modules/tesseract.js-core/${f}`, `${out}/core/${f}`)
}
for (const lang of ['chi_tra', 'eng']) {
  cpSync(`node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`, `${out}/lang/${lang}.traineddata.gz`)
}
