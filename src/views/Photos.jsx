import { useState } from 'react'
import ImagesIcon from '@master/icons-react/native/20/soft/images'
import { PhotoViewer } from '../components/PhotoViewer.jsx'
import { formatDay } from '../lib/dates.js'

/* Every photo you have posted, newest first, by month. Only you see this page. */
export function Photos({ me, group, checkins, reactions }) {
  const [open, setOpen] = useState(null)
  const photos = checkins.filter(c => c.user_id === me.id && c.photo_url).sort((a, b) => b.local_date.localeCompare(a.local_date))
  const months = Object.entries(Object.groupBy ? Object.groupBy(photos, c => c.local_date.slice(0, 7)) : photos.reduce((m, c) => { (m[c.local_date.slice(0, 7)] ||= []).push(c); return m }, {}))
  return (
    <>
      <header className="app-head">
        <h1>我的照片</h1>
        <p><span className="num">{photos.length}</span> 張</p>
      </header>
      {photos.length ? months.map(([key, list]) => {
        const [y, m] = key.split('-').map(Number)
        return (
          <section className="section sheet sheet-raised" key={key} aria-labelledby={`m-${key}`}>
            <div className="section-head">
              <h2 id={`m-${key}`}>{y} 年 {m} 月</h2>
              <span className="text-xs fg-text-muted"><span className="num">{list.length}</span> 張</span>
            </div>
            <ul className="photo-grid">
              {list.map(c => (
                <li key={c.id}>
                  <button type="button" className="photo-cell" onClick={() => setOpen(c)} aria-label={`看 ${formatDay(c.local_date)} 的照片`}>
                    <img src={c.photo_url} alt="" loading="lazy" />
                    <span className="photo-day num" aria-hidden="true">{Number(c.local_date.slice(8))}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      }) : (
        <section className="section sheet sheet-raised">
          <div className="empty">
            <span className="icon-frame empty-media" aria-hidden="true"><ImagesIcon className="icon" /></span>
            <h2 className="empty-title">還沒有照片</h2>
            <p className="empty-description">打卡時放的照片都會收在這裡，點開可以存到手機。</p>
          </div>
        </section>
      )}
      <p className="text-xs fg-text-muted m(0) px(1)">這頁只有你自己看得到。</p>
      <PhotoViewer checkin={open} onClose={() => setOpen(null)} reactions={reactions} members={group?.members || [me]} />
    </>
  )
}
