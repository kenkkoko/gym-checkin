import { useMemo, useState } from 'react'
import { Chart } from '../../ui/chart'
import { Avatar } from '../components/Avatar.jsx'
import { PunchCard } from '../components/PunchCard.jsx'
import { cumulative, periodRange, PERIODS, ranking } from '../lib/stats.js'
import { formatShort, today } from '../lib/dates.js'

export function Leaderboard({ me, group, checkins }) {
  const [period, setPeriod] = useState('month')
  const members = group?.members || [me]
  const range = useMemo(() => periodRange(period, today(), checkins), [period, checkins])
  const rows = useMemo(() => ranking(members, checkins, range), [members, checkins, range])
  const lines = useMemo(() => cumulative(members, checkins, range), [members, checkins, range])
  const leader = rows[0]
  const daysOf = id => checkins.filter(c => c.user_id === id).map(c => c.local_date)
  const label = PERIODS.find(p => p.id === period).label
  // For 今年, skip the empty months before anyone in the group first checked in, so every card starts at the same month.
  const gridRange = useMemo(() => {
    if (period !== 'year' || !checkins.length) return range
    const first = checkins.reduce((m, c) => (c.local_date < m ? c.local_date : m), checkins[0].local_date)
    return [first > range[0] ? first : range[0], range[1]]
  }, [period, range, checkins])

  return (
    <>
      <header className="app-head">
        <h1 id="board-title">{label}誰去最多次</h1>
      </header>

      <div className="segmented board-period" role="radiogroup" aria-label="比較的期間">
        {PERIODS.map(p => (
          <label className="segmented-item" key={p.id}>
            <input type="radio" className="segmented-input" name="period" value={p.id} checked={period === p.id} onChange={() => setPeriod(p.id)} />
            {p.label}
          </label>
        ))}
      </div>

      <section className="section" aria-labelledby="board-title">
        <ol className="board">
          {rows.map(row => {
            const behind = leader.count - row.count
            return (
              <li className="board-row sheet sheet-raised" key={row.id} data-first={row.rank === 1 && row.count > 0 ? '' : undefined}>
                <span className="board-rank num" aria-label={`第 ${row.rank} 名`}>{row.rank}</span>
                <Avatar member={row} />
                <span className="board-name">
                  <strong>{row.name}{row.id === me.id ? '（你）' : ''}</strong>
                  <small>{row.count === 0 ? '這段期間還沒去' : behind === 0 ? (rows.filter(r => r.count === row.count).length > 1 ? '並列第一' : '目前第一') : `落後第一名 ${behind} 次`}</small>
                </span>
                <span className="board-count num">{row.count}<small>次</small></span>
                <div className="board-card"><PunchCard member={row} isMe={row.id === me.id} days={daysOf(row.id)} period={period} range={gridRange} /></div>
              </li>
            )
          })}
        </ol>
        <p className="text-xs fg-text-muted m(0) px(1)"><span className="num">{formatShort(range[0])} 到 {formatShort(range[1])}</span>{group?.name ? `，${group.name}` : ''}。{period === 'week' ? '每一格是一天，淡的是還沒到的日子。' : period === 'month' ? '每一列是一週，每一格是一天。' : `每一塊是一個月，每一欄是一週，由上到下是週一到週日。${gridRange[0] !== range[0] ? '小隊第一次打卡之前的月份不列出來。' : ''}`}</p>
      </section>

      {members.length > 1 && lines.labels.length > 1 ? (
        <section className="section sheet sheet-raised" aria-labelledby="race-title">
          <h2 id="race-title">{label}累積次數</h2>
          <Chart type="line" label={`${label}每個人的累積打卡次數`} labels={lines.labels} series={lines.series} min={0} curve="step" dots={false} />
        </section>
      ) : null}
    </>
  )
}
