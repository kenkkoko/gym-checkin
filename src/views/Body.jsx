import { useState } from 'react'
import ScanIcon from '@master/icons-react/native/20/soft/scan'
import { Chart } from '../../ui/chart'
import { FIELDS, emptyRecord } from '../lib/inbody.js'
import { readInbodyFiles } from '../lib/inbody-read.js'
import { formatShort, today } from '../lib/dates.js'

const SHOWN = ['weight_kg', 'smm_kg', 'pbf_pct']
const field = key => FIELDS.find(f => f.key === key)

const TRENDS = [
  { key: 'weight_kg', name: '體重', unit: '公斤', color: 'lime' },
  { key: 'smm_kg', name: '骨骼肌重', unit: '公斤', color: 'teal' },
  { key: 'pbf_pct', name: '體脂率', unit: '%', color: 'amber' },
]

export function Body({ store, records, reload }) {
  // A PDF can hold more than one report, so what was read waits as a queue and is confirmed one at a time.
  const [queue, setQueue] = useState([])
  const [done, setDone] = useState(0)
  const draft = queue[0]
  const total = queue.length + done
  const next = () => { setQueue(q => q.slice(1)); setDone(d => (queue.length > 1 ? d + 1 : 0)) }
  const latest = records[records.length - 1]
  const previous = records[records.length - 2]

  return (
    <>
      <header className="app-head">
        <h1>身體數據</h1>
        <p>{latest ? `上次量是 ${formatShort(latest.measured_on)}` : '還沒有紀錄'}</p>
      </header>

      {draft
        ? <Review key={done} store={store} draft={draft} position={total > 1 ? { at: done + 1, of: total } : null}
            onDone={async () => { next(); await reload() }} onSkip={next} onCancel={() => { setQueue([]); setDone(0) }} />
        : <Reader onRead={drafts => { setDone(0); setQueue(drafts) }} />}

      {latest ? (
        <section className="section sheet sheet-raised" aria-labelledby="latest-title">
          <h2 id="latest-title">最新一次</h2>
          <dl className="grid grid-cols(3) gap-sm m(0)">
            {SHOWN.map(key => {
              const f = field(key)
              const now = Number(latest[key])
              const before = previous ? Number(previous[key]) : null
              const delta = before == null || !Number.isFinite(before) ? null : Math.round((now - before) * 10) / 10
              return (
                <div className="stat" key={key}>
                  <dt className="stat-label">{f.label}</dt>
                  <dd className="stat-row m(0)">
                    <span className="stat-value">{Number.isFinite(now) ? now : '—'}<span className="stat-unit">{f.unit}</span></span>
                  </dd>
                  {delta ? <dd className="stat-description m(0)">比上次{delta > 0 ? '多' : '少'} {Math.abs(delta)}</dd> : null}
                </div>
              )
            })}
          </dl>
        </section>
      ) : null}

      {records.length > 1 ? (
        <section className="section sheet sheet-raised" aria-labelledby="trend-title">
          <h2 id="trend-title">變化</h2>
          {TRENDS.map(t => {
            const values = records.map(r => (r[t.key] == null || r[t.key] === '' ? null : Number(r[t.key])))
            const known = values.filter(v => v != null)
            if (known.length < 2) return null
            const pad = Math.max(1, (Math.max(...known) - Math.min(...known)) * 0.5)
            return (
              <div className="flex flex-col gap(8)" key={t.key}>
                <h3 className="text-sm font-medium fg-text-muted m(0)">{t.name}（{t.unit}）</h3>
                <Chart type="line" curve="linear" label={`${t.name}（${t.unit}）`} labels={records.map(r => formatShort(r.measured_on))}
                min={Math.floor(Math.min(...known) - pad)} max={Math.ceil(Math.max(...known) + pad)} legend={false}
                series={[{ name: t.name, values, category: t.color }]} />
              </div>
            )
          })}
        </section>
      ) : null}

      {records.length ? (
        <section className="section sheet sheet-raised" aria-labelledby="history-title">
          <h2 id="history-title">全部紀錄</h2>
          <ul className="list">
            {[...records].reverse().map(r => (
              <li className="list-row" key={r.id}>
                <div className="list-body">
                  <p className="list-title">{r.measured_on}</p>
                  <p className="list-description">體重 {r.weight_kg ?? '—'} kg · 骨骼肌 {r.smm_kg ?? '—'} kg · 體脂 {r.pbf_pct ?? '—'}%{r.device ? ` · ${r.device}` : ''}</p>
                </div>
                <span className="list-end"><DeleteButton onDelete={async () => { await store.deleteInbody(r.id); await reload() }} /></span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

function DeleteButton({ onDelete }) {
  const [asking, setAsking] = useState(false)
  return (
    <button type="button" className={asking ? 'btn btn-xs btn-danger' : 'btn btn-xs btn-quiet'} onBlur={() => setAsking(false)}
      onClick={() => (asking ? onDelete() : setAsking(true))}>{asking ? '確定刪除' : '刪除'}</button>
  )
}

const STAGES = { loading: '下載辨識資料', reading: '辨識文字' }

// Set while a sheet is being read. If it is still set when the page opens, the phone closed the page
// mid-read (usually out of memory), which otherwise looks like the site just restarting.
const READING_KEY = 'gym-inbody-reading'
const crashedLastTime = () => { try { return !!sessionStorage.getItem(READING_KEY) } catch { return false } }
const markReading = on => { try { on ? sessionStorage.setItem(READING_KEY, '1') : sessionStorage.removeItem(READING_KEY) } catch {} }

function Reader({ onRead }) {
  const [status, setStatus] = useState(null)
  const [error, setError] = useState(() => {
    if (!crashedLastTime()) return ''
    markReading(false)
    return '上次讀到一半網頁被手機關掉重開了，通常是記憶體不夠。可以先關掉其他分頁再試，或改傳單頁的截圖，也可以直接手動填。'
  })
  const reading = status != null

  async function choose(e) {
    const files = [...(e.target.files || [])]
    e.target.value = ''
    if (!files.length) return
    setError('')
    setStatus({ stage: 'loading', progress: 0 })
    markReading(true)
    try {
      const { reports } = await readInbodyFiles(files, { onStatus: setStatus })
      const drafts = reports.map(({ record, image, found }) => ({
        record: { ...record, measured_on: record.measured_on || today() }, photo: image, recognized: found >= 2,
      }))
      if (!drafts.some(d => d.recognized)) setError('這份沒讀到數字，先手動填，照片會一起存。')
      onRead(drafts)
    } catch (err) {
      setError(`檔案讀不出來，換一張照片或 PDF 試試，或直接手動填。（${String(err?.message || err).slice(0, 120)}）`)
    } finally {
      markReading(false)
      setStatus(null)
    }
  }

  const label = status ? `${status.pages > 1 ? `第 ${status.page}／${status.pages} 頁，` : ''}${STAGES[status.stage] || '辨識文字'}` : ''
  return (
    <section className="section sheet sheet-raised" aria-label="上傳 InBody 結果單">
      <label className="dropzone">
        <input type="file" className="dropzone-input" accept="image/*,application/pdf" onChange={choose} disabled={reading} />
        <span className="cam-tile" aria-hidden="true"><ScanIcon className="icon" /></span>
        <span className="dropzone-title">{reading ? '正在讀結果單…' : '上傳 InBody 結果單'}</span>
        <span className="dropzone-description">{reading ? label : '拍照或選 PDF，讀完會讓你先確認數字'}</span>
      </label>
      {reading ? <progress className="progress" aria-label={label} {...(status.stage === 'reading' && status.progress ? { value: status.progress, max: 1 } : {})} /> : null}
      {reading ? <p className="field-hint m(0)">第一次要下載約 30 MB 的辨識資料，之後會快很多。</p> : null}
      {error ? <p className="field-hint" role="status">{error}</p> : null}
      <button type="button" className="btn btn-quiet btn-sm self-start" disabled={reading}
        onClick={() => onRead([{ record: { ...emptyRecord(), measured_on: today() }, photo: null, recognized: false }])}>不拍照，直接手動填</button>
    </section>
  )
}

function Review({ store, draft, position, onDone, onSkip, onCancel }) {
  const [record, setRecord] = useState(draft.record)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (key, value) => setRecord(r => ({ ...r, [key]: value }))

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const clean = { measured_on: record.measured_on, device: record.device.trim() || null }
    for (const f of FIELDS) clean[f.key] = record[f.key] === '' ? null : Number(record[f.key])
    try {
      await store.addInbody(clean, draft.photo)
      await onDone()
    } catch (err) {
      setError(err.message || '存檔沒有成功，再試一次。')
      setBusy(false)
    }
  }

  return (
    <form className="section sheet sheet-raised" onSubmit={save} aria-labelledby="review-title">
      <div className="section-head">
        <h2 id="review-title">{draft.recognized ? '確認讀到的數字' : '填入這次的數字'}</h2>
        {position ? <span className="badge">第 {position.at}／{position.of} 份</span> : draft.recognized ? <span className="badge badge-info">自動辨識</span> : null}
      </div>
      {draft.recognized ? <p className="text-sm fg-text-muted m(0)">對照結果單看一下，讀錯的直接改。</p> : null}
      <div className="pairs">
        <label className="field">
          量測日期
          <input className="input" type="date" required value={record.measured_on} max={today()} onChange={e => set('measured_on', e.target.value)} />
        </label>
        <label className="field">
          機型
          <input className="input" value={record.device} maxLength={40} placeholder="InBody 270" onChange={e => set('device', e.target.value)} />
        </label>
        {FIELDS.map(f => (
          <label className="field" key={f.key}>
            {f.label}{f.unit ? `（${f.unit}）` : ''}
            <input className="input" type="number" inputMode="decimal" step={f.step} min={f.min} max={f.max} value={record[f.key]}
              required={f.key === 'weight_kg'} onChange={e => set(f.key, e.target.value)} />
          </label>
        ))}
      </div>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <div className="actions actions-fill">
        <button type="button" className="btn btn-lg" onClick={position ? onSkip : onCancel} disabled={busy}>{position ? '跳過這份' : '取消'}</button>
        <button type="submit" className="btn btn-brand btn-lg" disabled={busy} aria-busy={busy || undefined}>{busy ? '存檔中…' : '存起來'}</button>
      </div>
    </form>
  )
}
