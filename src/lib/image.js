// Shrinks photos before they leave the phone, and turns a PDF result sheet into page images.
const MAX_SIDE = 1600

// Gym photos are only looked at on a phone, so 1280px is plenty. InBody sheets keep 1600px so the small print stays readable.
export const CHECKIN_PHOTO = { maxSide: 1280, quality: 0.76, maxBytes: 260_000 }
export const INBODY_PHOTO = { maxSide: 1600, quality: 0.8, maxBytes: 420_000 }

/**
 * Resizes to fit maxSide and saves as JPEG. If the result is still over maxBytes,
 * it steps the quality down a little at a time (never below 0.6), so it doesn't turn blocky.
 */
export async function compressImage(file, { maxSide = MAX_SIDE, quality = 0.82, maxBytes = Infinity } = {}) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null)
  const source = bitmap || await loadImage(file)
  const w = source.width, h = source.height
  const scale = Math.min(1, maxSide / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
  bitmap?.close?.()
  let q = quality
  let blob = await toJpeg(canvas, q)
  while (blob.size > maxBytes && q > 0.62) {
    q = Math.max(0.6, q - 0.08)
    blob = await toJpeg(canvas, q)
  }
  return blob
}

const toJpeg = (canvas, q) => new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', q))

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(img.src); resolve(img) }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

export const isPdf = file => file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')

/** Renders up to `maxPages` pages of a PDF to JPEG blobs. pdf.js loads only when a PDF is chosen. */
export async function pdfToImages(file, maxPages = 2) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const { default: workerUrl } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  const out = []
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: MAX_SIDE / Math.max(base.width, base.height) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise
    out.push(await toJpeg(canvas, 0.8))
  }
  return out
}

export async function filesToImages(files) {
  const out = []
  for (const f of files) {
    if (isPdf(f)) out.push(...await pdfToImages(f))
    else out.push(await compressImage(f, INBODY_PHOTO))
  }
  return out
}

export const blobToBase64 = blob => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).split(',')[1])
  r.onerror = reject
  r.readAsDataURL(blob)
})
