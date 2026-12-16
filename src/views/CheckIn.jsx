import { useEffect, useRef, useState } from 'react'
import CameraIcon from '@master/icons-react/native/20/soft/camera'
import DumbbellIcon from '@master/icons-react/native/20/soft/dumbbell'
import ChevronIcon from '@master/icons-react/native/16/soft/chevron-right'
import CheckIcon from '@master/icons-react/native/16/soft/check'
import PinIcon from '@master/icons-react/native/16/soft/map-pin'
import { addDays, formatDay, formatShort, formatTime, monthStart, today, weekStart } from '../lib/dates.js'
import { goalStreak, WEEKLY_GOAL } from '../lib/stats.js'
import { mapsUrl, readLocation } from '../lib/location.js'
import { CHECKIN_PHOTO, compressImage } from '../lib/image.js'
import XIcon from '@master/icons-react/native/16/soft/x'
import { Avatar } from '../components/Avatar.jsx'
import { ReactionBar, ReactionSummary, reactionCount } from '../components/Reactions.jsx'

const DAY_NAMES = ['一', '二', '三', '四', '五', '六', '日']

export function CheckIn({ store, me, group, checkins, reactions, react, reload }) {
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
  const members = group?.members || [me]

  return (
    <>
      <header className="app-head">
        <h1>{formatDay(now)}</h1>
      </header>

      <section className="sheet sheet-raised wk" aria-labelledby="week-title">
        <div className="wk-top">
          <Ring value={weekCount} max={goal} />
          <div className="wk-copy">
            <h2 id="week-title"><span className="sr-only">本週去了 {weekCount} 次，</span>{weekCount >= goal ? '本週達標了' : <>本週還差 <span className="num">{goal - weekCount}</span> 次</>}</h2>
            <GoalPicker store={store} goal={goal} reload={reload} />
          </div>
          <dl className="wk-stats">
            <div><dt>連續達標</dt><dd><span className="num">{streak}</span><small>週</small></dd></div>
            <div><dt>本月</dt><dd><span className="num">{monthCount}</span><small>次</small></dd></div>
          </dl>
        </div>
        <ol className="wk-days" aria-label="這週每一天">
          {week.map(d => {
            const done = days.includes(d.date)
            return (
              <li className="wk-day" key={d.date} data-done={done || undefined} data-today={d.date === now || undefined}>
                {d.name}<span className="sr-only">{done ? '，有去' : '，沒去'}</span>
              </li>
            )
          })}
        </ol>
      </section>

      {todays ? <Done checkin={todays} store={store} reload={reload} reactions={reactions} members={members} /> : <Upload store={store} reload={reload} />}

      {members.length > 1 ? <TodayFeed me={me} members={members} checkins={checkins} reactions={reactions} react={react} day={now} /> : null}

      {mine.length ? <History mine={mine} reactions={reactions} members={members} /> : null}
    </>
  )
}

/* This week's count as a ring, with the count written inside it. */
function Ring({ value, max }) {
  const r = 18
  const c = 2 * Math.PI * r
  const share = Math.min(value / max, 1)
  return (
    <svg className="ring" width="44" height="44" viewBox="0 0 44 44" role="img" aria-label={`本週去了 ${value} 次，目標 ${max} 次`}>
      <circle className="ring-track" cx="22" cy="22" r={r} />
      <circle className="ring-fill" cx="22" cy="22" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - share)} transform="rotate(-90 22 22)" />
      <text className="ring-text num" x="22" y="22" textAnchor="middle" dominantBaseline="central" aria-hidden="true">{value}/{max}</text>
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
      const blob = await compressImage(file, CHECKIN_PHOTO)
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

function GoalPicker({ store, goal, reload }) {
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
      <span aria-hidden="true">目標每週 <span className="num">{goal}</span> 次</span>
      <ChevronIcon className="icon" aria-hidden="true" />
      <select className="goal-select" aria-label="每週目標次數" value={goal} onChange={change} disabled={busy}>
        {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>每週 {n} 次</option>)}
      </select>
    </label>
  )
}

function Done({ checkin, store, reload, reactions, members }) {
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
      <ReactionSummary checkinId={checkin.id} reactions={reactions} members={members} />
    </section>
  )
}

