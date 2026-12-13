// Shrinks photos before they leave the phone, and turns a PDF result sheet into page images.
const MAX_SIDE = 1600

export async function compressImage(file, maxSide = MAX_SIDE, quality = 0.82) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null)
  const source = bitmap || await loadImage(file)
  const w = source.width, h = source.height
  const scale = Math.min(1, maxSide / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
  bitmap?.close?.()
  return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
}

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
    out.push(await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85)))
  }
  return out
}

export async function filesToImages(files) {
  const out = []
  for (const f of files) {
    if (isPdf(f)) out.push(...await pdfToImages(f))
    else out.push(await compressImage(f))
  }
  return out
}

export const blobToBase64 = blob => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).split(',')[1])
  r.onerror = reject
  r.readAsDataURL(blob)
})
