// Runs PaddleOCR off the main thread so the page keeps responding while a sheet is read.
// The models and the ONNX Runtime WebAssembly file are served by the site itself.
// wasm-core of ONNX Runtime 1.18 is the last build without threads. Newer builds only ship a threaded
// engine, which asks the browser for shared WebAssembly memory with a 4 GB ceiling, and iPhone Safari
// often refuses that (WebKit bug 255103: "Out Of Memory with shared true"). This one uses plain memory.
import * as ort from 'onnxruntime-web/wasm-core'
import { createOcr } from './paddle-ocr.js'
// Imported as URLs so the build gives each file a name that changes with its contents. A fixed name like
// /ocr/engine.wasm can be answered from a stale cache (a phone got the home page back that way).
import simdUrl from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd.wasm?url'
import plainUrl from '../../node_modules/onnxruntime-web/dist/ort-wasm.wasm?url'
import detUrl from '../../node_modules/@gutenye/ocr-models/assets/ch_PP-OCRv4_det_infer.onnx?url'
import recUrl from '../../node_modules/@gutenye/ocr-models/assets/ch_PP-OCRv4_rec_infer.onnx?url'
import keysUrl from '../../node_modules/@gutenye/ocr-models/assets/ppocr_keys_v1.txt?url'

let ocrPromise = null

// Every file is fetched here and checked before the engine sees it, so a wrong or empty answer from the
// server shows up as a clear message instead of the engine's "doesn't parse at byte 0".
async function get(url, kind) {
  const res = await fetch(url, { cache: 'no-cache' })
  const name = new URL(url, self.location.href).pathname
  if (!res.ok) throw new Error(`下載辨識資料失敗（${name}，${res.status}）`)
  if (kind === 'text') return res.text()
  const bytes = new Uint8Array(await res.arrayBuffer())
  const wasm = bytes[0] === 0 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d
  if (kind === 'wasm' && !wasm) {
    const head = new TextDecoder().decode(bytes.subarray(0, 24)).replace(/\s+/g, ' ')
    throw new Error(`辨識引擎下載不完整（${name}，${bytes.length} bytes，${res.headers.get('content-type') || '?'}，開頭：${head}）`)
  }
  if (!bytes.length) throw new Error(`辨識資料是空的（${name}）`)
  return bytes
}

// The same probe ONNX Runtime uses to pick between its SIMD and plain engines (Safari has SIMD from 16.4).
const hasSimd = () => {
  try {
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 30, 1, 28, 0, 65, 0,
      253, 15, 253, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 253, 186, 1, 26, 11]))
  } catch {
    return false
  }
}

async function load() {
  const simd = hasSimd()
  const [wasm, det, rec, keys] = await Promise.all([get(simd ? simdUrl : plainUrl, 'wasm'), get(detUrl), get(recUrl), get(keysUrl, 'text')])
  ort.env.wasm.numThreads = 1
  ort.env.wasm.simd = simd
  // Hand the engine the bytes we already checked, so it never looks the file up by a path of its own.
  const local = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }))
  ort.env.wasm.wasmPaths = { [simd ? 'ort-wasm-simd.wasm' : 'ort-wasm.wasm']: local }
  return createOcr({ ort, det, rec, keys, sessionOptions: { enableCpuMemArena: false, enableMemPattern: false } })
}

self.onmessage = async ({ data: { id, image } }) => {
  try {
    ocrPromise ||= load()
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
