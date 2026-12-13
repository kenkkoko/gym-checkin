// Copies the open-source OCR files into public/ so the site serves them itself instead of a CDN:
// PaddleOCR PP-OCRv4 detection and recognition models with their character list, and the
// ONNX Runtime WebAssembly file that runs them in the browser.
import { cpSync, mkdirSync, rmSync } from 'node:fs'
rmSync('public/tesseract', { recursive: true, force: true })
mkdirSync('public/ocr', { recursive: true })
const models = 'node_modules/@gutenye/ocr-models/assets'
cpSync(`${models}/ch_PP-OCRv4_det_infer.onnx`, 'public/ocr/det.onnx')
cpSync(`${models}/ch_PP-OCRv4_rec_infer.onnx`, 'public/ocr/rec.onnx')
cpSync(`${models}/ppocr_keys_v1.txt`, 'public/ocr/keys.txt')
cpSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', 'public/ocr/ort-wasm-simd-threaded.wasm')
