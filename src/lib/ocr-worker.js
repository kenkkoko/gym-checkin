// Runs PaddleOCR off the main thread so the page keeps responding while a sheet is read.
// The models and the ONNX Runtime WebAssembly file are served by the site itself from /ocr/.
import * as ort from 'onnxruntime-web/wasm'
import { createOcr } from './paddle-ocr.js'

let ocrPromise = null

function load(base) {
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmPaths = { wasm: `${base}ocr/ort-wasm-simd-threaded.wasm` }
  const get = async (name, type) => {
    const res = await fetch(`${base}ocr/${name}`)
    if (!res.ok) throw new Error(`下載辨識資料失敗（${name}）`)
    return type === 'text' ? res.text() : new Uint8Array(await res.arrayBuffer())
  }
  return Promise.all([get('det.onnx'), get('rec.onnx'), get('keys.txt', 'text')])
    .then(([det, rec, keys]) => createOcr({ ort, det, rec, keys, sessionOptions: { enableCpuMemArena: false, enableMemPattern: false } }))
}

self.onmessage = async ({ data: { id, base, image } }) => {
  try {
    ocrPromise ||= load(base)
    const ocr = await ocrPromise
    self.postMessage({ id, stage: 'reading' })
    const { words, width, height } = await ocr.read(
      { data: new Uint8ClampedArray(image.data), width: image.width, height: image.height },
      { onProgress: p => self.postMessage({ id, progress: p }) },
    )
    self.postMessage({ id, done: true,  words: words.map(w => ({ text: w.text, box: w.box })), width, height })
  } catch (err) {
    ocrPromise = null
    self.postMessage({ id, error: String(err?.message || err) })
  }
}
