import { useEffect, useRef, useState } from 'react'
import CameraIcon from '@master/icons-react/native/20/soft/camera'
import DumbbellIcon from '@master/icons-react/native/20/soft/dumbbell'
import ChevronIcon from '@master/icons-react/native/16/soft/chevron-right'
import CheckIcon from '@master/icons-react/native/16/soft/check'
import PinIcon from '@master/icons-react/native/16/soft/map-pin'
import { addDays, formatDay, formatShort, formatTime, monthStart, today, weekStart } from '../lib/dates.js'
import { goalStreak, WEEKLY_GOAL } from '../lib/stats.js'
import { mapsUrl, readLocation } from '../lib/location.js'
import { compressImage } from '../lib/image.js'

const DAY_NAMES = ['一', '二', '三', '四', '五', '六', '日']

export function CheckIn({ store, me, checkins, reload }) {
  const now = today()
  const mine = checkins.filter(c => c.user_id === me.id)
  const days = mine.map(c => c.local_date)
  const todays = mine.find(c => c.local_date === now)
  const monday = weekStart(now)
  const week = DAY_NAMES.map((name, i) => ({ name, date: addDays(monday, i) }))
  const weekCount = week.filter(d => days.includes(d.date)).length
  const monthCount = days.filter(d => d >= monthStart(now)).length
  const goal = me.goal || WEEKLY_GOAL
  const streak = goalStreak(days, goal)
  const recent = [...mine].sort((a, b) => b.local_date.localeCompare(a.local_date)).slice(0, 9)

  return (
    <>
      <header className="app-head">
        <h1>{formatDay(now)}</h1>
      </header>

      {todays ? <Done checkin={todays} store={store} reload={reload} /> : <Upload store={store} reload={reload} />}

      <section className="section sheet sheet-raised" aria-labelledby="week-title">
        <div className="week-top">
          <Ring value={weekCount} max={goal} />
          <div className="week-copy">
            <h2 id="week-title">本週 <span className="num">{weekCount} / {goal}</span> 次</h2>
            <GoalPicker store={store} goal={goal} reload={reload} left={weekCount >= goal ? '這週達標了' : `還差 ${goal - weekCount} 次`} />
          </div>
        </div>
        <ol className="week" aria-label="這週每一天">
          {week.map(d => {
            const done = days.includes(d.date)
            return (
              <li className="week-day" key={d.date} data-done={done || undefined} data-today={d.date === now || undefined}>
                <span className="week-slot" aria-hidden="true" />
                <span>{d.name}<span className="sr-only">{done ? '，有去' : '，沒去'}</span></span>
              </li>
            )
          })}
        </ol>
        <p className="text-sm fg-text-muted m(0)">連續 <strong className="num fg-text-strong">{streak}</strong> 週達標，這個月去了 <strong className="num fg-text-strong">{monthCount}</strong> 次。</p>
      </section>

      {recent.length ? (
        <section className="section sheet sheet-raised recent" aria-label="最近的打卡">
          <ul className="list">
            {recent.map(c => (
              <li className="list-row" key={c.id}>
                <span className="list-media">
                  {c.photo_url
                    ? <img className="thumb" src={c.photo_url} alt={`${formatShort(c.local_date)} 的健身房照片`} loading="lazy" />
                    : <span className="thumb" aria-hidden="true"><DumbbellIcon className="icon" /></span>}
                </span>
                <div className="list-body">
                  <p className="list-title">{formatDay(c.local_date)}</p>
                  <p className="list-description">{c.note || (c.photo_url ? '有照片' : '沒拍照')}</p>
                </div>
                {c.lat != null ? (
                  <a className="btn btn-sm list-end" href={mapsUrl(c)} target="_blank" rel="noopener noreferrer" aria-label={`在 Google 地圖看 ${formatShort(c.local_date)} 的打卡地點`}>
                    <PinIcon className="icon" aria-hidden="true" />地點
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

/* This week's count as a full ring: a flat volt arc over a gray track. */
function Ring({ value, max }) {
  const r = 23
  const c = 2 * Math.PI * r
  const share = Math.min(value / max, 1)
  return (
    <svg className="ring" width="56" height="56" viewBox="0 0 56 56" role="img" aria-label={`本週去了 ${value} 次，目標 ${max} 次`}>
      <circle className="ring-track" cx="28" cy="28" r={r} />
      <circle className="ring-fill" cx="28" cy="28" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - share)} transform="rotate(-90 28 28)" />
    </svg>
  )
}

function Upload({ store, reload }) {
  const [photo, setPhoto] = useState(null)
  const [preview, setPreview] = useState(null)
  const [note, setNote] = useState('')
  const [withPlace, setWithPlace] = useState(false)
  const [place, setPlace] = useState(null)
  const [placeState, setPlaceState] = useState('idle')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef(null)

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview])

  async function choose(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    try {
      const blob = await compressImage(file)
      setPhoto(blob)
      setPreview(URL.createObjectURL(blob))
    } catch {
      setError('這張照片讀不出來，換一張試試。')
    }
  }

  async function togglePlace(e) {
    const on = e.target.checked
    setWithPlace(on)
    if (!on) { setPlace(null); setPlaceState('idle'); return }
    setPlaceState('locating')
    try {
      setPlace(await readLocation())
      setPlaceState('ready')
    } catch (err) {
      setPlaceState(err.message)
      setWithPlace(false)
    }
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await store.addCheckin({ photo, note: note.trim(), local_date: today(), location: withPlace ? place : null })
      await reload()
    } catch (err) {
      setError(err.message || '打卡沒有成功，再試一次。')
      setBusy(false)
    }
  }

  const placeHint = {
    idle: '',
    locating: '正在找你的位置…',
    ready: place ? `找到了，誤差約 ${place.accuracy} 公尺。只有這次打卡會記下位置，小隊的人看得到。` : '',
  }[placeState] ?? placeState

  return (
    <form className="section sheet sheet-raised" onSubmit={submit} aria-label="今天打卡">
      {preview ? (
        <div className="preview-wrap">
          <img className="preview" src={preview} alt="準備上傳的健身房照片" />
        </div>
      ) : (
        <label className="dropzone">
          <input ref={fileRef} type="file" className="dropzone-input" accept="image/*" capture="environment" onChange={choose} />
          <span className="cam-tile" aria-hidden="true"><CameraIcon className="icon" /></span>
          <span className="dropzone-title">拍一張健身房的照片</span>
          <span className="dropzone-description">可以不拍</span>
        </label>
      )}
      <label className="input-group input-group-wrap note-field">
        <span className="note-label">一句話</span>
        <input className="input-group-field" maxLength={140} value={note} onChange={e => setNote(e.target.value)} placeholder="今天練腿" />
      </label>
      <div className="place">
        <label className="check place-row">
          <span className="place-label"><PinIcon className="icon" aria-hidden="true" />附上打卡地點</span>
          <input type="checkbox" role="switch" className="switch" checked={withPlace} onChange={togglePlace} disabled={busy || placeState === 'locating'} />
        </label>
        {placeState !== 'idle' || withPlace ? (
          <p className="text-sm fg-text-muted m(0)" role="status">
            {placeHint}
            {place && withPlace ? <> <a href={mapsUrl(place)} target="_blank" rel="noopener noreferrer">在 Google 地圖看</a></> : null}
          </p>
        ) : null}
      </div>
      <div className="actions actions-split">
        {photo
          ? <button type="button" className="btn btn-lg" onClick={() => { setPhoto(null); setPreview(null) }} disabled={busy}>拿掉照片</button>
          : <button type="submit" className="btn btn-lg" disabled={busy || placeState === 'locating'}>不拍照</button>}
        <button type={photo ? 'submit' : 'button'} className="btn btn-brand btn-lg" onClick={photo ? undefined : () => fileRef.current?.click()} disabled={busy || placeState === 'locating'} aria-busy={busy || undefined}>{busy ? '打卡中…' : '打卡'}</button>
      </div>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
    </form>
  )
}

function GoalPicker({ store, goal, reload, left }) {
  const [busy, setBusy] = useState(false)
  async function change(e) {
    setBusy(true)
    await store.updateGoal(Number(e.target.value))
    await reload()
    setBusy(false)
  }
  // The line reads as text; a native select sits over it, so a tap opens the phone's own picker.
  return (
    <label className="goal">
      <span aria-hidden="true">{left}，目標每週 <span className="num">{goal}</span> 次</span>
      <ChevronIcon className="icon" aria-hidden="true" />
      <select className="goal-select" aria-label="每週目標次數" value={goal} onChange={change} disabled={busy}>
        {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>每週 {n} 次</option>)}
      </select>
    </label>
  )
}

function Done({ checkin, store, reload }) {
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  async function undo() {
    if (!asking) return setAsking(true)
    setBusy(true)
    await store.deleteCheckin(checkin.id)
    await reload()
  }
  return (
    <section className="section sheet sheet-raised" aria-label="今天的打卡">
      {checkin.photo_url ? <img className="preview" src={checkin.photo_url} alt="今天的健身房照片" /> : null}
      <div className="alert alert-success" role="status">
        <CheckIcon className="icon alert-icon" aria-hidden="true" />
        <div className="alert-body">
          <p className="alert-title">今天打卡了{checkin.checked_at ? `，${formatTime(checkin.checked_at)}` : ''}</p>
          {checkin.note ? <p className="alert-description">{checkin.note}</p> : null}
          {checkin.lat != null ? <p className="alert-description"><a href={mapsUrl(checkin)} target="_blank" rel="noopener noreferrer">在 Google 地圖看打卡地點</a></p> : null}
        </div>
        <button type="button" className={asking ? 'btn btn-xs btn-danger' : 'btn btn-xs'} onClick={undo} disabled={busy} onBlur={() => setAsking(false)}>{asking ? (checkin.photo_url ? '確定取消，照片也刪掉' : '確定取消') : '取消打卡'}</button>
      </div>
    </section>
  )
}
