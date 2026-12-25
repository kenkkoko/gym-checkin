import { useCallback, useEffect, useRef, useState } from 'react'
import CameraIcon from '@master/icons-react/native/20/soft/camera'
import TrophyIcon from '@master/icons-react/native/20/soft/trophy'
import HeartIcon from '@master/icons-react/native/20/soft/heart-pulse'
import ImagesIcon from '@master/icons-react/native/20/soft/images'
import UsersIcon from '@master/icons-react/native/20/soft/users'
import RefreshIcon from '@master/icons-react/native/20/soft/refresh'
import { initials } from './lib/colors.js'
import { store } from './lib/store/index.js'
import { refreshPush } from './lib/push.js'
import { today } from './lib/dates.js'
import { Notices } from './components/Notices.jsx'
import { Photos } from './views/Photos.jsx'
import { CheckIn } from './views/CheckIn.jsx'
import { Leaderboard } from './views/Leaderboard.jsx'
import { Body } from './views/Body.jsx'
import { Friends } from './views/Friends.jsx'
import { Auth, NamePrompt } from './views/Auth.jsx'

const TABS = [
  { id: 'checkin', label: '打卡', Icon: CameraIcon },
  { id: 'board', label: '排行', Icon: TrophyIcon },
  { id: 'photos', label: '照片', Icon: ImagesIcon },
  { id: 'body', label: '身體', Icon: HeartIcon },
  { id: 'friends', label: '朋友', Icon: UsersIcon },
]

const googlePhoto = meta => {
  const url = meta?.avatar_url || meta?.picture
  return /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//.test(url || '') ? url : null
}

