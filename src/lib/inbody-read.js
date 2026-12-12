// Reads an InBody result sheet in the browser with open-source tools, no API key:
// a PDF with a text layer is read directly (exact numbers); a photo, or a PDF that is only a picture,
// goes through Tesseract.js (traditional Chinese + English). Fixed rules then pick each field.
import { normalize } from './inbody.js'
import { isPdf, compressImage, pdfToImages } from './image.js'

// Each field: label patterns in the order to try. The first number after the label is the measured value,
// because InBody prints the value before its normal range.
const RULES = {
  weight_kg: [/體重(?!控制|目標)/, /\bWeight\b(?!\s*Control)/i],
  smm_kg: [/骨骼肌[重量]/, /Skeletal\s*Muscle\s*Mass/i, /\bSMM\b/],
  body_fat_kg: [/體脂肪[重量](?!率)/, /Body\s*Fat\s*Mass/i, /\bBFM\b/],
  pbf_pct: [/體脂肪?率/, /Percent\s*Body\s*Fat/i, /\bPBF\b/],
  bmi: [/\bBMI\b/i, /身體質量指數/],
  score: [/InBody\s*(?:分數|Score)/i, /身體評分/],
  visceral_level: [/內臟脂肪(?:等級|程度|指數)/, /Visceral\s*Fat\s*Level/i],
  bmr_kcal: [/基礎代謝[率量]?/, /Basal\s*Metabolic\s*Rate/i, /\bBMR\b/],
  whr: [/腰臀(?:圍)?比/, /Waist[-\s]*Hip\s*Ratio/i, /\bWHR\b/],
}

/** Full-width digits and punctuation to ASCII, and the spaces OCR puts between Chinese characters removed. */
export function cleanText(text) {
  return text
    .replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, ' ')
    .replace(/(?<=[一-鿿])\s+(?=[一-鿿])/g, '')
    .replace(/(\d)\s*[,，]\s*(\d{3})\b/g, '$1$2')
}

/** Picks the fixed fields out of the sheet's text. Values outside sane ranges are dropped by normalize. */
export function parseInbodyText(raw) {
  const text = cleanText(raw)
  const out = {}
  for (const [key, patterns] of Object.entries(RULES)) {
    for (const re of patterns) {
      const m = re.exec(text)
      if (!m) continue
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40)
      const num = after.match(/\d+(?:\.\d+)?/)
      if (num) { out[key] = num[0]; break }
    }
  }
  // 腰臀比 is often misread; its value is the only 0.xx number printed before a 0.xx~0.xx range.
  if (!out.whr) { const w = text.match(/\b(0\.\d{2})\s+0\.\d{2}\s*[~-]\s*[01]\.\d{2}/); if (w) out.whr = w[1] }
  const date = text.match(/(20\d{2})\s*[./\-年]\s*(\d{1,2})\s*[./\-月]\s*(\d{1,2})/)
  if (date) out.measured_on = `${date[1]}-${date[2].padStart(2, '0')}-${date[3].padStart(2, '0')}`
  const device = text.match(/InBody\s?\d{3}[A-Z]?/i)
  if (device) out.device = 'InBody' + device[0].slice(6).replace(/\s/g, '')
  return normalize(out)
}

async function pdfText(file, maxPages = 2) {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  let text = ''
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const content = await (await doc.getPage(i)).getTextContent()
    text += content.items.map(item => item.str + (item.hasEOL ? '\n' : ' ')).join('') + '\n'
  }
  return text
}

let workerPromise = null
function ocrWorker() {
  const base = `${import.meta.env.BASE_URL}tesseract`
  workerPromise ||= import('tesseract.js').then(({ createWorker }) => createWorker(['chi_tra', 'eng'], 1, {
    workerPath: `${base}/worker.min.js`,
    corePath: `${base}/core`,
    langPath: `${base}/lang`,
  }))
  return workerPromise
}

async function ocr(blob) {
  const worker = await ocrWorker()
  const { data } = await worker.recognize(blob)
  return data.text || ''
}

const found = record => ['weight_kg', 'smm_kg', 'pbf_pct'].filter(k => record[k]).length

/**
 * Reads the chosen files. Returns { record, images, method } where images are what gets stored as the photo
 * and method is 'pdf-text' or 'ocr'. record keeps empty strings for anything it could not read.
 */
export async function readInbodyFiles(files) {
  const images = []
  let text = ''
  let method = 'ocr'
  for (const file of files) {
    if (isPdf(file)) {
      const t = await pdfText(file).catch(() => '')
      const pages = await pdfToImages(file)
      images.push(...pages)
      if (found(parseInbodyText(t)) >= 2) { text += t; method = 'pdf-text'; continue }
      for (const page of pages) text += await ocr(page) + '\n'
    } else {
      images.push(await compressImage(file))
      text += await ocr(await compressImage(file, 2200, 0.9)) + '\n'
    }
  }
  return { record: parseInbodyText(text), images, method, text }
}
