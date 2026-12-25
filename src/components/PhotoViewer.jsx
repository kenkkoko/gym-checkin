import { useEffect, useRef, useState } from 'react'
import XIcon from '@master/icons-react/native/16/soft/x'
import DownloadIcon from '@master/icons-react/native/16/soft/download'
import { formatDay } from '../lib/dates.js'
import { photoFile, savePhoto } from '../lib/save-photo.js'
import { ReactionSummary } from './Reactions.jsx'

/** One of your own photos, large, with its note, the reactions it got, and a button that saves it to the phone. */
export function PhotoViewer({ checkin, onClose, reactions, members }) {
  const dialogRef = useRef(null)
  const [ratio, setRatio] = useState('3 / 4')
  const [file, setFile] = useState(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const { id, photo_url: url, local_date: day } = checkin || {}

  useEffect(() => {
    if (!id) return
    dialogRef.current?.showModal()
    let live = true
    setFile(null); setSaved(false); setError('')
    photoFile(url, day).then(f => live && setFile(f), () => live && setError('照片沒有載入，關掉再開一次試試。'))
    return () => { live = false }
    // The link is renewed on every refresh; the open photo is still the same one.
  }, [id]) // eslint-disable-line

  async function save() {
    setError('')
    try { setSaved(await savePhoto(file)) } catch (err) { setError(err.message) }
  }

  return (
    <dialog className="lightbox" ref={dialogRef} style={{ '--lightbox-ratio': ratio }} closedby="any" aria-label={checkin ? `${formatDay(day)} 的健身房照片` : '照片'} onClose={onClose}>
      {checkin ? (
        <>
          <img className="lightbox-media" onLoad={e => setRatio(`${e.target.naturalWidth} / ${e.target.naturalHeight}`)} src={url} alt={`${formatDay(day)} 的健身房照片`} />
          <div className="lightbox-caption text-sm">
            <div className="viewer-row">
              <span>{formatDay(day)}{checkin.note ? `　${checkin.note}` : ''}</span>
              <button type="button" className="btn btn-sm" onClick={save} disabled={!file}><DownloadIcon className="icon" aria-hidden="true" />{saved ? '存好了' : '存到手機'}</button>
            </div>
            {error ? <span role="alert">{error}</span> : null}
            <ReactionSummary checkinId={id} reactions={reactions} members={members} />
          </div>
        </>
      ) : null}
      <button type="button" className="btn btn-sm btn-square lightbox-close" onClick={() => dialogRef.current?.close()} aria-label="關閉"><XIcon className="icon" aria-hidden="true" /></button>
    </dialog>
  )
}
