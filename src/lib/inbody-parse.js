// Picks the InBody fields out of OCR words that carry their position on the page.
// Works from layout rather than reading order, because InBody sheets put a label on the left and its
// value to the right (InBody 230) or at the end of a bar on the row below (InBody 270), and print scale
// ticks (55 70 85 100…), normal ranges (62.0~83.8) and gauge marks (低 10 高) right next to the value.
import { normalize } from './inbody.js'

// label: where the field's name is. min/max: values a real sheet can hold. int: whole numbers only.
// dec: must have a decimal point (InBody prints these with one decimal; scale ticks are whole numbers). first: a pattern tried on every word before labels are looked at.
const FIELDS = {
  weight_kg: { label: /(?<!目標|目标|依據|依据|標準|标准|除脂|去脂|脂|肉)[體体][重量](?![控管目標标])|^Weight$|\bWeight(?!\s*Control)\b/i, min: 25, max: 250, dec: true },
  smm_kg: { label: /骨[骼胳格]肌[重量]?|\bSMM\b|Skeletal\s*Muscle/i, min: 8, max: 80, dec: true },
  body_fat_kg: { label: /[體体]脂[肪防][重量]|\bBFM\b|Body\s*Fat\s*Mass/i, min: 1, max: 150, dec: true },
  pbf_pct: { label: /[體体]脂[肪防]?率|\bPBF\b|Percent\s*Body\s*Fat/i, min: 2, max: 70, dec: true },
  bmi: { label: /\b[BRS]M[I1l]\b|[體体身].量指[數数]/i, min: 12, max: 60, dec: true },
  score: { label: /InBody\s*(?:分[數数]?|評分|Score)|健身.{0,2}分|身[體体][評评]分/i, min: 40, max: 110, int: true, first: /(\d{2,3})\s*\/\s*100/ },
  visceral_level: { label: /[內内][臟脏]?脂[肪防]?(?:[級级][別别]|等[級级]|程度|指[數数])|Visceral\s*Fat(?:\s*Level)?|^[級级][別别]/i, min: 1, max: 30, int: true },
  bmr_kcal: { label: /基.{0,2}代.{0,2}率|基[礎础]代[謝谢]|\bBMR\b|Basal\s*Metabolic/i, min: 800, max: 4000, int: true },
  whr: { label: /腰.{0,2}比|\bWHR\b|Waist[-\s]*Hip/i, min: 0.5, max: 1.4, dec: true },
}

/** Full-width to ASCII, and the stray spaces OCR puts inside numbers ("16. 3", "0. 80") removed. */
export function clean(text) {
  return String(text)
    .replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[　\s]+/g, ' ')
    .replace(/[²³]/g, '')
    .replace(/(\d)\s*\.\s+(\d)/g, '$1.$2')
    .replace(/(\d)\s+\.(\d)/g, '$1.$2')
    .trim()
}

/** The numbers a piece of text offers as a value, with ranges and gauge marks taken out. */
function numbers(text) {
  const t = clean(text)
    .replace(/\([^)]*%[^)]*\)/g, ' ')
    .replace(/\(?\s*-?\d+(?:\.\d+)?\s*[~～]\s*-?\d+(?:\.\d+)?\s*\)?/g, ' ')
    .replace(/[低]\s*\d+\s*[高]/g, ' ')
    .replace(/\d{2}:\d{2}(?::\d{2})?/g, ' ')
  return [...t.matchAll(/(?<![\d.])-?\d+(?:\.\d+)?/g)].map(m => m[0])
}

function accept(raw, f) {
  const tries = [raw]
  // A bar's end or a bracket is sometimes read as a leading 1 ("138.6" for 38.6).
  if (/^1\d{2,}/.test(raw)) tries.push(raw.slice(1))
  for (const s of tries) {
    const n = Number(s)
    if (!Number.isFinite(n) || n < f.min || n > f.max) continue
    if (f.int && s.includes('.')) continue
    if (f.dec && !s.includes('.')) continue
    return n
  }
  return null
}

