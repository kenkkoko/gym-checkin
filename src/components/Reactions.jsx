import { useId, useRef, useState } from 'react'

// A few to tap at once; any other emoji can be typed from the phone's own emoji keyboard.
export const QUICK = ['💪', '🔥', '👍', '❤️', '👏', '🎉', '😂', '😮', '🥵', '🏋️', '🏃', '🙌']

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' }) : null

/** The first emoji in what was typed, or null when there isn't one. */
export function firstEmoji(text) {
  const parts = segmenter ? [...segmenter.segment(text.trim())].map(s => s.segment) : [...text.trim()]
  const hit = parts.find(p => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(p))
  return hit && hit.length <= 16 ? hit : null
}

/** The emoji given to one check-in, in the order they first arrived. */
function emojisOf(list) {
  return [...new Set(list.map(r => r.emoji))]
}

/** Pills under a friend's check-in from today, and a button that opens the emoji picker. */
export function ReactionBar({ checkin, reactions, me, onReact, name }) {
  const mine = reactions.filter(r => r.checkin_id === checkin.id)
  const popId = useId().replace(/:/g, '') + '-emoji'
  const popRef = useRef(null)
  const [typed, setTyped] = useState('')
  const [hint, setHint] = useState('')

  function give(emoji) {
    if (!mine.some(r => r.emoji === emoji && r.user_id === me.id)) onReact(checkin.id, emoji, true)
    setTyped(''); setHint('')
    popRef.current?.hidePopover?.()
  }
  function submitTyped(e) {
    e.preventDefault()
    const emoji = firstEmoji(typed)
    if (!emoji) { setHint('這裡只能放 emoji，用鍵盤的表情符號選一個。'); return }
    give(emoji)
  }

  return (
    <div className="reaction-group" role="group" aria-label={`對${name}今天的打卡按表情`}>
      {emojisOf(mine).map(emoji => {
        const others = mine.filter(r => r.emoji === emoji && r.user_id !== me.id).length
        const given = mine.some(r => r.emoji === emoji && r.user_id === me.id)
        return (
          <label className="reaction" key={emoji} style={{ '--count': others }}>
            <input type="checkbox" className="reaction-input" checked={given} onChange={e => onReact(checkin.id, emoji, e.target.checked)} aria-label={others ? `${emoji}，另外 ${others} 人` : emoji} />
            <span className="reaction-emoji" aria-hidden="true">{emoji}</span>
            <span className="reaction-count" aria-hidden="true" />
          </label>
        )
      })}
      <button type="button" className="reaction-add" popoverTarget={popId} aria-label="選一個表情" />
      <div id={popId} ref={popRef} popover="auto" className="popover emoji-pop" onToggle={e => { if (e.newState === 'closed') { setTyped(''); setHint('') } }}>
        <div className="emoji-grid" role="group" aria-label="常用表情">
          {QUICK.map(emoji => (
            <button type="button" className="btn btn-quiet btn-square emoji-btn" key={emoji} onClick={() => give(emoji)} aria-label={`按 ${emoji}`}>{emoji}</button>
          ))}
        </div>
        <form className="emoji-own" onSubmit={submitTyped}>
          <label className="input-group">
            <input className="input-group-field" value={typed} onChange={e => { setTyped(e.target.value); setHint('') }} placeholder="或打任何 emoji" maxLength={24} enterKeyHint="send" aria-label="自己輸入一個 emoji" />
          </label>
          <button type="submit" className="btn btn-sm" disabled={!typed.trim()}>送出</button>
        </form>
        {hint ? <p className="field-error m(0)" role="alert">{hint}</p> : null}
      </div>
    </div>
  )
}

/** What friends left on one of your own check-ins: each emoji with its count, then who. */
export function ReactionSummary({ checkinId, reactions, members }) {
  const got = reactions.filter(r => r.checkin_id === checkinId)
  if (!got.length) return null
  const names = [...new Set(got.map(r => r.user_id))].map(id => members.find(m => m.id === id)?.name || '朋友')
  return (
    <div className="got-summary">
      <ul className="got-tally" aria-label="朋友按的表情">
        {emojisOf(got).map(emoji => (
          <li className="badge badge-pill" key={emoji}>
            <span aria-hidden="true">{emoji}</span><span className="num">{got.filter(r => r.emoji === emoji).length}</span>
            <span className="sr-only">個 {emoji}</span>
          </li>
        ))}
      </ul>
      <span className="text-xs fg-text-muted">{names.join('、')}</span>
    </div>
  )
}

export const reactionCount = (checkinId, reactions) => reactions.filter(r => r.checkin_id === checkinId).length