export function App() {
  const [session, setSession] = useState(undefined)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notices, setNotices] = useState([])
  const [photoFailed, setPhotoFailed] = useState(false)
  const [tab, setTab] = useState(() => TABS.some(t => t.id === location.hash.slice(1)) ? location.hash.slice(1) : 'checkin')

  useEffect(() => {
    store.getSession().then(setSession)
    return store.onAuth(setSession)
  }, [])

  const reload = useCallback(async () => {
    try {
      const me = await store.getMe()
      if (me.needsName) { setData({ me }); return }
      const [group, checkins, inbody, reactions] = await Promise.all([store.getGroup(), store.listCheckins(), store.listInbody(), store.listReactions()])
      const color = group?.members.find(m => m.id === me.id)?.color || me.color
      setData({ me: { ...me, color }, group, checkins, inbody, reactions })
      setError('')
    } catch (err) {
      setError(err.message || '資料載入失敗')
    }
  }, [])

  useEffect(() => { if (session) reload(); else setData(null) }, [session, reload])

  // Notices: looked up on opening, on coming back to the app, every minute while it is open, and when a push arrives.
  // Something new also refreshes the page, so the photo it is about is there.
  const ready = !!data?.me && !data.me.needsName
  const seen = useRef(null)
  useEffect(() => {
    if (!ready) return
    let live = true
    const look = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const list = await store.listNotices()
        if (!live) return
        setNotices(list)
        if (seen.current && list.some(n => !seen.current.has(n.id))) reload()
        seen.current = new Set(list.map(n => n.id))
      } catch { /* tried again in a minute */ }
    }
    const fromPush = e => { if (e.data === 'gym-news') look(); else if (TABS.some(t => t.id === e.data?.open)) { go(e.data.open); look() } }
    look()
    refreshPush(store).catch(() => {})
    const timer = setInterval(look, 60000)
    document.addEventListener('visibilitychange', look)
    navigator.serviceWorker?.addEventListener('message', fromPush)
    return () => { live = false; seen.current = null; clearInterval(timer); document.removeEventListener('visibilitychange', look); navigator.serviceWorker?.removeEventListener('message', fromPush) }
  }, [ready, reload])

  async function readNotices() {
    setNotices(list => list.map(n => (n.read_at ? n : { ...n, read_at: new Date().toISOString() })))
    await store.readNotices().catch(() => {})
  }
  // A mate's photo is on the check-in page; a reaction to an older day of yours is with your photos.
  function openNotice(n) { go(n.kind === 'photo' || n.for_day === today() ? 'checkin' : 'photos') }

  // Once per visit, quietly shrink any of your own photos that are still large.
  const shrunk = useRef(false)
  useEffect(() => {
    if (!data?.me || data.me.needsName || shrunk.current) return
    shrunk.current = true
    const idle = window.requestIdleCallback || (fn => setTimeout(fn, 3000))
    idle(() => store.shrinkOldPhotos?.().catch(() => {}))
  }, [data])

  // A reaction shows at once; if saving fails it goes back and the reason is shown.
  const react = useCallback(async (checkin_id, emoji, on) => {
    const meId = data?.me.id
    const change = list => on
      ? [...list, { checkin_id, user_id: meId, emoji }]
      : list.filter(r => !(r.checkin_id === checkin_id && r.user_id === meId && r.emoji === emoji))
    setData(d => ({ ...d, reactions: change(d.reactions) }))
    try {
      await store.setReaction(checkin_id, emoji, on)
    } catch (err) {
      setData(d => ({ ...d, reactions: on ? d.reactions.filter(r => !(r.checkin_id === checkin_id && r.user_id === meId && r.emoji === emoji)) : [...d.reactions, { checkin_id, user_id: meId, emoji }] }))
      setError(err.message || '表情沒有送出')
    }
  }, [data?.me.id])

  function go(id) { setTab(id); history.replaceState(null, '', `#${id}`); window.scrollTo(0, 0) }

  if (session === undefined) return <div className="app"><p className="loading fg-text-muted">載入中…</p></div>
  if (!session) return <div className="app"><Auth store={store} /></div>
  if (error && !data) return (
    <div className="app">
      <main className="app-main">
        <div className="alert alert-danger" role="alert">
          <div className="alert-body"><p className="alert-title">資料沒有載入</p><p className="alert-description">{error}</p></div>
          <button type="button" className="btn btn-xs" onClick={reload}>再試一次</button>
        </div>
      </main>
    </div>
  )
  if (!data) return <div className="app"><p className="loading fg-text-muted">載入中…</p></div>
  if (data.me.needsName) return <div className="app"><NamePrompt store={store} onDone={reload} /></div>

  const props = { store, me: data.me, group: data.group, checkins: data.checkins, reactions: data.reactions, react, reload }
  // The photo that comes with a Google sign-in; people who sign in by email have none and keep their initials.
  const picture = photoFailed ? null : googlePhoto(session.user?.user_metadata)
  const title = TABS.find(t => t.id === tab).label
  return (
    <div className="app">
      <div className="topbar">
        <button type="button" className="btn btn-float btn-square" aria-label="重新整理，看朋友最新的打卡" onClick={reload}><RefreshIcon className="icon" aria-hidden="true" /></button>
        <span className="topbar-title">{title}</span>
        <div className="topbar-end">
          <Notices store={store} notices={notices} members={data.group?.members || [data.me]} onRead={readNotices} onOpen={openNotice} />
          <button type="button" className="btn btn-float btn-square" aria-label="我的名字和小隊" onClick={() => go('friends')}>
            {picture ? (
              <span className="avatar my-photo" aria-hidden="true">
                <img className="avatar-image" src={picture} alt="" referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)} />
              </span>
            ) : initials(data.me.name)}
          </button>
        </div>
      </div>
      <main className="app-main">
        {error ? (
          <div className="alert alert-danger" role="alert">
            <div className="alert-body"><p className="alert-description">{error}</p></div>
            <button type="button" className="btn btn-xs" onClick={() => setError('')}>知道了</button>
          </div>
        ) : null}
        {tab === 'checkin' ? <CheckIn {...props} /> : null}
        {tab === 'board' ? <Leaderboard {...props} /> : null}
        {tab === 'photos' ? <Photos {...props} /> : null}
        {tab === 'body' ? <Body store={store} records={data.inbody} reload={reload} /> : null}
        {tab === 'friends' ? <Friends {...props} /> : null}
      </main>
      <nav className="tabbar tabbar-floating" aria-label="主選單">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} type="button" className="tabbar-item" aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>
            <Icon className="icon" aria-hidden="true" />
            <span className="tabbar-label">{label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
