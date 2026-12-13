// Reads InBody result sheets in the browser with open-source tools, no API key and no server:
// a PDF with a text layer is read directly; a photo, or a PDF that is only a picture, goes through
// PaddleOCR (see paddle-ocr.js). Every page is read on its own, so a PDF holding two reports gives two.
import { parseInbodyWords, mainFound } from './inbody-parse.js'
import { isPdf } from './image.js'

const OCR_SIDE = 2400 // longest side a page is read at; smaller loses decimal points
const STORE_SIDE = 1600 // longest side of the copy kept as the record's photo
const MAX_PAGES = 4

let worker = null
let seq = 0
const jobs = new Map()

function ocrWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./ocr-worker.js', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }) => {
    const job = jobs.get(data.id)
    if (!job) return
    if (data.error) { jobs.delete(data.id); job.reject(new Error(data.error)) }
    else if (data.done) { jobs.delete(data.id); job.resolve(data) }
    else job.onStatus?.(data)
  }
  worker.onerror = e => { for (const job of jobs.values()) job.reject(e); jobs.clear(); worker = null }
  return worker
}

function ocr(imageData, onStatus) {
  return new Promise((resolve, reject) => {
    const id = ++seq
    jobs.set(id, { resolve, reject, onStatus })
    const image = { data: imageData.data.buffer, width: imageData.width, height: imageData.height }
    ocrWorker().postMessage({ id, base: import.meta.env.BASE_URL, image }, [image.data])
  })
}

const toBlob = (canvas, side = STORE_SIDE) => {
  const scale = Math.min(1, side / Math.max(canvas.width, canvas.height))
  const out = document.createElement('canvas')
  out.width = Math.round(canvas.width * scale)
  out.height = Math.round(canvas.height * scale)
  out.getContext('2d').drawImage(canvas, 0, 0, out.width, out.height)
  return new Promise(resolve => out.toBlob(resolve, 'image/jpeg', 0.85))
}

const pixels = canvas => canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height)

async function photoCanvas(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, OCR_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  return canvas
}

/** Each page as a canvas at reading size, plus its text-layer words when the PDF has real text. */
async function pdfPages(file) {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  const pages = []
  for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGES); i++) {
    const page = await doc.getPage(i)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: OCR_SIDE / Math.max(base.width, base.height) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: ctx, viewport }).promise
    const content = await page.getTextContent().catch(() => ({ items: [] }))
    const words = content.items.filter(it => it.str?.trim()).map(it => {
      const [x, y] = viewport.convertToViewportPoint(it.transform[4], it.transform[5])
      const h = (it.height || Math.hypot(it.transform[2], it.transform[3])) * viewport.scale
      return { text: it.str, box: [x, y - h, x + it.width * viewport.scale, y] }
    })
    pages.push({ canvas, words })
  }
  return pages
}

/**
 * Reads the chosen files. Returns { reports: [{ record, image }] }, one per sheet found.
 * onStatus gets { stage: 'loading' | 'reading', page, pages, progress } for the progress display.
 */
export async function readInbodyFiles(files, { onStatus } = {}) {
  const sheets = []
  for (const file of files) {
    if (isPdf(file)) for (const p of await pdfPages(file)) sheets.push(p)
    else sheets.push({ canvas: await photoCanvas(file), words: [] })
  }
  const reports = []
  for (let i = 0; i < sheets.length; i++) {
    const { canvas, words } = sheets[i]
    const status = s => onStatus?.({ page: i + 1, pages: sheets.length, ...s })
    status({ stage: 'loading', progress: 0 })
    let record = words.length ? parseInbodyWords(words, canvas.width) : null
    if (!record || mainFound(record) < 2) {
      const result = await ocr(pixels(canvas), s => status({ stage: s.stage || 'reading', progress: s.progress ?? 0 }))
      record = parseInbodyWords(result.words, result.width)
    }
    const { height_cm, ...rest } = record
    reports.push({ record: rest, image: await toBlob(canvas), found: mainFound(rest) })
  }
  // Pages without a report on them (a cover, the back side) are dropped, unless nothing was found at all.
  const real = reports.filter(r => r.found >= 2)
  return { reports: real.length ? real : reports.slice(0, 1) }
}
