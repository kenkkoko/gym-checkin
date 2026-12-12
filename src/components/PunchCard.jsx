import { punchMonths, punchWeek } from '../lib/stats.js'
import { formatShort } from '../lib/dates.js'
import { mark } from '../lib/colors.js'

const DAY_NAMES = ['一', '二', '三', '四', '五', '六', '日']

/**
 * The member's check-ins for the chosen period: this week as seven days,
 * this month as a small calendar, a year or everything as one small block per month.
 */
export function PunchCard({ member, isMe, days, period, range }) {
  // Your own check-ins are volt; friends keep their own colors so the rows stay tellable apart.
  const ink = { '--heatmap-color': isMe ? 'var(--color-volt-mark)' : mark(member.color) }

  if (period === 'week') {
    const cells = punchWeek(days, range[1])
    return (
      <div className="punch-week">
        <ul className="heatmap heatmap-lg" style={{ ...ink, '--heatmap-rows': 1 }} aria-label={`${member.name} 本週的打卡`}>
          {cells.map(c => (
            <li className="heatmap-cell" key={c.date} style={{ '--value': c.value }} data-future={c.future || undefined}>
              {formatShort(c.date)} {c.future ? '還沒到' : c.value ? '有去' : '沒去'}
            </li>
          ))}
        </ul>
        <div className="punch-days" aria-hidden="true">{DAY_NAMES.map(d => <span key={d}>{d}</span>)}</div>
      </div>
    )
  }

  if (period === 'month') {
    const [block] = punchMonths(days, range[0], range[1])
    const cells = [...Array.from({ length: block.pad }, (_, i) => ({ date: `pad-${i}`, pad: true })), ...block.cells]
    const weeks = []
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
    return (
      <div className="punch-week" aria-label={`${member.name} ${block.month} 月的打卡，共 ${block.count} 次`}>
        <div className="punch-days" aria-hidden="true">{DAY_NAMES.map(d => <span key={d}>{d}</span>)}</div>
        {weeks.map(w => (
          <ul className="heatmap heatmap-lg" key={w[0].date} style={{ ...ink, '--heatmap-rows': 1 }}>
            {w.map(c => c.pad
              ? <li className="heatmap-cell punch-pad" key={c.date} aria-hidden="true" />
              : <li className="heatmap-cell" key={c.date} style={{ '--value': c.value }}>{formatShort(c.date)} {c.value ? '有去' : '沒去'}</li>)}
          </ul>
        ))}
      </div>
    )
  }

  const blocks = punchMonths(days, range[0], range[1])
  const size = 'sm'
  const showYear = blocks.length > 0 && blocks[0].year !== blocks[blocks.length - 1].year
  return (
    <div className="punch" data-size={size}>
      {blocks.map(b => (
        <figure className="punch-month" key={b.key}>
          {showYear && (b.month === 1 || b === blocks[0]) && <span className="punch-year num">{b.year}</span>}
          <figcaption className="punch-label">
            <span>{b.month}月</span>
            <span className="num">{b.count} 次</span>
          </figcaption>
          <ul className={`heatmap${size === 'lg' ? ' heatmap-lg' : ''}`} style={ink} aria-label={`${member.name} ${b.year} 年 ${b.month} 月的打卡，共 ${b.count} 次`}>
            {Array.from({ length: b.pad }, (_, i) => <li className="heatmap-cell punch-pad" key={`pad-${i}`} aria-hidden="true" />)}
            {b.cells.map(c => (
              <li className="heatmap-cell" key={c.date} style={{ '--value': c.value }}>
                {formatShort(c.date)} {c.value ? '有去' : '沒去'}
              </li>
            ))}
          </ul>
        </figure>
      ))}
    </div>
  )
}
