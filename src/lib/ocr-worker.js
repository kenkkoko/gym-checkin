// Runs PaddleOCR off the main thread so the page keeps responding while a sheet is read.
// The models and the ONNX Runtime WebAssembly file are served by the site itself from /ocr/.
import * as ort from 'onnxruntime-web/wasm'
import { createOcr } from './paddle-ocr.js'

let ocrPromise = null

// Every file is fetched here and checked before the engine sees it, so a wrong or empty answer from the
// server shows up as a clear message instead of the engine's "doesn't parse at byte 0".
async function get(url, kind) {
  const res = await fetch(url, { cache: 'no-cache' })
  if (!res.ok) throw new Error(`下載辨識資料失敗（${url.split('/').pop()}，${res.status}）`)
  if (kind === 'text') return res.text()
  const bytes = new Uint8Array(await res.arrayBuffer())
  const wasm = bytes[0] === 0 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d
  if (kind === 'wasm' && !wasm) {
    const head = new TextDecoder().decode(bytes.subarray(0, 24)).replace(/\s+/g, ' ')
    throw new Error(`辨識引擎下載不完整（${bytes.length} bytes，${res.headers.get('content-type') || '?'}，開頭：${head}）`)
  }
  if (!bytes.length) throw new Error(`辨識資料是空的（${url.split('/').pop()}）`)
  return bytes
}

async function load(base) {
  const [wasm, det, rec, keys] = await Promise.all([
    get(`${base}ocr/ort-wasm-simd-threaded.wasm`, 'wasm'),
    get(`${base}ocr/det.onnx`), get(`${base}ocr/rec.onnx`), get(`${base}ocr/keys.txt`, 'text'),
  ])
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
  // Hand the engine its code as bytes, so it never looks the file up by a path of its own.
  ort.env.wasm.wasmBinary = wasm.buffer
  return createOcr({ ort, det, rec, keys, sessionOptions: { enableCpuMemArena: false, enableMemPattern: false } })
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
