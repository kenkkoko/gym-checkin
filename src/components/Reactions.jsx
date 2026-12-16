import ThumbsUpIcon from '@master/icons-react/native/16/soft/thumbs-up'
import HeartIcon from '@master/icons-react/native/16/soft/heart'
import ZapIcon from '@master/icons-react/native/16/soft/zap'
import PartyIcon from '@master/icons-react/native/16/soft/party-popper'
import SmileIcon from '@master/icons-react/native/16/soft/smile'

// The five answers a friend can leave. Drawn as icons, not emoji, to match the rest of the app.
export const KINDS = [
  { id: 'like', label: '讚', Icon: ThumbsUpIcon },
  { id: 'heart', label: '愛心', Icon: HeartIcon },
  { id: 'zap', label: '好猛', Icon: ZapIcon },
  { id: 'party', label: '撒花', Icon: PartyIcon },
  { id: 'smile', label: '好笑', Icon: SmileIcon },
]

/** Pills under a friend's check-in from today: a press adds yours, a second press takes it back. */
export function ReactionBar({ checkin, reactions, me, onReact, name }) {
  const mine = reactions.filter(r => r.checkin_id === checkin.id)
  return (
    <div className="reaction-group" role="group" aria-label={`對${name}今天的打卡按表情`}>
      {KINDS.map(({ id, label, Icon }) => {
        const others = mine.filter(r => r.kind === id && r.user_id !== me.id).length
        const given = mine.some(r => r.kind === id && r.user_id === me.id)
        return (
          <label className="reaction" key={id} style={{ '--count': others }} data-none={others ? undefined : ''}>
            <input type="checkbox" className="reaction-input" checked={given} onChange={e => onReact(checkin.id, id, e.target.checked)} aria-label={others ? `${label}，另外 ${others} 人` : label} />
            <Icon className="icon reaction-emoji" aria-hidden="true" />
            <span className="reaction-count" aria-hidden="true" />
          </label>
        )
      })}
    </div>
  )
}

/** What friends left on one of your own check-ins: each kind with its count, then who. */
export function ReactionSummary({ checkinId, reactions, members }) {
  const got = reactions.filter(r => r.checkin_id === checkinId)
  if (!got.length) return null
  const names = [...new Set(got.map(r => r.user_id))].map(id => members.find(m => m.id === id)?.name || '朋友')
  return (
    <div className="got-summary">
      <ul className="got-tally" aria-label="朋友按的表情">
        {KINDS.map(({ id, label, Icon }) => {
          const n = got.filter(r => r.kind === id).length
          return n ? (
            <li className="badge badge-pill" key={id}>
              <Icon className="icon" aria-hidden="true" /><span className="num">{n}</span><span className="sr-only">個{label}</span>
            </li>
          ) : null
        })}
      </ul>
      <span className="text-xs fg-text-muted">{names.join('、')}</span>
    </div>
  )
}

export const reactionCount = (checkinId, reactions) => reactions.filter(r => r.checkin_id === checkinId).length
