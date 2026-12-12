import { addDays, daysBetween, monthStart, parseYmd, today, weekStart, yearStart, formatShort, ymd } from './dates.js'

export const WEEKLY_GOAL = 3

export const PERIODS = [
  { id: 'week', label: '本週' },
  { id: 'month', label: '本月' },
  { id: 'year', label: '今年' },
  { id: 'all', label: '全部' },
]

export function periodRange(period, now = today(), checkins = []) {
  if (period === 'week') return [weekStart(now), now]
  if (period === 'month') return [monthStart(now), now]
  if (period === 'year') return [yearStart(now), now]
  const first = checkins.reduce((min, c) => (c.local_date < min ? c.local_date : min), now)
  return [first, now]
}

export const inRange = (c, [from, to]) => c.local_date >= from && c.local_date <= to

export function countBy(checkins, range) {
  const counts = new Map()
  for (const c of checkins) if (inRange(c, range)) counts.set(c.user_id, (counts.get(c.user_id) || 0) + 1)
  return counts
}

/** Members sorted by count, ties share a rank. */
export function ranking(members, checkins, range) {
  const counts = countBy(checkins, range)
  const rows = members.map(m => ({ ...m, count: counts.get(m.id) || 0 }))
  rows.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-Hant'))
  let rank = 0
  let last = null
  rows.forEach((row, i) => { if (row.count !== last) { rank = i + 1; last = row.count } row.rank = rank })
  return rows
}

/** Weeks in a row, ending with the last finished week (or this one if already met), that reached the goal. */
export function goalStreak(days, goal = WEEKLY_GOAL, now = today()) {
  const set = new Set(days)
  const countWeek = start => { let n = 0; for (let i = 0; i < 7; i++) if (set.has(addDays(start, i))) n++; return n }
  let start = weekStart(now)
  let streak = countWeek(start) >= goal ? 1 : 0
  start = addDays(start, -7)
  while (countWeek(start) >= goal) { streak++; start = addDays(start, -7) }
  return streak
}

/** Day cells for a punch card: whole weeks from Monday, `weeks` long, ending today. */
/** Every calendar month from `from` through `now`, each as a block of days. `pad` is how many blank cells go before the 1st so Monday stays on top. */
export function punchMonths(days, from, now = today()) {
  const set = new Set(days)
  const blocks = []
  const cursor = parseYmd(monthStart(from))
  const end = monthStart(now)
  while (ymd(cursor) <= end) {
    const start = ymd(cursor)
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
    const last = start === end ? now : addDays(ymd(next), -1)
    const cells = []
    for (let d = start; d <= last; d = addDays(d, 1)) cells.push({ date: d, value: set.has(d) ? 1 : 0 })
    blocks.push({ key: start, year: cursor.getFullYear(), month: cursor.getMonth() + 1, pad: (cursor.getDay() + 6) % 7, cells, count: cells.filter(c => c.value).length })
    cursor.setTime(next.getTime())
  }
  return blocks
}

/** This week, Monday to Sunday; days still ahead are marked so they can be drawn empty. */
export function punchWeek(days, now = today()) {
  const set = new Set(days)
  const monday = weekStart(now)
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i)
    return { date, value: set.has(date) ? 1 : 0, future: date > now }
  })
}

/** Running totals per member across the range, for the line chart. */
export function cumulative(members, checkins, [from, to]) {
  const span = daysBetween(from, to)
  const monthly = span > 120
  const labels = []
  const keys = []
  if (monthly) {
    let d = parseYmd(from); d.setDate(1)
    const end = parseYmd(to)
    while (d <= end) { keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); labels.push(`${d.getMonth() + 1}月`); d.setMonth(d.getMonth() + 1) }
  } else {
    for (let d = from; d <= to; d = addDays(d, 1)) { keys.push(d); labels.push(formatShort(d)) }
  }
  const series = members.map(m => {
    const mine = checkins.filter(c => c.user_id === m.id && inRange(c, [from, to]))
    let total = 0
    const values = keys.map(k => { total += mine.filter(c => (monthly ? c.local_date.slice(0, 7) : c.local_date) === k).length; return total })
    return { name: m.name, values, category: m.color }
  })
  return { labels, series }
}