const isNumeric = w => /^[\d.\s'`]+$/.test(w.text) && /\d/.test(w.text)

/**
 * Words in a row that form a printed scale: four or more plain numbers rising left to right,
 * or a run of digits too long to be one value ("100115130").
 */
function scaleTicks(words) {
  const ticks = new Set()
  const avg = words.reduce((s, w) => s + (w.box[3] - w.box[1]), 0) / Math.max(1, words.length)
  const nums = words.filter(isNumeric)
  for (const w of nums) {
    if (/\d{6,}/.test(w.text.replace(/\s/g, ''))) ticks.add(w)
    const mid = (w.box[1] + w.box[3]) / 2
    const row = nums.filter(o => Math.abs((o.box[1] + o.box[3]) / 2 - mid) < avg * 0.6).sort((a, b) => a.box[0] - b.box[0])
    if (row.length < 4) continue
    const vals = row.map(o => Number(clean(o.text).replace(/[^\d.]/g, '')))
    let rising = 0
    for (let i = 1; i < vals.length; i++) if (vals[i] > vals[i - 1]) rising++
    if (rising >= (row.length - 1) * 0.7) row.forEach(o => ticks.add(o))
  }
  return ticks
}

/**
 * Reads one sheet. words: [{ text, box: [x0, y0, x1, y1] }] in image pixels.
 * Returns the record shape from normalize, plus height_cm when the sheet shows it.
 */
export function parseInbodyWords(words, pageWidth) {
  const W = pageWidth || Math.max(...words.map(w => w.box[2]), 1)
  const ticks = scaleTicks(words)
  const usable = words.filter(w => !ticks.has(w))
  const byTop = [...words].sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0])
  const out = {}

  for (const [key, f] of Object.entries(FIELDS)) {
    if (f.first) {
      for (const w of byTop) { const m = clean(w.text).match(f.first); const v = m && accept(m[1], f); if (v != null) { out[key] = v; break } }
      if (out[key] != null) continue
    }
    for (const w of byTop) {
      const text = clean(w.text)
      const m = f.label.exec(text)
      if (!m) continue
      const h = w.box[3] - w.box[1], mid = (w.box[1] + w.box[3]) / 2
      // 1. the rest of the same word, 2. words to the right on the same row, 3. words just below.
      const sameRow = usable.filter(o => o !== w && o.box[0] >= w.box[2] - h * 0.3 && o.box[0] - w.box[2] < W * 0.4 &&
        Math.abs((o.box[1] + o.box[3]) / 2 - mid) < h / 2).sort((a, b) => a.box[0] - b.box[0])
      const below = usable.filter(o => o !== w && !sameRow.includes(o) && (o.box[1] + o.box[3]) / 2 > mid + h / 2 &&
        o.box[1] < w.box[3] + h * 1.5 && o.box[2] > w.box[0] - h && o.box[0] < w.box[0] + W * 0.6)
        .map(o => ({ o, d: Math.abs((o.box[0] + o.box[2]) / 2 - (w.box[0] + w.box[2]) / 2) + 3 * ((o.box[1] + o.box[3]) / 2 - mid) }))
        .sort((a, b) => a.d - b.d).map(x => x.o)
      const texts = [text.slice(m.index + m[0].length), ...sameRow.map(o => o.text), ...below.map(o => o.text)]
      for (const t of texts) {
        for (const n of numbers(t)) { const v = accept(n, f); if (v != null) { out[key] = v; break } }
        if (out[key] != null) break
      }
      if (out[key] != null) break
    }
  }

  const all = clean(byTop.map(w => w.text).join(' '))
  const height = all.match(/(1[2-9]\d|2[0-2]\d)(?:\.\d)?\s*cm/i)
  if (height) out.height_cm = Number(height[1])

  // Fill a missing value from the others when the sheet's own arithmetic allows it.
  const r1 = x => Math.round(x * 10) / 10
  const close = (a, b, tol) => Math.abs(a - b) <= tol
  // Every number on the page with a decimal point, for finding a value the sheet's own arithmetic predicts.
  const decimals = usable.flatMap(w => numbers(w.text)).filter(n => n.includes('.')).map(Number)
  const near = (expect, tol) => decimals.filter(n => close(n, expect, tol)).sort((a, b) => Math.abs(a - expect) - Math.abs(b - expect))[0]
  // Misreadings that keep a number in range: a bar's end read as a leading 1 (18.2 for 8.2), or a lost decimal point (82 for 8.2).
  const variants = v => [v, ...(/^1\d/.test(String(v)) && v >= 10 ? [Number(String(v).slice(1))] : []), r1(v / 10)]

  if (out.weight_kg == null) {
    const m = all.match(/[體体]重\s*[：:]\s*(\d{2,3}\.\d)/)
    if (m) out.weight_kg = Number(m[1])
    else if (out.bmi && out.height_cm) out.weight_kg = near(out.bmi * (out.height_cm / 100) ** 2, 0.5)
  }
  if (out.weight_kg && out.bmi && out.height_cm && !close(out.bmi, out.weight_kg / (out.height_cm / 100) ** 2, 0.6)) {
    const fixed = variants(out.weight_kg).find(v => v >= 25 && close(out.bmi, v / (out.height_cm / 100) ** 2, 0.6))
    if (fixed) out.weight_kg = fixed
  }
  if (out.weight_kg && out.body_fat_kg && out.pbf_pct && !close(out.pbf_pct, (out.body_fat_kg / out.weight_kg) * 100, 1.2)) {
    const bfm = variants(out.body_fat_kg).find(v => close(out.pbf_pct, (v / out.weight_kg) * 100, 1.2))
    const pbf = variants(out.pbf_pct).find(v => close(v, (out.body_fat_kg / out.weight_kg) * 100, 1.2))
    if (bfm) out.body_fat_kg = bfm
    else if (pbf) out.pbf_pct = pbf
  }
  if (out.body_fat_kg == null && out.pbf_pct && out.weight_kg) out.body_fat_kg = near((out.pbf_pct * out.weight_kg) / 100, 0.3) ?? r1((out.pbf_pct * out.weight_kg) / 100)
  if (out.pbf_pct == null && out.body_fat_kg && out.weight_kg) out.pbf_pct = near((out.body_fat_kg / out.weight_kg) * 100, 0.3) ?? r1((out.body_fat_kg / out.weight_kg) * 100)
  if (out.bmi == null && out.weight_kg && out.height_cm) out.bmi = r1(out.weight_kg / (out.height_cm / 100) ** 2)
  if (out.smm_kg && out.weight_kg && out.smm_kg > out.weight_kg * 0.7) {
    const smm = variants(out.smm_kg).find(v => v >= out.weight_kg * 0.2 && v <= out.weight_kg * 0.7)
    out.smm_kg = smm ?? null
  }

  const ymd = all.match(/(20\d{2})\s*[./\-年]\s*(\d{1,2})\s*[./\-月]\s*(\d{1,2})/)
  const dmy = all.match(/(?<!\d)(\d{1,2})\s*[./\-]\s*(\d{1,2})\s*[./\-]\s*(20\d{2})(?!\d)/)
  if (ymd) out.measured_on = `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`
  else if (dmy) {
    // InBody prints month first unless the first part cannot be a month.
    let [, a, b, y] = dmy
    let [mo, d] = Number(a) > 12 ? [b, a] : [a, b]
    if (Number(mo) <= 12 && Number(d) <= 31) out.measured_on = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  const device = all.match(/I?nBody\s?(\d{3}[A-Z]?)/i)
  if (device) out.device = `InBody ${device[1]}`

  return { ...normalize(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, String(v)]))), height_cm: out.height_cm ?? null }
}

/** How many of the main fields a parsed sheet has; used to tell a real report page from anything else. */
export const mainFound = r => ['weight_kg', 'smm_kg', 'pbf_pct', 'body_fat_kg', 'bmi'].filter(k => r[k] !== '' && r[k] != null).length