/* Today's check-ins of everyone else in the group: the photo, the note, and the reactions. */
function TodayFeed({ me, members, checkins, reactions, react, day }) {
  const others = members.filter(m => m.id !== me.id)
  const went = others
    .map(m => ({ member: m, checkin: checkins.find(c => c.user_id === m.id && c.local_date === day) }))
    .filter(x => x.checkin)
    .sort((a, b) => (a.checkin.checked_at || '').localeCompare(b.checkin.checked_at || ''))
  const notYet = others.filter(m => !went.some(x => x.member.id === m.id))
  return (
    <section className="section" aria-labelledby="feed-title">
      <div className="section-head px(1)">
        <h2 id="feed-title">今天大家</h2>
        <span className="text-xs fg-text-muted"><span className="num">{went.length} / {others.length}</span> 人去了</span>
      </div>
      {went.map(({ member, checkin }) => (
        <article className="sheet sheet-raised feed-card" key={checkin.id} aria-label={`${member.name}今天的打卡`}>
          <header className="feed-head">
            <Avatar member={member} size="avatar-sm" />
            <strong className="feed-name">{member.name}</strong>
            {checkin.checked_at ? <span className="text-xs fg-text-muted num">{formatTime(checkin.checked_at)}</span> : null}
          </header>
          {checkin.photo_url ? <img className="preview" src={checkin.photo_url} alt={`${member.name}今天的健身房照片`} loading="lazy" /> : null}
          {checkin.note ? <p className="feed-note">{checkin.note}</p> : !checkin.photo_url ? <p className="feed-note fg-text-muted">打卡了，沒拍照</p> : null}
          <ReactionBar checkin={checkin} reactions={reactions} me={me} onReact={react} name={member.name} />
        </article>
      ))}
      {notYet.length ? (
        <p className="text-sm fg-text-muted m(0) px(1)">{went.length ? '還沒打卡：' : '今天還沒有人打卡：'}{notYet.map(m => m.name).join('、')}</p>
      ) : null}
    </section>
  )
}

/* Every check-in of your own, newest first. Only you see the older photos and notes. */
function History({ mine, reactions, members }) {
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState(null)
  const [ratio, setRatio] = useState('3 / 4')
  const dialogRef = useRef(null)
  const sorted = [...mine].sort((a, b) => b.local_date.localeCompare(a.local_date))
  const shown = all ? sorted : sorted.slice(0, 9)
  const withPhotos = mine.filter(c => c.photo_url).length

  function show(c) { setOpen(c); dialogRef.current?.showModal() }

  return (
    <section className="section sheet sheet-raised recent" aria-labelledby="history-title">
      <div className="section-head">
        <h2 id="history-title">我的紀錄</h2>
        <span className="text-xs fg-text-muted"><span className="num">{mine.length}</span> 次，<span className="num">{withPhotos}</span> 張照片</span>
      </div>
      <ul className="list">
        {shown.map(c => {
          const n = reactionCount(c.id, reactions)
          return (
            <li className="list-row" key={c.id}>
              <span className="list-media">
                {c.photo_url
                  ? <button type="button" className="thumb-btn" onClick={() => show(c)} aria-label={`看 ${formatShort(c.local_date)} 的照片`}><img className="thumb" src={c.photo_url} alt="" loading="lazy" /></button>
                  : <span className="thumb" aria-hidden="true"><DumbbellIcon className="icon" /></span>}
              </span>
              <div className="list-body">
                <p className="list-title">{formatDay(c.local_date)}</p>
                <p className="list-description">{c.note || (c.photo_url ? '有照片' : '沒拍照')}{n ? `・${n} 個表情` : ''}</p>
              </div>
              {c.lat != null ? (
                <a className="btn btn-sm list-end" href={mapsUrl(c)} target="_blank" rel="noopener noreferrer" aria-label={`在 Google 地圖看 ${formatShort(c.local_date)} 的打卡地點`}>
                  <PinIcon className="icon" aria-hidden="true" />地點
                </a>
              ) : null}
            </li>
          )
        })}
      </ul>
      {sorted.length > 9 ? (
        <button type="button" className="btn btn-sm history-more" onClick={() => setAll(v => !v)} aria-expanded={all}>
          {all ? '收起來' : `看全部 ${sorted.length} 次`}
        </button>
      ) : null}
      <p className="text-xs fg-text-muted m(0)">朋友只看得到你今天的照片和一句話，之前的只有你自己看得到。</p>

      <dialog className="lightbox" ref={dialogRef} style={{ '--lightbox-ratio': ratio }} closedby="any" aria-label={open ? `${formatDay(open.local_date)} 的健身房照片` : '照片'} onClose={() => setOpen(null)}>
        {open?.photo_url ? <img className="lightbox-media" onLoad={e => setRatio(`${e.target.naturalWidth} / ${e.target.naturalHeight}`)} src={open.photo_url} alt={`${formatDay(open.local_date)} 的健身房照片`} /> : null}
        {open ? (
          <div className="lightbox-caption text-sm">
            <span>{formatDay(open.local_date)}{open.note ? `　${open.note}` : ''}</span>
            <ReactionSummary checkinId={open.id} reactions={reactions} members={members} />
          </div>
        ) : null}
        <button type="button" className="btn btn-sm btn-square lightbox-close" onClick={() => dialogRef.current?.close()} aria-label="關閉"><XIcon className="icon" aria-hidden="true" /></button>
      </dialog>
    </section>
  )
}
