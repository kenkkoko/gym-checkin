import { useEffect, useRef, useState } from 'react'
import BellIcon from '@master/icons-react/native/20/soft/bell'
import XIcon from '@master/icons-react/native/16/soft/x'
import { Avatar } from './Avatar.jsx'
import { formatShort, formatTime, today, ymd } from '../lib/dates.js'
import { pushState, turnOffPush, turnOnPush } from '../lib/push.js'

const when = iso => { const d = ymd(new Date(iso)); return d === today() ? formatTime(iso) : formatShort(d) }
const dayOf = n => (n.for_day === ymd(new Date(n.created_at)) ? '' : ` ${formatShort(n.for_day)} `)

/** The bell in the top row: a count of what is new, and the list behind it. */
export function Notices({ store, notices, members, onRead, onOpen }) {
  const dialogRef = useRef(null)
  const [fresh, setFresh] = useState([])
  const unread = notices.filter(n => !n.read_at)

  function show() {
    // Opening reads them all; what was new stays marked until the list is closed.
    setFresh(unread.map(n => n.id))
    dialogRef.current?.showModal()
    if (unread.length) onRead()
  }

  return (
    <>
      <button type="button" className="btn btn-float btn-square bell" aria-label={unread.length ? `通知，${unread.length} 則新的` : '通知'} onClick={show}>
        <BellIcon className="icon" aria-hidden="true" />
        {unread.length ? <span className="badge badge-pill badge-corner badge-ink" aria-hidden="true">{unread.length > 9 ? '9+' : unread.length}</span> : null}
      </button>
      <dialog className="dialog" ref={dialogRef} closedby="any" aria-labelledby="notices-title">
        <header className="dialog-header"><h2 className="dialog-title" id="notices-title">通知</h2></header>
        <div className="dialog-body notices">
          <PushSwitch store={store} />
          {notices.length ? (
            <ul className="list list-interactive">
              {notices.map(n => {
                const member = members.find(m => m.id === n.actor_id) || { id: n.actor_id, name: '朋友', color: 'zinc' }
                return (
                  <li key={n.id}>
                    <button type="button" className="list-row notice" onClick={() => { dialogRef.current?.close(); onOpen(n) }}>
                      <span className="list-media"><Avatar member={member} /></span>
                      <span className="list-body">
                        <span className="list-title">{member.name} {n.kind === 'reaction' ? `按了 ${n.emoji}` : '發了新照片'}</span>
                        <span className="list-description">{n.kind === 'reaction' ? `在你 ${formatShort(n.for_day)} 的打卡` : dayOf(n) ? `補打${dayOf(n)}的卡` : '當天的打卡'}</span>
                      </span>
                      <span className="list-end">{fresh.includes(n.id) ? <span className="notice-new"><span className="sr-only">新的</span></span> : null}{when(n.created_at)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : <p className="text-sm fg-text-muted m(0)">還沒有通知。朋友發照片，或在你的打卡按表情，都會出現在這裡。</p>}
        </div>
        <button type="button" className="btn btn-sm btn-quiet btn-square dialog-close" onClick={() => dialogRef.current?.close()} aria-label="關閉"><XIcon className="icon" aria-hidden="true" /></button>
      </dialog>
    </>
  )
}

const HINTS = {
  demo: '試玩版不會跳手機通知，正式網站才有。',
  install: 'iPhone 要先把網站加到主畫面：在 Safari 按分享，選「加入主畫面」，再從主畫面打開來開啟通知。',
  unsupported: '這個瀏覽器不能跳手機通知，換 Chrome 或 Safari 試試。',
  denied: '你之前封鎖了這個網站的通知，要到手機或瀏覽器的設定裡打開。',
  on: '朋友發照片或按表情時，這支手機會跳通知。',
  off: '打開後，沒開網站也會收到。',
}

function PushSwitch({ store }) {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { pushState(store).then(setState, () => setState('unsupported')) }, [store])

  async function toggle(e) {
    const on = e.target.checked
    setBusy(true); setError('')
    try { await (on ? turnOnPush(store) : turnOffPush(store)) } catch (err) { setError(err.message || '沒有設定成功，再試一次。') }
    setState(await pushState(store).catch(() => 'unsupported'))
    setBusy(false)
  }
  if (!state) return null
  return (
    <div className="place push-row">
      <label className="check place-row">
        <span className="place-label">手機通知</span>
        <input type="checkbox" role="switch" className="switch" checked={state === 'on'} onChange={toggle} disabled={busy || !['on', 'off'].includes(state)} />
      </label>
      <p className="text-sm fg-text-muted m(0)">{HINTS[state]}</p>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
    </div>
  )
}
