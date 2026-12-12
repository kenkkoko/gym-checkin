// The InBody fields the app keeps, with how each is shown and checked.
export const FIELDS = [
  { key: 'weight_kg', label: '體重', unit: 'kg', step: 0.1, min: 20, max: 300 },
  { key: 'smm_kg', label: '骨骼肌重', unit: 'kg', step: 0.1, min: 5, max: 100 },
  { key: 'body_fat_kg', label: '體脂肪重', unit: 'kg', step: 0.1, min: 0, max: 150 },
  { key: 'pbf_pct', label: '體脂率', unit: '%', step: 0.1, min: 1, max: 70 },
  { key: 'bmi', label: 'BMI', unit: '', step: 0.1, min: 10, max: 70 },
  { key: 'score', label: 'InBody 分數', unit: '分', step: 1, min: 0, max: 120 },
  { key: 'visceral_level', label: '內臟脂肪等級', unit: '級', step: 1, min: 1, max: 30 },
  { key: 'bmr_kcal', label: '基礎代謝', unit: 'kcal', step: 1, min: 500, max: 5000 },
  { key: 'whr', label: '腰臀比', unit: '', step: 0.01, min: 0.4, max: 1.5 },
]

export const emptyRecord = () => ({ measured_on: '', device: '', ...Object.fromEntries(FIELDS.map(f => [f.key, ''])) })

/** Turns whatever a reader returned into the record shape, dropping values outside sane ranges. */
export function normalize(raw = {}) {
  const r = emptyRecord()
  if (typeof raw.measured_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.measured_on)) r.measured_on = raw.measured_on
  if (typeof raw.device === 'string') r.device = raw.device.slice(0, 40)
  for (const f of FIELDS) {
    const n = Number(raw[f.key])
    if (raw[f.key] !== null && raw[f.key] !== '' && Number.isFinite(n) && n >= f.min && n <= f.max) r[f.key] = String(n)
  }
  return r
}
