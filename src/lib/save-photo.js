import { isApple } from './push.js'

/** Fetched as soon as a photo is opened, so the tap on save can act at once (iPhone needs that). */
export async function photoFile(url, day) {
  const res = await fetch(url)
  if (!res.ok) throw new Error('照片沒有載入，關掉再開一次試試。')
  return new File([await res.blob()], `gym-${day}.jpg`, { type: 'image/jpeg' })
}

/** iPhone: the share sheet, where 儲存影像 puts it in Photos. Elsewhere: a download, which Android's gallery shows. */
export async function savePhoto(file) {
  if (isApple() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }) } catch (err) { if (err.name !== 'AbortError') throw new Error('沒有存成功，再按一次。') }
    return false
  }
  const url = URL.createObjectURL(file)
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
  return true
}
